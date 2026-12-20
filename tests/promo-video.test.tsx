// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import PromoVideo from "@/app/PromoVideo";

let reduced = false;
beforeEach(() => {
  reduced = false;
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: reduced && q.includes("reduce"), addEventListener() {}, removeEventListener() {}, media: q }));
  const state = new WeakMap<HTMLMediaElement, boolean>();
  Object.defineProperty(HTMLMediaElement.prototype, "paused", { configurable: true, get() { return state.get(this) ?? false; } });
  HTMLMediaElement.prototype.play = vi.fn(async function (this: HTMLMediaElement) { state.set(this, false); this.dispatchEvent(new Event("play")); });
  HTMLMediaElement.prototype.pause = vi.fn(function (this: HTMLMediaElement) { state.set(this, true); this.dispatchEvent(new Event("pause")); });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

test("a silent looping hero with no native controls, inside a frame", () => {
  const { container } = render(<PromoVideo />);
  const v = container.querySelector("video")!;
  expect(v.muted).toBe(true);
  for (const a of ["loop", "autoplay"]) expect(v.hasAttribute(a)).toBe(true);
  expect(v.hasAttribute("controls")).toBe(false);
  expect(v.getAttribute("preload")).toBe("metadata");
  // Light theme gets the light render; the poster is the frame's CSS background, by theme.
  const sources = Array.from(v.querySelectorAll("source")).map((x) => [x.getAttribute("src"), x.getAttribute("media")]);
  expect(sources).toEqual([["/promo-light.mp4", "(prefers-color-scheme: light)"], ["/promo.mp4", null]]);
  expect(v.hasAttribute("poster")).toBe(false);
  expect(v.getAttribute("aria-label")).toBe("Clip to Hevy in 30 seconds: sharing a TikTok exercise to Hevy");
  expect(v.querySelector("source:not([media])")!.getAttribute("src")).toBe("/promo.mp4");
  expect(v.closest(".promo-frame")).not.toBeNull();
});

test("the toggle pauses and plays, following the video's real state", () => {
  render(<PromoVideo />);
  fireEvent.click(screen.getByRole("button", { name: "Pause video" }));
  expect(screen.getByRole("button", { name: "Play video" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Play video" }));
  expect(screen.getByRole("button", { name: "Pause video" })).toBeTruthy();
});

test("the button follows events that did not come from it", () => {
  const { container } = render(<PromoVideo />);
  act(() => { container.querySelector("video")!.dispatchEvent(new Event("pause")); });
  expect(screen.getByRole("button", { name: "Play video" })).toBeTruthy();
});

test("with reduced motion it does not autoplay and offers Play", () => {
  reduced = true;
  const { container } = render(<PromoVideo />);
  expect(container.querySelector("video")!.hasAttribute("autoplay")).toBe(false);
  expect(screen.getByRole("button", { name: "Play video" })).toBeTruthy();
});

test("it marks the video muted itself and starts it, since iOS only autoplays a video it knows is muted", () => {
  const { container } = render(<PromoVideo />);
  const v = container.querySelector("video")!;
  expect(v.muted).toBe(true);
  expect(v.defaultMuted).toBe(true);
  expect(HTMLMediaElement.prototype.play).toHaveBeenCalled();
});
