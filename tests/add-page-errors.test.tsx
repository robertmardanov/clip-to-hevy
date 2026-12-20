// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import AddFlow from "@/app/add/AddFlow";
import PasteForm from "@/app/PasteForm";
import templates from "./fixtures/templates.json";

const URL_PARAM = "https://www.tiktok.com/@coach/video/1?x=1&y=2";
const source = { url: "https://www.tiktok.com/@coach/video/1", handle: "coach", caption: "", overlays: [] };
const ex = (name: string) => ({ name, cues: ["keep elbows in"], sets: null, reps: null, repRange: null });
const single = (name: string, withSource: boolean) => ({ source: withSource ? source : null, result: { kind: "single", title: null, exercises: [ex(name)] } });
const none = () => ({ source: null, result: { kind: "none", title: null, exercises: [] } });

type Handler = (init?: RequestInit) => { status?: number; body: unknown };
let routes: Record<string, Handler>;
const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
  const h = routes[String(input)];
  if (!h) throw new Error(`unexpected fetch ${String(input)}`);
  const { status = 200, body } = h(init);
  return new Response(JSON.stringify(body), { status });
});
const calls = (path: string) => fetchMock.mock.calls.filter((c) => String(c[0]) === path);
const bodyOf = (path: string, n = 0) => JSON.parse(String(calls(path)[n][1]!.body));

beforeEach(() => {
  fetchMock.mockClear();
  vi.stubGlobal("fetch", fetchMock);
  routes = {
    "/api/me": () => ({ body: { connected: true, username: "lifter" } }),
    "/api/templates": () => ({ body: { templates } }),
    "/api/clip": () => ({ body: single("Barbell bench press", true) }),
    "/api/save": () => ({ body: { routineId: "R1", title: "Barbell bench press" } }),
  };
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const pasteBox = () => screen.queryByLabelText("Paste the workout text") as HTMLTextAreaElement | null;
const getBtn = () => screen.getByRole("button", { name: "Get the exercises" }) as HTMLButtonElement;

test.each([
  ["unsupported", 400, "Only TikTok links work right now. Paste the workout text instead."],
  ["instagram", 400, "Instagram doesn’t let apps read a Reel from its link. Paste the caption here."],
  ["unreadable", 400, "Couldn’t read that video. It may be private, deleted or a photo post. Paste the text instead."],
  ["blocked", 502, "TikTok didn’t let us read that one. Paste the text instead."],
])("%s shows its message and the paste box", async (code, status, text) => {
  routes["/api/clip"] = () => ({ status, body: { code } });
  render(<AddFlow url={URL_PARAM} />);
  expect((await screen.findByText(text)).closest("[role=alert],[aria-live]")).toBeTruthy();
  expect(pasteBox()).toBeTruthy();
  expect(getBtn()).toBeTruthy();
});

test("cap shows the message and no paste box", async () => {
  routes["/api/clip"] = () => ({ status: 429, body: { code: "cap" } });
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByText("That’s 20 clips today. Come back tomorrow.");
  expect(pasteBox()).toBeNull();
});

test("pasting sends only {text}, shows no source line, and saves with source null", async () => {
  routes["/api/clip"] = () => ({ status: 400, body: { code: "unreadable" } });
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByText(/Paste the text instead/);
  routes["/api/clip"] = () => ({ body: single("Barbell bench press", false) });
  await userEvent.type(pasteBox()!, "bench press <b>x</b>");
  expect(calls("/api/clip")).toHaveLength(1); // nothing sent until the button is tapped
  await userEvent.click(getBtn());
  await screen.findByRole("heading", { name: "Bench Press (Barbell)" });
  expect(bodyOf("/api/clip", 1)).toEqual({ text: "bench press <b>x</b>" });
  expect(screen.queryByText(/From @/)).toBeNull();
  await userEvent.click(screen.getByRole("button", { name: /save to new routine/i }));
  await screen.findByText(/Saved/);
  expect(bodyOf("/api/save").source).toBeNull();
});

test("a double tap on Get the exercises sends one request", async () => {
  render(<AddFlow url={null} paste />);
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  // /api/me and templates answer first (as usual); the clip request after them is held at the gate.
  fetchMock.mockImplementationOnce(fetchMock.getMockImplementation()!).mockImplementationOnce(fetchMock.getMockImplementation()!).mockImplementationOnce(async () => {
    await gate;
    return new Response(JSON.stringify(single("Barbell bench press", false)), { status: 200 });
  });
  await userEvent.type(pasteBox()!, "bench");
  const btn = getBtn();
  act(() => {
    btn.click(); // both taps land before React re-renders
    btn.click();
  });
  release();
  await screen.findByRole("heading", { name: "Bench Press (Barbell)" });
  expect(calls("/api/clip")).toHaveLength(1);
});

test("text over 5,000 characters shows a line and sends nothing", async () => {
  render(<AddFlow url={null} paste />);
  fireEvent.change(pasteBox()!, { target: { value: "a".repeat(5001) } });
  expect(screen.getByText(/5,000 characters/)).toBeTruthy();
  await userEvent.click(getBtn());
  expect(calls("/api/clip")).toHaveLength(0);
  expect(pasteBox()!.value).toHaveLength(5001); // never cut silently
});

test("nothing found: the line, a name box, and one card with the typed name, no second clip call", async () => {
  routes["/api/clip"] = () => ({ body: none() });
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByText("Couldn’t tell which exercise this is. Type its name:");
  const use = screen.getByRole("button", { name: "Use this name" }) as HTMLButtonElement;
  const name = screen.getByLabelText("Exercise name") as HTMLInputElement;
  expect(name.maxLength).toBe(100);
  expect(use.disabled).toBe(true);
  await userEvent.type(name, "  Barbell bench press ");
  await userEvent.click(use);
  await screen.findByRole("heading", { name: "Bench Press (Barbell)" });
  expect(screen.getByText("In the video: Barbell bench press")).toBeTruthy();
  expect(calls("/api/clip")).toHaveLength(1);
});

test("save rate-limited shows the message and keeps edits", async () => {
  routes["/api/save"] = () => ({ status: 429, body: { code: "rate-limited" } });
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByRole("heading", { name: "Bench Press (Barbell)" });
  await userEvent.clear(screen.getByLabelText("Reps"));
  await userEvent.type(screen.getByLabelText("Reps"), "8");
  await userEvent.click(screen.getByRole("button", { name: /save to new routine/i }));
  await screen.findByText("Hevy is asking us to slow down. Try again in a few minutes.");
  expect((screen.getByLabelText("Reps") as HTMLInputElement).value).toBe("8");
});

test("loading exercises rate-limited shows the message", async () => {
  routes["/api/templates"] = () => ({ status: 429, body: { code: "rate-limited" } });
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByText("Hevy is asking us to slow down. Try again in a few minutes.");
});

test("loading routines rate-limited shows the message and the page stays usable", async () => {
  routes["/api/routines"] = () => ({ status: 429, body: { code: "rate-limited" } });
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByRole("heading", { name: "Bench Press (Barbell)" });
  expect(screen.getByText("Hevy is asking us to slow down. Try again in a few minutes.")).toBeTruthy();
});

test("creating a custom exercise rate-limited shows the message", async () => {
  routes["/api/clip"] = () => ({ body: single("Archer Pull", true) });
  routes["/api/custom-exercise"] = () => ({ status: 429, body: { code: "rate-limited" } });
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByRole("heading", { name: "Not in your Hevy exercises" });
  await userEvent.selectOptions(screen.getByLabelText("Type"), "reps_only");
  await userEvent.selectOptions(screen.getByLabelText("Equipment"), "none");
  await userEvent.selectOptions(screen.getByLabelText("Muscle group"), "lats");
  await userEvent.click(screen.getByRole("button", { name: "Create custom exercise" }));
  await screen.findByText("Hevy is asking us to slow down. Try again in a few minutes.");
});

test("reconnect returns to the same link", async () => {
  routes["/api/clip"] = () => ({ status: 401, body: { code: "reconnect" } });
  render(<AddFlow url={URL_PARAM} />);
  const link = await screen.findByRole("link", { name: "Connect Hevy" });
  expect(link.getAttribute("href")).toBe(`/api/oauth/start?returnTo=${encodeURIComponent(`/add?url=${encodeURIComponent(URL_PARAM)}`)}`);
  expect(screen.queryByText("You’ll need to paste the text again after connecting.")).toBeNull();
});

test("reconnect after pasted text returns to /add and says the text must be pasted again", async () => {
  render(<AddFlow url={null} paste />);
  routes["/api/clip"] = () => ({ status: 401, body: { code: "reconnect" } });
  await userEvent.type(pasteBox()!, "bench");
  await userEvent.click(getBtn());
  const link = await screen.findByRole("link", { name: "Connect Hevy" });
  expect(link.getAttribute("href")).toBe(`/api/oauth/start?returnTo=${encodeURIComponent("/add?paste=1")}`);
  expect(screen.getByText("You’ll need to paste the text again after connecting.")).toBeTruthy();
});

test("Suggest cues 401 shows the reconnect control", async () => {
  routes["/api/clip"] = () => ({ body: { source, result: { kind: "single", title: null, exercises: [{ ...ex("Barbell bench press"), cues: [] }] } } });
  routes["/api/suggest-cues"] = () => ({ status: 401, body: { code: "reconnect" } });
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByRole("heading", { name: "Bench Press (Barbell)" });
  await userEvent.click(screen.getByRole("button", { name: "Suggest cues" }));
  const link = await screen.findByRole("link", { name: "Connect Hevy" });
  expect(link.getAttribute("href")).toContain("/api/oauth/start?returnTo=");
});

test("/add without a link offers Paste text instead, and so does the home form", () => {
  render(<PasteForm />);
  expect(screen.getByRole("link", { name: "Paste text instead" }).getAttribute("href")).toBe("/add?paste=1");
});

test("while pasted text is read the status shows, not the link form or the button; then the cards appear", async () => {
  render(<AddFlow url={null} paste />);
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  // /api/me and templates answer first (as usual); the clip request after them is held at the gate.
  fetchMock.mockImplementationOnce(fetchMock.getMockImplementation()!).mockImplementationOnce(fetchMock.getMockImplementation()!).mockImplementationOnce(async () => {
    await gate;
    return new Response(JSON.stringify(single("Barbell bench press", false)), { status: 200 });
  });
  await userEvent.type(pasteBox()!, "bench");
  await userEvent.click(getBtn());
  expect(await screen.findByRole("status")).toHaveProperty("textContent", "Reading the text…");
  expect(screen.queryByLabelText("TikTok link")).toBeNull();
  expect(screen.queryByRole("button", { name: "Get the exercises" })).toBeNull();
  release();
  await screen.findByRole("heading", { name: "Bench Press (Barbell)" });
});

test("a pasted-text request that fails with blocked brings the box back with the text kept", async () => {
  render(<AddFlow url={null} paste />);
  routes["/api/clip"] = () => ({ status: 502, body: { code: "blocked" } });
  await userEvent.type(pasteBox()!, "my workout");
  await userEvent.click(getBtn());
  await screen.findByText("TikTok didn’t let us read that one. Paste the text instead.");
  expect(pasteBox()!.value).toBe("my workout");
});
