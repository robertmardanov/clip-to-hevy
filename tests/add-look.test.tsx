// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import AddFlow from "@/app/add/AddFlow";
import templates from "./fixtures/templates.json";

const URL_PARAM = "https://www.tiktok.com/@pulls.with.sam/video/1";
const source = { url: URL_PARAM, handle: "pulls.with.sam", caption: "", overlays: [] };
const clip = (name: string, withSource = true) => ({
  ...(withSource ? { source } : {}),
  result: { kind: "single", title: null, exercises: [{ name, cues: ["keep elbows in"], sets: null, reps: null, repRange: null }] },
});
const routine = { id: "R1", title: "Push day", exerciseCount: 2, exercises: [{ exercise_template_id: "X" }] };

type Handler = (init?: RequestInit) => { status?: number; body: unknown };
let routes: Record<string, Handler>;
const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
  const h = routes[String(input)];
  if (!h) throw new Error(`unexpected fetch ${String(input)}`);
  const { status = 200, body } = h(init);
  return new Response(JSON.stringify(body), { status });
});

beforeEach(() => {
  fetchMock.mockClear();
  vi.stubGlobal("fetch", fetchMock);
  routes = {
    "/api/templates": () => ({ body: { templates } }),
    "/api/clip": () => ({ body: clip("Barbell bench press") }),
    "/api/routines": () => ({ body: { routines: [] } }),
    "/api/save": () => ({ body: { routineId: "948f55af-bc84-4732-9180-5949802c0442", title: "Barbell bench press" } }),
  };
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test("a link clip shows the source chip, and the credit row and the video line stay", async () => {
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByRole("heading", { name: "Bench Press (Barbell)" });
  const chip = screen.getByText("@pulls.with.sam on TikTok");
  expect(chip.className).toContain("chip");
  const row = screen.getByText(`From @pulls.with.sam on TikTok: ${URL_PARAM}`);
  expect(row.tagName).toBe("LI");
  expect(row.className).toContain("note-row");
  expect(screen.getByText("In the video: Barbell bench press")).toBeTruthy();
});

test("pasted text has no source chip", async () => {
  routes["/api/clip"] = () => ({ body: clip("Barbell bench press", false) });
  render(<AddFlow url={null} paste />);
  await userEvent.type(screen.getByLabelText("Paste the workout text"), "3x10 bench press");
  await userEvent.click(screen.getByRole("button", { name: "Get the exercises" }));
  await screen.findByRole("heading", { name: "Bench Press (Barbell)" });
  expect(document.querySelector(".chip")).toBeNull();
});

test("while reading, the status text stays and a hidden skeleton is drawn", async () => {
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  routes["/api/templates"] = () => ({ body: { templates } });
  const original = fetchMock.getMockImplementation()!;
  fetchMock.mockImplementation(async (input, init) => {
    if (String(input) === "/api/templates") await gate;
    return original(input, init);
  });
  try {
  render(<AddFlow url={URL_PARAM} />);
  const status = screen.getByRole("status");
  expect(status.textContent).toBe("Reading the video…");
  const skeleton = document.querySelector(".card.skeleton");
  expect(skeleton).not.toBeNull();
  expect(skeleton!.getAttribute("aria-hidden")).toBe("true");
  expect(skeleton!.querySelector("a,button,input,[tabindex]")).toBeNull();
  release();
  await screen.findByRole("heading", { name: "Bench Press (Barbell)" });
  expect(document.querySelector(".skeleton")).toBeNull();
  } finally {
    release();
    fetchMock.mockImplementation(original);
  }
});

test("the destination control is still two real radios in the same group, moved by arrow keys", async () => {
  routes["/api/routines"] = () => ({ body: { routines: [routine] } });
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByRole("heading", { name: "Bench Press (Barbell)" });
  const group = screen.getByRole("group", { name: "Where should this go?" });
  expect(group.className).toContain("segmented");
  const radios = within(group).getAllByRole("radio") as HTMLInputElement[];
  expect(radios.map((r) => r.closest("label")!.textContent)).toEqual(["Add to a routine", "New routine"]);
  const [add, fresh] = radios;
  expect(add.checked).toBe(true);
  add.focus();
  await userEvent.keyboard("{ArrowDown}");
  expect(fresh.checked).toBe(true);
  await userEvent.keyboard("{ArrowUp}");
  expect(add.checked).toBe(true);
});

test("the mirror table follows the Sets field", async () => {
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByRole("heading", { name: "Bench Press (Barbell)" });
  const rows = () => document.querySelectorAll(".table-mirror .sets-row").length;
  const table = document.querySelector(".table-mirror")!;
  expect(table.getAttribute("aria-hidden")).toBe("true");
  expect(rows()).toBe(2);
  const sets = screen.getByLabelText("Sets");
  expect(sets.closest(".numbers")!.nextElementSibling).toBe(table);
  await userEvent.clear(sets);
  expect(document.querySelector(".table-mirror")).toBeNull();
  await userEvent.type(sets, "5");
  expect(rows()).toBe(5);
});

test("after saving, Open Hevy is the primary button and Clip another the secondary", async () => {
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByRole("heading", { name: "Bench Press (Barbell)" });
  await userEvent.click(screen.getByRole("button", { name: /save to new routine/i }));
  const status = await screen.findByRole("status");
  expect(status.textContent).toBe("Saved “Barbell bench press” to Hevy.");
  const open = screen.getByRole("link", { name: "Open Hevy" });
  const another = screen.getByRole("link", { name: "Clip another" });
  expect(open.className).toContain("primary");
  expect(another.className).not.toContain("primary");
  expect(open.getAttribute("href")).toBe("https://hevy.com/routine/948f55af-bc84-4732-9180-5949802c0442");
  expect(another.getAttribute("href")).toBe("/");
  expect(document.querySelector(".success-panel .tick-circle")!.getAttribute("aria-hidden")).toBe("true");
});

test("Selected shows once on the card for a user-picked exercise, and not for a matched one", async () => {
  routes["/api/clip"] = () => ({ body: clip("Archer Pull") });
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByRole("heading", { name: "Not in your Hevy exercises" });
  expect(screen.queryAllByText("Selected")).toHaveLength(0);
  await userEvent.click(screen.getAllByRole("button", { pressed: false })[0]);
  const tags = screen.getAllByText("Selected");
  expect(tags).toHaveLength(1);
  expect(tags[0].className).toContain("pill");
});

test("in a workout, Remove sits on the row beside the name; the opened card keeps Change and has no second Remove", async () => {
  routes["/api/clip"] = () => ({
    body: {
      source,
      result: {
        kind: "workout",
        title: "Day",
        exercises: [
          { name: "Barbell bench press", cues: [], sets: null, reps: null, repRange: null },
          { name: "Archer Pull", cues: [], sets: null, reps: null, repRange: null },
        ],
      },
    },
  });
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByRole("list", { name: "2 exercises" });
  const remove = screen.getByRole("button", { name: "Remove Barbell bench press" });
  const row = remove.closest(".workout-row") as HTMLElement;
  expect(row).not.toBeNull();
  expect(within(row).getByRole("button", { name: "Barbell bench press" })).toBeTruthy();
  await userEvent.click(within(row).getByRole("button", { name: "Barbell bench press" }));
  const card = screen.getByRole("region", { name: "Bench Press (Barbell)" });
  expect(within(card).getByRole("button", { name: /^Change exercise/ }).closest(".card-actions")).not.toBeNull();
  expect(within(card).queryByRole("button", { name: /^Remove (?!cue)/ })).toBeNull();
});
