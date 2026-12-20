// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import AddFlow from "@/app/add/AddFlow";
import templates from "./fixtures/templates.json";

const URL_PARAM = "https://www.tiktok.com/@coach/video/1";
const source = { url: URL_PARAM, handle: "coach", caption: "", overlays: [] };
const ex = (name: string, extra = {}) => ({ name, cues: [], sets: null, reps: null, repRange: null, ...extra });
const workout = (exercises: unknown[]) => ({ body: { source, result: { kind: "workout", title: "Push day", exercises } } });
const grouped = [
  ex("Barbell bench press", { superset: "A", restSeconds: 90 }),
  ex("Romanian Deadlift", { superset: "A" }),
  ex("Squat"),
];

let routes: Record<string, (init?: RequestInit) => { status?: number; body: unknown }>;
const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
  const h = routes[String(input)];
  if (!h) throw new Error(`unexpected fetch ${String(input)}`);
  const { status = 200, body } = h(init);
  return new Response(JSON.stringify(body), { status });
});

beforeEach(() => {
  fetchMock.mockClear();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("reduce"), media: q, addEventListener() {}, removeEventListener() {} }));
  routes = {
    "/api/templates": () => ({ body: { templates } }),
    "/api/clip": () => workout(grouped),
    "/api/routines": () => ({ body: { routines: [] } }),
    "/api/save": () => ({ body: { routineId: "R1", title: "Push day" } }),
  };
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const list = () => screen.findByRole("list", { name: /exercises?$/ });
const row = (videoName: string) => screen.getByRole("button", { name: videoName }).closest("li") as HTMLElement;
const open = (videoName: string) => userEvent.click(screen.getByRole("button", { name: videoName }));
const saveBody = () => JSON.parse(String(fetchMock.mock.calls.find((c) => String(c[0]) === "/api/save")![1]!.body));

test("a grouped row says Superset in words; an ungrouped row does not", async () => {
  render(<AddFlow url={URL_PARAM} />);
  await list();
  expect(within(row("Barbell bench press")).getByText("Superset")).toBeTruthy();
  expect(within(row("Romanian Deadlift")).getByText("Superset")).toBeTruthy();
  expect(within(row("Squat")).queryByText("Superset")).toBeNull();
});

test("the card shows the stated rest, its partner and Remove superset; an ungrouped card has a blank rest and no line", async () => {
  render(<AddFlow url={URL_PARAM} />);
  await list();
  await open("Barbell bench press");
  const bench = row("Barbell bench press");
  expect((within(bench).getByLabelText("Rest (seconds)") as HTMLInputElement).value).toBe("90");
  expect(within(bench).getByText("Superset with Romanian Deadlift (Trap Bar)")).toBeTruthy();
  expect(within(bench).getByRole("button", { name: /^Remove superset from/ })).toBeTruthy();
  await open("Squat");
  const squat = row("Squat");
  expect((within(squat).getByLabelText("Rest (seconds)") as HTMLInputElement).value).toBe("");
  expect(within(squat).queryByText(/^Superset with/)).toBeNull();
  expect(within(squat).queryByRole("button", { name: /^Remove superset from/ })).toBeNull();
});

test("Remove superset on one of two clears both, rows and save", async () => {
  render(<AddFlow url={URL_PARAM} />);
  await list();
  await open("Barbell bench press");
  await userEvent.click(within(row("Barbell bench press")).getByRole("button", { name: /^Remove superset from/ }));
  expect(screen.queryByText("Superset")).toBeNull();
  expect(screen.queryByText(/^Superset with/)).toBeNull();
  await userEvent.click(screen.getByRole("button", { name: "Save to new routine" }));
  await screen.findByText(/Saved/);
  expect(saveBody().exercises.map((e: object) => "superset" in e)).toEqual([false, false, false]);
});

test("removing one of two members leaves the other out of the superset at once", async () => {
  render(<AddFlow url={URL_PARAM} />);
  await list();
  await open("Barbell bench press");
  await userEvent.click(within(row("Romanian Deadlift")).getByRole("button", { name: "Remove Romanian Deadlift" }));
  expect(within(row("Barbell bench press")).queryByText("Superset")).toBeNull();
  expect(screen.queryByText(/Superset with/)).toBeNull();
  expect(screen.queryByRole("button", { name: /^Remove superset from/ })).toBeNull();
});

test("editing rest is saved; clearing it sends no rest", async () => {
  render(<AddFlow url={URL_PARAM} />);
  await list();
  await open("Squat");
  const rest = within(row("Squat")).getByLabelText("Rest (seconds)");
  await userEvent.type(rest, "60");
  await open("Barbell bench press");
  await userEvent.clear(within(row("Barbell bench press")).getByLabelText("Rest (seconds)"));
  await userEvent.click(screen.getByRole("button", { name: "Save to new routine" }));
  await screen.findByText(/Saved/);
  expect(saveBody().exercises).toEqual([
    { templateId: "A1B2C305", sets: 2, reps: 6, repRange: null, cues: [], superset: 0 },
    { templateId: "A1B2C302", sets: 2, reps: 6, repRange: null, cues: [], superset: 0 },
    { templateId: "A1B2C310", sets: 2, reps: 6, repRange: null, cues: [], restSeconds: 60 },
  ]);
});

test("rest has no 'not from the video' tag of its own", async () => {
  render(<AddFlow url={URL_PARAM} />);
  await list();
  await open("Squat");
  const field = within(row("Squat")).getByLabelText("Rest (seconds)").closest(".field") as HTMLElement;
  expect(within(field).queryByText("not from the video")).toBeNull();
});
