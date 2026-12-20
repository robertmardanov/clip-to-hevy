// @vitest-environment jsdom
import { afterEach, expect, test } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import SiteHeader from "@/app/SiteHeader";

afterEach(cleanup);

test("the header is a banner with a home link and the Works with Hevy label", () => {
  render(<SiteHeader />);
  const banner = screen.getByRole("banner");
  const home = within(banner).getByRole("link", { name: "Clip to Hevy" });
  expect(home.getAttribute("href")).toBe("/");
  expect(within(banner).getByText("Works with Hevy")).toBeTruthy();
  expect(within(banner).queryByRole("link", { name: /works with hevy/i })).toBeNull();
});

test("the mark is hidden from the accessibility tree", () => {
  const { container } = render(<SiteHeader />);
  const svg = container.querySelector("svg");
  expect(svg).not.toBeNull();
  expect(svg!.getAttribute("aria-hidden")).toBe("true");
  expect(screen.queryByRole("img")).toBeNull();
});
