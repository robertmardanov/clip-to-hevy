import { expect, test } from "vitest";
import { SHORTCUT_ICLOUD_URL, SHORTCUT_NAME, shortcutInstallUrl } from "@/lib/shortcut";

const good = "https://www.icloud.com/shortcuts/a1b2c3d4-e5f6-7890-abcd-ef1234567890";

test("accepts an iCloud shortcut address, with or without a trailing slash", () => {
  expect(shortcutInstallUrl(good)).toBe(good);
  expect(shortcutInstallUrl(good + "/")).toBe(good + "/");
});

test.each([
  "",
  "http://www.icloud.com/shortcuts/abc",
  "https://icloud.com.evil.example/shortcuts/abc",
  "https://www.icloud.com.evil.example/shortcuts/abc",
  "https://evil.example/icloud.com/shortcuts/x",
  "https://evil.example/https://www.icloud.com/shortcuts/abc",
  "javascript:alert(1)",
  "data:text/html,<script>alert(1)</script>",
  "https://www.icloud.com/shortcuts/abc/extra",
  "https://www.icloud.com/shortcuts/abc?x=1",
  "https://www.icloud.com/shortcuts/abc#frag",
  "https://www.icloud.com/shortcuts/",
  "https://www.icloud.com/shortcuts/" + "a".repeat(65),
  " " + good,
  good + "\n",
])("rejects %j", (value) => {
  expect(shortcutInstallUrl(value)).toBeNull();
});

test("accepts a 64-character id", () => {
  const v = "https://www.icloud.com/shortcuts/" + "a".repeat(64);
  expect(shortcutInstallUrl(v)).toBe(v);
});

test("the shipped iCloud link passes the validator and the shortcut has a name", () => {
  expect(shortcutInstallUrl(SHORTCUT_ICLOUD_URL)).toBe(SHORTCUT_ICLOUD_URL);
  expect(typeof SHORTCUT_NAME).toBe("string");
  expect(SHORTCUT_NAME.length).toBeGreaterThan(0);
});
