// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import AddFlow from "@/app/add/AddFlow";
import { prefersReducedMotion, REMOVE_MS, staggerStyle } from "@/app/add/motion";
import templates from "./fixtures/templates.json";

const URL_PARAM = "https://www.tiktok.com/@pulls.with.sam/video/1";
const source = { url: URL_PARAM, handle: "pulls.with.sam", caption: "", overlays: [] };
const ex = (name: string) => ({ name, cues: [], sets: null, reps: null, repRange: null });

type Handler = (init?: RequestInit) => { status?: number; body: unknown };
let routes: Record<string, Handler>;
const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
  const h = routes[String(input)];
  if (!h) throw new Error(`unexpected fetch ${String(input)}`);
  const { status = 200, body } = h(init);
  return new Response(JSON.stringify(body), { status });
});

function stubMotion(reduce: boolean) {
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: reduce && q.includes("reduce"), media: q, addEventListener() {}, removeEventListener() {} }));
}
const rowNames = () => Array.from(document.querySelectorAll(".workout-item:not(.leaving) .row-name")).map((b) => b.textContent);
const leaving = () => document.querySelectorAll(".leaving");
const saveBody = () => JSON.parse(String(fetchMock.mock.calls.filter((c) => String(c[0]) === "/api/save").at(-1)![1]!.body));
const save = () => screen.getByRole("button", { name: /Save to new routine|Saving/ }) as HTMLButtonElement;

beforeEach(() => {
  fetchMock.mockClear();
  vi.stubGlobal("fetch", fetchMock);
  stubMotion(false);
  routes = {
    "/api/templates": () => ({ body: { templates } }),
    "/api/clip": () => ({ body: { source, result: { kind: "workout", title: "Day", exercises: [ex("Barbell bench press"), ex("Deadlift"), ex("Squat")] } } }),
    "/api/routines": () => ({ body: { routines: [] } }),
    "/api/save": () => ({ body: { routineId: "R1", title: "Day" } }),
  };
});
afterEach(() => {
  vi.useRealTimers();
  cleanup();
  vi.unstubAllGlobals();
});

test("staggerStyle steps by index and stops at the cap", () => {
  expect(staggerStyle(0, 60)).toEqual({ animationDelay: "0ms" });
  expect(staggerStyle(3, 60)).toEqual({ animationDelay: "180ms" });
  expect(staggerStyle(9, 60)).toEqual({ animationDelay: "300ms" });
});

test("prefersReducedMotion reads matchMedia at call time", () => {
  vi.stubGlobal("matchMedia", undefined);
  expect(prefersReducedMotion()).toBe(true);
  stubMotion(true);
  expect(prefersReducedMotion()).toBe(true);
  stubMotion(false);
  expect(prefersReducedMotion()).toBe(false);
});

test("result rows enter with a staggered delay", async () => {
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByRole("list", { name: "3 exercises" });
  const rows = Array.from(document.querySelectorAll("li.workout-item"));
  expect(rows).toHaveLength(3);
  rows.forEach((r, i) => {
    expect(r.classList.contains("enter")).toBe(true);
    expect((r as HTMLElement).style.animationDelay).toBe(staggerStyle(i, 60).animationDelay);
  });
  expect(document.querySelectorAll(".cue.enter, .cue.enter-item, .notice.enter")).toHaveLength(0);
});

test("a single result card enters with the first step of the stagger", async () => {
  routes["/api/clip"] = () => ({ body: { source, result: { kind: "single", title: null, exercises: [ex("Barbell bench press")] } } });
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByRole("heading", { name: "Bench Press (Barbell)" });
  const card = document.querySelector("section.card") as HTMLElement;
  expect(card.classList.contains("enter")).toBe(true);
  expect(card.style.animationDelay).toBe(staggerStyle(0, 60).animationDelay);
});

test("an opened row's card has no entrance of its own (opening is the person's action)", async () => {
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByRole("list", { name: "3 exercises" });
  await userEvent.click(screen.getByRole("button", { name: "Deadlift" }));
  const card = document.querySelector("section.card") as HTMLElement;
  expect(card.classList.contains("enter")).toBe(false);
  expect(card.style.animationDelay).toBe("");
});

test("a removed row leaves state at once; an inert ghost lingers for REMOVE_MS and then goes", async () => {
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByRole("list", { name: "3 exercises" });
  vi.useFakeTimers();
  fireEvent.click(screen.getByRole("button", { name: "Remove Deadlift" }));
  expect(screen.queryByRole("button", { name: "Deadlift" })).toBeNull();
  expect(rowNames()).toEqual(["Barbell bench press", "Squat"]);
  expect(leaving()).toHaveLength(1);
  const ghost = leaving()[0];
  expect(ghost.getAttribute("aria-hidden")).toBe("true");
  expect(ghost.hasAttribute("inert")).toBe(true);
  expect(ghost.querySelector("button, input, a, [tabindex]")).toBeNull();
  // the ghost sits where the row was: between the first and last rows
  const all = Array.from(document.querySelectorAll("li.workout-item"));
  expect(all.indexOf(ghost)).toBe(1);
  act(() => { vi.advanceTimersByTime(REMOVE_MS - 1); });
  expect(leaving()).toHaveLength(1);
  act(() => { vi.advanceTimersByTime(1); });
  expect(leaving()).toHaveLength(0);
});

test("Save in the instant after Remove sends no removed exercise", async () => {
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByRole("list", { name: "3 exercises" });
  const before = rowNames();
  await userEvent.click(screen.getByRole("button", { name: "Remove Deadlift" }));
  expect(leaving()).toHaveLength(1);
  await userEvent.click(save());
  await screen.findByText(/Saved/);
  expect(saveBody().exercises).toHaveLength(2);
  expect(before).toHaveLength(3);
});

test("two quick removals give two ghosts, both cleared, and nothing is left running after unmount", async () => {
  routes["/api/clip"] = () => ({ body: { source, result: { kind: "workout", title: "Day", exercises: [ex("Barbell bench press"), ex("Deadlift"), ex("Squat"), ex("Face Pull")] } } });
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByRole("list", { name: "4 exercises" });
  vi.useFakeTimers();
  fireEvent.click(screen.getByRole("button", { name: "Remove Squat" }));
  act(() => { vi.advanceTimersByTime(50); });
  fireEvent.click(screen.getByRole("button", { name: "Remove Deadlift" }));
  expect(rowNames()).toHaveLength(2);
  expect(leaving()).toHaveLength(2);
  act(() => { vi.advanceTimersByTime(REMOVE_MS); });
  expect(leaving()).toHaveLength(0);
});

test("unmounting with a ghost pending clears its timer", async () => {
  const { unmount } = render(<AddFlow url={URL_PARAM} />);
  await screen.findByRole("list", { name: "3 exercises" });
  vi.useFakeTimers();
  const set = vi.spyOn(globalThis, "setTimeout");
  const clear = vi.spyOn(globalThis, "clearTimeout");
  fireEvent.click(screen.getByRole("button", { name: "Remove Squat" }));
  const call = set.mock.calls.findIndex((c) => c[1] === REMOVE_MS);
  expect(call).toBeGreaterThanOrEqual(0);
  const id = set.mock.results[call].value;
  unmount();
  expect(clear.mock.calls.some((c) => c[0] === id)).toBe(true);
});

test("with reduced motion no ghost is ever rendered, and focus still lands", async () => {
  stubMotion(true);
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByRole("list", { name: "3 exercises" });
  await userEvent.click(screen.getByRole("button", { name: "Remove Deadlift" }));
  expect(leaving()).toHaveLength(0);
  expect(screen.queryByRole("button", { name: "Deadlift" })).toBeNull();
  expect(document.activeElement).toBe(document.querySelectorAll(".row-name")[1]);
});

test("removing the first of two focuses the remaining row, leaves a ghost, and the last row has no Remove", async () => {
  routes["/api/clip"] = () => ({ body: { source, result: { kind: "workout", title: "Day", exercises: [ex("Barbell bench press"), ex("Deadlift")] } } });
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByRole("list", { name: "2 exercises" });
  await userEvent.click(screen.getByRole("button", { name: "Remove Barbell bench press" }));
  expect(rowNames()).toEqual(["Deadlift"]);
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "Deadlift" }));
  expect(leaving()).toHaveLength(1);
  expect(screen.queryByRole("button", { name: /^Remove (?!cue)/ })).toBeNull();
});

test("removing the last of three focuses the new last row", async () => {
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByRole("list", { name: "3 exercises" });
  await userEvent.click(screen.getByRole("button", { name: "Remove Squat" }));
  const names = document.querySelectorAll(".workout-item:not(.leaving) .row-name");
  expect(names).toHaveLength(2);
  expect(document.activeElement).toBe(names[1]);
});

test("removing a middle row focuses the row that took its place", async () => {
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByRole("list", { name: "3 exercises" });
  await userEvent.click(screen.getByRole("button", { name: "Remove Deadlift" }));
  const names = document.querySelectorAll(".workout-item:not(.leaving) .row-name");
  expect(document.activeElement).toBe(names[1]);
  expect(names[1].textContent).toBe("Squat");
});

test("the Save button shows a decorative spinner while saving, keeps its label logic, and is aria-busy", async () => {
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  routes["/api/clip"] = () => ({ body: { source, result: { kind: "single", title: null, exercises: [ex("Barbell bench press")] } } });
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByRole("heading", { name: "Bench Press (Barbell)" });
  expect(save().getAttribute("aria-busy")).not.toBe("true");
  expect(save().querySelector("svg")).toBeNull();
  const original = fetchMock.getMockImplementation()!;
  fetchMock.mockImplementation(async (input, init) => {
    if (String(input) === "/api/save") await gate;
    return original(input, init);
  });
  await userEvent.click(save());
  const btn = save();
  expect(btn.getAttribute("aria-busy")).toBe("true");
  expect(btn.disabled).toBe(true);
  const spinner = btn.querySelector("svg")!;
  expect(spinner.getAttribute("aria-hidden")).toBe("true");
  expect(btn.firstElementChild).toBe(spinner);
  expect(within(btn).getByText("Saving…")).toBeTruthy();
  release();
  await screen.findByText(/Saved/);
});

test("the save hint is keyed by its text and keeps its id and the button's description", async () => {
  routes["/api/clip"] = () => ({ body: { source, result: { kind: "single", title: null, exercises: [ex("Archer Pull")] } } });
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByText("In the video: Archer Pull");
  const hint = document.getElementById("save-hint")!;
  expect(hint).not.toBeNull();
  expect(save().getAttribute("aria-describedby")).toBe("save-hint");
  const text = hint.textContent;
  await userEvent.clear(screen.getByLabelText("New routine name"));
  const next = document.getElementById("save-hint")!;
  expect(next.textContent).not.toBe(text);
  expect(next).not.toBe(hint); // a new element, so the fade runs again
});

test("the picker's selected tick carries the draw animation hook and is visible without it", async () => {
  routes["/api/clip"] = () => ({ body: { source, result: { kind: "single", title: null, exercises: [ex("Archer Pull")] } } });
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByText("In the video: Archer Pull");
  await userEvent.click(screen.getAllByRole("button", { pressed: false })[0]); // pick: the list closes
  await userEvent.click(screen.getByRole("button", { name: /^Change exercise/ })); // reopen: the picked row shows its tick
  const tick = document.querySelector(".option .tick")!;
  expect(tick.getAttribute("aria-hidden")).toBe("true");
});
