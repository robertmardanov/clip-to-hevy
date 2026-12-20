// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import AddFlow from "@/app/add/AddFlow";
import ClipProblem from "@/app/add/ClipProblem";
import { MESSAGES, UNAVAILABLE_MESSAGE } from "@/app/add/copy";
import templates from "./fixtures/templates.json";

// When the limit store is down the paid routes answer 503 unavailable: a temporary refusal, told as one, shown like busy.

const TEXT = "Clip to Hevy can’t take new clips right now. Try again in a few minutes.";
const URL_PARAM = "https://www.tiktok.com/@coach/video/1";
const source = { url: URL_PARAM, handle: "coach", caption: "", overlays: [] };

type Handler = () => { status?: number; body: unknown };
let routes: Record<string, Handler>;
const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
  const h = routes[String(input)];
  if (!h) throw new Error(`unexpected fetch ${String(input)}`);
  const { status = 200, body } = h();
  return new Response(JSON.stringify(body), { status });
});

beforeEach(() => {
  fetchMock.mockClear();
  vi.stubGlobal("fetch", fetchMock);
  routes = {
    "/api/templates": () => ({ body: { templates } }),
    "/api/clip": () => ({ status: 503, body: { code: "unavailable" } }),
    "/api/routines": () => ({ body: { routines: [] } }),
  };
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test("the wording, exactly", () => {
  expect(UNAVAILABLE_MESSAGE).toBe(TEXT);
  expect(MESSAGES.unavailable).toBe(TEXT);
  render(<ClipProblem code="unavailable" />);
  expect(screen.getByRole("alert").textContent).toBe(TEXT);
});

test("a link: the message, with no paste box, no Try again and no other link box, like busy", async () => {
  render(<AddFlow url={URL_PARAM} />);
  expect(await screen.findByText(TEXT)).toBeTruthy();
  expect(screen.queryByText(MESSAGES.busy)).toBeNull();
  expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  expect(screen.queryByLabelText("Paste the workout text")).toBeNull();
  expect(screen.queryByRole("button", { name: "Try another link" })).toBeNull();
});

test("pasted text: the message, with no paste box, like busy", async () => {
  render(<AddFlow url={null} paste />);
  await userEvent.type(screen.getByLabelText("Paste the workout text"), "squat 3x5");
  await userEvent.click(screen.getByRole("button", { name: "Get the exercises" }));
  expect(await screen.findByText(TEXT)).toBeTruthy();
  expect(screen.queryByLabelText("Paste the workout text")).toBeNull();
  expect(screen.queryByRole("button", { name: "Try another link" })).toBeNull();
});

test("Suggest cues: the message, and the button stays for a later try", async () => {
  routes["/api/clip"] = () => ({ body: { source, result: { kind: "single", title: null, exercises: [{ name: "Barbell bench press", cues: [], sets: null, reps: null, repRange: null }] } } });
  routes["/api/suggest-cues"] = () => ({ status: 503, body: { code: "unavailable" } });
  render(<AddFlow url={URL_PARAM} />);
  await screen.findByRole("heading", { name: "Bench Press (Barbell)" });
  await userEvent.click(screen.getByRole("button", { name: "Suggest cues" }));
  expect(await screen.findByText(TEXT)).toBeTruthy();
  expect((screen.getByRole("button", { name: "Suggest cues" }) as HTMLButtonElement).disabled).toBe(false);
});

test("busy keeps its own message for the real whole-app limit", async () => {
  routes["/api/clip"] = () => ({ status: 429, body: { code: "busy" } });
  render(<AddFlow url={URL_PARAM} />);
  expect(await screen.findByText(MESSAGES.busy)).toBeTruthy();
  expect(screen.queryByText(TEXT)).toBeNull();
});
