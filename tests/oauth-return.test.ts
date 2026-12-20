import { beforeEach, expect, test, vi } from "vitest";
import type { SignIn } from "@/lib/session";

let store: SignIn; // the sign-in cookie
vi.mock("@/lib/session", async (orig) => ({
  ...(await orig<typeof import("@/lib/session")>()),
  getSignIn: async () => Object.assign(store, { save: async () => {} }),
}));
vi.mock("@/lib/hevy/oauth", async (orig) => ({ ...(await orig<typeof import("@/lib/hevy/oauth")>()), authorizeUrl: () => "https://hevy.com/oauth/authorize?x=1" }));

import { GET } from "@/app/api/oauth/start/route";
import { safeReturnTo } from "@/lib/hevy/oauth";

beforeEach(() => {
  store = {};
});

test.each(["//evil.example", "https://evil.example", "/\\evil", "/other", "/addons", "/", "", null])("start refuses %j as a return address", async (v) => {
  const q = v === null ? "" : `?returnTo=${encodeURIComponent(v)}`;
  await GET(new Request(`http://localhost/api/oauth/start${q}`));
  expect(store.returnTo).toBe("/");
});

test.each(["/add", "/add?url=https%3A%2F%2Fvm.tiktok.com%2Fx", "/add?paste=1"])("start keeps %s", async (v) => {
  await GET(new Request(`http://localhost/api/oauth/start?returnTo=${encodeURIComponent(v)}`));
  expect(store.returnTo).toBe(v);
});

test("safeReturnTo only lets /add paths through", () => {
  expect(safeReturnTo("/add/../../x")).toBe("/");
  expect(safeReturnTo("/add#x")).toBe("/add#x");
});

test("a return address over 1,500 characters is stored as /add, so the cookie stays small", async () => {
  const long = "/add?url=" + encodeURIComponent("https://www.tiktok.com/@a/video/1?x=" + "a".repeat(1500));
  expect(long.length).toBeGreaterThan(1500);
  await GET(new Request(`http://localhost/api/oauth/start?returnTo=${encodeURIComponent(long)}`));
  expect(store.returnTo).toBe("/add");
});

test("a return address of exactly 1,500 characters is kept", async () => {
  const v = "/add?url=" + "a".repeat(1500 - "/add?url=".length);
  expect(v).toHaveLength(1500);
  await GET(new Request(`http://localhost/api/oauth/start?returnTo=${encodeURIComponent(v)}`));
  expect(store.returnTo).toBe(v);
});
