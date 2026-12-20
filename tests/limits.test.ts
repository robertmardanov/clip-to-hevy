import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { createHmac } from "node:crypto";

const URL_ = "https://store.example.upstash.io";
const TOKEN = "tok-SECRET-123";
const SECRET = "s".repeat(40);
const NOW = new Date("2026-12-18T23:59:59Z");
const ENV_NAMES = ["KV_REST_API_URL", "KV_REST_API_TOKEN", "KV_REST_API_READ_ONLY_TOKEN", "UPSTASH_REDIS_REST_URL", "UPSTASH_REDIS_REST_TOKEN", "DAILY_GLOBAL_CAP", "DAILY_REQUEST_CAP", "SESSION_SECRET"];

const fetchMock = vi.fn();
let saved: Record<string, string | undefined>;
let spies: ReturnType<typeof vi.spyOn>[];

async function load() {
  vi.resetModules(); // the log throttle and the refused-accounts memory live in the module
  const m = await import("@/lib/limits");
  return (id: string | { userId?: string; username?: string }, now = NOW) => m.takeDailyAllowance(typeof id === "string" ? { userId: id, username: "n" } : id, now);
}
const reply = (...results: unknown[]) => new Response(JSON.stringify(results.map((result) => ({ result }))), { status: 200 });
/** Answers each request from a per-key counter, like the real store. */
function realStore() {
  const counts = new Map<string, number>();
  fetchMock.mockImplementation(async (_u: string, init: { body: string }) => {
    const cmds = JSON.parse(init.body) as string[][];
    return new Response(JSON.stringify(cmds.map((c) => ({ result: c[0] === "INCR" ? counts.set(c[1], (counts.get(c[1]) ?? 0) + 1).get(c[1]) : 1 }))), { status: 200 });
  });
  return counts;
}
const hash = (prefix: string, v: string) => createHmac("sha256", SECRET).update(`${prefix}${v}`).digest("hex").slice(0, 32);
const bodies = () => fetchMock.mock.calls.map((c) => JSON.parse(c[1].body) as unknown[][]);
const logged = () => spies.flatMap((s) => s.mock.calls.map((c: unknown[]) => c.join(" "))).filter((l) => l.includes("[limits]"));

beforeEach(() => {
  saved = Object.fromEntries(ENV_NAMES.map((n) => [n, process.env[n]]));
  for (const n of ENV_NAMES) delete process.env[n];
  process.env.KV_REST_API_URL = URL_;
  process.env.KV_REST_API_TOKEN = TOKEN;
  process.env.SESSION_SECRET = SECRET;
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  spies = [vi.spyOn(console, "warn"), vi.spyOn(console, "error"), vi.spyOn(console, "log")].map((s) => s.mockImplementation(() => {}));
});
afterEach(() => {
  for (const n of ENV_NAMES) {
    if (saved[n] === undefined) delete process.env[n];
    else process.env[n] = saved[n];
  }
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("requests", () => {
  test("two pipeline POSTs: the account first, then the app", async () => {
    const take = await load();
    realStore();
    expect(await take("user-42")).toBe("ok");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(`${URL_}/pipeline`);
    expect(init.method).toBe("POST");
    expect(init.headers.Authorization).toBe(`Bearer ${TOKEN}`);
    expect(init.headers["Content-Type"]).toBe("application/json");
    expect(init.cache).toBe("no-store");
    expect(init.signal).toBeInstanceOf(AbortSignal);
    const k = `cap:u:${hash("cap:id:", "user-42")}:2026-12-18`;
    expect(bodies()).toEqual([
      [["INCR", k], ["EXPIRE", k, 172800]],
      [["INCR", "cap:g:2026-12-18"], ["EXPIRE", "cap:g:2026-12-18", 172800]],
    ]);
  });

  test("key is 32 hex chars, hides the raw id, differs per user, is stable per user", async () => {
    const take = await load();
    realStore();
    await take("user-42");
    await take("user-42");
    await take("user-43");
    const key = (i: number) => bodies()[i][0][1] as string;
    expect(key(0)).toMatch(/^cap:u:[0-9a-f]{32}:2026-12-18$/);
    expect(JSON.stringify(bodies())).not.toContain("user-42");
    expect(key(0)).toBe(key(2));
    expect(key(0)).not.toBe(key(4));
  });

  test("the day is the UTC date", async () => {
    const take = await load();
    realStore();
    await take("u", new Date("2026-12-18T23:30:00-05:00")); // 04:30 UTC on the 19th
    expect(bodies()[1][0][1]).toBe("cap:g:2026-12-19");
  });

  test("trims a trailing slash from the URL", async () => {
    process.env.KV_REST_API_URL = `${URL_}/`;
    const take = await load();
    realStore();
    await take("u");
    expect(fetchMock.mock.calls[0][0]).toBe(`${URL_}/pipeline`);
  });

  test("the username is used when there is no user id, with a different key prefix", async () => {
    const take = await load();
    realStore();
    await take({ userId: "", username: "Alice" });
    await take({ userId: "alice", username: "x" });
    expect(bodies()[0][0][1]).toBe(`cap:u:${hash("cap:name:", "alice")}:2026-12-18`);
    expect(bodies()[2][0][1]).toBe(`cap:u:${hash("cap:id:", "alice")}:2026-12-18`);
    expect(bodies()[0][0][1]).not.toBe(bodies()[2][0][1]);
  });

  test("a store is configured but there is no user id and no username: store-error, no request, reason logged", async () => {
    const take = await load();
    expect(await take({ userId: "", username: "" })).toBe("store-error");
    expect(await take({})).toBe("store-error");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(logged().join()).toContain("no-user-id");
  });
});

describe("environment", () => {
  test("the UPSTASH_REDIS_REST_* pair works when the KV pair is not set", async () => {
    delete process.env.KV_REST_API_URL;
    delete process.env.KV_REST_API_TOKEN;
    process.env.UPSTASH_REDIS_REST_URL = "https://other.example.io";
    process.env.UPSTASH_REDIS_REST_TOKEN = "t2";
    const take = await load();
    realStore();
    expect(await take("u")).toBe("ok");
    expect(fetchMock.mock.calls[0][0]).toBe("https://other.example.io/pipeline");
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe("Bearer t2");
  });

  test("a half-set KV pair is a store-error (half-configured), even beside a whole Upstash pair: nothing is mixed", async () => {
    delete process.env.KV_REST_API_TOKEN;
    process.env.UPSTASH_REDIS_REST_URL = "https://other.example.io";
    process.env.UPSTASH_REDIS_REST_TOKEN = "t2";
    const take = await load();
    realStore();
    expect(await take("u")).toBe("store-error");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(logged().join()).toContain("half-configured");
  });

  test("the read-only token is never used: a KV URL with only the read-only token is half-configured", async () => {
    delete process.env.KV_REST_API_TOKEN;
    process.env.KV_REST_API_READ_ONLY_TOKEN = "ro";
    const take = await load();
    expect(await take("u")).toBe("store-error");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test.each([
    ["the KV URL without its token", () => { delete process.env.KV_REST_API_TOKEN; }],
    ["the KV token without its URL", () => { delete process.env.KV_REST_API_URL; }],
    ["the Upstash URL without its token", () => { delete process.env.KV_REST_API_URL; delete process.env.KV_REST_API_TOKEN; process.env.UPSTASH_REDIS_REST_URL = "https://o.io"; }],
    ["the Upstash token without its URL", () => { delete process.env.KV_REST_API_URL; delete process.env.KV_REST_API_TOKEN; process.env.UPSTASH_REDIS_REST_TOKEN = "t"; }],
  ])("half-configured: %s is a store-error, no request, reason logged", async (_n, setup) => {
    setup();
    const take = await load();
    expect(await take("u")).toBe("store-error");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(logged().join()).toContain("store unavailable: half-configured");
  });

  test.each([
    ["no store env", () => { delete process.env.KV_REST_API_URL; delete process.env.KV_REST_API_TOKEN; }],
    ["missing SESSION_SECRET", () => { delete process.env.SESSION_SECRET; }],
  ])("not-configured: %s makes no request and logs nothing", async (_n, setup) => {
    setup();
    const take = await load();
    expect(await take("u")).toBe("not-configured");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(logged()).toHaveLength(0);
  });
});

describe("answers", () => {
  const set = (user: number, global: number) =>
    fetchMock.mockResolvedValueOnce(reply(user, 1)).mockResolvedValueOnce(reply(global, 1));

  test("ok at 20, user-cap at 21", async () => {
    let take = await load();
    set(20, 20);
    expect(await take("u")).toBe("ok");
    take = await load();
    fetchMock.mockReset().mockResolvedValueOnce(reply(21, 1));
    expect(await take("u")).toBe("user-cap");
  });

  test("a refused account never touches the global key", async () => {
    const take = await load();
    fetchMock.mockResolvedValueOnce(reply(21, 1));
    expect(await take("u")).toBe("user-cap");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(bodies())).not.toContain("cap:g:");
  });

  test("30 calls from one account leave the global count at 20", async () => {
    const take = await load();
    const counts = realStore();
    const out: string[] = [];
    for (let i = 0; i < 30; i++) out.push(await take("u"));
    expect(out.filter((r) => r === "ok")).toHaveLength(20);
    expect(counts.get("cap:g:2026-12-18")).toBe(20);
  });

  test("after the 21st call, calls 22 to 30 make no request at all", async () => {
    const take = await load();
    realStore();
    for (let i = 0; i < 21; i++) await take("u");
    fetchMock.mockClear();
    for (let i = 0; i < 9; i++) expect(await take("u")).toBe("user-cap");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("the memory is per account and per day", async () => {
    const take = await load();
    realStore();
    for (let i = 0; i < 21; i++) await take("u");
    fetchMock.mockClear();
    expect(await take("other")).toBe("ok");
    expect(await take("u", new Date("2026-12-19T00:00:01Z"))).toBe("ok");
  });

  test("the memory is bounded: past 10,000 refused accounts it starts over, so a remembered account is asked again", async () => {
    const take = await load();
    // Every account is already over its limit; a light answer keeps 10,000 calls fast.
    fetchMock.mockImplementation(async () => ({ ok: true, json: async () => [{ result: 21 }, { result: 1 }] }));
    expect(await take("first")).toBe("user-cap");
    expect(await take("first")).toBe("user-cap");
    expect(fetchMock).toHaveBeenCalledTimes(1); // remembered
    for (let i = 0; i < 10_000; i++) await take(`a${i}`);
    expect(fetchMock).toHaveBeenCalledTimes(10_001);
    expect(await take("first")).toBe("user-cap");
    expect(fetchMock).toHaveBeenCalledTimes(10_002); // the memory was cleared, so the store was asked again
    expect(await take("first")).toBe("user-cap");
    expect(fetchMock).toHaveBeenCalledTimes(10_002); // and remembered again
  });

  test("the memory starts over on a new UTC day", async () => {
    const take = await load();
    fetchMock.mockImplementation(async () => ({ ok: true, json: async () => [{ result: 21 }, { result: 1 }] }));
    expect(await take("u")).toBe("user-cap");
    expect(await take("u")).toBe("user-cap");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(await take("u", new Date("2026-12-19T00:00:01Z"))).toBe("user-cap");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  test("a refusal that straddles UTC midnight is remembered for its own day, not the next", async () => {
    const take = await load();
    let answerLate!: (r: Response) => void;
    fetchMock
      .mockImplementationOnce(() => new Promise<Response>((r) => (answerLate = r))) // day 1's call, slow
      .mockResolvedValueOnce(reply(1, 1)) // day 2's call: account
      .mockResolvedValueOnce(reply(1, 1)); // day 2's call: app
    const late = take("u", new Date("2026-12-18T23:59:59Z"));
    expect(await take("other", new Date("2026-12-19T00:00:01Z"))).toBe("ok"); // the memory moves to day 2
    answerLate(reply(21, 1));
    expect(await late).toBe("user-cap");
    realStore();
    expect(await take("u", new Date("2026-12-19T00:00:02Z"))).toBe("ok"); // not refused from day 1's memory
  });

  test("global-cap when the app total is over the limit", async () => {
    const take = await load();
    set(3, 2000);
    expect(await take("u")).toBe("ok");
    set(3, 2001);
    expect(await take("v")).toBe("global-cap");
  });

  test("DAILY_GLOBAL_CAP is honoured", async () => {
    process.env.DAILY_GLOBAL_CAP = "5";
    const take = await load();
    set(1, 5);
    expect(await take("u")).toBe("ok");
    set(1, 6);
    expect(await take("v")).toBe("global-cap");
  });

  test.each(["0", "-3", "abc", "1.5", "", "10x", " "])("invalid DAILY_GLOBAL_CAP %j falls back to 2000", async (v) => {
    process.env.DAILY_GLOBAL_CAP = v;
    const take = await load();
    set(1, 2000);
    expect(await take("u")).toBe("ok");
    set(1, 2001);
    expect(await take("v")).toBe("global-cap");
  });
});

describe("store-error (a store is configured but misbehaves)", () => {
  const bad = (name: string, setup: () => void) =>
    test(name, async () => {
      const take = await load();
      setup();
      await expect(take("u")).resolves.toBe("store-error");
    });

  bad("http URL", () => { process.env.KV_REST_API_URL = "http://store.example.io"; });
  bad("non-2xx", () => fetchMock.mockResolvedValue(new Response("nope", { status: 500 })));
  bad("malformed JSON", () => fetchMock.mockResolvedValue(new Response("{not json", { status: 200 })));
  bad("not an array", () => fetchMock.mockResolvedValue(new Response(JSON.stringify({ result: 1 }), { status: 200 })));
  bad("an error entry", () => fetchMock.mockResolvedValue(new Response(JSON.stringify([{ error: "ERR" }, { result: 1 }]), { status: 200 })));
  bad("a non-number count", () => fetchMock.mockResolvedValue(reply("x", 1)));
  bad("a null answer", () => fetchMock.mockResolvedValue(new Response("null", { status: 200 })));
  bad("an empty list", () => fetchMock.mockResolvedValue(new Response("[]", { status: 200 })));
  bad("a count of 0", () => fetchMock.mockResolvedValue(reply(0, 1)));
  bad("a negative count", () => fetchMock.mockResolvedValue(reply(-4, 1)));
  bad("a fractional count", () => fetchMock.mockResolvedValue(reply(1.5, 1)));
  bad("a null count", () => fetchMock.mockResolvedValue(reply(null, 1)));
  bad("step 1 fine, step 2 answers 0", () => fetchMock.mockResolvedValueOnce(reply(1, 1)).mockResolvedValueOnce(reply(0, 1)));
  bad("a rejected fetch", () => fetchMock.mockRejectedValue(new TypeError("fetch failed")));
  bad("an aborted fetch", () => fetchMock.mockRejectedValue(new DOMException("timed out", "TimeoutError")));
  bad("step 1 fine, step 2 fails", () => fetchMock.mockResolvedValueOnce(reply(1, 1)).mockResolvedValueOnce(new Response("x", { status: 502 })));

  test("a store-error is not remembered as a refusal", async () => {
    const take = await load();
    fetchMock.mockResolvedValueOnce(new Response("x", { status: 500 }));
    expect(await take("u")).toBe("store-error");
    realStore();
    expect(await take("u")).toBe("ok");
  });
});

describe("logging", () => {
  test("once per reason, reason only, nothing identifying", async () => {
    const take = await load();
    fetchMock.mockResolvedValue(new Response("nope", { status: 503 }));
    await take("user-42");
    await take("user-42");
    fetchMock.mockRejectedValue(new DOMException("t", "TimeoutError"));
    await take("user-42");
    await take("user-42");
    const lines = logged();
    expect(lines).toHaveLength(2);
    expect(lines[0]).toContain("[limits] store unavailable: http-503");
    expect(lines[1]).toContain("[limits] store unavailable: timeout");
    for (const secret of [URL_, "store.example", TOKEN, "user-42", hash("cap:id:", "user-42"), SECRET]) expect(lines.join()).not.toContain(secret);
  });

  test("the same reason is logged again after an hour", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
    const take = await load();
    fetchMock.mockResolvedValue(new Response("nope", { status: 503 }));
    await take("u");
    vi.setSystemTime(new Date(NOW.getTime() + 3_599_000));
    await take("u");
    expect(logged()).toHaveLength(1);
    vi.setSystemTime(new Date(NOW.getTime() + 3_601_000));
    await take("u");
    expect(logged()).toHaveLength(2);
  });

  test.each([
    ["bad-answer", () => fetchMock.mockResolvedValue(new Response("{", { status: 200 }))],
    ["bad-url", () => { process.env.KV_REST_API_URL = "http://x.io"; }],
  ])("reason %s", async (reason, setup) => {
    const take = await load();
    setup();
    await take("u");
    expect(logged()[0]).toContain(reason);
  });
});

describe("takeRequestAllowance (Hevy-only routes)", () => {
  async function loadReq() {
    vi.resetModules();
    const m = await import("@/lib/limits");
    return (who: { userId?: string; username?: string } = { userId: "user-42", username: "n" }, now = NOW) => m.takeRequestAllowance(who, now);
  }

  test("one pipeline: INCR and EXPIRE on the account's request key, same hashing as the clip count", async () => {
    const take = await loadReq();
    realStore();
    expect(await take()).toBe("ok");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const k = `req:u:${hash("cap:id:", "user-42")}:2026-12-18`;
    expect(bodies()).toEqual([[["INCR", k], ["EXPIRE", k, 172800]]]);
    expect(fetchMock.mock.calls[0][0]).toBe(`${URL_}/pipeline`);
  });

  test("300 a day are allowed, the 301st is over", async () => {
    const take = await loadReq();
    fetchMock.mockResolvedValueOnce(reply(300, 1)).mockResolvedValueOnce(reply(301, 1));
    expect(await take()).toBe("ok");
    expect(await take()).toBe("over");
  });

  test("DAILY_REQUEST_CAP changes the limit", async () => {
    process.env.DAILY_REQUEST_CAP = "5";
    const take = await loadReq();
    fetchMock.mockResolvedValueOnce(reply(5, 1)).mockResolvedValueOnce(reply(6, 1));
    expect(await take()).toBe("ok");
    expect(await take()).toBe("over");
  });

  test.each(["0", "-3", "abc", "1.5", ""])("invalid DAILY_REQUEST_CAP %j falls back to 300", async (v) => {
    process.env.DAILY_REQUEST_CAP = v;
    const take = await loadReq();
    fetchMock.mockResolvedValueOnce(reply(300, 1)).mockResolvedValueOnce(reply(301, 1));
    expect(await take()).toBe("ok");
    expect(await take()).toBe("over");
  });

  test("no store configured: not-configured, no request", async () => {
    delete process.env.KV_REST_API_URL;
    delete process.env.KV_REST_API_TOKEN;
    const take = await loadReq();
    expect(await take()).toBe("not-configured");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test.each([
    ["a 500", () => fetchMock.mockResolvedValue(new Response("x", { status: 500 }))],
    ["a rejected fetch", () => fetchMock.mockRejectedValue(new TypeError("down"))],
    ["a count of 0", () => fetchMock.mockResolvedValue(reply(0, 1))],
    ["half-configured", () => { delete process.env.KV_REST_API_TOKEN; }],
  ])("store problem (%s): store-error, never over", async (_n, setup) => {
    setup();
    const take = await loadReq();
    expect(await take()).toBe("store-error");
  });

  test("no id: no request, not over", async () => {
    const take = await loadReq();
    expect(await take({ userId: "", username: "" })).not.toBe("over");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
