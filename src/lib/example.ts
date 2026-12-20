import type { ClipExercise, ClipResult } from "./schema";

const exercise = (name: string, equipment: NonNullable<ClipExercise["equipment"]>, extra: Partial<ClipExercise> = {}): ClipExercise => ({
  name,
  alternatives: [],
  cues: [],
  sets: null,
  reps: null,
  repRange: null,
  exerciseType: null,
  equipment,
  muscleGroup: null,
  ...extra,
});

/** A bundled workout for trying the whole flow without a link, a model call or the daily count. Written for this app. */
export const EXAMPLE_CLIP: ClipResult = {
  kind: "workout",
  title: "Example push day",
  truncated: false,
  exercises: [
    exercise("Bench Press", "barbell", { sets: 3, reps: 8, cues: ["Shoulder blades back and down", "Lower to mid-chest"] }),
    exercise("Incline Dumbbell Press", "dumbbell", { sets: 3, reps: 10 }),
    exercise("Shoulder Press", "dumbbell", { sets: 3, reps: 10 }),
    exercise("Lateral Raise", "dumbbell", { sets: 3, reps: 12, cues: ["Lead with the elbows"] }),
    exercise("Tricep Pushdown", "machine", { sets: 3, reps: 12 }),
    exercise("Push Ups", "none", { sets: 2, reps: 15 }),
  ],
};

/** `?example=1` and nothing else (not `yes`, not `0`) asks for the example. */
export const isExampleRequest = (params: URLSearchParams): boolean => params.get("example") === "1";
