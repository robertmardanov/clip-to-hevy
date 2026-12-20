import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { ensureSession, withSession } from "@/app/session-client";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
let meAnswers: unknown[];
const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
  if (String(input) !== "/api/me") throw new Error(`unexpected fetch ${String(input)}`);
  return json(meAnswers.length > 1 ? meAnswers.shift() : meAnswers[0]);
});
const meCalls = () => fetchMock.mock.calls.filter((c) => String(c[0]) === "/api/me").length;

beforeEach(() => {
  fetchMock.mockClear();
  vi.stubGlobal("fetch", fetchMock);
  meAnswers = [{ connected: true, username: "lifter" }];
});
afterEach(() => vi.unstubAllGlobals());

test("two concurrent callers share one /api/me request", async () => {
  const [a, b] = await Promise.all([ensureSession(), ensureSession()]);
  expect(a).toEqual({ connected: true, username: "lifter" });
  expect(b).toEqual(a);
  expect(meCalls()).toBe(1);
});

test("once answered, the next caller asks again (no stale cache)", async () => {
  await ensureSession();
  meAnswers = [{ connected: false }];
  expect(await ensureSession()).toEqual({ connected: false });
  expect(meCalls()).toBe(2);
});

test("a refused renewal (retry) is asked once more, after a sibling's cookie has had time to land", async () => {
  meAnswers = [{ connected: false, retry: true }, { connected: true, username: "lifter" }];
  expect(await ensureSession()).toEqual({ connected: true, username: "lifter" });
  expect(meCalls()).toBe(2);
});

test("a failed /api/me rejects, so callers can fall back", async () => {
  fetchMock.mockImplementationOnce(async () => json({}, 500));
  await expect(ensureSession()).rejects.toThrow();
});

test("a read answered 401: the gate is asked again and, still connected, the call is retried once", async () => {
  const call = vi.fn().mockResolvedValueOnce(json({ code: "reconnect" }, 401)).mockResolvedValueOnce(json({ ok: 1 }));
  const res = await withSession(call);
  expect(res.status).toBe(200);
  expect(call).toHaveBeenCalledTimes(2);
  expect(meCalls()).toBe(1);
});

test("a read answered 401 twice is retried only once", async () => {
  const call = vi.fn().mockImplementation(async () => json({ code: "reconnect" }, 401));
  expect((await withSession(call)).status).toBe(401);
  expect(call).toHaveBeenCalledTimes(2);
});

test("a read answered 401 when the gate says not connected: no retry, the 401 comes back", async () => {
  meAnswers = [{ connected: false }];
  const call = vi.fn().mockResolvedValue(json({ code: "reconnect" }, 401));
  expect((await withSession(call)).status).toBe(401);
  expect(call).toHaveBeenCalledTimes(1);
});

test("a write stopped at the token step (stage token) is retried once", async () => {
  const call = vi.fn().mockResolvedValueOnce(json({ code: "reconnect", stage: "token" }, 401)).mockResolvedValueOnce(json({ ok: 1 }));
  expect((await withSession(call, { write: true })).status).toBe(200);
  expect(call).toHaveBeenCalledTimes(2);
});

test("a write that failed after it was sent (no stage) is never retried", async () => {
  const call = vi.fn().mockResolvedValue(json({ code: "reconnect" }, 401));
  const res = await withSession(call, { write: true });
  expect(res.status).toBe(401);
  expect(await res.json()).toEqual({ code: "reconnect" }); // the body is still readable by the caller
  expect(call).toHaveBeenCalledTimes(1);
  expect(meCalls()).toBe(0);
});

test("non-401 answers pass straight through", async () => {
  const call = vi.fn().mockResolvedValue(json({ code: "unknown" }, 502));
  expect((await withSession(call)).status).toBe(502);
  expect(call).toHaveBeenCalledTimes(1);
  expect(meCalls()).toBe(0);
});

test("/api/me is fetched with cache: no-store", async () => {
  await ensureSession();
  expect((fetchMock.mock.calls[0] as unknown[])[1]).toMatchObject({ cache: "no-store" });
});

test("a data call more than 5 minutes after the last gate answer asks the gate first; within 5 minutes it does not", async () => {
  let now = Date.now() - 10 * 60_000; // ends before the real clock, so later tests see a fresh gate
  const clock = vi.spyOn(Date, "now").mockImplementation(() => now);
  try {
    await ensureSession(); // gate answered at `now`
    const order: string[] = [];
    fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
      order.push(String(input));
      return json({ connected: true, username: "lifter" });
    });
    const call = vi.fn(async () => {
      order.push("data");
      return json({ ok: 1 });
    });
    now += 4 * 60_000;
    await withSession(call);
    expect(order).toEqual(["data"]);
    now += 2 * 60_000; // 6 minutes since the gate
    await withSession(call);
    expect(order).toEqual(["data", "/api/me", "data"]);
    await withSession(call); // that gate answer is fresh again
    expect(order).toEqual(["data", "/api/me", "data", "data"]);
  } finally {
    clock.mockRestore();
    fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
      if (String(input) !== "/api/me") throw new Error(`unexpected fetch ${String(input)}`);
      return json(meAnswers.length > 1 ? meAnswers.shift() : meAnswers[0]);
    });
  }
});

test("the re-check after a 401 issues its own /api/me request even while another gate call is in flight", async () => {
  let release!: () => void;
  const held = new Promise<void>((r) => (release = r));
  let n = 0;
  fetchMock.mockImplementationOnce(async () => {
    n++;
    await held; // a gate request that started before the 401 arrived
    return json({ connected: true, username: "lifter" });
  });
  const early = ensureSession();
  const call = vi.fn().mockResolvedValueOnce(json({ code: "reconnect" }, 401)).mockResolvedValueOnce(json({ ok: 1 }));
  const done = withSession(call);
  await vi.waitFor(() => expect(meCalls()).toBe(2)); // its own request, not the held one
  expect(n).toBe(1);
  expect((await done).status).toBe(200);
  release();
  await early;
});
