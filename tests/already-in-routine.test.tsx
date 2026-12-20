// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import AddFlow from "@/app/add/AddFlow";
import templates from "./fixtures/templates.json";

const LABEL = "Already in this routine";
const URL_PARAM = "https://www.tiktok.com/@coach/video/1?x=1&y=2";
const source = { url: "https://www.tiktok.com/@coach/video/1", handle: "coach", caption: "", overlays: [] };
const ex = (name: string) => ({ name, cues: [], sets: null, reps: null, repRange: null });
const single = { source, result: { kind: "single", title: null, exercises: [ex("Barbell bench press")] } };
const workout = { source, result: { kind: "workout", title: "Push day", exercises: [ex("Barbell bench press"), ex("Barbell bench press")] } };
const routineList = [
  { id: "R1", title: "Upper A", exerciseCount: 1, exercises: [{ exercise_template_id: "A1B2C305" }] },
  { id: "R2", title: "Legs", exerciseCount: 1, exercises: [{ exercise_template_id: "Y" }] },
  { id: "R3", title: "Dumbbells", exerciseCount: 1, exercises: [{ exercise_template_id: "A1B2C306" }] },
];

let clipBody: unknown;
let routinesRes: () => { status: number; body: unknown };
const fetchMock = vi.fn(async (input: RequestInfo | URL, ...rest: [RequestInit?]) => {
  void rest;
  const path = String(input);
  if (path === "/api/templates") return new Response(JSON.stringify({ templates }));
  if (path === "/api/clip") return new Response(JSON.stringify(clipBody));
  if (path === "/api/routines") {
    const r = routinesRes();
    return new Response(JSON.stringify(r.body), { status: r.status });
  }
  if (path === "/api/save") return new Response(JSON.stringify({ routineId: "R1", title: "x" }));
  throw new Error(`unexpected fetch ${path}`);
});

beforeEach(() => {
  fetchMock.mockClear();
  vi.stubGlobal("fetch", fetchMock);
  clipBody = single;
  routinesRes = () => ({ status: 200, body: { routines: routineList } });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const labels = () => screen.queryAllByText(LABEL);
const routine = (id: string) => userEvent.selectOptions(screen.getByLabelText("Routine"), id);
const addBtn = () => screen.getByRole("button", { name: /add to routine/i }) as HTMLButtonElement;
const saveBodyOf = () => String((fetchMock.mock.calls.find((c) => String(c[0]) === "/api/save") as unknown as [string, RequestInit])[1].body);

test("single clip: label shows for a routine that has the exercise, moves with the routine and goes on New routine", async () => {
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByRole("heading", { name: "Bench Press (Barbell)" });
  expect(labels()).toHaveLength(0); // no routine chosen yet
  await routine("R1");
  expect(labels()).toHaveLength(1);
  expect(labels()[0].closest("[aria-live], [role='status'], [role='alert']")).toBeNull();
  await routine("R2");
  expect(labels()).toHaveLength(0);
  await routine("R1");
  expect(labels()).toHaveLength(1);
  await userEvent.click(screen.getByRole("radio", { name: /new routine/i }));
  expect(labels()).toHaveLength(0);
  await userEvent.click(screen.getByRole("radio", { name: /add to a routine/i }));
  await routine("R1");
  expect(labels()).toHaveLength(1);
});

test("changing the card's exercise through the picker gains and loses the label", async () => {
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByRole("heading", { name: "Bench Press (Barbell)" });
  await routine("R1");
  expect(labels()).toHaveLength(1);
  await userEvent.click(screen.getByRole("button", { name: /^Change exercise/ }));
  await userEvent.click(screen.getAllByRole("button", { pressed: false }).find((b) => /Bench Press \(Dumbbell\)/.test(b.textContent ?? ""))!);
  expect(labels()).toHaveLength(0);
  await routine("R3");
  expect(labels()).toHaveLength(1);
});

test("the routines list failing shows no label and no error", async () => {
  routinesRes = () => ({ status: 502, body: { code: "unknown" } });
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByRole("heading", { name: "Bench Press (Barbell)" });
  expect(labels()).toHaveLength(0);
  expect(screen.queryByRole("alert")).toBeNull();
});

test("workout rows: the label sits in the closed row, and two cards with the same exercise are not labelled by each other", async () => {
  clipBody = workout;
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByRole("list", { name: "2 exercises" });
  await userEvent.click(screen.getByRole("radio", { name: /add to a routine/i }));
  await routine("R2");
  expect(labels()).toHaveLength(0);
  await routine("R1");
  expect(labels()).toHaveLength(2); // both rows, because R1 has the exercise
  const row = screen.getAllByRole("listitem")[0];
  expect(row.querySelector(".row-meta")!.textContent).toContain(LABEL);
  await routine("R3");
  expect(labels()).toHaveLength(0);
});

test("the label never changes the save request and never disables Add", async () => {
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByRole("heading", { name: "Bench Press (Barbell)" });
  await routine("R1");
  expect(labels()).toHaveLength(1);
  expect(addBtn().disabled).toBe(false);
  await userEvent.click(addBtn());
  await screen.findByText(/Added to/);
  const withLabel = JSON.parse(saveBodyOf());
  cleanup();
  fetchMock.mockClear();
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByRole("heading", { name: "Bench Press (Barbell)" });
  await routine("R2"); // no label here
  expect(labels()).toHaveLength(0);
  await userEvent.click(addBtn());
  await screen.findByText(/Added to/);
  const without = JSON.parse(saveBodyOf());
  expect({ ...withLabel, routineId: "R2" }).toEqual(without);
});
