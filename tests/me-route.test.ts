import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { Meta, Session } from "@/lib/session";

let store: Session;
const save = vi.fn(async () => {}); // the main cookie
let meta: Meta; // the count cookie, which also records the day of the last slide
const metaSave = vi.fn(async () => {});
vi.mock("@/lib/session", async (orig) => ({
  ...(await orig<typeof import("@/lib/session")>()),
  getSession: async () => Object.assign(store, { save }),
  getMeta: async () => Object.assign(meta, { save: metaSave }),
}));

import { GET } from "@/app/api/me/route";

const MIN = 60_000;
const today = () => new Date().toISOString().slice(0, 10);
const connect = (msLeft: number, seen?: string) => {
  store = { hevy: { accessToken: "AT-old", refreshToken: "RT-old", expiresAt: Date.now() + msLeft, userId: "u1", username: "lifter" } } as Session;
  meta = seen ? { seen } : {};
};
const tokenFetch = (res: () => Response | Promise<Response>) => vi.spyOn(globalThis, "fetch").mockImplementation(async () => res());
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const tokenOk = { access_token: "AT-new", refresh_token: "RT-new", expires_in: 3600, user_id: "u1", username: "lifter" };
const body = async () => (await GET()).json();

beforeEach(() => {
  process.env.HEVY_CLIENT_ID = "cid";
  process.env.HEVY_CLIENT_SECRET = "csecret";
  process.env.APP_URL = "http://localhost:3000";
  save.mockClear();
  metaSave.mockClear();
  meta = {};
});
afterEach(() => vi.restoreAllMocks());

test("not connected: connected:false, nothing saved, Hevy not called", async () => {
  store = {} as Session;
  const f = tokenFetch(() => json({}));
  expect(await body()).toEqual({ connected: false });
  expect(save).not.toHaveBeenCalled();
  expect(f).not.toHaveBeenCalled();
});

test("inside the 10-minute window: refreshes once and saves the new pair before answering", async () => {
  connect(5 * MIN, today());
  const f = tokenFetch(() => json(tokenOk));
  expect(await body()).toEqual({ connected: true, username: "lifter" });
  expect(f).toHaveBeenCalledTimes(1);
  expect(String(f.mock.calls[0][0])).toBe("https://hevy.com/api/token");
  expect(save).toHaveBeenCalledTimes(1);
  expect(store.hevy).toMatchObject({ accessToken: "AT-new", refreshToken: "RT-new" });
});

test("an expired token is refreshed at the gate too", async () => {
  connect(-30 * MIN, today());
  tokenFetch(() => json(tokenOk));
  expect(await body()).toEqual({ connected: true, username: "lifter" });
  expect(store.hevy?.refreshToken).toBe("RT-new");
});

test("outside the window: no refresh", async () => {
  connect(30 * MIN, today());
  const f = tokenFetch(() => json(tokenOk));
  expect(await body()).toEqual({ connected: true, username: "lifter" });
  expect(f).not.toHaveBeenCalled();
  expect(save).not.toHaveBeenCalled(); // already seen today
  expect(store.hevy?.refreshToken).toBe("RT-old");
});

test.each([400, 401])("a refused refresh (%i) answers connected:false and leaves the session as it was", async (status) => {
  connect(-MIN, today());
  const before = structuredClone(store.hevy);
  tokenFetch(() => json({ error: "invalid_grant" }, status));
  expect(await body()).toMatchObject({ connected: false });
  expect(store.hevy).toEqual(before);
  expect(save).not.toHaveBeenCalled();
});

test("a Hevy outage on refresh (5xx or no network) does not sign anyone out", async () => {
  connect(-MIN, today());
  const before = structuredClone(store.hevy);
  tokenFetch(() => json({}, 503));
  expect(await body()).toEqual({ connected: true, username: "lifter" });
  vi.restoreAllMocks();
  vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("fetch failed"));
  expect(await body()).toEqual({ connected: true, username: "lifter" });
  expect(store.hevy).toEqual(before);
  expect(save).not.toHaveBeenCalled();
});

test("sliding expiry: the gate re-saves once per UTC day, not on every call", async () => {
  connect(30 * MIN, "2026-01-01");
  tokenFetch(() => json(tokenOk));
  await body();
  expect(save).toHaveBeenCalledTimes(1);
  expect(meta.seen).toBe(today());
  await body();
  await body();
  expect(save).toHaveBeenCalledTimes(1);
  expect(metaSave).toHaveBeenCalledTimes(1);
  expect(store).not.toHaveProperty("seen"); // the day is kept out of the main cookie
});

test("a refresh at the gate is the day's one main-cookie save; the day goes to the count cookie", async () => {
  connect(MIN, "2026-01-01");
  tokenFetch(() => json(tokenOk));
  await body();
  expect(save).toHaveBeenCalledTimes(1);
  expect(meta.seen).toBe(today());
});

test("/api/me answers with Cache-Control: no-store", async () => {
  store = {} as Session;
  expect((await GET()).headers.get("cache-control")).toBe("no-store");
  connect(30 * MIN, today());
  expect((await GET()).headers.get("cache-control")).toBe("no-store");
});

test("the daily slide never re-seals a token inside the refresh window (an outage at the gate saves nothing)", async () => {
  connect(30_000, "2026-01-01");
  tokenFetch(() => json({}, 503));
  expect(await body()).toEqual({ connected: true, username: "lifter" });
  expect(save).not.toHaveBeenCalled();
});

test("the daily slide waits until the token is more than the gate window plus two minutes from expiry", async () => {
  connect(13 * MIN, "2026-01-01");
  const f = tokenFetch(() => json(tokenOk));
  await body();
  expect(f).not.toHaveBeenCalled(); // outside the 10-minute gate window, so no refresh
  expect(save).toHaveBeenCalledTimes(1);
  expect(meta.seen).toBe(today());

  save.mockClear();
  metaSave.mockClear();
  connect(11 * MIN, "2026-01-01");
  await body();
  expect(f).not.toHaveBeenCalled();
  expect(save).not.toHaveBeenCalled();
  expect(metaSave).not.toHaveBeenCalled(); // not marked seen, so tomorrow's first visit tries again
  expect(meta.seen).toBe("2026-01-01");
});
