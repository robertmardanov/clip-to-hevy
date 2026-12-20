// @vitest-environment jsdom
import { afterEach, expect, test, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

let query = "";
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(query) }));

import Notices from "@/app/Notices";

afterEach(cleanup);

const LINE = "Connecting to Hevy didn’t finish. Try again.";

test("error=connect shows one plain line", () => {
  query = "error=connect";
  const { container } = render(<Notices />);
  expect(screen.getByText(LINE)).toBeTruthy();
  expect(container.querySelectorAll("p")).toHaveLength(1);
});

test.each(["error=other", "error=%3Cb%3Ehi%3C%2Fb%3E", "error=", ""])("%j shows nothing", (q) => {
  query = q;
  const { container } = render(<Notices />);
  expect(container.textContent).toBe("");
});
