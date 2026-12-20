// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import AddFlow from "@/app/add/AddFlow";
import ConnectionPanel from "@/app/ConnectionPanel";
import PasteForm from "@/app/PasteForm";
import templates from "./fixtures/templates.json";
import { readFileSync } from "node:fs";

let search = "";
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(search) }));
import AddRoute from "@/app/add/AddRoute";

const URL_PARAM = "https://www.tiktok.com/@coach/video/1";
const source = { url: URL_PARAM, handle: "coach", caption: "", overlays: [] };
const ex = (name: string, extra = {}) => ({ name, cues: [], sets: null, reps: null, repRange: null, ...extra });
const workout = (exercises: unknown[]) => ({ body: { source, result: { kind: "workout", title: "Push day", exercises } } });

type Handler = (init?: RequestInit) => { status?: number; body: unknown };
let routes: Record<string, Handler>;
const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
  const h = routes[String(input)];
  if (!h) throw new Error(`unexpected fetch ${String(input)}`);
  const { status = 200, body } = h(init);
  return new Response(JSON.stringify(body), { status });
});

beforeEach(() => {
  search = "";
  fetchMock.mockClear();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }));
  routes = {
    "/api/templates": () => ({ body: { templates } }),
    "/api/clip": () => workout([ex("Barbell bench press", { cues: ["keep elbows in"] }), ex("Squat", { sets: 3, reps: 5 }), ex("Archer Pull")]),
    "/api/routines": () => ({ body: { routines: [] } }),
    "/api/suggest-cues": () => ({ body: { cues: ["brace", "knees out"] } }),
  };
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const nameBtn = (n: string) => screen.getByRole("button", { name: n });
const panelOf = (n: string) => document.getElementById(nameBtn(n).getAttribute("aria-controls")!)!;
const ready = () => screen.findByRole("list", { name: /exercises?$/ });

// ---- 1. the link box ----
test("the link box takes text, not a URL type, and keeps the phone keyboard hints", () => {
  render(<PasteForm />);
  const input = screen.getByLabelText("TikTok link") as HTMLInputElement;
  expect(input.type).toBe("text");
  expect(input.required).toBe(true);
  expect(input.getAttribute("inputmode")).toBe("url");
  expect(input.getAttribute("autocapitalize")).toBe("none");
  expect(input.getAttribute("autocorrect")).toBe("off");
  expect(input.getAttribute("spellcheck")).toBe("false");
  expect(input.getAttribute("enterkeyhint")).toBe("go");
  const form = input.closest("form")!;
  expect(form.getAttribute("action")).toBe("/add");
  expect(form.getAttribute("method")).toBe("get");
});

test("a sentence or a link without https passes the browser's own check", () => {
  render(<PasteForm />);
  const input = screen.getByLabelText("TikTok link") as HTMLInputElement;
  for (const v of ["Check this out https://vm.tiktok.com/ZMabc12/ so good", "vm.tiktok.com/ZMabc12/"]) {
    fireEvent.change(input, { target: { value: v } });
    expect(input.validity.valid).toBe(true);
  }
});

test("a sentence typed in the box is handled like a shared sentence: only the TikTok link is read", async () => {
  const sentence = "Check this out https://vm.tiktok.com/ZMabc12/ so good";
  render(<PasteForm />);
  const input = screen.getByLabelText("TikTok link") as HTMLInputElement;
  fireEvent.change(input, { target: { value: sentence } });
  const sent = new URLSearchParams(new FormData(input.closest("form")!) as unknown as Record<string, string>);
  expect(sent.get("url")).toBe(sentence);
  cleanup();
  search = `?${sent.toString()}`;
  render(<AddRoute />);
  await waitFor(() => expect(fetchMock.mock.calls.some((c) => String(c[0]) === "/api/clip")).toBe(true));
  const call = fetchMock.mock.calls.find((c) => String(c[0]) === "/api/clip")!;
  expect(JSON.parse(String(call[1]!.body))).toEqual({ url: "https://vm.tiktok.com/ZMabc12/" });
});

// ---- 2. focus ----
test("Change puts focus in the picker's search box", async () => {
  render(<AddFlow url={URL_PARAM} />);
  await ready();
  await userEvent.click(nameBtn("Squat"));
  await userEvent.click(within(panelOf("Squat")).getByRole("button", { name: "Change exercise for Squat" }));
  expect(document.activeElement).toBe(within(panelOf("Squat")).getByRole("searchbox"));
});

test("picking an exercise puts focus on the card heading", async () => {
  render(<AddFlow url={URL_PARAM} />);
  await ready();
  await userEvent.click(nameBtn("Squat"));
  await userEvent.click(within(panelOf("Squat")).getByRole("button", { name: "Change exercise for Squat" }));
  await userEvent.type(within(panelOf("Squat")).getByRole("searchbox"), "bench press");
  await userEvent.click(within(panelOf("Squat")).getAllByRole("button", { pressed: false })[0]);
  const heading = within(panelOf("Squat")).getByRole("heading", { level: 2 });
  expect(heading.getAttribute("tabindex")).toBe("-1");
  expect(document.activeElement).toBe(heading);
});

test("a successful Create puts focus on the card heading", async () => {
  routes["/api/custom-exercise"] = () => ({ body: { template: { id: "NEW1", title: "Archer Pull", type: "bodyweight_reps", primary_muscle_group: "upper_back", equipment: "none", is_custom: true } } });
  routes["/api/clip"] = () => workout([ex("Archer Pull", { exerciseType: "bodyweight_reps", equipment: "none", muscleGroup: "upper_back" }), ex("Squat")]);
  render(<AddFlow url={URL_PARAM} />);
  await ready();
  await userEvent.click(nameBtn("Archer Pull"));
  await userEvent.click(within(panelOf("Archer Pull")).getByRole("button", { name: "Create custom exercise" }));
  const heading = within(panelOf("Archer Pull")).getByRole("heading", { level: 2 });
  await waitFor(() => expect(heading.textContent).toBe("Archer Pull"));
  await waitFor(() => expect(document.activeElement).toBe(heading));
});

test("Suggest cues puts focus on the first new cue", async () => {
  render(<AddFlow url={URL_PARAM} />);
  await ready();
  await userEvent.click(nameBtn("Squat"));
  await userEvent.click(within(panelOf("Squat")).getByRole("button", { name: "Suggest cues" }));
  const first = await within(panelOf("Squat")).findByRole("textbox", { name: "Suggested cue 1" });
  await waitFor(() => expect(document.activeElement).toBe(first));
});

test("Suggest cues does not pull focus from a field the person went to meanwhile", async () => {
  let release!: () => void;
  routes["/api/suggest-cues"] = () => ({ body: { cues: ["brace"] } });
  const real = fetchMock.getMockImplementation()!;
  fetchMock.mockImplementation(async (input, init) => {
    if (String(input) === "/api/suggest-cues") await new Promise<void>((r) => (release = r));
    return real(input, init);
  });
  render(<AddFlow url={URL_PARAM} />);
  await ready();
  await userEvent.click(nameBtn("Squat"));
  await userEvent.click(within(panelOf("Squat")).getByRole("button", { name: "Suggest cues" }));
  const title = screen.getByLabelText("New routine name");
  title.focus();
  await act(async () => release());
  await within(panelOf("Squat")).findByRole("textbox", { name: "Suggested cue 1" });
  expect(document.activeElement).toBe(title);
  fetchMock.mockImplementation(real);
});

test("Add a cue focuses the new input; removing a cue focuses the next one's x, then Add a cue", async () => {
  render(<AddFlow url={URL_PARAM} />);
  await ready();
  await userEvent.click(nameBtn("Barbell bench press"));
  const panel = panelOf("Barbell bench press");
  await userEvent.click(within(panel).getByRole("button", { name: "Add a cue" }));
  const second = within(panel).getByRole("textbox", { name: "Cue 2" });
  expect(document.activeElement).toBe(second);
  await userEvent.click(within(panel).getByRole("button", { name: "Add a cue" }));
  expect(document.activeElement).toBe(within(panel).getByRole("textbox", { name: "Cue 3" }));
  // remove the first of three: focus lands on the x now in its place
  await userEvent.click(within(panel).getByRole("button", { name: "Remove cue 1" }));
  expect(document.activeElement).toBe(within(panel).getByRole("button", { name: "Remove cue 1" }));
  await userEvent.click(within(panel).getByRole("button", { name: "Remove cue 1" }));
  await userEvent.click(within(panel).getByRole("button", { name: "Remove cue 1" }));
  expect(within(panel).queryByRole("button", { name: /^Remove cue/ })).toBeNull();
  expect(document.activeElement).toBe(within(panel).getByRole("button", { name: "Add a cue" }));
});

test("removing the last of several cues focuses the one before it", async () => {
  render(<AddFlow url={URL_PARAM} />);
  await ready();
  await userEvent.click(nameBtn("Barbell bench press"));
  const panel = panelOf("Barbell bench press");
  await userEvent.click(within(panel).getByRole("button", { name: "Add a cue" }));
  await userEvent.click(within(panel).getByRole("button", { name: "Remove cue 2" }));
  expect(document.activeElement).toBe(within(panel).getByRole("button", { name: "Remove cue 1" }));
});

test("nothing takes focus when the page loads", async () => {
  render(<AddFlow url={URL_PARAM} />);
  await ready();
  expect(document.activeElement).toBe(document.body);
});

// ---- 3, 8, 9: styles ----
const css = readFileSync("src/app/globals.css", "utf8");
test("Remove sits 0.75rem from the row's main tap target", () => {
  expect(css).toMatch(/\.workout-row \{[^}]*gap: 0\.25rem;/);
  expect(css).toMatch(/\.row-remove \{[^}]*margin-left: 0\.5rem;/); // 0.25rem + 0.5rem
});
test("on a short screen the save bar scrolls with the page and the clearance is gone", () => {
  const block = css.match(/@media \(max-height: 500px\) \{([^@]*?)\n\}/)![1];
  expect(block).toMatch(/\.savebar \{[^}]*position: static/);
  expect(block).toMatch(/scroll-padding-bottom: 0/);
  expect(block).toMatch(/site-footer \{ padding-bottom: 2rem/);
});
test("a field can shrink below its content", () => {
  expect(css).toMatch(/\.field \{[^}]*min-width: 0/);
});

// ---- 4. Disconnect ----
const connected = () => new Response(JSON.stringify({ connected: true, username: "sam" }), { status: 200 });
async function panelWith(disconnect: () => Promise<Response>) {
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => (String(input) === "/api/disconnect" ? disconnect() : connected())));
  render(<ConnectionPanel />);
  return screen.findByRole("button", { name: "Disconnect" });
}
test("Disconnect, when it works, shows Connect Hevy and focuses it", async () => {
  const btn = await panelWith(async () => new Response("{}", { status: 200 }));
  await userEvent.click(btn);
  const link = await screen.findByRole("link", { name: "Connect Hevy" });
  await waitFor(() => expect(document.activeElement).toBe(link));
});
test.each([
  ["a refused request", async () => new Response("{}", { status: 500 })],
  ["a network failure", async () => { throw new TypeError("offline"); }],
])("Disconnect after %s keeps the connected state", async (_n, answer) => {
  const btn = await panelWith(answer);
  await userEvent.click(btn);
  await waitFor(() => expect((fetch as ReturnType<typeof vi.fn>).mock.calls.some((c) => String(c[0]) === "/api/disconnect")).toBe(true));
  await act(async () => {});
  expect(screen.getByRole("button", { name: "Disconnect" })).toBeTruthy();
  expect(screen.queryByRole("link", { name: "Connect Hevy" })).toBeNull();
});

// ---- 5. announcement ----
test("a finished load is announced by the status node that said it was loading", async () => {
  render(<AddFlow url={URL_PARAM} />);
  const status = screen.getByRole("status");
  expect(status.textContent).toBe("Reading the video…");
  await ready();
  expect(screen.getByRole("status")).toBe(status);
  expect(status.textContent).toBe("3 exercises");
  expect(status.className).toContain("sr-only");
});
test("a single exercise is announced by name", async () => {
  routes["/api/clip"] = () => ({ body: { source, result: { kind: "single", title: null, exercises: [ex("Squat")] } } });
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByRole("heading", { level: 2 });
  expect(screen.getByRole("status").textContent).toBe("Found Squat");
});

// ---- 6, 7. names and descriptions ----
test("Change and Remove superset name their exercise; the picker's pill is hidden from the tree", async () => {
  render(<AddFlow url={URL_PARAM} />);
  await ready();
  await userEvent.click(nameBtn("Squat"));
  await userEvent.click(within(panelOf("Squat")).getByRole("button", { name: "Change exercise for Squat" }));
  const pressed = within(panelOf("Squat")).getByRole("button", { pressed: true });
  expect(within(pressed).getByText("Selected").getAttribute("aria-hidden")).toBe("true");
  expect(pressed.getAttribute("aria-pressed")).toBe("true");
});
test("the row button is described by its status line", async () => {
  render(<AddFlow url={URL_PARAM} />);
  await ready();
  const btn = nameBtn("Squat");
  const meta = document.getElementById(btn.getAttribute("aria-describedby")!)!;
  expect(meta.textContent).toContain("3 sets");
  const need = document.getElementById(nameBtn("Archer Pull").getAttribute("aria-describedby")!)!;
  expect(need.textContent).toContain("Not in the Hevy app");
});

// ---- fix round 1 ----
function holdRoute(path: string) {
  let release!: () => void;
  const real = fetchMock.getMockImplementation()!;
  fetchMock.mockImplementation(async (input, init) => {
    if (String(input) === path) await new Promise<void>((r) => (release = r));
    return real(input, init);
  });
  return () => release();
}

test("a Suggest cues result does not pull focus from Sets the person is typing in", async () => {
  const release = holdRoute("/api/suggest-cues");
  render(<AddFlow url={URL_PARAM} />);
  await ready();
  await userEvent.click(nameBtn("Squat"));
  await userEvent.click(within(panelOf("Squat")).getByRole("button", { name: "Suggest cues" }));
  const sets = within(panelOf("Squat")).getByRole("spinbutton", { name: "Sets" });
  await userEvent.click(sets);
  await userEvent.keyboard("4");
  await act(async () => release());
  await within(panelOf("Squat")).findByRole("textbox", { name: "Suggested cue 1" });
  expect(document.activeElement).toBe(sets);
});

test("a Create result does not pull focus from Sets the person is typing in", async () => {
  routes["/api/custom-exercise"] = () => ({ body: { template: { id: "NEW1", title: "Archer Pull", type: "bodyweight_reps", primary_muscle_group: "upper_back", equipment: "none", is_custom: true } } });
  routes["/api/clip"] = () => workout([ex("Archer Pull", { exerciseType: "bodyweight_reps", equipment: "none", muscleGroup: "upper_back" }), ex("Squat")]);
  const release = holdRoute("/api/custom-exercise");
  render(<AddFlow url={URL_PARAM} />);
  await ready();
  await userEvent.click(nameBtn("Archer Pull"));
  await userEvent.click(within(panelOf("Archer Pull")).getByRole("button", { name: "Create custom exercise" }));
  const sets = within(panelOf("Archer Pull")).getByRole("spinbutton", { name: "Sets" });
  await userEvent.click(sets);
  await userEvent.keyboard("4");
  await act(async () => release());
  await waitFor(() => expect(within(panelOf("Archer Pull")).getByRole("heading", { level: 2 }).textContent).toBe("Archer Pull"));
  expect(document.activeElement).toBe(sets);
});

test.each(["vm.tiktok.com/ZMabc/", "www.tiktok.com/@x/video/123"])("a bare link %s is read as an https link", async (bare) => {
  search = `?url=${encodeURIComponent(bare)}`;
  render(<AddRoute />);
  await waitFor(() => expect(fetchMock.mock.calls.some((c) => String(c[0]) === "/api/clip")).toBe(true));
  const call = fetchMock.mock.calls.find((c) => String(c[0]) === "/api/clip")!;
  expect(JSON.parse(String(call[1]!.body))).toEqual({ url: `https://${bare}` });
});

test.each(["evil.com/vm.tiktok.com", "hello there friend"])("%s is not made into a TikTok link", async (v) => {
  search = `?url=${encodeURIComponent(v)}`;
  render(<AddRoute />);
  await waitFor(() => expect(fetchMock.mock.calls.some((c) => String(c[0]) === "/api/clip")).toBe(true));
  const call = fetchMock.mock.calls.find((c) => String(c[0]) === "/api/clip")!;
  expect(JSON.parse(String(call[1]!.body)).url).toBe(v);
});
