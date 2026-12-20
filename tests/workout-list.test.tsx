// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import AddFlow from "@/app/add/AddFlow";
import { staggerStyle } from "@/app/add/motion";
import templates from "./fixtures/templates.json";

const URL_PARAM = "https://www.tiktok.com/@coach/video/1";
const source = { url: URL_PARAM, handle: "coach", caption: "", overlays: [] };
const ex = (name: string, extra = {}) => ({ name, cues: [], sets: null, reps: null, repRange: null, ...extra });
// matched, choose, choose, unmatched, matched with 3 sets, matched with 1 set and an alternative
const six = [
  ex("Barbell bench press", { cues: ["keep elbows in"] }),
  ex("Romanian Deadlift"),
  ex("Incline Press"),
  ex("Archer Pull"),
  ex("Squat", { sets: 3, reps: 5 }),
  ex("Face Pull", { sets: 1, alternatives: ["JM Press"] }),
];
const workout = (exercises: unknown[], title = "Push day") => ({ body: { source, result: { kind: "workout", title, exercises } } });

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

beforeEach(() => {
  fetchMock.mockClear();
  vi.stubGlobal("fetch", fetchMock);
  stubMotion(false);
  routes = {
    "/api/templates": () => ({ body: { templates } }),
    "/api/clip": () => workout(six),
    "/api/routines": () => ({ body: { routines: [] } }),
    "/api/save": () => ({ body: { routineId: "R1", title: "Push day" } }),
  };
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const list = () => screen.findByRole("list", { name: /exercises?$/ });
// The rows only: an opened card's own lists (cues, the pick list) are nested inside a row.
const rows = () => {
  const ol = screen.getByRole("list", { name: /exercises?$/ });
  return within(ol).getAllByRole("listitem").filter((li) => li.parentElement === ol);
};
const row = (videoName: string) => screen.getByRole("button", { name: videoName }).closest("li") as HTMLElement;
const nameBtn = (videoName: string) => screen.getByRole("button", { name: videoName });
const hint = () => document.getElementById("save-hint")?.textContent ?? "";
const saveBody = () => JSON.parse(String(fetchMock.mock.calls.find((c) => String(c[0]) === "/api/save")![1]!.body));

test("a workout: h1 Add workout, the count, and one row per exercise in the video's order", async () => {
  render(<AddFlow url={URL_PARAM} />);
  const ol = await list();
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Add workout");
  expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
  expect(screen.getByText("6 exercises", { selector: "#workout-count" })).toBeTruthy();
  expect(ol.tagName).toBe("OL");
  expect(ol.getAttribute("role")).toBe("list");
  const items = within(ol).getAllByRole("listitem");
  expect(items).toHaveLength(6);
  expect(items.map((li) => within(li).getAllByRole("button")[0].textContent)).toEqual(six.map((e) => e.name));
  expect(screen.queryByText("Showing the first 20 exercises in this video.")).toBeNull();
});

test("a single-exercise clip keeps Add exercise and has no list", async () => {
  routes["/api/clip"] = () => ({ body: { source, result: { kind: "single", title: null, exercises: [ex("Barbell bench press")] } } });
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByRole("heading", { name: "Bench Press (Barbell)" });
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Add exercise");
  expect(document.querySelector("ol")).toBeNull();
  expect(screen.queryByText(/^\d+ exercises$/)).toBeNull();
});

test("the page shows Add exercise while reading", () => {
  render(<AddFlow url={URL_PARAM} />);
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Add exercise");
});

test("21 exercises load as the first 20 and say so", async () => {
  routes["/api/clip"] = () => workout(Array.from({ length: 21 }, (_, i) => ex(i % 2 ? "Squat" : "Barbell bench press", { sets: 2.5 })));
  render(<AddFlow url={URL_PARAM} />);
  await list();
  expect(rows()).toHaveLength(20);
  expect(screen.getByText("20 exercises", { selector: "#workout-count" })).toBeTruthy();
  expect(screen.getByText("Showing the first 20 exercises in this video.")).toBeTruthy();
  expect(within(rows()[0]).getByText("2 sets")).toBeTruthy();
});

test("row states: the Hevy name when matched (variants or not), Choose one buttons for different exercises, Not in the Hevy app when unmatched", async () => {
  render(<AddFlow url={URL_PARAM} />);
  await list();
  expect(within(row("Barbell bench press")).getByText("Bench Press (Barbell)")).toBeTruthy();
  expect(within(row("Romanian Deadlift")).getByText("Romanian Deadlift (Trap Bar)")).toBeTruthy();
  expect(within(row("Romanian Deadlift")).queryByRole("group")).toBeNull();
  expect(within(row("Incline Press")).getByRole("group", { name: "Choose one" })).toBeTruthy();
  expect(within(row("Archer Pull")).getByText("Not in the Hevy app")).toBeTruthy();
  expect(within(row("Archer Pull")).queryByRole("group", { name: "Choose one" })).toBeNull();
});

test("a quick choice picks the exercise, the row shows it, and the save hint counts one fewer", async () => {
  render(<AddFlow url={URL_PARAM} />);
  await list();
  expect(hint()).toBe('2 exercises still need you: 1 to choose, 1 not in the Hevy app.');
  const group = within(row("Incline Press")).getByRole("group", { name: "Choose one" });
  await userEvent.click(within(group).getByRole("button", { name: "Incline Bench Press (Barbell)" }));
  expect(within(row("Incline Press")).queryByRole("group")).toBeNull();
  expect(within(row("Incline Press")).getByText("Incline Bench Press (Barbell)")).toBeTruthy();
  expect(hint()).toBe('1 exercise still needs you: 1 not in the Hevy app.');
});

test("Change on a preselected same-movement row lists its variants first", async () => {
  render(<AddFlow url={URL_PARAM} />);
  await list();
  await userEvent.click(nameBtn("Romanian Deadlift"));
  await userEvent.click(within(row("Romanian Deadlift")).getByRole("button", { name: /^Change exercise/ }));
  const options = within(row("Romanian Deadlift")).getAllByRole("button", { pressed: false }).map((b) => b.firstChild?.textContent);
  expect(options.slice(0, 2)).toEqual(["Romanian Deadlift (Barbell)", "Romanian Deadlift (Dumbbell)"]);
});

test("the row's name opens the full card in place; again closes it; opening another closes the first", async () => {
  render(<AddFlow url={URL_PARAM} />);
  await list();
  const bench = nameBtn("Barbell bench press");
  expect(bench.getAttribute("aria-expanded")).toBe("false");
  const controls = bench.getAttribute("aria-controls")!;
  expect(document.getElementById(controls)).not.toBeNull();
  await userEvent.click(bench);
  expect(bench.getAttribute("aria-expanded")).toBe("true");
  const panel = document.getElementById(controls)!;
  expect(row("Barbell bench press").contains(panel)).toBe(true);
  expect(within(panel).getByRole("heading", { name: "Bench Press (Barbell)" })).toBeTruthy();
  expect(within(panel).getByLabelText("Sets")).toBeTruthy();
  expect(within(panel).getByLabelText("Cue 1")).toBeTruthy();
  expect(within(panel).queryByRole("button", { name: /^Remove (?!cue)/ })).toBeNull(); // Remove lives on the row
  await userEvent.click(bench);
  expect(bench.getAttribute("aria-expanded")).toBe("false");
  // A closed panel stays in the page (its card keeps its state) but is hidden: out of the tab order and the a11y tree.
  expect(panel.hidden).toBe(true);
  expect(screen.queryByRole("spinbutton", { name: "Sets" })).toBeNull();
  await userEvent.click(bench);
  await userEvent.click(nameBtn("Squat"));
  expect(bench.getAttribute("aria-expanded")).toBe("false");
  expect(nameBtn("Squat").getAttribute("aria-expanded")).toBe("true");
  expect(panel.hidden).toBe(true);
  expect(screen.getAllByRole("spinbutton", { name: "Sets" })).toHaveLength(1);
  expect((screen.getByRole("spinbutton", { name: "Sets" }) as HTMLInputElement).value).toBe("3");
});

test("an opened card for an ambiguous name offers its choices first in the picker", async () => {
  render(<AddFlow url={URL_PARAM} />);
  await list();
  await userEvent.click(nameBtn("Incline Press"));
  const options = within(row("Incline Press")).getAllByRole("button", { pressed: false });
  expect(options.slice(0, 3).map((b) => b.firstChild?.textContent)).toEqual([
    "Incline Bench Press (Barbell)",
    "Incline Chest Press (Machine)",
    "Incline Bench Press (Dumbbell)",
  ]);
});

test("an exercise with alternatives shows them in the opened card", async () => {
  render(<AddFlow url={URL_PARAM} />);
  await list();
  expect(screen.queryByText("Or: JM Press")).toBeNull();
  await userEvent.click(nameBtn("Face Pull"));
  expect(within(row("Face Pull")).getByText("Or: JM Press")).toBeTruthy();
});

test("sets read N sets or 1 set, and a default carries the not-from-the-video tag", async () => {
  render(<AddFlow url={URL_PARAM} />);
  await list();
  expect(within(row("Squat")).getByText("3 sets")).toBeTruthy();
  expect(within(row("Squat")).queryByText("not from the video")).toBeNull();
  expect(within(row("Face Pull")).getByText("1 set")).toBeTruthy();
  expect(within(row("Barbell bench press")).getByText("2 sets")).toBeTruthy();
  expect(within(row("Barbell bench press")).getByText("not from the video")).toBeTruthy();
});

test("Remove on a row: visible text Remove, named for its exercise; down to one row the list stays, with no Remove", async () => {
  routes["/api/clip"] = () => workout([ex("Barbell bench press"), ex("Archer Pull")]);
  render(<AddFlow url={URL_PARAM} />);
  await list();
  const remove = within(row("Archer Pull")).getByRole("button", { name: "Remove Archer Pull" });
  expect(remove.textContent).toBe("Remove");
  await userEvent.click(remove);
  expect(rows()).toHaveLength(1);
  expect(screen.getByRole("list", { name: "1 exercise" })).toBeTruthy();
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Add workout");
  expect(document.activeElement).toBe(nameBtn("Barbell bench press"));
  expect(screen.queryByRole("button", { name: /^Remove (?!cue)/ })).toBeNull();
});

test("a 3-row workout reduced to one by two removals keeps the list", async () => {
  routes["/api/clip"] = () => workout([ex("Barbell bench press"), ex("Squat"), ex("Face Pull")]);
  render(<AddFlow url={URL_PARAM} />);
  await list();
  await userEvent.click(screen.getByRole("button", { name: "Remove Squat" }));
  await userEvent.click(screen.getByRole("button", { name: "Remove Face Pull" }));
  expect(rows()).toHaveLength(1);
  expect(screen.getByText("1 exercise", { selector: "#workout-count" })).toBeTruthy();
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Add workout");
  expect(document.querySelector("section.card")).toBeNull(); // still a closed row, not a bare card
});

test("removing the open row moves focus to the next row's name, or the previous one when it was last", async () => {
  render(<AddFlow url={URL_PARAM} />);
  await list();
  await userEvent.click(nameBtn("Romanian Deadlift"));
  await userEvent.click(within(row("Romanian Deadlift")).getByRole("button", { name: "Remove Romanian Deadlift" }));
  expect(screen.queryByRole("button", { name: "Romanian Deadlift" })).toBeNull();
  expect(document.activeElement).toBe(nameBtn("Incline Press"));
  expect(screen.queryByRole("spinbutton", { name: "Sets" })).toBeNull();
  await userEvent.click(nameBtn("Face Pull"));
  await userEvent.click(within(row("Face Pull")).getByRole("button", { name: "Remove Face Pull" }));
  expect(document.activeElement).toBe(nameBtn("Squat"));
  expect(rows()).toHaveLength(4);
});

test("removing a closed row keeps another row open", async () => {
  render(<AddFlow url={URL_PARAM} />);
  await list();
  await userEvent.click(nameBtn("Squat"));
  await userEvent.click(within(row("Archer Pull")).getByRole("button", { name: "Remove Archer Pull" }));
  expect(nameBtn("Squat").getAttribute("aria-expanded")).toBe("true");
  expect(document.activeElement).toBe(nameBtn("Squat"));
});

test("Save sends the same request shape as today, in the video's order", async () => {
  routes["/api/clip"] = () => workout([ex("Barbell bench press", { cues: ["keep elbows in"] }), ex("Romanian Deadlift"), ex("Squat", { sets: 3, reps: 5 })]);
  render(<AddFlow url={URL_PARAM} />);
  await list();
  await userEvent.click(screen.getByRole("button", { name: "Save to new routine" }));
  await screen.findByText(/Saved/);
  expect(saveBody()).toEqual({
    dest: "new",
    title: "Push day",
    source,
    exercises: [
      { templateId: "A1B2C305", sets: 2, reps: 6, repRange: null, cues: ["keep elbows in"] },
      { templateId: "A1B2C302", sets: 2, reps: 6, repRange: null, cues: [] },
      { templateId: "A1B2C310", sets: 3, reps: 5, repRange: null, cues: [] },
    ],
  });
});

test("a workout pasted as text takes the same path", async () => {
  routes["/api/clip"] = () => ({ body: { result: { kind: "workout", title: "Push day", exercises: six } } });
  render(<AddFlow url={null} paste />);
  await userEvent.type(screen.getByLabelText("Paste the workout text"), "push day");
  await userEvent.click(screen.getByRole("button", { name: "Get the exercises" }));
  await list();
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Add workout");
  expect(rows()).toHaveLength(6);
  expect(document.querySelector(".chip")).toBeNull();
});

test("rows arrive once with the result, staggered", async () => {
  render(<AddFlow url={URL_PARAM} />);
  await list();
  rows().forEach((li, i) => {
    expect(li.classList.contains("enter")).toBe(true);
    expect(li.style.animationDelay).toBe(staggerStyle(i, 60).animationDelay);
  });
});

test("under reduced motion a removed row leaves no ghost", async () => {
  stubMotion(true);
  render(<AddFlow url={URL_PARAM} />);
  await list();
  await userEvent.click(within(row("Squat")).getByRole("button", { name: "Remove Squat" }));
  expect(document.querySelectorAll(".leaving")).toHaveLength(0);
  expect(rows()).toHaveLength(5);
});

// ---------- fix round 1: an opened row's card stays alive ----------

const archer = ex("Archer Pull", { exerciseType: "bodyweight_reps", equipment: "none", muscleGroup: "upper_back" });
const calls = (path: string) => fetchMock.mock.calls.filter((c) => String(c[0]) === path);
const panelOf = (videoName: string) => document.getElementById(nameBtn(videoName).getAttribute("aria-controls")!)!;
function hold(path: string, body: unknown) {
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  const original = fetchMock.getMockImplementation()!;
  fetchMock.mockImplementation(async (input, init) => {
    if (String(input) === path) {
      await gate;
      return new Response(JSON.stringify(body), { status: 200 });
    }
    return original(input, init);
  });
  return () => {
    release();
    fetchMock.mockImplementation(original);
  };
}
const created = { template: { id: "NEW1", title: "Archer Pull", type: "bodyweight_reps", primary_muscle_group: "upper_back", equipment: "none", is_custom: true } };

test.each([
  ["closing and reopening the row", async () => { await userEvent.click(nameBtn("Archer Pull")); await userEvent.click(nameBtn("Archer Pull")); }],
  ["opening another row in between", async () => { await userEvent.click(nameBtn("Squat")); await userEvent.click(nameBtn("Archer Pull")); }],
])("a Create in flight survives %s: still busy, and a second tap sends nothing", async (_, closeAndReopen) => {
  routes["/api/clip"] = () => workout([ex("Barbell bench press"), archer, ex("Squat")]);
  render(<AddFlow url={URL_PARAM} />);
  await list();
  const release = hold("/api/custom-exercise", created);
  try {
    await userEvent.click(nameBtn("Archer Pull"));
    await userEvent.click(within(panelOf("Archer Pull")).getByRole("button", { name: "Create custom exercise" }));
    expect(within(panelOf("Archer Pull")).getByRole("button", { name: "Creating…" })).toBeTruthy();
    await closeAndReopen();
    expect(nameBtn("Archer Pull").getAttribute("aria-expanded")).toBe("true");
    const busy = within(panelOf("Archer Pull")).getByRole("button", { name: "Creating…" }) as HTMLButtonElement;
    expect(busy.disabled).toBe(true);
    fireEvent.click(busy);
    expect(calls("/api/custom-exercise")).toHaveLength(1);
  } finally {
    release();
  }
  await within(row("Archer Pull")).findByText("Archer Pull", { selector: ".row-chosen" });
  expect(calls("/api/custom-exercise")).toHaveLength(1);
});

test("a Suggest cues request in flight survives closing and reopening: one request, cues added once", async () => {
  render(<AddFlow url={URL_PARAM} />);
  await list();
  const release = hold("/api/suggest-cues", { cues: ["brace", "knees out"] });
  try {
    await userEvent.click(nameBtn("Squat"));
    await userEvent.click(within(panelOf("Squat")).getByRole("button", { name: "Suggest cues" }));
    await userEvent.click(nameBtn("Squat"));
    await userEvent.click(nameBtn("Squat"));
    const btn = within(panelOf("Squat")).getByRole("button", { name: "Suggest cues" }) as HTMLButtonElement;
    expect(btn.disabled).toBe(true);
    fireEvent.click(btn);
    expect(calls("/api/suggest-cues")).toHaveLength(1);
  } finally {
    release();
  }
  await within(panelOf("Squat")).findByRole("textbox", { name: "Suggested cue 2" });
  expect(within(panelOf("Squat")).getAllByRole("textbox", { name: /^Suggested cue/ })).toHaveLength(2);
  expect(calls("/api/suggest-cues")).toHaveLength(1);
});

test("a half-filled create form, the search text and Change mode survive closing and reopening", async () => {
  routes["/api/clip"] = () => workout([ex("Barbell bench press"), archer, ex("Squat")]);
  render(<AddFlow url={URL_PARAM} />);
  await list();
  await userEvent.click(nameBtn("Archer Pull"));
  const name = within(panelOf("Archer Pull")).getByRole("textbox", { name: "Name" });
  await userEvent.clear(name);
  await userEvent.type(name, "Archer Row");
  await userEvent.type(within(panelOf("Archer Pull")).getByRole("searchbox", { name: "Search Hevy exercises" }), "row");
  await userEvent.click(nameBtn("Barbell bench press"));
  await userEvent.click(within(panelOf("Barbell bench press")).getByRole("button", { name: /^Change exercise/ }));
  await userEvent.click(nameBtn("Archer Pull"));
  expect((within(panelOf("Archer Pull")).getByRole("textbox", { name: "Name" }) as HTMLInputElement).value).toBe("Archer Row");
  expect((within(panelOf("Archer Pull")).getByRole("searchbox", { name: "Search Hevy exercises" }) as HTMLInputElement).value).toBe("row");
  await userEvent.click(nameBtn("Barbell bench press"));
  expect(within(panelOf("Barbell bench press")).queryByRole("button", { name: /^Change exercise/ })).toBeNull(); // still choosing
  expect(within(panelOf("Barbell bench press")).getByRole("searchbox", { name: "Search Hevy exercises" })).toBeTruthy();
});

test("after a quick choice, focus moves to that row's name, and the opened card shows Selected", async () => {
  render(<AddFlow url={URL_PARAM} />);
  await list();
  const group = within(row("Incline Press")).getByRole("group", { name: "Choose one" });
  await userEvent.click(within(group).getByRole("button", { name: "Incline Bench Press (Barbell)" }));
  expect(document.activeElement).toBe(nameBtn("Incline Press"));
  await userEvent.click(nameBtn("Incline Press"));
  const tags = within(panelOf("Incline Press")).getAllByText("Selected");
  expect(tags).toHaveLength(1);
  expect(tags[0].className).toContain("pill");
});

test("a workout sets the tab title to Add workout, keeps it down to one row, and puts the old title back when it goes", async () => {
  document.title = "Add exercise · Clip to Hevy";
  routes["/api/clip"] = () => workout([ex("Barbell bench press"), ex("Squat")]);
  const { unmount } = render(<AddFlow url={URL_PARAM} />);
  await screen.findByRole("list", { name: /exercises?$/ }, { timeout: 5000 }); // slow machines: the whole load runs first
  expect(document.title).toBe("Add workout · Clip to Hevy");
  await userEvent.click(screen.getByRole("button", { name: "Remove Squat" }));
  expect(document.title).toBe("Add workout · Clip to Hevy");
  unmount();
  expect(document.title).toBe("Add exercise · Clip to Hevy");
});

test("leaving the page never overwrites a title the next page has already set", async () => {
  document.title = "Add exercise · Clip to Hevy";
  routes["/api/clip"] = () => workout([ex("Barbell bench press"), ex("Squat")]);
  const { unmount } = render(<AddFlow url={URL_PARAM} />);
  await screen.findByRole("list", { name: /exercises?$/ }, { timeout: 5000 }); // slow machines: the whole load runs first
  document.title = "Clip to Hevy"; // the next page's title, set before this one is torn down
  unmount();
  expect(document.title).toBe("Clip to Hevy");
});

// ---------- fix round 2: the list is kept once shown, so a card is never remounted ----------

test("with Create in flight on one row, the other row's Remove is off; after it ends, removing that row keeps the card alive", async () => {
  routes["/api/clip"] = () => workout([archer, ex("Barbell bench press")]);
  render(<AddFlow url={URL_PARAM} />);
  await list();
  const release = hold("/api/custom-exercise", created);
  await userEvent.click(nameBtn("Archer Pull"));
  await userEvent.click(within(panelOf("Archer Pull")).getByRole("button", { name: "Create custom exercise" }));
  const removeOther = screen.getByRole("button", { name: "Remove Barbell bench press" }) as HTMLButtonElement;
  expect(removeOther.disabled).toBe(true);
  release();
  await within(row("Archer Pull")).findByText("Archer Pull", { selector: ".row-chosen" });
  await waitFor(() => expect(removeOther.disabled).toBe(false)); // the busy flag clears after the answer lands
  const pill = within(panelOf("Archer Pull")).getByText("Selected"); // the card's own local state
  await userEvent.click(removeOther);
  expect(rows()).toHaveLength(1);
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Add workout");
  expect(screen.getByText("1 exercise", { selector: "#workout-count" })).toBeTruthy();
  expect(nameBtn("Archer Pull").getAttribute("aria-expanded")).toBe("true");
  expect(within(panelOf("Archer Pull")).getByText("Selected")).toBe(pill); // same element: not remounted
  expect(calls("/api/custom-exercise")).toHaveLength(1);
});

test("with Suggest cues in flight on one row, the other row's Remove is off; after it ends, removing that row keeps the card alive", async () => {
  routes["/api/clip"] = () => workout([ex("Squat"), ex("Barbell bench press")]);
  render(<AddFlow url={URL_PARAM} />);
  await list();
  const release = hold("/api/suggest-cues", { cues: ["brace", "knees out"] });
  await userEvent.click(nameBtn("Squat"));
  await userEvent.click(within(panelOf("Squat")).getByRole("button", { name: /^Change exercise/ }));
  await userEvent.type(within(panelOf("Squat")).getByRole("searchbox", { name: "Search Hevy exercises" }), "zz");
  await userEvent.click(within(panelOf("Squat")).getByRole("button", { name: "Suggest cues" }));
  const removeOther = screen.getByRole("button", { name: "Remove Barbell bench press" }) as HTMLButtonElement;
  expect(removeOther.disabled).toBe(true);
  release();
  await within(panelOf("Squat")).findByRole("textbox", { name: "Suggested cue 2" });
  await waitFor(() => expect(removeOther.disabled).toBe(false)); // the busy flag clears after the answer lands
  await userEvent.click(removeOther);
  expect(rows()).toHaveLength(1);
  expect(screen.getByText("1 exercise", { selector: "#workout-count" })).toBeTruthy();
  expect((within(panelOf("Squat")).getByRole("searchbox", { name: "Search Hevy exercises" }) as HTMLInputElement).value).toBe("zz");
  expect(within(panelOf("Squat")).getAllByRole("textbox", { name: /^Suggested cue/ })).toHaveLength(2);
  expect(calls("/api/suggest-cues")).toHaveLength(1);
});

// ---- an exercise that is not in Hevy explains itself (owner report 2026-12-19) ----
const customCalls = () => fetchMock.mock.calls.filter((c) => String(c[0]) === "/api/custom-exercise");

test("a row with no match says Not in the Hevy app and offers Create custom exercise and Find a similar one; a Choose one row offers neither", async () => {
  render(<AddFlow url={URL_PARAM} />);
  await list();
  const archer = row("Archer Pull");
  expect(within(archer).getByText("Not in the Hevy app")).toBeTruthy();
  expect(within(archer).queryByText("Pick an exercise")).toBeNull();
  const create = within(archer).getByRole("button", { name: "Create custom exercise: Archer Pull" });
  const find = within(archer).getByRole("button", { name: "Find a similar exercise for Archer Pull" });
  expect(create.textContent).toBe("Create custom exercise");
  expect(find.textContent).toBe("Find a similar one");
  expect(within(archer).getByText("You can create it as a custom exercise.")).toBeTruthy();
  expect(create.classList.contains("small")).toBe(true);
  expect(find.classList.contains("small")).toBe(true);
  const group = within(archer).getByRole("group", { name: "Not in the Hevy app" });
  expect(within(group).getAllByRole("button")).toHaveLength(2);
  const incline = row("Incline Press");
  expect(within(incline).getByRole("group", { name: "Choose one" })).toBeTruthy();
  expect(within(incline).queryByRole("button", { name: /Create Incline Press in Hevy/ })).toBeNull();
  expect(within(row("Barbell bench press")).queryByText("Create custom exercise")).toBeNull();
});

test("Create custom exercise opens the row on the create form, focused on its first field, scrolled into view, and creates nothing", async () => {
  const scroll = vi.fn();
  Element.prototype.scrollIntoView = scroll;
  render(<AddFlow url={URL_PARAM} />);
  await list();
  await userEvent.click(within(row("Archer Pull")).getByRole("button", { name: "Create custom exercise: Archer Pull" }));
  expect(nameBtn("Archer Pull").getAttribute("aria-expanded")).toBe("true");
  const panel = document.getElementById(nameBtn("Archer Pull").getAttribute("aria-controls")!)!;
  const field = within(panel).getByLabelText("Name") as HTMLInputElement;
  expect(document.activeElement).toBe(field);
  expect(field.value).toBe("Archer Pull");
  expect(scroll).toHaveBeenCalled();
  expect(customCalls()).toHaveLength(0);
  // Open, the row's shortcut buttons are gone: the card has the form.
  expect(within(row("Archer Pull")).queryByRole("button", { name: "Create custom exercise: Archer Pull" })).toBeNull();
  expect(within(panel).getByRole("button", { name: "Create custom exercise" })).toBeTruthy();
});

test("Find a similar one opens the row on the search box", async () => {
  render(<AddFlow url={URL_PARAM} />);
  await list();
  await userEvent.click(within(row("Archer Pull")).getByRole("button", { name: "Find a similar exercise for Archer Pull" }));
  expect(nameBtn("Archer Pull").getAttribute("aria-expanded")).toBe("true");
  expect(document.activeElement).toBe(within(row("Archer Pull")).getByLabelText("Search Hevy exercises"));
  expect(customCalls()).toHaveLength(0);
});

test("opening another row's shortcut moves to that row and its field", async () => {
  routes["/api/clip"] = () => workout([ex("Archer Pull"), ex("Zork Lift")]);
  render(<AddFlow url={URL_PARAM} />);
  await list();
  await userEvent.click(within(row("Archer Pull")).getByRole("button", { name: "Find a similar exercise for Archer Pull" }));
  await userEvent.click(within(row("Zork Lift")).getByRole("button", { name: "Create custom exercise: Zork Lift" }));
  expect(nameBtn("Archer Pull").getAttribute("aria-expanded")).toBe("false");
  expect((document.activeElement as HTMLInputElement).value).toBe("Zork Lift");
});

test("the line above Save names what is left, in plain words, for each mix", async () => {
  const withRows = async (exercises: unknown[]) => {
    cleanup();
    routes["/api/clip"] = () => workout(exercises);
    render(<AddFlow url={URL_PARAM} />);
    await list();
  };
  await withRows([ex("Incline Press"), ex("Archer Pull"), ex("Zork Lift")]);
  expect(hint()).toBe("3 exercises still need you: 1 to choose, 2 not in the Hevy app.");
  await withRows([ex("Barbell bench press"), ex("Archer Pull"), ex("Zork Lift")]);
  expect(hint()).toBe("2 exercises still need you: 2 not in the Hevy app.");
  await withRows([ex("Barbell bench press"), ex("Incline Press")]);
  expect(hint()).toBe("1 exercise still needs you: 1 to choose.");
  await withRows([ex("Barbell bench press"), ex("Archer Pull")]);
  expect(hint()).toBe("1 exercise still needs you: 1 not in the Hevy app.");
  expect((screen.getByRole("button", { name: "Save to new routine" }) as HTMLButtonElement).disabled).toBe(true);
});

test("the line also names the other things that block a save", async () => {
  render(<AddFlow url={URL_PARAM} />);
  await list();
  await userEvent.clear(screen.getByLabelText("New routine name"));
  expect(hint()).toBe("2 exercises still need you: 1 to choose, 1 not in the Hevy app. (+1 more)");
});
