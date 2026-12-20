// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import AddFlow from "@/app/add/AddFlow";
import SuggestCues from "@/app/add/SuggestCues";
import Privacy from "@/app/privacy/page";
import templates from "./fixtures/templates.json";

vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams("") }));
import Home from "@/app/page";

const URL_PARAM = "https://www.tiktok.com/@pulls.with.sam/video/1";
const source = { url: URL_PARAM, handle: "pulls.with.sam", caption: "", overlays: [] };
const ex = (name: string, cues: string[] = []) => ({ name, cues, sets: null, reps: null, repRange: null });
const routine = { id: "R1", title: "Push day", exerciseCount: 2, exercises: [{ exercise_template_id: "X" }] };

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
    "/api/me": () => ({ body: { connected: false } }),
    "/api/templates": () => ({ body: { templates } }),
    "/api/clip": () => ({ body: { source, result: { kind: "workout", title: "Day", exercises: [ex("Barbell bench press", ["keep elbows in"]), ex("Archer Pull")] } } }),
    "/api/routines": () => ({ body: { routines: [routine] } }),
  };
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.doUnmock("@/lib/shortcut");
});

async function renderShortcut(constant: string) {
  vi.resetModules();
  vi.doMock("@/lib/shortcut", async (orig) => ({ ...(await orig<typeof import("@/lib/shortcut")>()), SHORTCUT_ICLOUD_URL: constant }));
  const { default: Page } = await import("@/app/shortcut/page");
  return render(<Page />);
}

test("the Suggest cues button carries no icon", () => {
  render(<SuggestCues exerciseName="Squat" hasCues={false} disabled={false} busy={false} connectHref="/x" run={() => false} onCues={() => {}} />);
  const btn = screen.getByRole("button", { name: "Suggest cues" });
  expect(btn.querySelector("svg")).toBeNull();
  expect(btn.hasAttribute("aria-busy")).toBe(false);
});

test("home steps are a plain numbered list, with no icons, still announced as a list", () => {
  render(<Home />);
  const item = screen.getByText("Connect Hevy the first time.").closest("li")!;
  const list = item.parentElement!;
  expect(list.tagName).toBe("OL");
  expect(list.getAttribute("role")).toBe("list");
  expect(list.querySelector("svg")).toBeNull();
  expect(within(list).getAllByRole("listitem")).toHaveLength(3);
});

test("each ol.steps on the shortcut page keeps list semantics with role=list", async () => {
  await renderShortcut("https://www.icloud.com/shortcuts/0123456789abcdef");
  const lists = document.querySelectorAll("ol.steps");
  expect(lists).toHaveLength(3);
  for (const ol of lists) expect(ol.getAttribute("role")).toBe("list");
});

describe("/add", () => {
  beforeEach(() => {
    routes["/api/me"] = () => ({ body: { connected: true, username: "lifter" } }); // /add asks the renewal gate first
  });

  test("the destination legend sits above the grey track, which wraps only the two segments", async () => {
    render(<AddFlow url={URL_PARAM} />);
    await screen.findByRole("list", { name: "2 exercises" });
    const group = screen.getByRole("group", { name: "Where should this go?" });
    const legend = within(group).getByText("Where should this go?");
    expect(legend.parentElement).toBe(group);
    const radios = within(group).getAllByRole("radio");
    const track = radios[0].closest(".segmented-track");
    expect(track).not.toBeNull();
    expect(radios[1].closest(".segmented-track")).toBe(track);
    expect(track!.contains(legend)).toBe(false);
  });

  test("Change and Remove are separated, and Remove is drawn as a danger action", async () => {
    render(<AddFlow url={URL_PARAM} />);
    await screen.findByRole("list", { name: "2 exercises" });
    // In a workout Remove is on the row; Change is inside the opened card.
    const remove = screen.getByRole("button", { name: "Remove Barbell bench press" });
    expect(remove.closest(".workout-row")).not.toBeNull();
    expect(remove.classList.contains("danger-quiet")).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Barbell bench press" }));
    const change = screen.getByRole("button", { name: /^Change exercise/ });
    expect(change.closest(".card-actions")).not.toBeNull();
    expect(change.closest(".workout-row")).toBeNull();
    expect(change.classList.contains("danger-quiet")).toBe(false);
  });

  test("lists whose markers are hidden keep role=list", async () => {
    render(<AddFlow url={URL_PARAM} />);
    await screen.findByRole("list", { name: "2 exercises" });
    expect(document.querySelector("ol.workout-list")!.getAttribute("role")).toBe("list");
    fireEvent.click(screen.getByRole("button", { name: "Archer Pull" })); // open the row whose card shows cues and the pick list
    const cues = document.querySelectorAll("ul.cues");
    expect(cues.length).toBeGreaterThan(0);
    for (const ul of cues) expect(ul.getAttribute("role")).toBe("list");
    const options = document.querySelectorAll("ul.options");
    expect(options.length).toBeGreaterThan(0);
    for (const ul of options) expect(ul.getAttribute("role")).toBe("list");
  });

  test("the Save button has no aria-busy until it is saving", async () => {
    routes["/api/clip"] = () => ({ body: { source, result: { kind: "single", title: null, exercises: [ex("Barbell bench press")] } } });
    routes["/api/routines"] = () => ({ body: { routines: [] } });
    render(<AddFlow url={URL_PARAM} />);
    await screen.findByRole("heading", { name: "Bench Press (Barbell)" });
    const save = screen.getByRole("button", { name: "Save to new routine" });
    expect(save.hasAttribute("aria-busy")).toBe(false);
  });

  test("only the exercise card is marked as the exercise card (its heading carries the blue)", async () => {
    render(<AddFlow url={URL_PARAM} />);
    await screen.findByRole("list", { name: "2 exercises" });
    fireEvent.click(screen.getByRole("button", { name: "Barbell bench press" }));
    expect(document.querySelectorAll("section.card")).toHaveLength(1);
    for (const s of document.querySelectorAll("section.card")) expect(s.classList.contains("exercise-card")).toBe(true);
  });
});

test("no element on home, privacy or shortcut has an inline animation delay, except inside the home preview", async () => {
  const offenders = () =>
    Array.from(document.querySelectorAll<HTMLElement>("[style]")).filter((el) => el.style.animationDelay && !el.closest('[role="img"]'));
  render(<Home />);
  expect(offenders()).toHaveLength(0);
  cleanup();
  render(<Privacy />);
  expect(offenders()).toHaveLength(0);
  cleanup();
  await renderShortcut("");
  expect(offenders()).toHaveLength(0);
});

describe("stylesheet", () => {
  const css = readFileSync(join(__dirname, "../src/app/globals.css"), "utf8");
  test("dead rules are gone", () => {
    expect(css).not.toMatch(/\.selected-tag/);
    expect(css).not.toMatch(/\.subtle-link/);
    expect(css).not.toMatch(/\.icon-steps/);
  });
  test("card headings are ink by default; only the exercise card's heading is blue", () => {
    const rule = css.match(/^\.card h2 \{[^}]*\}/m)?.[0] ?? "";
    expect(rule).toContain("var(--ink)");
    expect(css).toMatch(/\.exercise-card:not\(\.unchosen\) h2 \{[^}]*var\(--action-text\)/);
  });
  test("the card actions are at least 0.5rem apart and Remove uses the danger colour", () => {
    expect(css).toMatch(/\.card-actions \{[^}]*gap: 0\.5rem/);
    expect(css).toMatch(/\.danger-quiet \{[^}]*color: var\(--danger\)/);
  });
});
