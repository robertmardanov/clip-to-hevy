// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

import { readFileSync } from "node:fs";
import { SHORTCUT_ICLOUD_URL } from "@/lib/shortcut";

vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams("") }));
import Home from "@/app/page";
import ShareMenuButton from "@/app/ShareMenuButton";

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148";
const IPAD = "Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148";
const ANDROID = "Mozilla/5.0 (Linux; Android 16; Pixel 9) AppleWebKit/537.36 Chrome/130 Mobile Safari/537.36";
const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15";

beforeEach(() => {
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  HTMLMediaElement.prototype.play = vi.fn(async () => {});
  HTMLMediaElement.prototype.pause = vi.fn();
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ connected: false }), { status: 200 })));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const before = (a: Node, b: Node) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

test("the home page leads with sharing: h1, sub line, video, button, then the paste section", () => {
  render(<Home />);
  const h1 = screen.getByRole("heading", { level: 1, name: "Share a TikTok workout straight to Hevy" });
  expect(screen.getByText("See an exercise you want to try? Share it from TikTok and it lands in a Hevy routine, with the coach’s technique tips attached.")).toBeTruthy();
  const video = document.querySelector("video")!;
  const button = screen.getByRole("link", { name: "Add to share menu" });
  const paste = screen.getByRole("heading", { level: 2, name: "Or paste a link" });
  const field = screen.getByLabelText("TikTok link");
  expect(before(h1, video)).toBe(true);
  expect(before(video, button)).toBe(true);
  expect(before(button, paste)).toBe(true);
  expect(before(paste, field)).toBe(true);
  expect(screen.getByRole("link", { name: "Try an example" })).toBeTruthy();
  expect(screen.getByRole("link", { name: "Paste text instead" })).toBeTruthy();
});

test("the promo is a silent looping video with a toggle and a credit caption", () => {
  render(<Home />);
  const video = document.querySelector("video")!;
  expect(video.hasAttribute("controls")).toBe(false);
  expect(video.muted).toBe(true);
  expect(video.getAttribute("width")).toBe("1080");
  expect(video.getAttribute("height")).toBe("1920");
  expect(video.querySelector("source:not([media])")!.getAttribute("src")).toBe("/promo.mp4");
  expect(screen.getByRole("button", { name: /(Pause|Play) video/ })).toBeTruthy();
  expect(screen.getByText("Video shown: @madscientistofmuscle on TikTok.").closest("figure")!.contains(video)).toBe(true);
});

test("the steps sit in the share action, right after the hint and before the paste section", () => {
  render(<Home />);
  const hint = screen.getByRole("link", { name: "How it works" });
  const first = screen.getByText("In TikTok, tap Share, then “Share To Hevy”.");
  expect(first.closest(".share-action")).not.toBeNull();
  expect(before(hint, first)).toBe(true);
  expect(before(first, screen.getByRole("heading", { name: "Or paste a link" }))).toBe(true);
});

test("the share button is a primary link with the explanation and a How it works link", () => {
  render(<Home />);
  const a = screen.getByRole("link", { name: "Add to share menu" });
  expect(a.classList.contains("btn") && a.classList.contains("primary")).toBe(true);
  expect(a.getAttribute("href")).toBe("/shortcut");
  expect(screen.getByText(/Adds “Share To Hevy” to TikTok’s share menu\. One-time setup\. iPhone and Android\./)).toBeTruthy();
  expect(screen.getByRole("link", { name: "How it works" }).getAttribute("href")).toBe("/shortcut");
});

test("the three steps are a real ordered list, and the old share-menu row is gone", () => {
  render(<Home />);
  const items = screen.getAllByRole("listitem").map((li) => li.textContent);
  expect(items).toEqual(["In TikTok, tap Share, then “Share To Hevy”.", "Connect Hevy the first time.", "Check the exercises and save."]);
  expect(screen.queryByRole("link", { name: "Add it to your iPhone share menu" })).toBeNull();
  expect(screen.queryByRole("img")).toBeNull();
});

test.each([["iPhone", IPHONE], ["iPad", IPAD]])("on an %s the button opens the iCloud shortcut", (_n, ua) => {
  vi.spyOn(window.navigator, "userAgent", "get").mockReturnValue(ua);
  render(<ShareMenuButton />);
  expect(screen.getByRole("link", { name: "Add to share menu" }).getAttribute("href")).toBe(SHORTCUT_ICLOUD_URL);
});

test("on Android the button goes to the Android steps", () => {
  vi.spyOn(window.navigator, "userAgent", "get").mockReturnValue(ANDROID);
  render(<ShareMenuButton />);
  expect(screen.getByRole("link", { name: "Add to share menu" }).getAttribute("href")).toBe("/shortcut#android");
});

test("on a computer the button keeps /shortcut", () => {
  vi.spyOn(window.navigator, "userAgent", "get").mockReturnValue(MAC);
  render(<ShareMenuButton />);
  expect(screen.getByRole("link", { name: "Add to share menu" }).getAttribute("href")).toBe("/shortcut");
});

test("the media files are committed to public/", () => {
  expect(readFileSync("public/promo.mp4").length).toBeGreaterThan(1_000_000);
  expect(readFileSync("public/promo-poster.jpg").length).toBeGreaterThan(1000);
  expect(readFileSync("public/promo-poster-light.jpg").length).toBeGreaterThan(1000);
  expect(readFileSync("public/promo-light.mp4").length).toBeGreaterThan(100000);
});
