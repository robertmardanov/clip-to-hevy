// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

let query = "";
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(query) }));

import Home from "@/app/page";

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ connected: false }), { status: 200 })));
});
afterEach(() => {
  query = "";
  cleanup();
  vi.unstubAllGlobals();
});

test("the page has one level-1 heading and the sub line", () => {
  render(<Home />);
  expect(screen.getByRole("heading", { level: 1, name: "Share a TikTok workout straight to Hevy" })).toBeTruthy();
  expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
});

test("the privacy link is present", () => {
  render(<Home />);
  expect(screen.getByRole("link", { name: "Privacy" }).getAttribute("href")).toBe("/privacy");
});

test("a connect notice comes before the link field", () => {
  query = "error=connect";
  render(<Home />);
  const notice = screen.getByRole("status");
  expect(notice.compareDocumentPosition(screen.getByLabelText("TikTok link")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});
