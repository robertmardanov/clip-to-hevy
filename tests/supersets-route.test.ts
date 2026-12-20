import { beforeEach, expect, test, vi } from "vitest";
import type { Session } from "@/lib/session";

let store: Session;
vi.mock("@/lib/session", async (orig) => ({
  ...(await orig<typeof import("@/lib/session")>()),
  getSession: async () => Object.assign(store, { save: async () => {} }),
}));
const { createRoutine, getRoutine, updateRoutine } = vi.hoisted(() => ({ createRoutine: vi.fn(), getRoutine: vi.fn(), updateRoutine: vi.fn() }));
vi.mock("@/lib/hevy/client", async (orig) => ({ ...(await orig<typeof import("@/lib/hevy/client")>()), createRoutine, getRoutine, updateRoutine }));

import { POST } from "@/app/api/save/route";
import { toPutBody } from "@/lib/hevy/routines";
import type { HevyRoutine } from "@/lib/hevy/types";
import routineFixture from "./fixtures/routine-superset.json";

const hevy = { accessToken: "a", refreshToken: "r", expiresAt: 1, userId: "u", username: "n" };
const post = (body: unknown) => POST(new Request("http://localhost/api/save", { method: "POST", body: JSON.stringify(body) }));
const ex = (o: object = {}) => ({ templateId: "T1", sets: 1, reps: 10, repRange: null, cues: [], ...o });

beforeEach(() => {
  store = { hevy } as Session;
  createRoutine.mockReset().mockResolvedValue({ id: "R1", title: "Arms" });
  getRoutine.mockReset().mockResolvedValue(routineFixture);
  updateRoutine.mockReset().mockResolvedValue({ id: "R-upper-1", title: "Upper A" });
});

test("new routine: a stated superset and rest are sent as Hevy's superset_id and rest_seconds", async () => {
  const res = await post({ dest: "new", title: "Arms", source: null, exercises: [ex({ superset: 3, restSeconds: 90 }), ex({ templateId: "T2", superset: 3 }), ex({ templateId: "T3" })] });
  expect(res.status).toBe(200);
  expect(createRoutine.mock.calls[0][1]).toEqual({
    routine: {
      title: "Arms",
      folder_id: null,
      exercises: [
        { exercise_template_id: "T1", superset_id: 0, rest_seconds: 90, pinned_notes: [], sets: [{ type: "normal", reps: 10, rep_range: null }] },
        { exercise_template_id: "T2", superset_id: 0, rest_seconds: null, pinned_notes: [], sets: [{ type: "normal", reps: 10, rep_range: null }] },
        { exercise_template_id: "T3", superset_id: null, rest_seconds: null, pinned_notes: [], sets: [{ type: "normal", reps: 10, rep_range: null }] },
      ],
    },
  });
});

test("existing routine (already using superset 0): the new group gets 1, everything read is sent back unchanged", async () => {
  const res = await post({ dest: "existing", routineId: "R-upper-1", source: null, exercises: [ex({ superset: 0, restSeconds: 45 }), ex({ templateId: "T2", superset: 0 })] });
  expect(res.status).toBe(200);
  const sent = updateRoutine.mock.calls[0][2];
  const unchanged = toPutBody(routineFixture as unknown as HevyRoutine, []).routine.exercises;
  expect(JSON.stringify(sent.routine.exercises.slice(0, 3))).toBe(JSON.stringify(unchanged));
  expect(sent.routine.exercises.slice(3)).toEqual([
    { exercise_template_id: "T1", superset_id: 1, rest_seconds: 45, pinned_notes: [], sets: [{ type: "normal", reps: 10 }] },
    { exercise_template_id: "T2", superset_id: 1, rest_seconds: null, pinned_notes: [], sets: [{ type: "normal", reps: 10 }] },
  ]);
});

test("a superset label sent for one exercise only is saved as no superset", async () => {
  await post({ dest: "new", title: "Arms", source: null, exercises: [ex({ superset: 0 }), ex({ templateId: "T2" })] });
  expect(createRoutine.mock.calls[0][1].routine.exercises.map((e: { superset_id: unknown }) => e.superset_id)).toEqual([null, null]);
});

test.each([
  ["restSeconds -1", { restSeconds: -1 }],
  ["restSeconds 601", { restSeconds: 601 }],
  ["restSeconds 1.5", { restSeconds: 1.5 }],
  ['restSeconds "90"', { restSeconds: "90" }],
  ["superset 1.5", { superset: 1.5 }],
])("400 bad-request: %s", async (_n, o) => {
  const res = await post({ dest: "new", title: "Arms", source: null, exercises: [ex(o)] });
  expect(res.status).toBe(400);
  expect(createRoutine).not.toHaveBeenCalled();
});
