// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { SHORTCUT_NAME } from "@/lib/shortcut";

const LINK = "https://www.icloud.com/shortcuts/0123456789abcdef";
const ADDRESS = "https://clip-to-hevy.vercel.app/add?url=";

async function renderPage(constant: string) {
  vi.resetModules();
  vi.doMock("@/lib/shortcut", async (orig) => ({ ...(await orig<typeof import("@/lib/shortcut")>()), SHORTCUT_ICLOUD_URL: constant }));
  const { default: Page } = await import("@/app/shortcut/page");
  return render(<Page />);
}

beforeEach(() => vi.stubGlobal("fetch", vi.fn(() => { throw new Error("no network on /shortcut"); })));
afterEach(() => { cleanup(); vi.doUnmock("@/lib/shortcut"); vi.unstubAllGlobals(); });

test("without an iCloud link: no install button, full manual build steps", async () => {
  await renderPage("");
  expect(screen.getByText(`Tap the name at the top, choose Rename, and call it "${SHORTCUT_NAME}".`)).toBeTruthy();
  expect(screen.getByRole("heading", { level: 1, name: "Add Clip to Hevy to your share menu" })).toBeTruthy();
  expect(screen.queryByRole("link", { name: "Add to share menu" })).toBeNull();
  const section = screen.getByRole("heading", { name: "Build it yourself (2 minutes)" }).closest("section")!;
  expect(within(section).getAllByRole("listitem")).toHaveLength(5);
  expect(within(section).getByText(/Add the action "Text"/)).toBeTruthy();
  expect(within(section).getByText(/Shortcut\s+Input" variable right after the =/)).toBeTruthy();
  expect(within(section).getByText("The finished shortcut has three blocks: Receive URLs from Share Sheet, Text, Open.")).toBeTruthy();
  expect(within(section).queryByText(/URL Encode/)).toBeNull();
  const code = section.querySelector("code")!;
  expect(code.textContent).toBe(ADDRESS);
  expect(screen.getByRole("link", { name: /home page/i }).getAttribute("href")).toBe("/");
  expect(fetch).not.toHaveBeenCalled();
});

test("with an iCloud link: button to it plus three steps, and the manual section stays", async () => {
  await renderPage(LINK);
  const a = screen.getByRole("link", { name: "Add to share menu" });
  expect(a.getAttribute("href")).toBe(LINK);
  expect(a.getAttribute("rel")).toBe("noopener");
  expect(a.getAttribute("target")).toBeNull();
  expect(screen.getByText(/choose "Add Shortcut"/)).toBeTruthy();
  expect(screen.getByText(`In TikTok, tap Share, then the three dots (More), and pick "${SHORTCUT_NAME}" from the list.`)).toBeTruthy();
  expect(screen.getByText(/save them to Hevy/)).toBeTruthy();
  expect(screen.getByRole("heading", { name: "Build it yourself (2 minutes)" })).toBeTruthy();
});

test("a malformed constant is treated as not set", async () => {
  await renderPage("http://www.icloud.com/shortcuts/abc");
  expect(screen.queryByRole("link", { name: "Add to share menu" })).toBeNull();
});

test("with the real module, the page links to the shipped iCloud shortcut", async () => {
  vi.resetModules();
  vi.doUnmock("@/lib/shortcut");
  const { default: Page } = await import("@/app/shortcut/page");
  render(<Page />);
  const a = screen.getByRole("link", { name: "Add to share menu" });
  expect(a.getAttribute("href")).toBe("https://www.icloud.com/shortcuts/1a558b641226425fbbd4560bf9854b99");
});

const ANDROID_LINES = ["On Android", "Open clip-to-hevy.vercel.app in Chrome.", "Tap the menu, then “Add to Home screen”, then “Install”.", "In TikTok, tap Share, then More, then Clip to Hevy."];

test("the Android steps are on and render in order", async () => {
  const { ANDROID_STEPS_VISIBLE } = await import("@/lib/shortcut");
  expect(ANDROID_STEPS_VISIBLE).toBe(true);
  const { container } = await renderPage(LINK);
  for (const t of ANDROID_LINES) expect(container.textContent).toContain(t);
  expect(container.textContent).toContain("Works on iPhone, iPad and Android phones with Chrome.");
});

test("with the flag forced on, the three Android steps show", async () => {
  vi.resetModules();
  vi.doMock("@/lib/shortcut", async (orig) => ({ ...(await orig<typeof import("@/lib/shortcut")>()), SHORTCUT_ICLOUD_URL: LINK, ANDROID_STEPS_VISIBLE: true }));
  const { default: Page } = await import("@/app/shortcut/page");
  render(<Page />);
  const section = screen.getByRole("heading", { name: "On Android" }).closest("section")!;
  expect(within(section).getAllByRole("listitem").map((li) => li.textContent)).toEqual(ANDROID_LINES.slice(1));
});

test("the opening paragraph names the share button, and the Android section can be linked to", async () => {
  const { container } = await renderPage(LINK);
  expect(screen.getByText("Adds a “Share To Hevy” button to TikTok’s share menu, so you never have to copy a link. One-time setup.")).toBeTruthy();
  expect(container.querySelector("section#android")).not.toBeNull();
});
