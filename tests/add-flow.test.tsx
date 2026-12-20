// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import AddFlow from "@/app/add/AddFlow";
import templates from "./fixtures/templates.json";

const URL_PARAM = "https://www.tiktok.com/@coach/video/1?x=1&y=2";
const source = { url: "https://www.tiktok.com/@coach/video/1", handle: "coach", caption: "", overlays: [] };
const clip = (name: string, extra = {}) => ({
  source,
  result: { kind: "single", title: null, exercises: [{ name, cues: ["keep elbows in"], sets: null, reps: null, repRange: null, ...extra }] },
});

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
    "/api/save": () => ({ body: { routineId: "R1", title: "Barbell bench press" } }),
  };
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const saveBtn = () => screen.getByRole("button", { name: /save to new routine/i }) as HTMLButtonElement;
const saveBody = () => JSON.parse(String(fetchMock.mock.calls.find((c) => String(c[0]) === "/api/save")![1]!.body));

test("not connected: Connect link returns to this page and link", async () => {
  routes["/api/clip"] = () => ({ status: 401, body: { code: "reconnect" } });
  routes["/api/templates"] = () => ({ status: 401, body: { code: "reconnect" } });
  render(<AddFlow url={URL_PARAM} />);
  const link = await screen.findByRole("link", { name: "Connect Hevy" });
  expect(link.getAttribute("href")).toBe(`/api/oauth/start?returnTo=${encodeURIComponent(`/add?url=${encodeURIComponent(URL_PARAM)}`)}`);
});

const calls = (path: string) => fetchMock.mock.calls.filter((c) => String(c[0]) === path);

test("not connected: templates answers 401, so /api/clip is never requested", async () => {
  routes["/api/templates"] = () => ({ status: 401, body: { code: "reconnect" } });
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByRole("link", { name: "Connect Hevy" });
  expect(calls("/api/clip")).toHaveLength(0);
});

test("/api/clip is requested only after /api/templates has answered (one cookie writer at a time)", async () => {
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  const original = fetchMock.getMockImplementation()!;
  fetchMock.mockImplementation(async (input, init) => {
    if (String(input) === "/api/templates") await gate;
    return original(input, init);
  });
  try {
    render(<AddFlow url={URL_PARAM} />);
    await waitFor(() => expect(calls("/api/templates")).toHaveLength(1));
    await new Promise((r) => setTimeout(r, 20));
    expect(calls("/api/clip")).toHaveLength(0);
    await act(async () => release());
    await screen.findByRole("heading", { name: "Bench Press (Barbell)" });
    const order = fetchMock.mock.calls.map((c) => String(c[0]));
    expect(order.indexOf("/api/clip")).toBeGreaterThan(order.indexOf("/api/templates"));
  } finally {
    fetchMock.mockImplementation(original);
  }
});

test("pasted text: templates first, and a 401 from it never reaches /api/clip", async () => {
  routes["/api/templates"] = () => ({ status: 401, body: { code: "reconnect" } });
  render(<AddFlow url={null} paste />);
  await userEvent.type(screen.getByLabelText("Paste the workout text"), "3x10 bench press");
  await userEvent.click(screen.getByRole("button", { name: "Get the exercises" }));
  await screen.findByRole("link", { name: "Connect Hevy" });
  expect(calls("/api/templates")).toHaveLength(1);
  expect(calls("/api/clip")).toHaveLength(0);
});

test("pasted text: /api/clip goes after /api/templates", async () => {
  render(<AddFlow url={null} paste />);
  await userEvent.type(screen.getByLabelText("Paste the workout text"), "3x10 bench press");
  await userEvent.click(screen.getByRole("button", { name: "Get the exercises" }));
  await screen.findByRole("heading", { name: "Bench Press (Barbell)" });
  const order = fetchMock.mock.calls.map((c) => String(c[0]));
  expect(order.indexOf("/api/clip")).toBeGreaterThan(order.indexOf("/api/templates"));
});

test("a matched exercise is preselected and Save posts the expected request", async () => {
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByRole("heading", { name: "Bench Press (Barbell)" });
  expect(saveBtn().disabled).toBe(false);
  await userEvent.click(saveBtn());
  await screen.findByText(/Saved/);
  expect(saveBody()).toEqual({
    dest: "new",
    title: "Barbell bench press",
    source,
    exercises: [{ templateId: "A1B2C305", sets: 2, reps: 6, repRange: null, cues: ["keep elbows in"] }],
  });
});

test("an unmatched card keeps Save disabled until a candidate is picked", async () => {
  routes["/api/clip"] = () => ({ body: clip("Kettlebell bench press") });
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByRole("heading", { name: "Not in your Hevy exercises" });
  expect(saveBtn().disabled).toBe(true);
  await userEvent.click(screen.getByRole("button", { name: /^Bench Press \(Dumbbell\)/ }));
  expect(saveBtn().disabled).toBe(false);
  expect(screen.getByRole("heading", { name: "Bench Press (Dumbbell)" })).toBeTruthy();
  expect(screen.getByRole("button", { name: /^Change exercise/ })).toBeTruthy();
});

test("a failed save shows Hevy's message and keeps every edit", async () => {
  routes["/api/save"] = () => ({ status: 409, body: { code: "routine-limit", message: "Free accounts can have 4 routines" } });
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByRole("heading", { name: "Bench Press (Barbell)" });
  const sets = screen.getByLabelText("Sets");
  await userEvent.clear(sets);
  await userEvent.type(sets, "5");
  const cue = screen.getByLabelText("Cue 1");
  await userEvent.clear(cue);
  await userEvent.type(cue, "elbows tucked");
  await userEvent.click(screen.getByRole("button", { name: "Add a cue" }));
  await userEvent.type(screen.getByLabelText("Cue 2"), "pause on chest");
  await userEvent.click(saveBtn());
  expect(await screen.findByText("Free accounts can have 4 routines")).toBeTruthy();
  expect((screen.getByLabelText("Sets") as HTMLInputElement).value).toBe("5");
  expect((screen.getByLabelText("Cue 1") as HTMLInputElement).value).toBe("elbows tucked");
  expect((screen.getByLabelText("Cue 2") as HTMLInputElement).value).toBe("pause on chest");
  expect(saveBtn().disabled).toBe(false);
});

test("two taps on Save in the same tick send one request (the ref guard, not the disabled button)", async () => {
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByRole("heading", { name: "Bench Press (Barbell)" });
  const btn = saveBtn();
  await act(async () => {
    fireEvent.click(btn);
    fireEvent.click(btn);
  });
  await screen.findByText(/Saved/);
  expect(calls("/api/save")).toHaveLength(1);
});

test("a save answered OK with an unreadable body shows as saved, named by the routine name", async () => {
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByRole("heading", { name: "Bench Press (Barbell)" });
  fetchMock.mockImplementationOnce(async () => new Response("OK", { status: 200 })); // the next request is the save
  await userEvent.click(saveBtn());
  expect(await screen.findByText("Saved “Barbell bench press” to Hevy.")).toBeTruthy();
  expect(screen.queryByText(/Try again/)).toBeNull();
});

test("a card can be removed while there is more than one; the rest saves and the last card has no Remove", async () => {
  const ex = (name: string) => ({ name, cues: [], sets: null, reps: null, repRange: null });
  routes["/api/clip"] = () => ({ body: { source, result: { kind: "workout", title: "Push day", exercises: [ex("Barbell bench press"), ex("Archer Pull")] } } });
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByRole("list", { name: "2 exercises" }); // a workout shows as rows; Remove is on each row
  expect(saveBtn().disabled).toBe(true); // Archer Pull has no Hevy exercise yet
  const remove = screen.getByRole("button", { name: "Remove Archer Pull" });
  expect(remove.getAttribute("type")).toBe("button");
  expect(screen.getByRole("button", { name: "Remove Barbell bench press" })).toBeTruthy();
  await userEvent.click(remove);
  expect(screen.queryByText("In the video: Archer Pull")).toBeNull();
  expect(screen.queryByRole("button", { name: /^Remove Barbell/ })).toBeNull();
  expect(saveBtn().disabled).toBe(false);
  await userEvent.click(saveBtn());
  await screen.findByText(/Saved/);
  expect(saveBody().exercises.map((e: { templateId: string }) => e.templateId)).toEqual(["A1B2C305"]);
});

test("a single-exercise clip offers no Remove", async () => {
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByRole("heading", { name: "Bench Press (Barbell)" });
  expect(screen.queryByRole("button", { name: /^Remove (?!cue)/ })).toBeNull();
});

test("sets and reps are labelled 'not from the video' until edited", async () => {
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByRole("heading", { name: "Bench Press (Barbell)" });
  expect(screen.getAllByText("not from the video")).toHaveLength(2);
  await userEvent.type(screen.getByLabelText("Sets"), "4");
  await waitFor(() => expect(screen.getAllByText("not from the video")).toHaveLength(1));
  await userEvent.type(screen.getByLabelText("Reps"), "8"); // appends to the default 6
  expect(screen.queryByText("not from the video")).toBeNull();
});

test("the source line is shown as plain text, not an input", async () => {
  render(<AddFlow url={URL_PARAM} />);
  const line = await screen.findByText("From @coach on TikTok: https://www.tiktok.com/@coach/video/1");
  expect(line.closest("input,textarea,[contenteditable]")).toBeNull();
  expect(line.tagName).toBe("LI");
});

test("a link that cannot be read shows one plain line", async () => {
  routes["/api/clip"] = () => ({ status: 502, body: { code: "unknown" } });
  render(<AddFlow url={URL_PARAM} />);
  expect(await screen.findByText("Couldn’t read that link.")).toBeTruthy();
});

test("an unknown failure on a link offers the paste box and Try again for the same link", async () => {
  let n = 0;
  routes["/api/clip"] = () => (n++ === 0 ? { status: 502, body: { code: "unknown" } } : { body: clip("Barbell bench press") });
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByText("Couldn’t read that link.");
  expect(screen.getByLabelText("Paste the workout text")).toBeTruthy();
  const retry = screen.getByRole("button", { name: "Try again" });
  await act(async () => {
    fireEvent.click(retry);
    fireEvent.click(retry);
  });
  await screen.findByRole("heading", { name: "Bench Press (Barbell)" });
  expect(calls("/api/clip")).toHaveLength(2);
  expect(JSON.parse(String(calls("/api/clip")[1][1]!.body))).toEqual({ url: URL_PARAM });
});

test("Try again is not offered for the daily cap", async () => {
  routes["/api/clip"] = () => ({ status: 429, body: { code: "cap" } });
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByText("That’s 20 clips today. Come back tomorrow.");
  expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  expect(screen.queryByLabelText("Paste the workout text")).toBeNull();
});

test("busy shows the limit message with no paste box and no Try again", async () => {
  routes["/api/clip"] = () => ({ status: 429, body: { code: "busy" } });
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByText("Clip to Hevy has reached its limit for today. Try again tomorrow.");
  expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  expect(screen.queryByLabelText("Paste the workout text")).toBeNull();
  expect(screen.queryByRole("button", { name: "Try another link" })).toBeNull();
});

test("typing 0 into reps leaves reps blank in the saved request", async () => {
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByRole("heading", { name: "Bench Press (Barbell)" });
  await userEvent.clear(screen.getByLabelText("Reps"));
  await userEvent.type(screen.getByLabelText("Reps"), "0");
  expect((screen.getByLabelText("Reps") as HTMLInputElement).value).toBe("");
  await userEvent.click(saveBtn());
  await screen.findByText(/Saved/);
  expect(saveBody().exercises[0].reps).toBeNull();
});

const routineList = [
  { id: "R1", title: "Upper A", exerciseCount: 2, exercises: [{ exercise_template_id: "A1B2C305" }, { exercise_template_id: "X" }] },
  { id: "R2", title: "Legs", exerciseCount: 1, exercises: [{ exercise_template_id: "Y" }] },
];
const workoutClip = {
  source,
  result: {
    kind: "workout",
    title: "Push day",
    exercises: [
      { name: "Barbell bench press", cues: [], sets: null, reps: null, repRange: null },
      { name: "Incline bench press", cues: [], sets: null, reps: null, repRange: null },
    ],
  },
};
const dest = (name: RegExp) => screen.getByRole("radio", { name }) as HTMLInputElement;
const addBtn = () => screen.getByRole("button", { name: /add to routine/i }) as HTMLButtonElement;

test("single clip with routines defaults to adding to a routine; Add stays disabled until one is picked", async () => {
  routes["/api/routines"] = () => ({ body: { routines: routineList } });
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByRole("heading", { name: "Bench Press (Barbell)" });
  expect(dest(/add to a routine/i).checked).toBe(true);
  expect(dest(/new routine/i).checked).toBe(false);
  expect(screen.queryByLabelText("New routine name")).toBeNull();
  expect(addBtn().disabled).toBe(true);
  await userEvent.selectOptions(screen.getByLabelText("Routine"), "R2");
  expect(addBtn().disabled).toBe(false);
  await userEvent.click(addBtn());
  await screen.findByText(/Added to “Barbell bench press”/);
  expect(saveBody()).toEqual({
    dest: "existing",
    routineId: "R2",
    source,
    exercises: [{ templateId: "A1B2C305", sets: 2, reps: 6, repRange: null, cues: ["keep elbows in"] }],
  });
});

test("after saving a new routine: Open Hevy links to the routine Hevy created, next to Clip another", async () => {
  routes["/api/save"] = () => ({ body: { routineId: "948f55af-bc84-4732-9180-5949802c0442", title: "Barbell bench press" } });
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByRole("heading", { name: "Bench Press (Barbell)" });
  await userEvent.click(saveBtn());
  await screen.findByText(/Saved/);
  expect(screen.getByRole("link", { name: "Open Hevy" }).getAttribute("href")).toBe("https://hevy.com/routine/948f55af-bc84-4732-9180-5949802c0442");
  expect(screen.getByRole("link", { name: "Clip another" })).toBeTruthy();
});

test("after adding to a routine: Open Hevy links to the routine that was picked", async () => {
  routes["/api/routines"] = () => ({ body: { routines: [{ ...routineList[0], id: "1b2c3d4e-5f60-4718-8192-a3b4c5d6e7f8" }] } });
  routes["/api/save"] = () => ({ body: { title: "Upper A" } });
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByRole("heading", { name: "Bench Press (Barbell)" });
  await userEvent.selectOptions(screen.getByLabelText("Routine"), "1b2c3d4e-5f60-4718-8192-a3b4c5d6e7f8");
  await userEvent.click(addBtn());
  await screen.findByText(/Added to/);
  expect(screen.getByRole("link", { name: "Open Hevy" }).getAttribute("href")).toBe("https://hevy.com/routine/1b2c3d4e-5f60-4718-8192-a3b4c5d6e7f8");
});

test("after saving without a routine id in the answer, Open Hevy falls back to hevy.com", async () => {
  routes["/api/save"] = () => ({ body: { routineId: null, title: "Barbell bench press" } });
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByRole("heading", { name: "Bench Press (Barbell)" });
  await userEvent.click(saveBtn());
  await screen.findByText(/Saved/);
  expect(screen.getByRole("link", { name: "Open Hevy" }).getAttribute("href")).toBe("https://hevy.com/");
});

test("added to a routine with no title in the answer: the message names the chosen routine, not the new-routine field", async () => {
  routes["/api/routines"] = () => ({ body: { routines: routineList } });
  routes["/api/save"] = () => ({ body: {} });
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByRole("heading", { name: "Bench Press (Barbell)" });
  await userEvent.selectOptions(screen.getByLabelText("Routine"), "R2");
  await userEvent.click(addBtn());
  expect(await screen.findByText("Added to “Legs” in Hevy.")).toBeTruthy();
});

test("workout clip defaults to a new routine even when routines exist", async () => {
  routes["/api/routines"] = () => ({ body: { routines: routineList } });
  routes["/api/clip"] = () => ({ body: workoutClip });
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByRole("list", { name: "2 exercises" });
  expect(dest(/new routine/i).checked).toBe(true);
  expect(screen.getByLabelText("New routine name")).toBeTruthy();
});

test("no routines: only a new routine is offered", async () => {
  routes["/api/routines"] = () => ({ body: { routines: [] } });
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByRole("heading", { name: "Bench Press (Barbell)" });
  expect(screen.queryByRole("radio")).toBeNull();
  expect(saveBtn().disabled).toBe(false);
});

test("if the routine list cannot be loaded, a new routine can still be saved", async () => {
  routes["/api/routines"] = () => ({ status: 502, body: { code: "unknown" } });
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByRole("heading", { name: "Bench Press (Barbell)" });
  expect(screen.queryByRole("radio")).toBeNull();
  expect(saveBtn().disabled).toBe(false);
});

test("Hevy calls are sequential: routines are requested only after templates", async () => {
  routes["/api/routines"] = () => ({ body: { routines: routineList } });
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByRole("heading", { name: "Bench Press (Barbell)" });
  const order = fetchMock.mock.calls.map((c) => String(c[0]));
  expect(order.indexOf("/api/routines")).toBeGreaterThan(order.indexOf("/api/templates"));
});

test("picking a routine that already has the exercise warns on that card, and Add still works", async () => {
  routes["/api/routines"] = () => ({ body: { routines: routineList } });
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByRole("heading", { name: "Bench Press (Barbell)" });
  expect(screen.queryByText("Already in this routine")).toBeNull();
  await userEvent.selectOptions(screen.getByLabelText("Routine"), "R2");
  expect(screen.queryByText("Already in this routine")).toBeNull();
  await userEvent.selectOptions(screen.getByLabelText("Routine"), "R1");
  expect(screen.getByText("Already in this routine")).toBeTruthy();
  expect(addBtn().disabled).toBe(false);
  await userEvent.click(addBtn());
  await screen.findByText(/Added to/);
  expect(saveBody().routineId).toBe("R1");
});

test("a failed add keeps every edit and the chosen routine on screen", async () => {
  routes["/api/routines"] = () => ({ body: { routines: routineList } });
  routes["/api/save"] = () => ({ status: 404, body: { code: "not-found", message: "That routine is no longer in your Hevy account." } });
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByRole("heading", { name: "Bench Press (Barbell)" });
  await userEvent.selectOptions(screen.getByLabelText("Routine"), "R1");
  const sets = screen.getByLabelText("Sets");
  await userEvent.clear(sets);
  await userEvent.type(sets, "5");
  await userEvent.click(addBtn());
  expect(await screen.findByText("That routine is no longer in your Hevy account.")).toBeTruthy();
  expect((screen.getByLabelText("Sets") as HTMLInputElement).value).toBe("5");
  expect((screen.getByLabelText("Routine") as HTMLSelectElement).value).toBe("R1");
  expect(addBtn().disabled).toBe(false);
});

test("switching to a new routine keeps edits and shows the name box", async () => {
  routes["/api/routines"] = () => ({ body: { routines: routineList } });
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByRole("heading", { name: "Bench Press (Barbell)" });
  await userEvent.clear(screen.getByLabelText("Sets"));
  await userEvent.type(screen.getByLabelText("Sets"), "4");
  await userEvent.click(dest(/new routine/i));
  expect((screen.getByLabelText("New routine name") as HTMLInputElement).value).toBe("Barbell bench press");
  expect((screen.getByLabelText("Sets") as HTMLInputElement).value).toBe("4");
  expect(saveBtn().disabled).toBe(false);
});

const hintLine = (text: string) => screen.getByText(text);

test("an unpicked exercise explains why Save is off, and picking clears the reason", async () => {
  routes["/api/clip"] = () => ({ body: clip("Archer Pull") });
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByRole("heading", { name: "Not in your Hevy exercises" });
  expect(screen.getByText("Tap one below, or search.")).toBeTruthy();
  const line = hintLine('Pick or create the Hevy exercise for "Archer Pull".');
  expect(saveBtn().disabled).toBe(true);
  expect(saveBtn().getAttribute("aria-describedby")).toBe(line.id);
  expect(line.closest("[aria-live='polite']")).not.toBeNull();
  await userEvent.click(screen.getAllByRole("button", { pressed: false })[0]);
  expect(screen.queryByText('Pick or create the Hevy exercise for "Archer Pull".')).toBeNull();
  expect(saveBtn().disabled).toBe(false);
  expect(saveBtn().getAttribute("aria-describedby")).toBeNull();
  await userEvent.click(screen.getByRole("button", { name: /^Change exercise/ }));
  const chosen = screen.getByRole("button", { pressed: true });
  expect(chosen.textContent).toContain("Selected");
});

test("a blank routine name is named in the save bar", async () => {
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByRole("heading", { name: "Bench Press (Barbell)" });
  await userEvent.clear(screen.getByLabelText("New routine name"));
  expect(hintLine("Give the routine a name.")).toBeTruthy();
  expect(saveBtn().disabled).toBe(true);
});

test("several blockers show the first and a count", async () => {
  routes["/api/clip"] = () => ({ body: clip("Archer Pull") });
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByRole("heading", { name: "Not in your Hevy exercises" });
  await userEvent.clear(screen.getByLabelText("New routine name"));
  expect(hintLine('Pick or create the Hevy exercise for "Archer Pull". (+1 more)')).toBeTruthy();
});

test("after a failed save the error shows and the hint does not", async () => {
  routes["/api/save"] = () => ({ status: 409, body: { code: "routine-limit", message: "Free accounts can have 4 routines" } });
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByRole("heading", { name: "Bench Press (Barbell)" });
  await userEvent.click(saveBtn());
  expect(await screen.findByText("Free accounts can have 4 routines")).toBeTruthy();
  expect(screen.queryByText("Give the routine a name.")).toBeNull();
  expect(saveBtn().getAttribute("aria-describedby")).toBeNull();
});

test("a save error keeps priority over the hint even when the page becomes blocked", async () => {
  routes["/api/save"] = () => ({ status: 409, body: { code: "routine-limit", message: "Free accounts can have 4 routines" } });
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByRole("heading", { name: "Bench Press (Barbell)" });
  await userEvent.click(saveBtn());
  expect(await screen.findByText("Free accounts can have 4 routines")).toBeTruthy();
  await userEvent.clear(screen.getByLabelText("New routine name"));
  expect(saveBtn().disabled).toBe(true);
  expect(screen.getByText("Free accounts can have 4 routines")).toBeTruthy();
  expect(screen.queryByText("Give the routine a name.")).toBeNull();
  expect(saveBtn().getAttribute("aria-describedby")).toBeNull();
});

test("right after a tap the card says Selected without opening Change", async () => {
  routes["/api/clip"] = () => ({ body: clip("Archer Pull") });
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByRole("heading", { name: "Not in your Hevy exercises" });
  expect(screen.queryByText("Selected")).toBeNull();
  const option = screen.getAllByRole("button", { pressed: false })[0];
  const title = option.firstChild!.textContent!;
  await userEvent.click(option);
  expect(screen.getByRole("heading", { name: new RegExp(title.replace(/[()]/g, "\\$&")) })).toBeTruthy();
  expect(screen.getByText("Selected")).toBeTruthy();
});

test("an exercise the app matched itself is not tagged Selected", async () => {
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByRole("heading", { name: "Bench Press (Barbell)" });
  expect(screen.queryByText("Selected")).toBeNull();
});

// --- custom exercises -------------------------------------------------------
const archer = (extra = {}) => ({ body: clip("Archer Pull", { exerciseType: "bodyweight_reps", equipment: "none", muscleGroup: "upper_back", ...extra }) });
const created = { id: "CUSTOM1", title: "Archer Pull", type: "bodyweight_reps", primary_muscle_group: "upper_back", equipment: "none", is_custom: true };
const createCalls = () => fetchMock.mock.calls.filter((c) => String(c[0]) === "/api/custom-exercise");
const createBtn = () => screen.getByRole("button", { name: "Create custom exercise" }) as HTMLButtonElement;
const field = (label: string) => screen.getByLabelText(label) as HTMLInputElement | HTMLSelectElement;

test("an unmatched card offers creating the exercise under the video's name, prefilled from the guess", async () => {
  routes["/api/clip"] = () => archer();
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByRole("heading", { name: "Not in your Hevy exercises" });
  expect(field("Name").value).toBe("Archer Pull");
  expect(field("Type").value).toBe("bodyweight_reps");
  expect(field("Equipment").value).toBe("none");
  expect(field("Muscle group").value).toBe("upper_back");
  expect(screen.getByRole("option", { name: "Upper back" })).toBeTruthy();
  expect(screen.getByRole("option", { name: "No equipment" })).toBeTruthy();
  expect(screen.queryByText(/upper_back/)).toBeNull();
  expect(screen.getAllByText("our guess, check it")).toHaveLength(3);
  await userEvent.selectOptions(field("Muscle group"), "lats");
  expect(screen.getAllByText("our guess, check it")).toHaveLength(2);
  expect(createCalls()).toHaveLength(0); // nothing is created until the button is tapped
  expect(screen.getByText("Tap one below, or search.")).toBeTruthy(); // the pick list is still offered
});

test("candidate details in the pick list use plain words", async () => {
  routes["/api/clip"] = () => archer();
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByRole("heading", { name: "Not in your Hevy exercises" });
  expect(document.body.textContent).not.toMatch(/[a-z]_[a-z]/);
});

test("tapping create posts the edited fields, then the card uses the new exercise and Save sends its id", async () => {
  routes["/api/clip"] = () => archer();
  routes["/api/custom-exercise"] = () => ({ body: { template: created } });
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByRole("heading", { name: "Not in your Hevy exercises" });
  expect(saveBtn().disabled).toBe(true);
  await userEvent.clear(field("Name"));
  await userEvent.type(field("Name"), "  Archer Pull  ");
  await userEvent.click(createBtn());
  await screen.findByRole("heading", { name: "Archer Pull" });
  expect(JSON.parse(String(createCalls()[0][1]!.body))).toEqual({ title: "Archer Pull", exercise_type: "bodyweight_reps", equipment_category: "none", muscle_group: "upper_back" });
  expect(screen.getByText("Selected")).toBeTruthy();
  expect(saveBtn().disabled).toBe(false);
  await userEvent.click(saveBtn());
  await screen.findByText(/Saved/);
  expect(saveBody().exercises[0].templateId).toBe("CUSTOM1");
});

test("the new exercise joins the search list", async () => {
  routes["/api/clip"] = () => archer();
  routes["/api/custom-exercise"] = () => ({ body: { template: { ...created, title: "Zebra Crawl Special" } } });
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByRole("heading", { name: "Not in your Hevy exercises" });
  await userEvent.click(createBtn());
  await screen.findByRole("heading", { name: "Zebra Crawl Special" });
  await userEvent.click(screen.getByRole("button", { name: /^Change exercise/ }));
  await userEvent.type(screen.getByLabelText("Search Hevy exercises"), "zebra crawl");
  expect(screen.getAllByRole("button", { name: /Zebra Crawl Special/ }).length).toBeGreaterThan(0);
});

test("a second tap while the request is in flight does nothing", async () => {
  routes["/api/clip"] = () => archer();
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByRole("heading", { name: "Not in your Hevy exercises" });
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  fetchMock.mockImplementationOnce(async () => {
    await gate;
    return new Response(JSON.stringify({ template: created }), { status: 200 });
  });
  const btn = createBtn();
  await userEvent.click(btn);
  await userEvent.click(btn);
  release();
  await screen.findByRole("heading", { name: "Archer Pull" });
  expect(createCalls()).toHaveLength(1);
});

test("a missing guess starts on Choose…, and create waits until all three are chosen", async () => {
  routes["/api/clip"] = () => archer({ equipment: null, muscleGroup: null });
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByRole("heading", { name: "Not in your Hevy exercises" });
  expect(field("Equipment").value).toBe("");
  expect((field("Equipment") as HTMLSelectElement).options[0].text).toBe("Choose…");
  expect(createBtn().disabled).toBe(true);
  expect(screen.getByText("Choose the equipment and muscle group to create it.")).toBeTruthy();
  expect(screen.getAllByText("our guess, check it")).toHaveLength(1);
  await userEvent.selectOptions(field("Equipment"), "none");
  expect(createBtn().disabled).toBe(true);
  await userEvent.selectOptions(field("Muscle group"), "lats");
  expect(createBtn().disabled).toBe(false);
});

test("an empty name or one over 100 characters cannot be created", async () => {
  routes["/api/clip"] = () => archer();
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByRole("heading", { name: "Not in your Hevy exercises" });
  await userEvent.clear(field("Name"));
  expect(createBtn().disabled).toBe(true);
  expect(field("Name").getAttribute("maxlength")).toBe("100");
});

test("a name that is already in the Hevy list is not created twice", async () => {
  routes["/api/clip"] = () => archer();
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByRole("heading", { name: "Not in your Hevy exercises" });
  await userEvent.clear(field("Name"));
  await userEvent.type(field("Name"), "bench press (barbell)");
  expect(createBtn().disabled).toBe(true);
  expect(screen.getByText(/already in your Hevy exercises/)).toBeTruthy();
});

test("Hevy's custom exercise limit shows its message, keeps edits, and the pick list still works", async () => {
  routes["/api/clip"] = () => archer();
  routes["/api/custom-exercise"] = () => ({ status: 409, body: { code: "custom-exercise-limit", message: "Free accounts can have 1 custom exercise" } });
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByRole("heading", { name: "Not in your Hevy exercises" });
  await userEvent.selectOptions(field("Muscle group"), "lats");
  await userEvent.click(createBtn());
  await screen.findByText("Free accounts can have 1 custom exercise");
  expect(screen.getByText("You can still pick an existing exercise below.")).toBeTruthy();
  expect(field("Muscle group").value).toBe("lats");
  expect(field("Name").value).toBe("Archer Pull");
  await userEvent.click(screen.getAllByRole("button", { pressed: false })[0]);
  expect(saveBtn().disabled).toBe(false);
});

test("another create failure shows one plain line, keeps edits, and can be retried", async () => {
  routes["/api/clip"] = () => archer();
  let n = 0;
  routes["/api/custom-exercise"] = () => (n++ === 0 ? { status: 502, body: { code: "unknown" } } : { body: { template: created } });
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByRole("heading", { name: "Not in your Hevy exercises" });
  await userEvent.click(createBtn());
  await screen.findByText("Couldn’t create the exercise in Hevy. Your edits are still here. Try again.");
  expect(field("Name").value).toBe("Archer Pull");
  await userEvent.click(createBtn());
  await screen.findByRole("heading", { name: "Archer Pull" });
  expect(createCalls()).toHaveLength(2);
});

const LIMIT = "Free accounts can have 4 routines";
const INSTEAD = "You can add this to one of your routines instead. Choose one below.";

test("a routine limit on save switches to Add to routine, says so, focuses the picker and keeps edits", async () => {
  routes["/api/routines"] = () => ({ body: { routines: routineList } });
  routes["/api/save"] = () => ({ status: 409, body: { code: "routine-limit", message: LIMIT } });
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByRole("heading", { name: "Bench Press (Barbell)" });
  await userEvent.click(dest(/new routine/i));
  await userEvent.type(screen.getByLabelText("New routine name"), "x");
  await userEvent.clear(screen.getByLabelText("Sets"));
  await userEvent.type(screen.getByLabelText("Sets"), "6");
  await userEvent.clear(screen.getByLabelText("Cue 1"));
  await userEvent.type(screen.getByLabelText("Cue 1"), "squeeze");
  await userEvent.click(saveBtn());
  await screen.findByText(LIMIT);
  expect(screen.getByText(INSTEAD)).toBeTruthy();
  expect(dest(/add to a routine/i).checked).toBe(true);
  expect(document.activeElement).toBe(screen.getByLabelText("Routine"));
  expect((screen.getByLabelText("Sets") as HTMLInputElement).value).toBe("6");
  expect((screen.getByLabelText("Cue 1") as HTMLInputElement).value).toBe("squeeze");
  await userEvent.selectOptions(screen.getByLabelText("Routine"), "R1");
  expect(screen.queryByText(LIMIT)).toBeNull();
  expect(screen.queryByText(INSTEAD)).toBeNull();
  expect(addBtn().disabled).toBe(false);
});

test("a routine limit with no routines does not switch and shows Hevy's message alone", async () => {
  routes["/api/save"] = () => ({ status: 409, body: { code: "routine-limit", message: LIMIT } });
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByRole("heading", { name: "Bench Press (Barbell)" });
  await userEvent.click(saveBtn());
  await screen.findByText(LIMIT);
  expect(screen.queryByText(INSTEAD)).toBeNull();
  expect(screen.queryByRole("radio")).toBeNull();
  expect(screen.getByLabelText("New routine name")).toBeTruthy();
});

test("while a create is in flight the pick list is disabled; the result then selects the new exercise", async () => {
  routes["/api/clip"] = () => archer();
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByRole("heading", { name: "Not in your Hevy exercises" });
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  fetchMock.mockImplementationOnce(async () => {
    await gate;
    return new Response(JSON.stringify({ template: created }), { status: 200 });
  });
  await userEvent.click(createBtn());
  const candidates = screen.getAllByRole("button", { pressed: false }) as HTMLButtonElement[];
  expect(candidates.length).toBeGreaterThan(0);
  for (const c of candidates) expect(c.disabled).toBe(true);
  expect((screen.getByLabelText("Search Hevy exercises") as HTMLInputElement).disabled).toBe(true);
  await act(async () => release());
  await screen.findByRole("heading", { name: "Archer Pull" });
});

test("two clicks in the same tick send one request (the ref guard, not the disabled button)", async () => {
  routes["/api/clip"] = () => archer();
  routes["/api/custom-exercise"] = () => ({ body: { template: created } });
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByRole("heading", { name: "Not in your Hevy exercises" });
  const btn = createBtn();
  await act(async () => {
    fireEvent.click(btn);
    fireEvent.click(btn);
  });
  await screen.findByRole("heading", { name: "Archer Pull" });
  expect(createCalls()).toHaveLength(1);
});

test("a create with no response says to check Hevy before retrying", async () => {
  routes["/api/clip"] = () => archer();
  routes["/api/custom-exercise"] = () => {
    throw new Error("network");
  };
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByRole("heading", { name: "Not in your Hevy exercises" });
  await userEvent.click(createBtn());
  await screen.findByText("Couldn't reach Hevy. Check your exercise list in the Hevy app before trying again, so it isn't created twice.");
});

test("the guess note is tied to its select", async () => {
  routes["/api/clip"] = () => archer();
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByRole("heading", { name: "Not in your Hevy exercises" });
  for (const l of ["Type", "Equipment", "Muscle group"]) {
    const id = field(l).getAttribute("aria-describedby")!;
    expect(document.getElementById(id)!.textContent).toBe("our guess, check it");
  }
  await userEvent.selectOptions(field("Type"), "reps_only");
  expect(field("Type").getAttribute("aria-describedby")).toBeNull();
});

test("a 400 bad-request shows a fixed plain message, not Hevy's text, and keeps edits", async () => {
  routes["/api/routines"] = () => ({ body: { routines: routineList } });
  routes["/api/save"] = () => ({ status: 400, body: { code: "bad-request", message: "Expected object, received null" } });
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByRole("heading", { name: "Bench Press (Barbell)" });
  await userEvent.selectOptions(screen.getByLabelText("Routine"), "R1");
  const sets = screen.getByLabelText("Sets");
  await userEvent.clear(sets);
  await userEvent.type(sets, "5");
  await userEvent.click(addBtn());
  expect(await screen.findByText("Hevy didn't accept that. Nothing was changed.")).toBeTruthy();
  expect(screen.queryByText(/Expected object/)).toBeNull();
  expect((screen.getByLabelText("Sets") as HTMLInputElement).value).toBe("5");
  expect((screen.getByLabelText("Routine") as HTMLSelectElement).value).toBe("R1");
});

test("creating after picking a candidate and tapping Change ends on the new exercise, and Save uses its id", async () => {
  routes["/api/clip"] = () => archer();
  routes["/api/custom-exercise"] = () => ({ body: { template: created } });
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByRole("heading", { name: "Not in your Hevy exercises" });
  await userEvent.click(screen.getAllByRole("button", { pressed: false })[0]);
  await userEvent.click(screen.getByRole("button", { name: /^Change exercise/ }));
  await userEvent.click(createBtn());
  await screen.findByRole("heading", { name: "Archer Pull" });
  expect(screen.getByText("Selected")).toBeTruthy();
  await userEvent.click(saveBtn());
  await screen.findByText(/Saved/);
  expect(saveBody().exercises[0].templateId).toBe("CUSTOM1");
});

test("choosing a routine clears the routine-limit message but not a reconnect notice", async () => {
  routes["/api/routines"] = () => ({ body: { routines: routineList } });
  routes["/api/save"] = () => ({ status: 401, body: { code: "reconnect" } });
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByRole("heading", { name: "Bench Press (Barbell)" });
  await userEvent.selectOptions(screen.getByLabelText("Routine"), "R1");
  await userEvent.click(addBtn());
  await screen.findByText(/needs you to connect again/);
  await userEvent.selectOptions(screen.getByLabelText("Routine"), "R2");
  expect(screen.getByText(/needs you to connect again/)).toBeTruthy();
});

test("switching back to New routine by hand clears the routine-limit message and note", async () => {
  routes["/api/routines"] = () => ({ body: { routines: routineList } });
  routes["/api/save"] = () => ({ status: 409, body: { code: "routine-limit", message: LIMIT } });
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByRole("heading", { name: "Bench Press (Barbell)" });
  await userEvent.click(dest(/new routine/i));
  await userEvent.click(saveBtn());
  await screen.findByText(INSTEAD);
  await userEvent.click(dest(/new routine/i));
  expect(screen.queryByText(INSTEAD)).toBeNull();
  expect(screen.queryByText(LIMIT)).toBeNull();
});

describe("suggest cues", () => {
  const noCues = () => ({ body: clip("Barbell bench press", { cues: [] }) });
  const three = ["Brace your core", "Keep your chest up", "Control the way down"];
  const suggestBtn = () => screen.getByRole("button", { name: "Suggest cues" }) as HTMLButtonElement;
  const suggestCalls = () => fetchMock.mock.calls.filter((c) => String(c[0]) === "/api/suggest-cues");

  beforeEach(() => {
    routes["/api/clip"] = noCues;
    routes["/api/suggest-cues"] = () => ({ body: { cues: three } });
  });

  test("the button is absent when the card has cues, and nothing is sent to the model on load", async () => {
    routes["/api/clip"] = () => ({ body: clip("Barbell bench press") });
    render(<AddFlow url={URL_PARAM} />);
    await screen.findByRole("heading", { name: "Bench Press (Barbell)" });
    expect(screen.queryByRole("button", { name: "Suggest cues" })).toBeNull();
    expect(suggestCalls()).toHaveLength(0);
  });

  test("shown on a card with no cues, sends only the chosen exercise title, then lists labelled, editable cues and hides the button", async () => {
    render(<AddFlow url={URL_PARAM} />);
    await screen.findByRole("heading", { name: "Bench Press (Barbell)" });
    expect(suggestCalls()).toHaveLength(0);
    await userEvent.click(suggestBtn());
    await screen.findByText("Suggested by the app, not from the video");
    expect(suggestCalls()).toHaveLength(1);
    expect(JSON.parse(String(suggestCalls()[0][1]!.body))).toEqual({ exerciseTitle: "Bench Press (Barbell)" });
    expect(screen.queryByRole("button", { name: "Suggest cues" })).toBeNull();
    expect((screen.getByLabelText("Suggested cue 1") as HTMLInputElement).value).toBe(three[0]);
    await userEvent.click(screen.getByRole("button", { name: "Remove suggested cue 3" }));
    expect(screen.queryByLabelText("Suggested cue 3")).toBeNull();
  });

  test("an edited suggested cue is saved with 'Suggested: ' once; the source line stays last", async () => {
    render(<AddFlow url={URL_PARAM} />);
    await screen.findByRole("heading", { name: "Bench Press (Barbell)" });
    await userEvent.click(suggestBtn());
    const first = await screen.findByLabelText("Suggested cue 1");
    await userEvent.clear(first);
    await userEvent.type(first, "Brace hard");
    await userEvent.click(saveBtn());
    await screen.findByText(/Saved/);
    expect(saveBody().exercises[0].cues).toEqual(["Suggested: Brace hard", `Suggested: ${three[1]}`, `Suggested: ${three[2]}`]);
  });

  test("an empty list shows 'No suggestions for this one.' and keeps the button", async () => {
    routes["/api/suggest-cues"] = () => ({ body: { cues: [] } });
    render(<AddFlow url={URL_PARAM} />);
    await screen.findByRole("heading", { name: "Bench Press (Barbell)" });
    await userEvent.click(suggestBtn());
    expect(await screen.findByText("No suggestions for this one.")).toBeTruthy();
    expect(suggestBtn().disabled).toBe(false);
  });

  test.each([
    [502, { code: "unknown" }, "Couldn’t get suggestions. Try again."],
    [429, { code: "cap" }, "That’s 20 clips today. Come back tomorrow."],
    [429, { code: "busy" }, "Clip to Hevy has reached its limit for today. Try again tomorrow."],
  ])("status %i shows one plain line and keeps other edits", async (status, body, line) => {
    routes["/api/suggest-cues"] = () => ({ status, body });
    render(<AddFlow url={URL_PARAM} />);
    await screen.findByRole("heading", { name: "Bench Press (Barbell)" });
    await userEvent.type(screen.getByLabelText("Sets"), "4");
    await userEvent.click(suggestBtn());
    expect(await screen.findByText(line)).toBeTruthy();
    expect((screen.getByLabelText("Sets") as HTMLInputElement).value).toBe("24");
    expect(suggestBtn().disabled).toBe(false);
  });

  test("a network failure shows the same plain line", async () => {
    routes["/api/suggest-cues"] = () => {
      throw new Error("offline");
    };
    render(<AddFlow url={URL_PARAM} />);
    await screen.findByRole("heading", { name: "Bench Press (Barbell)" });
    await userEvent.click(suggestBtn());
    expect(await screen.findByText("Couldn’t get suggestions. Try again.")).toBeTruthy();
  });

  test("while loading the button is disabled and busy, status is announced, and a same-tick double click sends one request", async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    render(<AddFlow url={URL_PARAM} />);
    await screen.findByRole("heading", { name: "Bench Press (Barbell)" });
    const original = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation(async (input, init) => {
      if (String(input) === "/api/suggest-cues") await gate;
      return original(input, init);
    });
    const btn = suggestBtn();
    act(() => {
      btn.click();
      btn.click();
    });
    await waitFor(() => expect(suggestBtn().disabled).toBe(true));
    expect(suggestBtn().getAttribute("aria-busy")).toBe("true");
    expect(document.querySelector('[aria-live="polite"]')?.textContent).toContain("Getting suggestions");
    expect(suggestCalls()).toHaveLength(1);
    release();
    await screen.findByText("Suggested by the app, not from the video");
    expect(suggestCalls()).toHaveLength(1);
  });

  test("a long exercise name is cut to the server's 100-character limit", async () => {
    routes["/api/clip"] = () => ({ body: clip("Kettlebell " + "x".repeat(150), { cues: [] }) });
    render(<AddFlow url={URL_PARAM} />);
    await screen.findByRole("heading", { name: "Not in your Hevy exercises" });
    await userEvent.click(suggestBtn());
    await screen.findByText("Suggested by the app, not from the video");
    expect(JSON.parse(String(suggestCalls()[0][1]!.body)).exerciseTitle).toHaveLength(100);
  });
});

const withCreated = (list = templates) => [...list, created];

test("a 502 after Hevy created it: the refetched list has it, so the card selects it with no error and one request", async () => {
  routes["/api/clip"] = () => archer();
  routes["/api/custom-exercise"] = () => ({ status: 502, body: { code: "unknown" } });
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByRole("heading", { name: "Not in your Hevy exercises" });
  routes["/api/templates"] = () => ({ body: { templates: withCreated() } });
  await userEvent.click(createBtn());
  await screen.findByRole("heading", { name: "Archer Pull" });
  expect(screen.getByText("Selected")).toBeTruthy();
  expect(screen.queryByText(/Couldn’t create|created twice/)).toBeNull();
  expect(createCalls()).toHaveLength(1);
});

test("a 502 and the refetched list lacks it: the existing error shows", async () => {
  routes["/api/clip"] = () => archer();
  routes["/api/custom-exercise"] = () => ({ status: 502, body: { code: "unknown" } });
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByRole("heading", { name: "Not in your Hevy exercises" });
  await userEvent.click(createBtn());
  await screen.findByText("Couldn’t create the exercise in Hevy. Your edits are still here. Try again.");
  expect(fetchMock.mock.calls.filter((c) => String(c[0]) === "/api/templates")).toHaveLength(2);
});

test("created but not found anywhere: the exact message, and Create stays off", async () => {
  routes["/api/clip"] = () => archer();
  routes["/api/custom-exercise"] = () => ({ body: { template: null, created: true } });
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByRole("heading", { name: "Not in your Hevy exercises" });
  await userEvent.click(createBtn());
  await screen.findByText("Created in Hevy, but we couldn't find it yet. Reload this page and pick it from the list.");
  expect(createBtn().disabled).toBe(true);
  await userEvent.click(createBtn());
  expect(createCalls()).toHaveLength(1);
});

test("created with no id but the refetch finds it: selected", async () => {
  routes["/api/clip"] = () => archer();
  routes["/api/custom-exercise"] = () => ({ body: { template: null, created: true } });
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByRole("heading", { name: "Not in your Hevy exercises" });
  routes["/api/templates"] = () => ({ body: { templates: withCreated() } });
  await userEvent.click(createBtn());
  await screen.findByRole("heading", { name: "Archer Pull" });
});

test("no response from the network but the refetch finds it: selected without the created-twice warning", async () => {
  routes["/api/clip"] = () => archer();
  routes["/api/custom-exercise"] = () => {
    throw new Error("network");
  };
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByRole("heading", { name: "Not in your Hevy exercises" });
  routes["/api/templates"] = () => ({ body: { templates: withCreated() } });
  await userEvent.click(createBtn());
  await screen.findByRole("heading", { name: "Archer Pull" });
  expect(screen.queryByText(/created twice/)).toBeNull();
});

const NOT_FOUND = "Created in Hevy, but we couldn't find it yet. Reload this page and pick it from the list.";

test("created but not found, then picking another exercise and tapping Change: Create stays off with the message, and nothing is sent again", async () => {
  routes["/api/clip"] = () => archer();
  routes["/api/custom-exercise"] = () => ({ body: { template: null, created: true } });
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByRole("heading", { name: "Not in your Hevy exercises" });
  await userEvent.click(createBtn());
  await screen.findByText(NOT_FOUND);
  await userEvent.click(screen.getAllByRole("button", { pressed: false })[0]);
  expect(screen.queryByRole("button", { name: "Create custom exercise" })).toBeNull(); // the form is gone while an exercise is chosen
  await userEvent.click(screen.getByRole("button", { name: /^Change exercise/ }));
  expect(field("Name").value).toBe("Archer Pull");
  expect(createBtn().disabled).toBe(true);
  expect(screen.getByText(NOT_FOUND)).toBeTruthy();
  await userEvent.click(createBtn());
  expect(createCalls()).toHaveLength(1);
});

test("created but not found on one card: another card with the same name in any case has Create off with the message; a new name turns it on", async () => {
  const ex = (name: string) => ({ name, cues: [], sets: null, reps: null, repRange: null, exerciseType: "bodyweight_reps", equipment: "none", muscleGroup: "upper_back" });
  routes["/api/clip"] = () => ({ body: { source, result: { kind: "workout", title: "Pull day", exercises: [ex("Archer Pull"), ex("ARCHER PULL")] } } });
  routes["/api/custom-exercise"] = () => ({ body: { template: null, created: true } });
  render(<AddFlow url={URL_PARAM} />);
  // A workout shows as rows and one card is shown at a time (role queries see only the open one), so the two cards
  // are checked one after the other; a row's card stays mounted once opened.
  await screen.findByRole("list", { name: "2 exercises" });
  await userEvent.click(screen.getByRole("button", { name: "Archer Pull" }));
  expect(createBtn().disabled).toBe(false);
  await userEvent.click(createBtn());
  await screen.findByText(NOT_FOUND);
  expect(createBtn().disabled).toBe(true);
  await userEvent.click(screen.getByRole("button", { name: "ARCHER PULL" }));
  expect(screen.getAllByRole("button", { name: "Create custom exercise" })).toHaveLength(1);
  expect(createBtn().disabled).toBe(true);
  expect(screen.getAllByText(NOT_FOUND)).toHaveLength(2); // on both cards
  await userEvent.click(createBtn());
  expect(createCalls()).toHaveLength(1);
  const secondName = screen.getByRole("textbox", { name: "Name" });
  await userEvent.clear(secondName);
  await userEvent.type(secondName, "Archer Pull Wide");
  expect(createBtn().disabled).toBe(false);
  expect(screen.getAllByText(NOT_FOUND)).toHaveLength(1);
  await userEvent.click(screen.getByRole("button", { name: "Archer Pull" })); // back to the first card
  expect(createBtn().disabled).toBe(true);
  expect(screen.getByRole("textbox", { name: "Name" })).not.toBe(secondName);
});

describe("the renewal gate", () => {
  beforeEach(() => {
    routes["/api/me"] = () => ({ body: { connected: true, username: "lifter" } });
    routes["/api/routines"] = () => ({ body: { routines: [] } });
  });

  test("no /api/templates, /api/clip or /api/routines request starts before /api/me has answered", async () => {
    let release!: () => void;
    const held = new Promise<void>((r) => (release = r));
    const original = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation(async (input, init) => {
      if (String(input) === "/api/me") await held;
      return original(input, init);
    });
    try {
      render(<AddFlow url={URL_PARAM} />);
      await waitFor(() => expect(calls("/api/me")).toHaveLength(1));
      await new Promise((r) => setTimeout(r, 20));
      expect(fetchMock.mock.calls.map((c) => String(c[0]))).toEqual(["/api/me"]);
      await act(async () => release());
      await screen.findByRole("heading", { name: "Bench Press (Barbell)" });
      expect(fetchMock.mock.calls.map((c) => String(c[0]))).toEqual(["/api/me", "/api/templates", "/api/clip", "/api/routines"]);
    } finally {
      fetchMock.mockImplementation(original);
    }
  });

  test("the gate says not connected: the Connect path shows exactly as before, and no data call is made", async () => {
    routes["/api/me"] = () => ({ body: { connected: false } });
    render(<AddFlow url={URL_PARAM} />);
    const link = await screen.findByRole("link", { name: "Connect Hevy" });
    expect(link.getAttribute("href")).toBe(`/api/oauth/start?returnTo=${encodeURIComponent(`/add?url=${encodeURIComponent(URL_PARAM)}`)}`);
    expect(screen.getByText("Connect Hevy to continue. You’ll come back to this link.")).toBeTruthy();
    expect(calls("/api/templates")).toHaveLength(0);
    expect(calls("/api/clip")).toHaveLength(0);
  });

  test.each(["/api/templates", "/api/clip", "/api/routines"])(
    "%s answers reconnect, the gate still says connected: retried once and the page ends ready",
    async (path) => {
      const ok = routes[path];
      let n = 0;
      routes[path] = (init) => (n++ === 0 ? { status: 401, body: { code: "reconnect" } } : ok(init));
      render(<AddFlow url={URL_PARAM} />);
      await screen.findByRole("heading", { name: "Bench Press (Barbell)" });
      expect(calls(path)).toHaveLength(2);
      expect(calls("/api/me")).toHaveLength(2);
      expect(screen.queryByRole("link", { name: "Connect Hevy" })).toBeNull();
    },
  );

  test("a data call answers reconnect and the gate then says not connected: the Connect path shows", async () => {
    let n = 0;
    routes["/api/me"] = () => ({ body: n++ === 0 ? { connected: true, username: "lifter" } : { connected: false } });
    routes["/api/templates"] = () => ({ status: 401, body: { code: "reconnect" } });
    render(<AddFlow url={URL_PARAM} />);
    await screen.findByRole("link", { name: "Connect Hevy" });
    expect(calls("/api/templates")).toHaveLength(1);
    expect(calls("/api/clip")).toHaveLength(0);
  });

  test("Save stopped at the token step (stage token) is retried once and saves", async () => {
    let n = 0;
    routes["/api/save"] = () =>
      n++ === 0 ? { status: 401, body: { code: "reconnect", stage: "token" } } : { body: { routineId: "R1", title: "Barbell bench press" } };
    render(<AddFlow url={URL_PARAM} />);
    await screen.findByRole("heading", { name: "Bench Press (Barbell)" });
    await userEvent.click(saveBtn());
    expect(await screen.findByText("Saved “Barbell bench press” to Hevy.")).toBeTruthy();
    expect(calls("/api/save")).toHaveLength(2);
  });

  test("Save that failed after the write was sent is not retried", async () => {
    routes["/api/save"] = () => ({ status: 401, body: { code: "reconnect" } });
    render(<AddFlow url={URL_PARAM} />);
    await screen.findByRole("heading", { name: "Bench Press (Barbell)" });
    await userEvent.click(saveBtn());
    expect(await screen.findByText(/Hevy needs you to connect again\./)).toBeTruthy();
    expect(calls("/api/save")).toHaveLength(1);
  });
});
