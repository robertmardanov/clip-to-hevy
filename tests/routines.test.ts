import { expect, test } from "vitest";
import { toRoutineExercise } from "@/lib/hevy/routines";

test("sets copies of a normal set with null reps and no notes key", () => {
  const e = toRoutineExercise({ templateId: "T1", sets: 3, reps: null, repRange: null, cues: ["a"] }, null);
  expect(e.sets).toEqual([
    { type: "normal", reps: null, rep_range: null },
    { type: "normal", reps: null, rep_range: null },
    { type: "normal", reps: null, rep_range: null },
  ]);
  expect(e.exercise_template_id).toBe("T1");
  expect(e.rest_seconds).toBeNull();
  expect(e.superset_id).toBeNull();
  expect(e.pinned_notes).toEqual([{ content: "a" }]);
  expect("notes" in e).toBe(false);
});
test("reps and rep range are copied to every set", () => {
  const e = toRoutineExercise({ templateId: "T", sets: 2, reps: 8, repRange: { start: 8, end: 12 }, cues: [] }, null);
  expect(e.sets).toEqual([
    { type: "normal", reps: 8, rep_range: { start: 8, end: 12 } },
    { type: "normal", reps: 8, rep_range: { start: 8, end: 12 } },
  ]);
});
