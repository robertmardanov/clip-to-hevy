import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { Meta, Session, SignIn } from "@/lib/session";

let store: Session;
const save = vi.fn(async () => {});
const destroy = vi.fn(() => {
  for (const k of Object.keys(store)) delete (store as Record<string, unknown>)[k];
});
let signIn: SignIn; // the sign-in cookie
const signInSave = vi.fn(async () => {});
const signInDestroy = vi.fn(() => {
  for (const k of Object.keys(signIn)) delete (signIn as Record<string, unknown>)[k];
});
let meta: Meta; // the count cookie
const metaSave = vi.fn(async () => {});
vi.mock("@/lib/session", async (orig) => ({
  ...(await orig<typeof import("@/lib/session")>()),
  getSession: async () => Object.assign(store, { save, destroy }),
  getSignIn: async () => Object.assign(signIn, { save: signInSave, destroy: signInDestroy }),
  getMeta: async () => Object.assign(meta, { save: metaSave }),
}));

import { authorizeUrl, exchangeCode, refresh, safeReturnTo, TokenError } from "@/lib/hevy/oauth";
import { GET as start } from "@/app/api/oauth/start/route";
import { GET as callback } from "@/app/api/oauth/callback/route";
import { GET as me } from "@/app/api/me/route";
import { POST as disconnect } from "@/app/api/disconnect/route";

beforeEach(() => {
  process.env.HEVY_CLIENT_ID = "cid-123";
  process.env.HEVY_CLIENT_SECRET = "csecret-xyz";
  process.env.APP_URL = "http://localhost:3000";
  store = {} as Session;
  signIn = {};
  meta = {};
  save.mockClear();
  destroy.mockClear();
  signInSave.mockClear();
  signInDestroy.mockClear();
  metaSave.mockClear();
});
afterEach(() => vi.restoreAllMocks());

const tokenBody = {
  access_token: "AT-secret", token_type: "Bearer", expires_in: 3600,
  refresh_token: "RT-secret", user_id: "u1", username: "lifter", profile_pic: "x",
};
const mockFetch = (body: unknown, status = 200) =>
  vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify(body), { status }));
const cb = (qs: string) => callback(new Request("http://localhost:3000/api/oauth/callback?" + qs));

test("authorizeUrl has client id, encoded redirect uri and state", () => {
  const u = authorizeUrl("st8");
  expect(u).toContain("https://hevy.com/oauth/authorize?");
  expect(u).toContain("client_id=cid-123");
  expect(u).toContain("redirect_uri=" + encodeURIComponent("http://localhost:3000/api/oauth/callback"));
  expect(u).toContain("state=st8");
});

test("safeReturnTo keeps same-site paths", () => {
  const p = "/add?url=https%3A%2F%2Fvm.tiktok.com%2Fx";
  expect(safeReturnTo(p)).toBe(p);
});
test("safeReturnTo rejects off-site values", () => {
  for (const v of ["//evil.io", "https://evil.io", null, "/\\evil.io", "", "/\t/evil.io", "/\n/evil.io", "/\r/evil.io"]) expect(safeReturnTo(v)).toBe("/");
});

test("exchangeCode posts form-encoded and parses", async () => {
  const f = mockFetch(tokenBody);
  const t = await exchangeCode("CODE");
  expect(t).toMatchObject({ access_token: "AT-secret", refresh_token: "RT-secret", expires_in: 3600, username: "lifter" });
  const [url, init] = f.mock.calls[0];
  expect(url).toBe("https://hevy.com/api/token");
  const body = new URLSearchParams(String((init as RequestInit).body));
  expect(body.get("grant_type")).toBe("authorization_code");
  expect(body.get("code")).toBe("CODE");
  expect(body.get("client_secret")).toBe("csecret-xyz");
});
test("refresh accepts a response without username", async () => {
  mockFetch({ access_token: "a", refresh_token: "r", expires_in: 3600, user_id: "u1" });
  const t = await refresh("old");
  expect(t.username).toBeUndefined();
});
test("token errors throw without leaking secrets", async () => {
  mockFetch({ error: "invalid_grant" }, 400);
  await expect(exchangeCode("x")).rejects.toThrow(/400/);
  mockFetch({ nope: 1 });
  await expect(exchangeCode("x")).rejects.toThrow();
});

test("start stores state and safe returnTo, redirects to Hevy", async () => {
  const res = await start(new Request("http://localhost:3000/api/oauth/start?returnTo=" + encodeURIComponent("//evil.io")));
  expect(res.status).toBe(307);
  const loc = new URL(res.headers.get("location")!);
  expect(loc.origin + loc.pathname).toBe("https://hevy.com/oauth/authorize");
  expect(signIn.returnTo).toBe("/");
  expect(signIn.oauthState).toBeTruthy();
  expect(loc.searchParams.get("state")).toBe(signIn.oauthState);
  expect(signInSave).toHaveBeenCalled();
  expect(save).not.toHaveBeenCalled(); // the main cookie (and its token pair) is not re-sealed
});

const location = (res: Response) => {
  const loc = new URL(res.headers.get("location")!);
  return loc.pathname + loc.search;
};
test("callback with mismatched state goes home with error=connect and does not exchange", async () => {
  signIn.oauthState = "right";
  const f = mockFetch(tokenBody);
  const res = await cb("code=C&state=wrong");
  expect(res.status).toBe(307);
  expect(location(res)).toBe("/?error=connect");
  expect(f).not.toHaveBeenCalled();
  expect(store.hevy).toBeUndefined();
});
test("callback with no state in session goes home with error=connect and does not exchange", async () => {
  const f = mockFetch(tokenBody);
  const res = await cb("code=C&state=anything");
  expect(location(res)).toBe("/?error=connect");
  expect(f).not.toHaveBeenCalled();
});
test("callback without a state parameter goes home with error=connect", async () => {
  signIn.oauthState = "s";
  const f = mockFetch(tokenBody);
  expect(location(await cb("code=C"))).toBe("/?error=connect");
  expect(f).not.toHaveBeenCalled();
});
test("callback with the right state but no code goes home with error=connect", async () => {
  signIn.oauthState = "s";
  const f = mockFetch(tokenBody);
  expect(location(await cb("state=s"))).toBe("/?error=connect");
  expect(f).not.toHaveBeenCalled();
});
test("callback error without state redirects to /?denied=1, no exchange, clears session state", async () => {
  signIn.oauthState = "s";
  signIn.returnTo = "/add";
  const f = mockFetch(tokenBody);
  const res = await cb("error=access_denied");
  expect(res.status).toBe(307);
  const loc = new URL(res.headers.get("location")!);
  expect(loc.pathname + loc.search).toBe("/?denied=1");
  expect(f).not.toHaveBeenCalled();
  expect(signIn.oauthState).toBeUndefined();
  expect(signIn.returnTo).toBeUndefined();
  expect(signInDestroy).toHaveBeenCalled();
  expect(save).not.toHaveBeenCalled();
});
test("callback error with mismatched state goes home with error=connect", async () => {
  signIn.oauthState = "s";
  expect(location(await cb("error=access_denied&state=bad"))).toBe("/?error=connect");
});
test("callback access_denied redirects to /?denied=1", async () => {
  signIn.oauthState = "s";
  const res = await cb("error=access_denied&state=s");
  expect(res.status).toBe(307);
  expect(new URL(res.headers.get("location")!).pathname + new URL(res.headers.get("location")!).search).toBe("/?denied=1");
});
test("successful callback stores tokens, clears state, redirects to returnTo", async () => {
  signIn.oauthState = "s";
  signIn.returnTo = "/add?url=abc";
  mockFetch(tokenBody);
  const now = Date.now();
  const res = await cb("code=C&state=s");
  expect(res.status).toBe(307);
  expect(res.headers.get("location")).toBe("http://localhost:3000/add?url=abc");
  expect(store.hevy).toMatchObject({ accessToken: "AT-secret", refreshToken: "RT-secret", userId: "u1", username: "lifter" });
  expect(store.hevy!.expiresAt).toBeGreaterThanOrEqual(now + 3600_000);
  expect(store.hevy!.expiresAt).toBeLessThan(now + 3600_000 + 5000);
  expect(signIn.oauthState).toBeUndefined();
  expect(signIn.returnTo).toBeUndefined();
  expect(save).toHaveBeenCalled();
});

test("/api/me: not connected", async () => {
  expect(await (await me()).json()).toEqual({ connected: false });
});
test("/api/me: connected returns username and no tokens", async () => {
  // A token with an hour left: the gate answers without refreshing (refreshing is covered in me-route.test.ts).
  store.hevy = { accessToken: "AT-secret", refreshToken: "RT-secret", expiresAt: Date.now() + 3600_000, userId: "u1", username: "lifter" };
  const text = await (await me()).text();
  expect(JSON.parse(text)).toEqual({ connected: true, username: "lifter" });
  expect(text).not.toContain("secret");
});

test("disconnect removes the Hevy connection and sign-in state but keeps the daily count", async () => {
  const cap = { day: "2026-12-18", count: 7 };
  store.hevy = { accessToken: "a", refreshToken: "r", expiresAt: 1, userId: "u", username: "n" };
  signIn.oauthState = "s";
  signIn.returnTo = "/add";
  meta.cap = cap;
  expect(await (await disconnect()).json()).toEqual({ ok: true });
  expect(destroy).not.toHaveBeenCalled();
  expect(store.hevy).toBeUndefined();
  expect(signIn.oauthState).toBeUndefined();
  expect(signIn.returnTo).toBeUndefined();
  expect(meta.cap).toEqual(cap); // the count cookie is not touched
  expect(metaSave).not.toHaveBeenCalled();
  expect(save).toHaveBeenCalled();
});

test("token requests carry a 10-second timeout, and a timeout is an outage, not a refused grant", async () => {
  const f = vi.spyOn(globalThis, "fetch").mockRejectedValue(new DOMException("The operation timed out.", "TimeoutError"));
  const timeout = vi.spyOn(AbortSignal, "timeout");
  const e = await refresh("RT").catch((x) => x);
  expect(timeout).toHaveBeenCalledWith(10_000);
  expect((f.mock.calls[0][1] as RequestInit).signal).toBeInstanceOf(AbortSignal);
  expect(e).not.toBeInstanceOf(TokenError);
});

// ---------- final wave: an id or username is never the string "null" or "undefined" ----------

test.each([
  ["a string", "u1", "u1"],
  ["a number", 12345, "12345"],
  ["null", null, undefined],
  ["absent", undefined, undefined],
  ["empty", "", undefined],
])("the token answer's user_id as %s", async (_n, value, want) => {
  const rest: Record<string, unknown> = { ...tokenBody };
  delete rest.user_id;
  mockFetch(value === undefined ? rest : { ...rest, user_id: value });
  expect((await exchangeCode("C")).user_id).toBe(want);
});

test.each([
  ["a string", "lifter", "lifter"],
  ["a number", 7, "7"],
  ["null", null, undefined],
  ["absent", undefined, undefined],
])("the token answer's username as %s", async (_n, value, want) => {
  const rest: Record<string, unknown> = { ...tokenBody };
  delete rest.username;
  mockFetch(value === undefined ? rest : { ...rest, username: value });
  expect((await exchangeCode("C")).username).toBe(want);
});

test("a callback whose token answer has null ids stores empty ids, never the string null", async () => {
  signIn.oauthState = "s";
  mockFetch({ ...tokenBody, user_id: null, username: null });
  await cb("code=C&state=s");
  expect(store.hevy).toMatchObject({ userId: "", username: "" });
});

test("a callback with a numeric user id stores it as a string", async () => {
  signIn.oauthState = "s";
  mockFetch({ ...tokenBody, user_id: 987 });
  await cb("code=C&state=s");
  expect(store.hevy?.userId).toBe("987");
});
