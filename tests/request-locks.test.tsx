// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import AddFlow from "@/app/add/AddFlow";
import { RequestLocks } from "@/app/add/locks";
import templates from "./fixtures/templates.json";

// One lock per card for "create" and one for "suggest", held by AddFlow: a second request for the same card cannot
// start, whichever component asks and however often the row is closed, reopened or switched to another mode.

const URL_PARAM = "https://www.tiktok.com/@coach/video/1";
const source = { url: URL_PARAM, handle: "coach", caption: "", overlays: [] };
const ex = (name: string, extra = {}) => ({ name, cues: [], sets: null, reps: null, repRange: null, ...extra });
const workout = (exercises: unknown[]) => ({ body: { source, result: { kind: "workout", title: "Push day", exercises } } });
const archer = ex("Archer Pull", { exerciseType: "bodyweight_reps", equipment: "none", muscleGroup: "upper_back" });
const created = { template: { id: "NEW1", title: "Archer Pull", type: "bodyweight_reps", primary_muscle_group: "upper_back", equipment: "none", is_custom: true } };
const createdIncline = { template: { id: "NEW2", title: "Incline Press", type: "weight_reps", primary_muscle_group: "chest", equipment: "barbell", is_custom: true } };
const CREATE_FAILED = "Couldn’t create the exercise in Hevy. Your edits are still here. Try again.";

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
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }));
  routes = {
    "/api/templates": () => ({ body: { templates } }),
    "/api/clip": () => workout([ex("Barbell bench press"), archer, ex("Incline Press"), ex("Squat", { sets: 3, reps: 5 })]),
    "/api/routines": () => ({ body: { routines: [] } }),
    "/api/save": () => ({ body: { routineId: "R1", title: "Push day" } }),
  };
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const list = () => screen.findByRole("list", { name: /exercises?$/ });
const nameBtn = (videoName: string) => screen.getByRole("button", { name: videoName });
const row = (videoName: string) => nameBtn(videoName).closest("li") as HTMLElement;
const panelOf = (videoName: string) => document.getElementById(nameBtn(videoName).getAttribute("aria-controls")!)!;
const calls = (path: string) => fetchMock.mock.calls.filter((c) => String(c[0]) === path);
const saveButton = () => screen.getByRole("button", { name: /^(Save to new routine|Add to routine)$/ }) as HTMLButtonElement;

/** Holds every request to `path` until released; then it answers with `body` and `status`. */
function hold(path: string, body: unknown, status = 200) {
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  const original = fetchMock.getMockImplementation()!;
  fetchMock.mockImplementation(async (input, init) => {
    if (String(input) === path) {
      await gate;
      return new Response(JSON.stringify(body), { status });
    }
    return original(input, init);
  });
  return () => {
    release();
    fetchMock.mockImplementation(original);
  };
}

async function startCreate(videoName: string) {
  if (nameBtn(videoName).getAttribute("aria-expanded") !== "true") await userEvent.click(nameBtn(videoName));
  await userEvent.click(within(panelOf(videoName)).getByRole("button", { name: "Create custom exercise" }));
  expect(within(panelOf(videoName)).getByRole("button", { name: "Creating…" })).toBeTruthy();
}

/** Clicks every Create or Suggest cues button in the panel, enabled or not; a disabled one must not send anything. */
function hammer(videoName: string, name: RegExp) {
  for (const b of within(panelOf(videoName)).queryAllByRole("button", { name })) fireEvent.click(b);
}

describe("the lock store", () => {
  test("one holder per card and kind; release and holds check the token; clear drops all", () => {
    const locks = new RequestLocks();
    const a = locks.take("create", 1)!;
    expect(a).not.toBeNull();
    expect(locks.take("create", 1)).toBeNull();
    const b = locks.take("suggest", 1)!;
    expect(b).not.toBeNull();
    expect(locks.take("create", 2)).not.toBeNull();
    expect(locks.holds("create", 1, a)).toBe(true);
    expect(locks.holds("create", 1, b)).toBe(false);
    expect(locks.release("create", 1, b)).toBe(false);
    expect(locks.take("create", 1)).toBeNull();
    expect(locks.release("create", 1, a)).toBe(true);
    const c = locks.take("create", 1)!;
    expect(c).not.toBe(a);
    expect(locks.cards()).toEqual(new Set([1, 2]));
    locks.clear();
    expect(locks.size).toBe(0);
    expect(locks.holds("create", 1, c)).toBe(false);
    expect(locks.release("create", 1, c)).toBe(false);
  });
});

describe("Create custom exercise: exactly one request per card", () => {
  test("(a) Create → close the row → reopen → Create", async () => {
    render(<AddFlow url={URL_PARAM} />);
    await list();
    const release = hold("/api/custom-exercise", created);
    await startCreate("Archer Pull");
    await userEvent.click(nameBtn("Archer Pull"));
    await userEvent.click(nameBtn("Archer Pull"));
    hammer("Archer Pull", /^(Creating…|Create custom exercise)$/);
    expect(calls("/api/custom-exercise")).toHaveLength(1);
    release();
    await within(row("Archer Pull")).findByText("Archer Pull", { selector: ".row-chosen" });
    expect(calls("/api/custom-exercise")).toHaveLength(1);
  });

  test("(b) Create → open another row → back → Create", async () => {
    render(<AddFlow url={URL_PARAM} />);
    await list();
    const release = hold("/api/custom-exercise", created);
    await startCreate("Archer Pull");
    await userEvent.click(nameBtn("Squat"));
    await userEvent.click(nameBtn("Archer Pull"));
    hammer("Archer Pull", /^(Creating…|Create custom exercise)$/);
    expect(calls("/api/custom-exercise")).toHaveLength(1);
    release();
    await within(row("Archer Pull")).findByText("Archer Pull", { selector: ".row-chosen" });
    expect(calls("/api/custom-exercise")).toHaveLength(1);
  });

  test("(c) a 2-row workout: Create on one row turns the other row's Remove off", async () => {
    routes["/api/clip"] = () => workout([archer, ex("Barbell bench press")]);
    render(<AddFlow url={URL_PARAM} />);
    await list();
    const release = hold("/api/custom-exercise", created);
    await startCreate("Archer Pull");
    const removeOther = screen.getByRole("button", { name: "Remove Barbell bench press" }) as HTMLButtonElement;
    expect(removeOther.disabled).toBe(true);
    fireEvent.click(removeOther);
    expect(screen.getByRole("button", { name: "Barbell bench press" })).toBeTruthy();
    release();
    await within(row("Archer Pull")).findByText("Archer Pull", { selector: ".row-chosen" });
    await waitFor(() => expect(removeOther.disabled).toBe(false));
    expect(calls("/api/custom-exercise")).toHaveLength(1);
  });

  test("(d) Create on a Choose one row → close → its quick choices are off; the created exercise is selected after", async () => {
    render(<AddFlow url={URL_PARAM} />);
    await list();
    const release = hold("/api/custom-exercise", createdIncline);
    await userEvent.click(nameBtn("Incline Press"));
    const panel = panelOf("Incline Press");
    await userEvent.selectOptions(within(panel).getByRole("combobox", { name: "Type" }), "weight_reps");
    await userEvent.selectOptions(within(panel).getByRole("combobox", { name: "Equipment" }), "barbell");
    await userEvent.selectOptions(within(panel).getByRole("combobox", { name: "Muscle group" }), "chest");
    await startCreate("Incline Press");
    await userEvent.click(nameBtn("Incline Press")); // close
    const group = within(row("Incline Press")).getByRole("group", { name: "Choose one" });
    const quick = within(group).getAllByRole("button") as HTMLButtonElement[];
    expect(quick.length).toBeGreaterThan(0);
    for (const b of quick) {
      expect(b.disabled).toBe(true);
      fireEvent.click(b);
    }
    expect(within(row("Incline Press")).getByText("Choose one")).toBeTruthy(); // nothing was picked
    // The path a review found: reopen, and there is no way back into a fresh Create for this card.
    await userEvent.click(nameBtn("Incline Press"));
    hammer("Incline Press", /^(Creating…|Create custom exercise)$/);
    expect(within(panelOf("Incline Press")).queryByRole("button", { name: /^Change exercise/ })).toBeNull();
    expect(calls("/api/custom-exercise")).toHaveLength(1);
    release();
    await within(row("Incline Press")).findByText("Incline Press", { selector: ".row-chosen" });
    expect(within(panelOf("Incline Press")).getByText("Selected")).toBeTruthy();
    expect(within(row("Incline Press")).queryByRole("group")).toBeNull();
    expect(calls("/api/custom-exercise")).toHaveLength(1);
  });

  test("(e) while Create is in flight the card cannot leave it: no enabled Change, picker and fields off", async () => {
    routes["/api/clip"] = () => workout([archer, ex("Barbell bench press")]);
    render(<AddFlow url={URL_PARAM} />);
    await list();
    // Pick something first, then Change back to the create form: Change is the way out of a chosen exercise.
    await userEvent.click(nameBtn("Archer Pull"));
    const panel = panelOf("Archer Pull");
    await userEvent.click(within(panel).getAllByRole("button", { pressed: false })[0]);
    await userEvent.click(within(panel).getByRole("button", { name: /^Change exercise/ }));
    const release = hold("/api/custom-exercise", created);
    await startCreate("Archer Pull");
    for (const b of within(panel).queryAllByRole("button", { name: /^Change exercise/ })) expect((b as HTMLButtonElement).disabled).toBe(true);
    for (const b of within(panel.querySelector(".picker") as HTMLElement).getAllByRole("button")) expect((b as HTMLButtonElement).disabled).toBe(true);
    expect((within(panel).getByRole("searchbox", { name: "Search Hevy exercises" }) as HTMLInputElement).disabled).toBe(true);
    expect((within(panel).getByRole("textbox", { name: "Name" }) as HTMLInputElement).disabled).toBe(true);
    expect((within(panel).getByRole("combobox", { name: "Type" }) as HTMLSelectElement).disabled).toBe(true);
    expect((within(panel).getByRole("button", { name: "Suggest cues" }) as HTMLButtonElement).disabled).toBe(true);
    release();
    await within(row("Archer Pull")).findByText("Archer Pull", { selector: ".row-chosen" });
    const change = within(panel).getByRole("button", { name: /^Change exercise/ }) as HTMLButtonElement;
    await waitFor(() => expect(change.disabled).toBe(false));
    expect(calls("/api/custom-exercise")).toHaveLength(1);
  });

  test("(e) while Suggest cues is in flight that card's Change is off", async () => {
    render(<AddFlow url={URL_PARAM} />);
    await list();
    const release = hold("/api/suggest-cues", { cues: ["brace"] });
    await userEvent.click(nameBtn("Squat"));
    await userEvent.click(within(panelOf("Squat")).getByRole("button", { name: "Suggest cues" }));
    const change = within(panelOf("Squat")).getByRole("button", { name: /^Change exercise/ }) as HTMLButtonElement;
    expect(change.disabled).toBe(true);
    release();
    await within(panelOf("Squat")).findByRole("textbox", { name: "Suggested cue 1" });
    await waitFor(() => expect(change.disabled).toBe(false));
  });

  test("(f) a single-exercise clip: a double click on Create sends one request", async () => {
    routes["/api/clip"] = () => ({ body: { source, result: { kind: "single", title: null, exercises: [archer] } } });
    render(<AddFlow url={URL_PARAM} />);
    const btn = await screen.findByRole("button", { name: "Create custom exercise" });
    const release = hold("/api/custom-exercise", created);
    await userEvent.dblClick(btn);
    fireEvent.click(btn);
    expect(calls("/api/custom-exercise")).toHaveLength(1);
    release();
    await screen.findByRole("heading", { name: "Archer Pull" });
    expect(calls("/api/custom-exercise")).toHaveLength(1);
  });

  test("Save is held while a create is in flight and comes back after", async () => {
    routes["/api/clip"] = () => workout([archer, ex("Barbell bench press")]);
    render(<AddFlow url={URL_PARAM} />);
    await list();
    await userEvent.click(nameBtn("Archer Pull"));
    const panel = panelOf("Archer Pull");
    await userEvent.click(within(panel).getAllByRole("button", { pressed: false })[0]);
    expect(saveButton().disabled).toBe(false);
    await userEvent.click(within(panel).getByRole("button", { name: /^Change exercise/ }));
    const release = hold("/api/custom-exercise", created);
    await startCreate("Archer Pull");
    expect(saveButton().disabled).toBe(true);
    fireEvent.click(saveButton());
    expect(calls("/api/save")).toHaveLength(0);
    release();
    await within(row("Archer Pull")).findByText("Archer Pull", { selector: ".row-chosen" });
    await waitFor(() => expect(saveButton().disabled).toBe(false));
  });

  test("Save is held while Suggest cues is in flight, so its cues are not dropped", async () => {
    routes["/api/clip"] = () => workout([ex("Squat"), ex("Barbell bench press")]);
    render(<AddFlow url={URL_PARAM} />);
    await list();
    expect(saveButton().disabled).toBe(false);
    const release = hold("/api/suggest-cues", { cues: ["brace"] });
    await userEvent.click(nameBtn("Squat"));
    await userEvent.click(within(panelOf("Squat")).getByRole("button", { name: "Suggest cues" }));
    expect(saveButton().disabled).toBe(true);
    release();
    await within(panelOf("Squat")).findByRole("textbox", { name: "Suggested cue 1" });
    await waitFor(() => expect(saveButton().disabled).toBe(false));
  });

  test("a failed create re-enables everything and shows the existing error", async () => {
    routes["/api/clip"] = () => workout([archer, ex("Barbell bench press")]);
    render(<AddFlow url={URL_PARAM} />);
    await list();
    const release = hold("/api/custom-exercise", { code: "bad-request" }, 400);
    await startCreate("Archer Pull");
    release();
    await within(panelOf("Archer Pull")).findByText(CREATE_FAILED);
    const panel = panelOf("Archer Pull");
    expect((within(panel).getByRole("button", { name: "Create custom exercise" }) as HTMLButtonElement).disabled).toBe(false);
    expect((within(panel).getByRole("textbox", { name: "Name" }) as HTMLInputElement).disabled).toBe(false);
    expect((within(panel).getByRole("searchbox", { name: "Search Hevy exercises" }) as HTMLInputElement).disabled).toBe(false);
    expect((within(panel).getByRole("button", { name: "Suggest cues" }) as HTMLButtonElement).disabled).toBe(false);
    expect((screen.getByRole("button", { name: "Remove Barbell bench press" }) as HTMLButtonElement).disabled).toBe(false);
    expect(calls("/api/custom-exercise")).toHaveLength(1);
  });

  test("a create that fails while its row is closed (and no row is open) opens the row, so the message is seen", async () => {
    render(<AddFlow url={URL_PARAM} />);
    await list();
    const release = hold("/api/custom-exercise", { code: "bad-request" }, 400);
    await startCreate("Archer Pull");
    await userEvent.click(nameBtn("Archer Pull")); // Archer Pull's row closes; no row is open
    expect(nameBtn("Archer Pull").getAttribute("aria-expanded")).toBe("false");
    release();
    await waitFor(() => expect(nameBtn("Archer Pull").getAttribute("aria-expanded")).toBe("true"));
    expect(panelOf("Archer Pull").hidden).toBe(false);
    expect(within(panelOf("Archer Pull")).getByText(CREATE_FAILED)).toBeTruthy();
  });

  test("a new clip load clears the locks, and the old request's late answer is ignored", async () => {
    routes["/api/clip"] = () => workout([ex("Barbell bench press"), archer]);
    const { rerender } = render(<AddFlow url={URL_PARAM} />);
    await list();
    const release = hold("/api/custom-exercise", created);
    await startCreate("Archer Pull");
    rerender(<AddFlow url={`${URL_PARAM}2`} />);
    await waitFor(() => expect(calls("/api/clip")).toHaveLength(2));
    await waitFor(() => expect(within(panelOf("Archer Pull")).getByRole("button", { name: "Create custom exercise" })).toBeTruthy());
    release();
    await new Promise((r) => setTimeout(r, 20));
    expect(within(row("Archer Pull")).getByText("Not in the Hevy app")).toBeTruthy();
    expect(within(row("Archer Pull")).queryByText("Archer Pull", { selector: ".row-chosen" })).toBeNull();
  });
});

describe("Suggest cues: exactly one request per card, cues added once", () => {
  test.each([
    ["(a) closing and reopening the row", async () => { await userEvent.click(nameBtn("Squat")); await userEvent.click(nameBtn("Squat")); }],
    ["(b) opening another row and coming back", async () => { await userEvent.click(nameBtn("Barbell bench press")); await userEvent.click(nameBtn("Squat")); }],
  ])("%s", async (_, away) => {
    render(<AddFlow url={URL_PARAM} />);
    await list();
    const release = hold("/api/suggest-cues", { cues: ["brace", "knees out"] });
    await userEvent.click(nameBtn("Squat"));
    await userEvent.click(within(panelOf("Squat")).getByRole("button", { name: "Suggest cues" }));
    await away();
    expect(within(panelOf("Squat")).getByText("Getting suggestions…")).toBeTruthy();
    hammer("Squat", /^Suggest cues$/);
    expect(calls("/api/suggest-cues")).toHaveLength(1);
    release();
    await within(panelOf("Squat")).findByRole("textbox", { name: "Suggested cue 2" });
    expect(within(panelOf("Squat")).getAllByRole("textbox", { name: /^Suggested cue/ })).toHaveLength(2);
    expect(calls("/api/suggest-cues")).toHaveLength(1);
  });

  test("(d) Suggest cues on a Choose one row → close → its quick choices are off until the cues land", async () => {
    render(<AddFlow url={URL_PARAM} />);
    await list();
    const release = hold("/api/suggest-cues", { cues: ["brace"] });
    await userEvent.click(nameBtn("Incline Press"));
    await userEvent.click(within(panelOf("Incline Press")).getByRole("button", { name: "Suggest cues" }));
    await userEvent.click(nameBtn("Incline Press"));
    const quick = within(within(row("Incline Press")).getByRole("group", { name: "Choose one" })).getAllByRole("button") as HTMLButtonElement[];
    for (const b of quick) expect(b.disabled).toBe(true);
    await userEvent.click(nameBtn("Incline Press"));
    hammer("Incline Press", /^Suggest cues$/);
    expect(calls("/api/suggest-cues")).toHaveLength(1);
    release();
    await within(panelOf("Incline Press")).findByRole("textbox", { name: "Suggested cue 1" });
    expect(within(panelOf("Incline Press")).getAllByRole("textbox", { name: /^Suggested cue/ })).toHaveLength(1);
    await userEvent.click(nameBtn("Incline Press"));
    const after = within(within(row("Incline Press")).getByRole("group", { name: "Choose one" })).getAllByRole("button") as HTMLButtonElement[];
    await waitFor(() => after.forEach((b) => expect(b.disabled).toBe(false)));
    expect(calls("/api/suggest-cues")).toHaveLength(1);
  });

  test("Suggest cues that fails while its row is closed opens the row", async () => {
    render(<AddFlow url={URL_PARAM} />);
    await list();
    const release = hold("/api/suggest-cues", {}, 500);
    await userEvent.click(nameBtn("Squat"));
    await userEvent.click(within(panelOf("Squat")).getByRole("button", { name: "Suggest cues" }));
    await userEvent.click(nameBtn("Squat"));
    release();
    await waitFor(() => expect(nameBtn("Squat").getAttribute("aria-expanded")).toBe("true"));
    expect(within(panelOf("Squat")).getByText("Couldn’t get suggestions. Try again.")).toBeTruthy();
    expect((within(panelOf("Squat")).getByRole("button", { name: "Suggest cues" }) as HTMLButtonElement).disabled).toBe(false);
  });
});
