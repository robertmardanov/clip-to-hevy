import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { Meta, Session } from "@/lib/session";

let store: Session;
let meta: Meta;
const save = vi.fn(async () => {});
vi.mock("@/lib/session", async (orig) => ({
  ...(await orig<typeof import("@/lib/session")>()),
  getSession: async () => Object.assign(store, { save: async () => {} }),
  getMeta: async () => Object.assign(meta, { save }),
}));
const { extractClip, suggestCues, fetchClipSource } = vi.hoisted(() => ({ extractClip: vi.fn(), suggestCues: vi.fn(), fetchClipSource: vi.fn() }));
vi.mock("@/lib/extract", async (orig) => ({ ...(await orig<typeof import("@/lib/extract")>()), extractClip, suggestCues }));
vi.mock("@/lib/tiktok", async (orig) => ({ ...(await orig<typeof import("@/lib/tiktok")>()), fetchClipSource }));

import { TEXT_LIMIT } from "@/lib/schema";
import { POST as clip } from "@/app/api/clip/route";
import { POST as cues } from "@/app/api/suggest-cues/route";

const hevy = { accessToken: "a", refreshToken: "r", expiresAt: 1, userId: "u", username: "n" };
import { __resetLimitsForTests } from "@/lib/limits";
const ENV = ["KV_REST_API_URL", "KV_REST_API_TOKEN", "SESSION_SECRET"] as const;
let saved: Record<string, string | undefined>;
const fetchMock = vi.fn();
const answer = (user: number, global: number) => {
  fetchMock.mockReset();
  fetchMock.mockResolvedValueOnce(new Response(JSON.stringify([{ result: user }, { result: 1 }]), { status: 200 }));
  if (user <= 20) fetchMock.mockResolvedValueOnce(new Response(JSON.stringify([{ result: global }, { result: 1 }]), { status: 200 }));
};
const req = (path: string, body: unknown) => new Request(`http://localhost${path}`, { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) });
const result = { kind: "single", title: null, exercises: [] };

const routes = [
  { name: "clip", call: (b: unknown) => clip(req("/api/clip", b)), ok: { text: "x" }, tooLong: { text: "x".repeat(TEXT_LIMIT + 1) }, llm: () => extractClip },
  { name: "suggest-cues", call: (b: unknown) => cues(req("/api/suggest-cues", b)), ok: { exerciseTitle: "Squat" }, tooLong: { exerciseTitle: "x".repeat(101) }, llm: () => suggestCues },
];
const today = () => new Date().toISOString().slice(0, 10);

beforeEach(() => {
  __resetLimitsForTests();
  saved = Object.fromEntries(ENV.map((n) => [n, process.env[n]]));
  process.env.KV_REST_API_URL = "https://store.example.io";
  process.env.KV_REST_API_TOKEN = "t";
  process.env.SESSION_SECRET = "s".repeat(40);
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(console, "warn").mockImplementation(() => {});
  store = { hevy } as Session;
  meta = {};
  save.mockClear();
  extractClip.mockReset().mockResolvedValue(result);
  suggestCues.mockReset().mockResolvedValue(["a"]);
  fetchClipSource.mockReset();
});
afterEach(() => {
  for (const n of ENV) {
    if (saved[n] === undefined) delete process.env[n];
    else process.env[n] = saved[n];
  }
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe.each(routes)("$name", ({ call, ok, tooLong, llm }) => {
  test("store says 21 for the user, no cap cookie: 429 cap, model not called", async () => {
    answer(21, 21);
    const res = await call(ok);
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ code: "cap" });
    expect(llm()).not.toHaveBeenCalled();
  });

  test("store says the app is over its limit: 429 busy, model not called", async () => {
    answer(1, 2001);
    const res = await call(ok);
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ code: "busy" });
    expect(llm()).not.toHaveBeenCalled();
  });

  test("store ok: two store requests, the model runs", async () => {
    answer(1, 1);
    const res = await call(ok);
    expect(res.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(llm()).toHaveBeenCalled();
  });

  test.each([
    ["rejects", () => fetchMock.mockRejectedValue(new Error("down"))],
    ["500", () => fetchMock.mockResolvedValue(new Response("x", { status: 500 }))],
    ["garbage", () => fetchMock.mockResolvedValue(new Response("{", { status: 200 }))],
    ["half-configured", () => { delete process.env.KV_REST_API_TOKEN; }],
    ["no user id", () => { store = { hevy: { ...hevy, userId: "", username: "" } } as Session; }],
  ])("store configured but failing (%s): 503 unavailable, model not called, no cookie count used", async (_n, setup) => {
    setup();
    const res = await call(ok);
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ code: "unavailable" });
    expect(llm()).not.toHaveBeenCalled();
    expect(meta.cap).toBeUndefined();
    expect(save).not.toHaveBeenCalled();
  });

  test.each([
    ["the account is over", 21, 1, 429, "cap"],
    ["the app is over", 1, 2001, 429, "busy"],
  ] as const)("a refusal (%s) uses no cookie count", async (_n, user, global, status, code) => {
    meta.cap = { day: today(), count: 5 };
    answer(user, global);
    const res = await call(ok);
    expect([res.status, (await res.json()).code]).toEqual([status, code]);
    expect(meta.cap).toEqual({ day: today(), count: 5 });
    expect(save).not.toHaveBeenCalled();
  });

  test("an allowed call uses exactly one cookie count, saved before the model runs", async () => {
    meta.cap = { day: today(), count: 5 };
    answer(1, 1);
    let countAtModel: unknown;
    llm().mockImplementation(async () => {
      countAtModel = { ...meta.cap, saved: save.mock.calls.length };
      return llm === routes[0].llm ? result : ["a"];
    });
    expect((await call(ok)).status).toBe(200);
    expect(meta.cap).toEqual({ day: today(), count: 6 });
    expect(save).toHaveBeenCalledTimes(1);
    expect(countAtModel).toEqual({ day: today(), count: 6, saved: 1 });
  });

  test("the account count is taken, then the app count fails: 503 unavailable, cookie count not used", async () => {
    meta.cap = { day: today(), count: 3 };
    fetchMock.mockReset();
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify([{ result: 1 }, { result: 1 }]), { status: 200 }));
    fetchMock.mockResolvedValueOnce(new Response("down", { status: 500 }));
    const res = await call(ok);
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ code: "unavailable" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(meta.cap).toEqual({ day: today(), count: 3 });
    expect(save).not.toHaveBeenCalled();
    expect(llm()).not.toHaveBeenCalled();
  });

  test("store not configured: behaves as before", async () => {
    delete process.env.KV_REST_API_URL;
    delete process.env.KV_REST_API_TOKEN; // with only one of the pair set, the store is half-configured (a store-error)
    const res = await call(ok);
    expect(res.status).toBe(200);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(llm()).toHaveBeenCalled();
  });

  test("30 calls from one account: the model runs 20 times, the rest are cap with no store request", async () => {
    const counts = new Map<string, number>();
    fetchMock.mockImplementation(async (_u: string, init: { body: string }) =>
      new Response(JSON.stringify((JSON.parse(init.body) as string[][]).map((c) => ({ result: c[0] === "INCR" ? counts.set(c[1], (counts.get(c[1]) ?? 0) + 1).get(c[1]) : 1 }))), { status: 200 }),
    );
    for (let i = 0; i < 30; i++) {
      meta = {}; // a cleared cookie every time
      await call(ok);
    }
    expect(llm()).toHaveBeenCalledTimes(20);
    expect(counts.get(`cap:g:${new Date().toISOString().slice(0, 10)}`)).toBe(20);
  });

  test("a browser already at 20 is refused without a store call", async () => {
    meta.cap = { day: today(), count: 20 };
    const res = await call(ok);
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ code: "cap" });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(meta.cap).toEqual({ day: today(), count: 20 });
  });

  test("a bad body or too-long text makes no store request", async () => {
    expect((await call({ ...ok, extra: 1 })).status).toBe(400);
    expect((await call({})).status).toBe(400);
    expect((await call(tooLong)).status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();
  });

  test("signed out and bad body make no store request", async () => {
    store = {} as Session;
    expect((await call(ok)).status).toBe(401);
    store = { hevy } as Session;
    expect((await call("not json")).status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("clip checks that must not spend the cap", () => {
  test.each(["https://www.instagram.com/reel/abc/", "https://evil.example/x"])("%s makes no store request", async (url) => {
    answer(1, 1);
    const res = await clip(req("/api/clip", { url }));
    expect(res.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
