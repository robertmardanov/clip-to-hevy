import { z } from "zod";
import { isAllowedUrl } from "./tiktok-url";
import { keepConsecutiveGroups } from "./supersets";

/** The most text sent to the model for one clip: pasted text, or a video's caption and on-screen text together. */
export const TEXT_LIMIT = 5000;

export const ClipSource = z.object({
  url: z.string(),
  handle: z.string(),
  caption: z.string(),
  overlays: z.array(z.string()),
  // What the video says, from its subtitles. Server-side input to the model only: /api/clip never sends it to the browser, so it is absent there.
  speech: z.string().nullable().optional(),
});
export type ClipSource = z.infer<typeof ClipSource>;

const PosInt = z.number().int().positive();

/** The most exercises one video can import; later ones are dropped and the result says so. */
export const MAX_EXERCISES = 20;
/** The most alternative names kept for one exercise ("Dips/JM Press"). */
const MAX_ALTERNATIVES = 4;
/** The most cues one exercise carries: what the model sends past this is dropped, and a save with more is refused. */
export const MAX_CUES = 30;
/** The longest cue a save takes. A cue the model sends is cut to this, so a loaded clip can always be saved. */
export const MAX_CUE_TEXT = 300;

// Models write counts loosely: 1.5, "2", "1-2", 0, -2. Read the lower whole number; anything that is not a positive count is "not said".
const looseCount = z.preprocess((v) => {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number.parseFloat(v) : Number.NaN;
  return Number.isFinite(n) && Math.floor(n) >= 1 ? Math.floor(n) : null;
}, PosInt.nullable());
/** The most rest a save takes for one exercise, in seconds (10 minutes). */
export const MAX_REST_SECONDS = 600;
// Rest as the model may write it: 90, "90s", "90 sec", "1:30", "2 min", "1.5 min". A stated rest is 5 s to 10 min; anything else is "not said".
function readRestSeconds(v: unknown): number | null {
  let n = Number.NaN;
  if (typeof v === "number") n = v;
  else if (typeof v === "string") {
    const s = v.trim().toLowerCase();
    const clock = /^(\d+):([0-5]\d)$/.exec(s);
    const secs = /^(\d+(?:\.\d+)?)\s*(?:s|sec|secs|second|seconds)?$/.exec(s);
    const mins = /^(\d+(?:\.\d+)?)\s*(?:m|min|mins|minute|minutes)$/.exec(s);
    if (clock) n = Number(clock[1]) * 60 + Number(clock[2]);
    else if (secs) n = Number(secs[1]);
    else if (mins) n = Number(mins[1]) * 60;
  }
  if (!Number.isFinite(n)) return null;
  const r = Math.round(n);
  return r >= 5 && r <= MAX_REST_SECONDS ? r : null;
}
const looseRest = z.unknown().transform(readRestSeconds);
// A superset group label ("A", "1"): exercises sharing one are done back to back. Anything else is "no superset".
// Case is ignored, and A1/A2 style pairing names its group by the letter, so "A1" and "a2" are one group "A". A number then one letter ("1A", "2b") names its group by the number.
const looseSuperset = z.unknown().transform((v): string | null => {
  const s = (typeof v === "string" ? v.trim() : typeof v === "number" && Number.isFinite(v) ? String(v) : "").toUpperCase();
  if (s === "" || s.length > 40) return null;
  return /^([A-Z])\d+$/.exec(s)?.[1] ?? /^(\d+)[A-Z]$/.exec(s)?.[1] ?? s;
});
export const RepRange = z.object({ start: PosInt, end: PosInt }).refine((r) => r.start <= r.end, "start must not exceed end");
export type RepRange = z.infer<typeof RepRange>;

// Hevy's enums, copied from its API description (CustomExerciseType, EquipmentCategory, MuscleGroup).
export const ExerciseType = z.enum(["weight_reps", "reps_only", "bodyweight_reps", "bodyweight_assisted_reps", "duration", "weight_duration", "distance_duration", "short_distance_weight"]);
export type ExerciseType = z.infer<typeof ExerciseType>;
export const EquipmentCategory = z.enum(["none", "barbell", "dumbbell", "kettlebell", "machine", "plate", "resistance_band", "suspension", "other"]);
export type EquipmentCategory = z.infer<typeof EquipmentCategory>;
export const MuscleGroup = z.enum(["abdominals", "shoulders", "biceps", "triceps", "forearms", "quadriceps", "hamstrings", "calves", "glutes", "abductors", "adductors", "lats", "upper_back", "traps", "lower_back", "chest", "cardio", "neck", "full_body", "other"]);
export type MuscleGroup = z.infer<typeof MuscleGroup>;

export const ClipExercise = z.object({
  name: z.string().transform((n) => n.trim()), // as the video calls it
  alternatives: z
    .array(z.string())
    .catch([])
    .transform((a) => a.map((x) => x.trim()).filter(Boolean).slice(0, MAX_ALTERNATIVES)), // other names the video gives for the same slot
  cues: z.array(z.string()).transform((c) => c.slice(0, MAX_CUES).map((q) => q.slice(0, MAX_CUE_TEXT))), // only cues the video gave; may be empty
  sets: looseCount, // null = video did not say
  reps: looseCount,
  repRange: RepRange.nullable().catch(null), // an impossible range (0, start above end, not numbers) is "not said"
  // The model's guesses for creating a custom exercise. A missing or out-of-enum value becomes null; the clip still loads.
  exerciseType: ExerciseType.nullable().catch(null),
  equipment: EquipmentCategory.nullable().catch(null),
  muscleGroup: MuscleGroup.nullable().catch(null),
  // Only what the video states. Absent (an older answer) is the same as null.
  restSeconds: looseRest.optional(),
  superset: looseSuperset.optional(),
});
export type ClipExercise = z.infer<typeof ClipExercise>;

/** A superset label is kept only for one consecutive run of two or more exercises (`keepConsecutiveGroups`). */
function dropLoneSupersets<T extends { superset?: string | null }>(exercises: T[]): T[] {
  const kept = keepConsecutiveGroups(exercises.map((e) => e.superset));
  return exercises.map((e, i) => (e.superset && kept[i] === null ? { ...e, superset: null } : e));
}

// `kind` is set from the number of exercises (0 none, 1 single, 2 or more workout), so a model answer whose label does
// not match its list is corrected here instead of rejected and asked for again. More than MAX_EXERCISES are cut, not rejected.
export const ClipResult = z
  .object({
    kind: z.enum(["single", "workout", "none"]),
    title: z.string().nullable(),
    exercises: z.array(ClipExercise),
  })
  .transform((r) => {
    const named = r.exercises.filter((e) => e.name !== "");
    const exercises = dropLoneSupersets(named.slice(0, MAX_EXERCISES));
    const kind = exercises.length === 0 ? ("none" as const) : exercises.length === 1 ? ("single" as const) : ("workout" as const);
    return { ...r, kind, exercises, truncated: named.length > MAX_EXERCISES };
  });
export type ClipResult = z.infer<typeof ClipResult>;

export const TemplateLite = z.object({
  id: z.string(),
  title: z.string(),
  type: z.string(),
  primary_muscle_group: z.string(),
  equipment: z.string(),
  is_custom: z.boolean(),
});
export type TemplateLite = z.infer<typeof TemplateLite>;

export const SaveExercise = z.object({
  templateId: z.string().min(1),
  sets: z.number().int().min(1).max(20),
  reps: PosInt.nullable(),
  repRange: RepRange.nullable(),
  cues: z.array(z.string().trim().max(MAX_CUE_TEXT)).max(MAX_CUES), // final, user-edited
  restSeconds: z.number().int().min(0).max(MAX_REST_SECONDS).nullable().optional(), // absent or null: Hevy's default
  superset: z.number().int().min(0).max(MAX_EXERCISES).nullable().optional(), // a group label; the server picks Hevy's ids
});
export type SaveExercise = z.infer<typeof SaveExercise>;

const SaveExercises = z.array(SaveExercise).min(1).max(20);

/**
 * What a save takes from the browser about the video: only what goes into the routine's notes, the creator's handle
 * and a TikTok link. Caption and on-screen text are not needed to save, so they are not taken (any sent are dropped).
 */
export const SaveSource = z.object({
  url: z.string().max(300).refine(isAllowedUrl, "not a TikTok link"),
  handle: z.string().max(100),
});
export type SaveSource = z.infer<typeof SaveSource>;

export const SaveRequest = z.discriminatedUnion("dest", [
  z.object({ dest: z.literal("new"), title: z.string().trim().min(1).max(100), source: SaveSource.nullable(), exercises: SaveExercises }),
  z.object({ dest: z.literal("existing"), routineId: z.string().min(1), source: SaveSource.nullable(), exercises: SaveExercises }),
]);
export type SaveRequest = z.infer<typeof SaveRequest>;

export const CustomExerciseRequest = z.object({
  title: z.string().trim().min(1).max(100),
  exercise_type: ExerciseType,
  equipment_category: EquipmentCategory,
  muscle_group: MuscleGroup,
});
export type CustomExerciseRequest = z.infer<typeof CustomExerciseRequest>;
