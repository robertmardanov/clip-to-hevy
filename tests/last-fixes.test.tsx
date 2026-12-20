// @vitest-environment jsdom
// The final fix wave: the truncation line survives the client parse, the example's loading line, and the
// "Already in this routine" label's conditions on the card and the row.
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import AddFlow from "@/app/add/AddFlow";
import ExerciseCard from "@/app/add/ExerciseCard";
import type { Card } from "@/app/add/state";
import type { CardLock } from "@/app/add/locks";
import templates from "./fixtures/templates.json";

const TRUNCATED = "Showing the first 20 exercises in this video.";
const LABEL = "Already in this routine";
const URL_PARAM = "https://www.tiktok.com/@coach/video/1";
const source = { url: URL_PARAM, handle: "coach", caption: "", overlays: [] };
const ex = (name: string) => ({ name, cues: [], sets: null, reps: null, repRange: null });

let clipBody: unknown;
let clipGate: Promise<void> | null;
let templatesGate: Promise<void> | null;
let routines: unknown[];
const fetchMock = vi.fn(async (input: RequestInfo | URL, ...rest: [RequestInit?]) => {
  void rest;
  const path = String(input);
  if (path === "/api/templates") {
    if (templatesGate) await templatesGate;
    return new Response(JSON.stringify({ templates }));
  }
  if (path === "/api/clip") {
    if (clipGate) await clipGate;
    return new Response(JSON.stringify(clipBody));
  }
  if (path === "/api/routines") return new Response(JSON.stringify({ routines }));
  throw new Error(`unexpected fetch ${path}`);
});

beforeEach(() => {
  fetchMock.mockClear();
  vi.stubGlobal("fetch", fetchMock);
  clipGate = null;
  templatesGate = null;
  routines = [];
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

// ---------- 5: the truncation line ----------

test("a server answer of 20 exercises marked truncated shows the line, and it stays after a row is removed", async () => {
  clipBody = { source, result: { kind: "workout", title: "Long", truncated: true, exercises: Array.from({ length: 20 }, (_, i) => ex(`Move ${i + 1}`)) } };
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByRole("list", { name: "20 exercises" });
  expect(screen.getAllByText(TRUNCATED)).toHaveLength(1);
  await userEvent.click(screen.getByRole("button", { name: "Remove Move 1" }));
  await screen.findByRole("list", { name: "19 exercises" });
  expect(screen.getAllByText(TRUNCATED)).toHaveLength(1);
});

test("more than 20 exercises reaching the client are cut there and the line shows", async () => {
  clipBody = { source, result: { kind: "workout", title: "Long", exercises: Array.from({ length: 22 }, (_, i) => ex(`Move ${i + 1}`)) } };
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByRole("list", { name: "20 exercises" });
  expect(screen.getByText(TRUNCATED)).toBeTruthy();
});

test("pasted text that was not truncated shows no line, before or after a row is removed", async () => {
  clipBody = { source: null, result: { kind: "workout", title: null, truncated: false, exercises: [ex("Squat"), ex("Lunge"), ex("Deadlift")] } };
  render(<AddFlow url={null} paste />);
  await userEvent.type(screen.getByLabelText("Paste the workout text"), "squat lunge deadlift");
  await userEvent.click(screen.getByRole("button", { name: /^(Read|Find|Get)/ }));
  await screen.findByRole("list", { name: "3 exercises" });
  expect(screen.queryByText(TRUNCATED)).toBeNull();
  await userEvent.click(screen.getByRole("button", { name: "Remove Squat" }));
  await screen.findByRole("list", { name: "2 exercises" });
  expect(screen.queryByText(TRUNCATED)).toBeNull();
});

test("pasted text the server marked truncated shows the line", async () => {
  clipBody = { source: null, result: { kind: "workout", title: null, truncated: true, exercises: Array.from({ length: 20 }, (_, i) => ex(`Move ${i + 1}`)) } };
  render(<AddFlow url={null} paste />);
  await userEvent.type(screen.getByLabelText("Paste the workout text"), "a long list");
  await userEvent.click(screen.getByRole("button", { name: /^(Read|Find|Get)/ }));
  await screen.findByRole("list", { name: "20 exercises" });
  expect(screen.getByText(TRUNCATED)).toBeTruthy();
});

// ---------- 6: the example's loading line ----------

test("the bundled example says Loading…, not that it reads a video", async () => {
  let open!: () => void;
  templatesGate = new Promise<void>((r) => (open = r));
  render(<AddFlow url={null} example />);
  expect(await screen.findByText("Loading…")).toBeTruthy();
  expect(screen.queryByText("Reading the video…")).toBeNull();
  open();
  await screen.findByRole("list");
});

test("a real clip still says Reading the video…", async () => {
  let open!: () => void;
  clipGate = new Promise<void>((r) => (open = r));
  clipBody = { source, result: { kind: "single", title: null, exercises: [ex("Barbell bench press")] } };
  render(<AddFlow url={URL_PARAM} />);
  expect(await screen.findByText("Reading the video…")).toBeTruthy();
  expect(screen.queryByText("Loading…")).toBeNull();
  open();
  await screen.findByRole("heading", { name: "Bench Press (Barbell)" });
});

// ---------- 9: "Already in this routine" ----------

const lock: CardLock = { creating: false, suggesting: false, run: () => false, applyCreated: () => false, applyCues: () => false };
const card = (templateId: string | null): Card => ({
  id: 1,
  name: "Bench",
  templateId,
  choices: [],
  alternatives: [],
  matched: templateId !== null,
  guess: { exerciseType: null, equipment: null, muscleGroup: null },
  sets: 3,
  setsGuessed: false,
  reps: 8,
  repRange: null,
  repsGuessed: false,
  cues: [],
  rest: null,
  supersetGroup: null,
});
const cardProps = { templates, source, dispatch: () => {}, onRemove: () => {}, disabled: false, connectHref: "/x", createdNotFound: new Set<string>(), onCreatedNotFound: () => {}, lock };

test("the card shows the label only with a chosen exercise, like the row", () => {
  const { rerender } = render(<ExerciseCard {...cardProps} card={card("NOT-IN-THE-LIST")} alreadyInRoutine />);
  expect(screen.queryByText(LABEL)).toBeNull();
  rerender(<ExerciseCard {...cardProps} card={card(templates[0].id)} alreadyInRoutine />);
  expect(screen.getAllByText(LABEL)).toHaveLength(1);
});

test("an open row shows the label once (in its card); closed, the row shows it", async () => {
  clipBody = { source, result: { kind: "workout", title: "Push day", exercises: [ex("Barbell bench press"), ex("Squat")] } };
  routines = [{ id: "R1", title: "Upper A", exerciseCount: 1, exercises: [{ exercise_template_id: "A1B2C305" }] }];
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByRole("list", { name: "2 exercises" });
  await userEvent.click(screen.getByRole("radio", { name: /add to a routine/i }));
  await userEvent.selectOptions(screen.getByLabelText("Routine"), "R1");
  const row = screen.getAllByRole("listitem")[0];
  const visibleLabels = () => within(row).queryAllByText(LABEL).filter((el) => !el.closest("[hidden]"));
  expect(visibleLabels()).toHaveLength(1);
  expect(row.querySelector(".row-meta")!.textContent).toContain(LABEL);
  await userEvent.click(within(row).getByRole("button", { name: "Barbell bench press" }));
  expect(within(row).getAllByText(LABEL)).toHaveLength(1);
  expect(row.querySelector(".row-meta")!.textContent).not.toContain(LABEL);
  await userEvent.click(within(row).getByRole("button", { name: "Barbell bench press" }));
  expect(visibleLabels()).toHaveLength(1);
  expect(row.querySelector(".row-meta")!.textContent).toContain(LABEL);
});
