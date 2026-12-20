import { expect, test } from "vitest";
import nextConfig from "../next.config";

test("the X-Powered-By header is off", () => expect(nextConfig.poweredByHeader).toBe(false));

test("every route gets the security headers", async () => {
  const rules = await nextConfig.headers!();
  const rule = rules.find((r) => r.source === "/(.*)");
  expect(rule).toBeDefined();
  expect(new RegExp(`^${rule!.source}$`).test("/")).toBe(true);
  const h = Object.fromEntries(rule!.headers.map(({ key, value }) => [key, value]));
  expect(h).toEqual({
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "X-Frame-Options": "DENY",
    "Content-Security-Policy": "frame-ancestors 'none'",
    "Strict-Transport-Security": "max-age=63072000; includeSubDomains",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
  });
});
