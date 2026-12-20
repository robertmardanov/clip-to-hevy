// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import AddFlow from "@/app/add/AddFlow";
import ClipProblem from "@/app/add/ClipProblem";
import { MESSAGES, REQUEST_CAP_MESSAGE } from "@/app/add/copy";
import { RequestLocks } from "@/app/add/locks";
import templates from "./fixtures/templates.json";

const CAP_TEXT = "Too many requests today. Try again tomorrow.";
const HEVY_SLOW = "Hevy is asking us to slow down. Try again in a few minutes.";
const URL_PARAM = "https://www.tiktok.com/@coach/video/1";
const source = { url: URL_PARAM, handle: "coach", caption: "", overlays: [] };
const ex = (name: string, extra = {}) => ({ name, cues: [], sets: null, reps: null, repRange: null, ...extra });
const archer = ex("Archer Pull", { exerciseType: "bodyweight_reps", equipment: "none", muscleGroup: "upper_back" });
const single = (e: unknown) => ({ body: { source, result: { kind: "single", title: null, exercises: [e] } } });
const workout = (exercises: unknown[]) => ({ body: { source, result: { kind: "workout", title: "Push day", exercises } } });
const created = { template: { id: "NEW1", title: "Archer Pull", type: "bodyweight_reps", primary_muscle_group: "upper_back", equipment: "none", is_custom: true } };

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
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }));
  routes = {
    "/api/templates": () => ({ body: { templates } }),
    "/api/clip": () => single(ex("Barbell bench press")),
    "/api/routines": () => ({ body: { routines: [] } }),
    "/api/save": () => ({ body: { routineId: "R1", title: "Push day" } }),
  };
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const calls = (path: string) => fetchMock.mock.calls.filter((c) => String(c[0]) === path);
const list = () => screen.findByRole("list", { name: /exercises?$/ });
const nameBtns = (videoName: string) => screen.getAllByRole("button", { name: videoName });
const panelOfBtn = (b: HTMLElement) => document.getElementById(b.getAttribute("aria-controls")!)!;
function hold(path: string, body: unknown, status = 200) {
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  const original = fetchMock.getMockImplementation()!;
  fetchMock.mockImplementation(async (input) => {
    if (String(input) === path) {
      await gate;
      return new Response(JSON.stringify(body), { status });
    }
    return original(input);
  });
  return () => {
    release();
    fetchMock.mockImplementation(original);
  };
}

// ---------- 1: the app's own request cap has its own words; Hevy's 429 keeps Hevy's ----------

describe("request cap message", () => {
  test("the wording, exactly, and the problem line for it", () => {
    expect(REQUEST_CAP_MESSAGE).toBe(CAP_TEXT);
    expect(MESSAGES.requestCap).toBe(CAP_TEXT);
    render(<ClipProblem code="request-cap" />);
    expect(screen.getByRole("alert").textContent).toBe(CAP_TEXT);
  });

  test.each([
    ["request-cap", CAP_TEXT],
    ["rate-limited", HEVY_SLOW],
  ])("/api/templates 429 %s on load", async (code, text) => {
    routes["/api/templates"] = () => ({ status: 429, body: { code } });
    render(<AddFlow url={URL_PARAM} />);
    expect(await screen.findByText(text)).toBeTruthy();
    expect(calls("/api/clip")).toHaveLength(0);
  });

  test("/api/templates request-cap on load offers no paste box and no other link (nothing helps until tomorrow)", async () => {
    routes["/api/templates"] = () => ({ status: 429, body: { code: "request-cap" } });
    render(<AddFlow url={URL_PARAM} />);
    await screen.findByText(CAP_TEXT);
    expect(screen.queryByLabelText("Paste the workout text")).toBeNull();
    expect(screen.queryByRole("button", { name: "Try another link" })).toBeNull();
  });

  test.each([
    ["request-cap", CAP_TEXT],
    ["rate-limited", HEVY_SLOW],
  ])("/api/routines 429 %s", async (code, text) => {
    routes["/api/routines"] = () => ({ status: 429, body: { code } });
    render(<AddFlow url={URL_PARAM} />);
    await screen.findByRole("heading", { name: "Bench Press (Barbell)" });
    expect(screen.getByRole("alert").textContent).toBe(text);
  });

  test.each([
    ["request-cap", CAP_TEXT],
    ["rate-limited", HEVY_SLOW],
  ])("/api/save 429 %s", async (code, text) => {
    routes["/api/save"] = () => ({ status: 429, body: { code } });
    render(<AddFlow url={URL_PARAM} />);
    await screen.findByRole("heading", { name: "Bench Press (Barbell)" });
    await userEvent.click(screen.getByRole("button", { name: "Save to new routine" }));
    expect(await screen.findByText(text)).toBeTruthy();
    expect(screen.queryByText(code === "request-cap" ? HEVY_SLOW : CAP_TEXT)).toBeNull();
  });

  test.each([
    ["request-cap", CAP_TEXT],
    ["rate-limited", HEVY_SLOW],
  ])("/api/custom-exercise 429 %s", async (code, text) => {
    routes["/api/clip"] = () => single(archer);
    routes["/api/custom-exercise"] = () => ({ status: 429, body: { code } });
    render(<AddFlow url={URL_PARAM} />);
    await userEvent.click(await screen.findByRole("button", { name: "Create custom exercise" }));
    expect(await screen.findByText(text)).toBeTruthy();
    expect(calls("/api/custom-exercise")).toHaveLength(1);
  });
});

// ---------- 3: one create per exercise name at a time ----------

describe("same-name creates", () => {
  test("two rows named Archer Pull: Create on B while A's is in flight sends nothing and shows no error; after A, B is told the name exists", async () => {
    routes["/api/clip"] = () => workout([archer, archer]);
    render(<AddFlow url={URL_PARAM} />);
    await list();
    const [a, b] = nameBtns("Archer Pull");
    const release = hold("/api/custom-exercise", created);
    await userEvent.click(a);
    await userEvent.click(within(panelOfBtn(a)).getByRole("button", { name: "Create custom exercise" }));
    await userEvent.click(b); // A's row closes, B's opens
    const createB = within(panelOfBtn(b)).getByRole("button", { name: "Create custom exercise" }) as HTMLButtonElement;
    expect(createB.disabled).toBe(false);
    await userEvent.click(createB);
    expect(calls("/api/custom-exercise")).toHaveLength(1);
    expect(createB.textContent).toBe("Create custom exercise"); // a refused tap: no busy state
    expect(panelOfBtn(b).querySelector(".notice.error")).toBeNull();
    release();
    // A's created exercise joins the list, so B's form sees the name is taken (the existing duplicate rule) and turns Create off.
    await within(panelOfBtn(b)).findByText("“Archer Pull” is already in your Hevy exercises. Pick it below, or change the name.");
    expect((within(panelOfBtn(b)).getByRole("button", { name: "Create custom exercise" }) as HTMLButtonElement).disabled).toBe(true);
    expect(calls("/api/custom-exercise")).toHaveLength(1);
  });
});

// ---------- 4: a failure on a closed row never takes the open row away ----------

describe("a failed request on a closed row while another row is open", () => {
  test("Create: the open row stays open and focus stays in its field; the failed row still needs a pick", async () => {
    routes["/api/clip"] = () => workout([ex("Squat", { sets: 3 }), archer]);
    render(<AddFlow url={URL_PARAM} />);
    await list();
    const release = hold("/api/custom-exercise", { code: "bad-request" }, 400);
    const [arch] = nameBtns("Archer Pull");
    const [squat] = nameBtns("Squat");
    await userEvent.click(arch);
    await userEvent.click(within(panelOfBtn(arch)).getByRole("button", { name: "Create custom exercise" }));
    await userEvent.click(squat);
    const sets = within(panelOfBtn(squat)).getByRole("spinbutton", { name: "Sets" }) as HTMLInputElement;
    await userEvent.clear(sets);
    await userEvent.type(sets, "4");
    expect(document.activeElement).toBe(sets);
    release();
    await waitFor(() => expect(calls("/api/custom-exercise")).toHaveLength(1));
    await new Promise((r) => setTimeout(r, 20));
    expect(squat.getAttribute("aria-expanded")).toBe("true");
    expect(arch.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(sets);
    expect(sets.value).toBe("4");
    expect(within(arch.closest("li")!).getByText("Not in the Hevy app")).toBeTruthy();
    expect(document.getElementById("save-hint")?.textContent).toBe('1 exercise still needs you: 1 not in the Hevy app.');
    await userEvent.click(arch);
    expect(within(panelOfBtn(arch)).getByText("Couldn’t create the exercise in Hevy. Your edits are still here. Try again.")).toBeTruthy();
  });

  test("Suggest cues: the open row stays open and focus stays put", async () => {
    routes["/api/clip"] = () => workout([ex("Squat", { sets: 3 }), ex("Barbell bench press")]);
    render(<AddFlow url={URL_PARAM} />);
    await list();
    const release = hold("/api/suggest-cues", {}, 500);
    const [squat] = nameBtns("Squat");
    const [bench] = nameBtns("Barbell bench press");
    await userEvent.click(squat);
    await userEvent.click(within(panelOfBtn(squat)).getByRole("button", { name: "Suggest cues" }));
    await userEvent.click(bench);
    const sets = within(panelOfBtn(bench)).getByRole("spinbutton", { name: "Sets" }) as HTMLInputElement;
    await userEvent.click(sets);
    release();
    await waitFor(() => expect((within(panelOfBtn(squat)).getByRole("button", { name: "Suggest cues", hidden: true }) as HTMLButtonElement).disabled).toBe(false));
    expect(bench.getAttribute("aria-expanded")).toBe("true");
    expect(squat.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(sets);
  });
});

// ---------- 5: the gate itself, without relying on disabled buttons ----------

describe("the gate, not the disabled attribute", () => {
  test("RequestLocks: a second take for the same key is refused; a stale token's release is ignored; clear drops all", () => {
    const locks = new RequestLocks();
    const t1 = locks.take("create", 1)!;
    expect(locks.take("create", 1)).toBeNull();
    locks.clear();
    const t2 = locks.take("create", 1)!;
    expect(locks.release("create", 1, t1)).toBe(false); // stale: from before the clear
    expect(locks.take("create", 1)).toBeNull(); // still held by t2
    expect(locks.release("create", 1, t2)).toBe(true);
    expect(locks.take("create", 1)).not.toBeNull();
  });

  test("RequestLocks: a create for a name already being created on another card is refused, case and spaces ignored", () => {
    const locks = new RequestLocks();
    const a = locks.take("create", 1, "Archer Pull")!;
    expect(a).not.toBeNull();
    expect(locks.take("create", 2, "  archer pull ")).toBeNull();
    expect(locks.take("create", 3, "Archer Row")).not.toBeNull();
    expect(locks.take("suggest", 2)).not.toBeNull(); // suggest is not tied to the name
    locks.release("create", 1, a);
    expect(locks.take("create", 2, "Archer Pull")).not.toBeNull();
  });

  test("two clicks in the same tick, before React can redraw or disable anything, send one create", async () => {
    routes["/api/clip"] = () => single(archer);
    render(<AddFlow url={URL_PARAM} />);
    const btn = (await screen.findByRole("button", { name: "Create custom exercise" })) as HTMLButtonElement;
    const release = hold("/api/custom-exercise", created);
    act(() => {
      expect(btn.disabled).toBe(false);
      btn.click();
      expect(btn.disabled).toBe(false); // not redrawn yet: only the gate can stop the second click
      btn.click();
    });
    await waitFor(() => expect(calls("/api/custom-exercise")).toHaveLength(1));
    release();
    await screen.findByRole("heading", { name: "Archer Pull" });
    expect(calls("/api/custom-exercise")).toHaveLength(1);
  });
});
