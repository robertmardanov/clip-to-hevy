// @vitest-environment jsdom
import { afterEach, expect, test } from "vitest";
import { cleanup, render } from "@testing-library/react";
import SetsTable from "@/app/add/SetsTable";

afterEach(cleanup);

const rows = (c: HTMLElement) => Array.from(c.querySelectorAll(".sets-row"));

test("3 sets with reps 10 gives three rows each ending in 10", () => {
  const { container } = render(<SetsTable sets={3} reps={10} range="" />);
  const r = rows(container);
  expect(r).toHaveLength(3);
  r.forEach((row, i) => {
    expect(row.textContent).toBe(`${i + 1}10`);
    expect(row.className).toContain("enter-item");
  });
});

test("reps null falls back to the range", () => {
  const { container } = render(<SetsTable sets={3} reps={null} range="8–12" />);
  rows(container).forEach((row) => expect(row.textContent?.endsWith("8–12")).toBe(true));
});

test("no reps and no range shows a dash", () => {
  const { container } = render(<SetsTable sets={2} reps={null} range="" />);
  rows(container).forEach((row) => expect(row.textContent?.endsWith("–")).toBe(true));
});

test("sets null or below 1 renders nothing", () => {
  expect(render(<SetsTable sets={null} reps={5} range="" />).container.innerHTML).toBe("");
  cleanup();
  expect(render(<SetsTable sets={0} reps={5} range="" />).container.innerHTML).toBe("");
});

test("12 sets show 10 rows and the more line", () => {
  const { container } = render(<SetsTable sets={12} reps={5} range="" />);
  expect(rows(container)).toHaveLength(10);
  expect(container.textContent).toContain("+ 2 more sets");
});

test("10 sets show 10 rows and no more line", () => {
  const { container } = render(<SetsTable sets={10} reps={5} range="" />);
  expect(rows(container)).toHaveLength(10);
  expect(container.textContent).not.toContain("more sets");
});

test("the table has a Set and Reps head and is hidden from assistive tech", () => {
  const { container } = render(<SetsTable sets={1} reps={5} range="" />);
  const root = container.firstElementChild as HTMLElement;
  expect(root.className).toContain("table-mirror");
  expect(root.getAttribute("aria-hidden")).toBe("true");
  expect(root.textContent).toContain("Set");
  expect(root.textContent).toContain("Reps");
});

test("fractional sets are floored", () => {
  const { container } = render(<SetsTable sets={12.5} reps={5} range="" />);
  expect(rows(container)).toHaveLength(10);
  expect(container.textContent).toContain("+ 2 more sets");
});

test.each([NaN, Infinity])("%s renders nothing", (n) => {
  expect(render(<SetsTable sets={n} reps={5} range="" />).container.innerHTML).toBe("");
});

test("the stagger is capped: row 9 starts with row 5", () => {
  const { container } = render(<SetsTable sets={10} reps={5} range="" />);
  const r = rows(container) as HTMLElement[];
  expect(r[9].style.getPropertyValue("--i")).toBe(r[5].style.getPropertyValue("--i"));
  expect(r[0].style.getPropertyValue("--i")).toBe("0");
});
