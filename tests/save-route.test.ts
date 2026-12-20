import { beforeEach, expect, test, vi } from "vitest";
import type { Session } from "@/lib/session";

let store: Session;
vi.mock("@/lib/session", async (orig) => ({
  ...(await orig<typeof import("@/lib/session")>()),
  getSession: async () => Object.assign(store, { save: async () => {} }),
}));
const { createRoutine, getRoutine, updateRoutine } = vi.hoisted(() => ({ createRoutine: vi.fn(), getRoutine: vi.fn(), updateRoutine: vi.fn() }));
vi.mock("@/lib/hevy/client", async (orig) => ({ ...(await orig<typeof import("@/lib/hevy/client")>()), createRoutine, getRoutine, updateRoutine }));

import { HevyError } from "@/lib/hevy/client";
import { POST } from "@/app/api/save/route";
import routineFixture from "./fixtures/routine-superset.json";

const hevy = { accessToken: "a", refreshToken: "r", expiresAt: 1, userId: "u", username: "n" };
const post = (body: unknown) =>
  POST(new Request("http://localhost/api/save", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) }));
const source = { url: "https://www.tiktok.com/@a/video/1", handle: "a", caption: "c", overlays: [] };
const ex = { templateId: "T1", sets: 3, reps: null, repRange: null, cues: [" keep elbows in ", ""] };
const body = { dest: "new", title: "  Arms  ", source, exercises: [ex] };

beforeEach(() => {
  store = { hevy } as Session;
  createRoutine.mockReset().mockResolvedValue({ id: "R1", title: "Arms" });
  getRoutine.mockReset().mockResolvedValue(routineFixture);
  updateRoutine.mockReset().mockResolvedValue({ id: "R-upper-1", title: "Upper A" });
});

test("401 reconnect without a session", async () => {
  store = {} as Session;
  const res = await post(body);
  expect(res.status).toBe(401);
  expect(await res.json()).toEqual({ code: "reconnect" });
  expect(createRoutine).not.toHaveBeenCalled();
});

test("new routine posts the Hevy body and returns the id", async () => {
  const res = await post(body);
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ routineId: "R1", title: "Arms" });
  expect(createRoutine).toHaveBeenCalledTimes(1);
  expect(createRoutine.mock.calls[0][1]).toEqual({
    routine: {
      title: "Arms",
      folder_id: null,
      exercises: [
        {
          exercise_template_id: "T1",
          superset_id: null,
          rest_seconds: null,
          pinned_notes: [{ content: "keep elbows in" }, { content: "From @a on TikTok: https://www.tiktok.com/@a/video/1" }],
          sets: [
            { type: "normal", reps: null, rep_range: null },
            { type: "normal", reps: null, rep_range: null },
            { type: "normal", reps: null, rep_range: null },
          ],
        },
      ],
    },
  });
});

test.each([
  ["existing destination without a routine id", { ...body, dest: "existing" }],
  ["existing destination with an empty routine id", { ...body, dest: "existing", routineId: "" }],
  ["empty title", { ...body, title: "   " }],
  ["title over 100", { ...body, title: "x".repeat(101) }],
  ["no exercises", { ...body, exercises: [] }],
  ["21 exercises", { ...body, exercises: Array(21).fill(ex) }],
  ["0 sets", { ...body, exercises: [{ ...ex, sets: 0 }] }],
  ["21 sets", { ...body, exercises: [{ ...ex, sets: 21 }] }],
  ["31 cues", { ...body, exercises: [{ ...ex, cues: Array(31).fill("a") }] }],
  ["not json", "nope"],
])("400 bad-request: %s", async (_n, b) => {
  const res = await post(b);
  expect(res.status).toBe(400);
  expect(await res.json()).toEqual({ code: "bad-request" });
  expect(createRoutine).not.toHaveBeenCalled();
});

test("Hevy routine limit becomes 409 with Hevy's message", async () => {
  createRoutine.mockRejectedValue(new HevyError("routine-limit", "Free accounts can have 4 routines"));
  const res = await post(body);
  expect(res.status).toBe(409);
  expect(await res.json()).toEqual({ code: "routine-limit", message: "Free accounts can have 4 routines" });
});

const existing = { dest: "existing", routineId: "R-upper-1", source, exercises: [ex] };

test("existing routine: reads it, then sends everything back with the new exercise last", async () => {
  const res = await post(existing);
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ routineId: "R-upper-1", title: "Upper A" });
  expect(getRoutine).toHaveBeenCalledTimes(1);
  expect(getRoutine.mock.calls[0][1]).toBe("R-upper-1");
  expect(updateRoutine).toHaveBeenCalledTimes(1);
  expect(updateRoutine.mock.calls[0][1]).toBe("R-upper-1");
  expect(createRoutine).not.toHaveBeenCalled();
  const sent = updateRoutine.mock.calls[0][2];
  expect(sent.routine.exercises).toHaveLength(4);
  expect(sent.routine.exercises[3]).toEqual({
    exercise_template_id: "T1",
    superset_id: null,
    rest_seconds: null,
    pinned_notes: [{ content: "keep elbows in" }, { content: "From @a on TikTok: https://www.tiktok.com/@a/video/1" }],
    sets: [
      { type: "normal", reps: null },
      { type: "normal", reps: null },
      { type: "normal", reps: null },
    ],
  });
  expect(JSON.stringify(sent).includes('"rep_range":null')).toBe(false);
  expect(sent.routine.title).toBe("Upper A");
  expect(sent.routine.folder_id).toBe(4821);
  expect("notes" in sent.routine).toBe(false);
  expect(sent.routine.exercises[0]).toEqual({
    exercise_template_id: "TPL-DBBENCH",
    superset_id: 0,
    rest_seconds: 120,
    pinned_notes: [],
    sets: [
      { type: "normal", weight_kg: 32.5, reps: 10, distance_meters: null, duration_seconds: null, custom_metric: null },
      { type: "dropset", weight_kg: 22.5, reps: 12, distance_meters: null, duration_seconds: null, custom_metric: null },
    ],
  });
  expect(sent.routine.exercises[1].pinned_notes).toEqual([
    { content: "Full hang at the bottom" },
    { content: "From @coach on TikTok: https://www.tiktok.com/@coach/video/1" },
  ]);
  expect(sent.routine.exercises[1].rest_seconds).toBe(90);
  expect(sent.routine.exercises[2].exercise_template_id).toBe("TPL-PLANK");
});

test("existing routine: Hevy calls happen one after the other, read before write", async () => {
  const order: string[] = [];
  getRoutine.mockImplementation(async () => {
    order.push("get:start");
    await new Promise((r) => setTimeout(r, 5));
    order.push("get:end");
    return routineFixture;
  });
  updateRoutine.mockImplementation(async () => {
    order.push("put");
    return { id: "R-upper-1", title: "Upper A" };
  });
  await post(existing);
  expect(order).toEqual(["get:start", "get:end", "put"]);
});

test.each([
  ["cannot be read (not found)", new HevyError("not-found"), 404, "not-found"],
  ["cannot be read (reconnect)", new HevyError("reconnect"), 401, "reconnect"],
  ["cannot be read (rate limited)", new HevyError("rate-limited"), 429, "rate-limited"],
  ["cannot be read (unknown)", new HevyError("unknown"), 502, "unknown"],
])("existing routine %s: nothing is written", async (_n, err, status, code) => {
  getRoutine.mockRejectedValue(err);
  const res = await post(existing);
  expect(res.status).toBe(status);
  expect((await res.json()).code).toBe(code);
  expect(updateRoutine).not.toHaveBeenCalled();
  expect(createRoutine).not.toHaveBeenCalled();
});

test("existing routine deleted between read and write gives a plain not-found message", async () => {
  updateRoutine.mockRejectedValue(new HevyError("not-found"));
  const res = await post(existing);
  expect(res.status).toBe(404);
  const b = await res.json();
  expect(b.code).toBe("not-found");
  expect(b.message).toMatch(/no longer|isn’t in your Hevy/i);
});

test("existing routine: a rate limit on the update becomes 429", async () => {
  updateRoutine.mockRejectedValue(new HevyError("rate-limited"));
  const res = await post(existing);
  expect(res.status).toBe(429);
  expect(await res.json()).toEqual({ code: "rate-limited" });
});

test("existing routine without a session: 401 and no Hevy call", async () => {
  store = {} as Session;
  expect((await post(existing)).status).toBe(401);
  expect(getRoutine).not.toHaveBeenCalled();
});

type Rec = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const mutated = (f: (r: Rec) => void) => {
  const r = structuredClone(routineFixture) as Rec;
  f(r);
  return r;
};
test.each([
  ["exercises missing", mutated((r) => delete r.exercises)],
  ["an exercise without sets", mutated((r) => delete r.exercises[0].sets)],
  ["an exercise without pinned_notes", mutated((r) => delete r.exercises[0].pinned_notes)],
  ["a set with an unknown type", mutated((r) => (r.exercises[0].sets[0].type = "mystery"))],
  ["no routine in the response", undefined],
])("existing routine read back malformed (%s): 502 and nothing written", async (_n, r) => {
  getRoutine.mockResolvedValue(r);
  const res = await post(existing);
  expect(res.status).toBe(502);
  expect(await res.json()).toEqual({ code: "unknown" });
  expect(updateRoutine).not.toHaveBeenCalled();
});

test("existing routine that is genuinely empty still saves", async () => {
  getRoutine.mockResolvedValue({ id: "R-empty-1", title: "Empty day", folder_id: null, exercises: [] });
  const res = await post({ ...existing, routineId: "R-empty-1" });
  expect(res.status).toBe(200);
  expect(updateRoutine.mock.calls[0][2].routine.exercises).toHaveLength(1);
});

test("source null (pasted text) saves the cues with no source note", async () => {
  const res = await post({ ...body, source: null });
  expect(res.status).toBe(200);
  const sent = createRoutine.mock.calls[0][1].routine.exercises[0];
  expect(sent.pinned_notes).toEqual([{ content: "keep elbows in" }]);
});

test("new routine: a 2xx whose body could not be read is still a success, named by the title sent", async () => {
  createRoutine.mockResolvedValue({ id: null, title: null });
  const res = await post(body);
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ routineId: null, title: "Arms" });
});

test("existing routine: a 2xx whose body could not be read is still a success, named by the routine's own title", async () => {
  updateRoutine.mockResolvedValue({ id: null, title: null });
  const res = await post(existing);
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ routineId: null, title: "Upper A" });
});
