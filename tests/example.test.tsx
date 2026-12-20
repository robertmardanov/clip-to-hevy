// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import standard from "./fixtures/hevy-standard-templates.json";
import { EXAMPLE_CLIP, isExampleRequest } from "@/lib/example";
import { matchExercise } from "@/lib/match";
import type { TemplateLite } from "@/lib/schema";

const real = standard as TemplateLite[];
const served = real.map((t) => ({ ...t, type: "weight_reps", primary_muscle_group: "other" }));

let search = "";
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(search) }));
import AddRoute from "@/app/add/AddRoute";
import Home from "@/app/page";

type Handler = (init?: RequestInit) => { status?: number; body: unknown };
let routes: Record<string, Handler>;
const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
  const h = routes[String(input)];
  if (!h) throw new Error(`unexpected fetch ${String(input)}`);
  const { status = 200, body } = h(init);
  return new Response(JSON.stringify(body), { status });
});
const calls = (p: string) => fetchMock.mock.calls.filter((c) => String(c[0]) === p);

beforeEach(() => {
  fetchMock.mockClear();
  vi.stubGlobal("fetch", fetchMock);
  routes = {
    "/api/me": () => ({ body: { connected: true } }),
    "/api/templates": () => ({ body: { templates: served } }),
    "/api/routines": () => ({ body: { routines: [] } }),
    "/api/clip": () => ({ status: 500, body: { code: "unknown" } }),
    "/api/suggest-cues": () => ({ status: 500, body: { code: "unknown" } }),
    "/api/save": () => ({ body: { routineId: "R1", title: "Example push day" } }),
  };
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test("isExampleRequest accepts only example=1", () => {
  expect(isExampleRequest(new URLSearchParams("example=1"))).toBe(true);
  for (const q of ["example=0", "example=yes", "example=", "", "url=x"]) expect(isExampleRequest(new URLSearchParams(q))).toBe(false);
});

test("every example exercise resolves cleanly against Hevy's standard list", () => {
  const list = real;
  for (const e of EXAMPLE_CLIP.exercises) {
    const m = matchExercise(e.name, list, e.equipment);
    expect(m.kind, e.name).toBe("matched");
  }
});

test("the example has six exercises with the listed cues and unspecified sets/reps", () => {
  expect(EXAMPLE_CLIP.title).toBe("Example push day");
  expect(EXAMPLE_CLIP.exercises.map((e) => e.name)).toEqual(["Bench Press", "Incline Dumbbell Press", "Shoulder Press", "Lateral Raise", "Tricep Pushdown", "Push Ups"]);
  expect(EXAMPLE_CLIP.exercises[0]).toMatchObject({ sets: 3, reps: 8, cues: ["Shoulder blades back and down", "Lower to mid-chest"] });
  expect(EXAMPLE_CLIP.exercises[3].cues).toEqual(["Lead with the elbows"]);
});

test("home: Try an example links to /add?example=1, after the link form", () => {
  const { container } = render(<Home />);
  const link = screen.getByRole("link", { name: "Try an example" });
  expect(link.getAttribute("href")).toBe("/add?example=1");
  const form = container.querySelector("form")!;
  expect(form.compareDocumentPosition(link) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(link.closest(".card")).toBe(form.closest(".card"));
  expect(link.className).toContain("quiet");
});

test("signed in: the example loads as a workout without /api/clip or /api/suggest-cues", async () => {
  search = "?example=1";
  render(<AddRoute />);
  expect(await screen.findByRole("heading", { level: 1, name: "Add workout" })).toBeTruthy();
  expect(screen.getByText("6 exercises", { selector: "#workout-count" })).toBeTruthy();
  expect(screen.getByText("Example")).toBeTruthy();
  expect(screen.queryByRole("link", { name: /example/i })).toBeNull();
  // The title is set by an effect after the heading paints, so wait for it instead of reading it at once.
  await waitFor(() => expect(document.title).toBe("Add workout · Clip to Hevy"));
  expect(calls("/api/clip")).toHaveLength(0);
  expect(calls("/api/suggest-cues")).toHaveLength(0);
  expect(calls("/api/templates")).toHaveLength(1);
  expect(calls("/api/routines")).toHaveLength(1);
  expect((screen.getByLabelText("New routine name") as HTMLInputElement).value).toBe("Example push day");
});

test("saving the example sends no source: no credit note, no URL", async () => {
  search = "?example=1";
  render(<AddRoute />);
  await screen.findByText("6 exercises", { selector: "#workout-count" });
  await userEvent.click(screen.getByRole("button", { name: /save to new routine/i }));
  await waitFor(() => expect(calls("/api/save")).toHaveLength(1));
  const body = JSON.parse(String(calls("/api/save")[0][1]!.body));
  expect(body.source).toBeNull();
  expect(JSON.stringify(body)).not.toMatch(/tiktok|http/i);
  expect(body.exercises).toHaveLength(6);
  expect(body.exercises[0]).toMatchObject({ sets: 3, reps: 8 });
  expect(body.exercises.map((e: { sets: number; reps: number }) => [e.sets, e.reps])).toEqual([[3, 8], [3, 10], [3, 10], [3, 12], [3, 12], [2, 15]]);
  expect(calls("/api/clip")).toHaveLength(0);
});

test("after saving, Clip another goes home (leaves example mode)", async () => {
  search = "?example=1";
  render(<AddRoute />);
  await screen.findByText("6 exercises", { selector: "#workout-count" });
  await userEvent.click(screen.getByRole("button", { name: /save to new routine/i }));
  const another = await screen.findByRole("link", { name: "Clip another" });
  expect(another.getAttribute("href")).toBe("/");
});

test("signed out: the connect prompt returns to /add?example=1 and nothing is clipped", async () => {
  search = "?example=1";
  routes["/api/me"] = () => ({ body: { connected: false } });
  routes["/api/templates"] = () => ({ status: 401, body: { code: "reconnect" } });
  render(<AddRoute />);
  const link = await screen.findByRole("link", { name: "Connect Hevy" });
  expect(link.getAttribute("href")).toBe(`/api/oauth/start?returnTo=${encodeURIComponent("/add?example=1")}`);
  expect(calls("/api/clip")).toHaveLength(0);
});

test("example: opened rows do not say \"In the video\"", async () => {
  search = "?example=1";
  const { container } = render(<AddRoute />);
  await screen.findByText("6 exercises", { selector: "#workout-count" });
  const toggle = container.querySelector("[aria-expanded]") as HTMLElement;
  await userEvent.click(toggle);
  expect(toggle.getAttribute("aria-expanded")).toBe("true");
  expect(screen.queryByText(/In the video/)).toBeNull();
});

test("a real clip still says \"In the video\" on an opened row", async () => {
  search = "?url=https://vm.tiktok.com/x/";
  routes["/api/clip"] = () => ({
    body: {
      source: { url: "https://www.tiktok.com/@c/video/1", handle: "c", caption: "", overlays: [] },
      result: { kind: "workout", title: null, exercises: [{ name: "Bench Press", cues: [], sets: null, reps: null, repRange: null, equipment: "barbell" }, { name: "Push Ups", cues: [], sets: null, reps: null, repRange: null, equipment: "none" }] },
    },
  });
  const { container } = render(<AddRoute />);
  await screen.findByText("2 exercises", { selector: "#workout-count" });
  await userEvent.click(container.querySelector("[aria-expanded]") as HTMLElement);
  expect(screen.getAllByText(/In the video/).length).toBeGreaterThan(0);
});

test("signed out on the example: no mention of a link and no paste-again line", async () => {
  search = "?example=1";
  routes["/api/me"] = () => ({ body: { connected: false } });
  routes["/api/templates"] = () => ({ status: 401, body: { code: "reconnect" } });
  render(<AddRoute />);
  await screen.findByRole("link", { name: "Connect Hevy" });
  expect(screen.getByText("Connect Hevy to continue.")).toBeTruthy();
  expect(screen.queryByText(/this link/)).toBeNull();
  expect(screen.queryByText(/paste the text again/)).toBeNull();
});

test("every example exercise has its own sets and reps, and no row or card says \"not from the video\"", async () => {
  for (const e of EXAMPLE_CLIP.exercises) {
    expect(e.sets, e.name).not.toBeNull();
    expect(e.reps, e.name).not.toBeNull();
  }
  search = "?example=1";
  const { container } = render(<AddRoute />);
  await screen.findByText("6 exercises", { selector: "#workout-count" });
  expect(screen.queryByText(/not from the video/i)).toBeNull();
  const toggles = Array.from(container.querySelectorAll<HTMLElement>("[aria-expanded]"));
  expect(toggles).toHaveLength(6);
  for (const t of toggles) {
    await userEvent.click(t);
    expect(screen.queryByText(/not from the video/i)).toBeNull();
  }
});

test("example=1 wins over a url", async () => {
  search = "?example=1&url=https://vm.tiktok.com/x/";
  render(<AddRoute />);
  await screen.findByText("6 exercises", { selector: "#workout-count" });
  expect(calls("/api/clip")).toHaveLength(0);
  expect(screen.getByText("Example")).toBeTruthy();
});

test.each(["?example=0", "?example=yes"])("%s behaves as plain /add", (q) => {
  search = q;
  render(<AddRoute />);
  expect(screen.getByLabelText("TikTok link")).toBeTruthy();
  expect(screen.queryByText("Example")).toBeNull();
  expect(fetchMock).not.toHaveBeenCalled();
});

test("a reload keeps the example (the address still says example=1)", async () => {
  search = "?example=1";
  const first = render(<AddRoute />);
  await screen.findByText("6 exercises", { selector: "#workout-count" });
  first.unmount();
  render(<AddRoute />);
  expect(await screen.findByText("6 exercises", { selector: "#workout-count" })).toBeTruthy();
  expect(calls("/api/clip")).toHaveLength(0);
});
