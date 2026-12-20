import { afterEach, expect, test } from "vitest";
import { sessionOptions } from "@/lib/session";

const original = process.env.SESSION_SECRET;
afterEach(() => {
  if (original === undefined) delete process.env.SESSION_SECRET;
  else process.env.SESSION_SECRET = original;
});

test("the session cookie is httpOnly, secure and SameSite=Lax (the cross-site defence)", () => {
  process.env.SESSION_SECRET = "x".repeat(32);
  expect(sessionOptions().cookieOptions).toMatchObject({ httpOnly: true, secure: true, sameSite: "lax" });
});

test.each([undefined, "", "x".repeat(31)])("a missing or too-short secret (%j) is refused", (secret) => {
  if (secret === undefined) delete process.env.SESSION_SECRET;
  else process.env.SESSION_SECRET = secret;
  expect(() => sessionOptions()).toThrow(/at least 32 characters/);
});

test("the session lasts a year (ttl and cookie maxAge), so people stay connected", () => {
  process.env.SESSION_SECRET = "x".repeat(32);
  const year = 60 * 60 * 24 * 365;
  expect(sessionOptions().ttl).toBe(year);
  expect(sessionOptions().cookieOptions?.maxAge).toBe(year);
});
