import { HevyError } from "@/lib/hevy/client";
import { buildPinnedNotes } from "@/lib/notes";
import { keepConsecutiveGroups } from "@/lib/supersets";
import type { SaveExercise, SaveSource } from "@/lib/schema";
import type {
  HevyRoutine,
  HevyRoutineExercise,
  HevySet,
  PostRoutinesRequestExercise,
  PutRoutinesRequestBody,
  PutRoutinesRequestExercise,
  PutRoutinesRequestSet,
} from "@/lib/hevy/types";

export function toRoutineExercise(e: SaveExercise, source: SaveSource | null, supersetId: number | null = null): PostRoutinesRequestExercise {
  return {
    exercise_template_id: e.templateId,
    superset_id: supersetId,
    rest_seconds: e.restSeconds ?? null,
    pinned_notes: buildPinnedNotes(e.cues, source),
    sets: Array.from({ length: e.sets }, () => ({ type: "normal" as const, reps: e.reps, rep_range: e.repRange })),
  };
}

/**
 * The exercises of one save, in order. Exercises sharing a `superset` label become one Hevy superset, numbered from 0
 * in order of first appearance. A label is kept only when all of its exercises sit together, two or more
 * (`keepConsecutiveGroups`); otherwise they are sent as no superset. Adding to a routine, `toPutBody` moves these ids
 * above the routine's own.
 */
export function toRoutineExercises(exercises: SaveExercise[], source: SaveSource | null): PostRoutinesRequestExercise[] {
  const kept = keepConsecutiveGroups(exercises.map((e) => e.superset));
  const ids = new Map<number, number>();
  return exercises.map((e, i) => {
    const label = kept[i];
    if (label !== null && !ids.has(label)) ids.set(label, ids.size);
    return toRoutineExercise(e, source, label === null ? null : (ids.get(label) as number));
  });
}

/** Hevy's ids are 32-bit: the most this app reads back or writes. */
const MAX_SUPERSET_ID = 2 ** 31 - 1;
const isSupersetId = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 0 && (n as number) <= MAX_SUPERSET_ID;

/** The lowest superset id above every id the routine already uses (0 when it has none). An id it cannot read stops the add. */
function firstFreeSupersetId(exercises: HevyRoutineExercise[]): number {
  let next = 0;
  for (const e of exercises) {
    const id: unknown = e?.superset_id ?? null;
    if (id === null) continue;
    if (!isSupersetId(id)) malformed("superset id");
    next = Math.max(next, id + 1);
  }
  return next;
}

const isIntOrNull = (v: unknown): boolean => v === undefined || v === null || Number.isInteger(v);

const SET_TYPES = ["warmup", "normal", "failure", "dropset"] as const;

/** The update replaces the whole routine, so a read that does not look right must never be written back. */
function malformed(what: string): never {
  throw new HevyError("unknown", `Unexpected routine from Hevy: ${what}`);
}

const byIndex = <T extends { index: number }>(rows: T[]): T[] => [...rows].sort((a, b) => a.index - b.index);

// The set fields the update accepts, plus the read-only `index` (used for order, never sent). A read set with any other
// key carries something this app would drop, so the add stops instead.
const READ_SET_KEYS: ReadonlySet<string> = new Set(["index", "type", "weight_kg", "reps", "distance_meters", "duration_seconds", "custom_metric", "rep_range"]);

/** Every field the update endpoint accepts for a set, copied from the read; `index` is not sent. */
function putSet(s: HevySet): PutRoutinesRequestSet {
  const type = SET_TYPES.find((t) => t === s?.type);
  if (!type) malformed("set type");
  for (const key of Object.keys(s)) if (!READ_SET_KEYS.has(key)) malformed(`set field ${key}`);
  return {
    type,
    weight_kg: s.weight_kg ?? null,
    reps: s.reps ?? null,
    distance_meters: s.distance_meters ?? null,
    duration_seconds: s.duration_seconds ?? null,
    custom_metric: s.custom_metric ?? null,
    ...(s.rep_range ? { rep_range: s.rep_range } : {}),
  };
}

/**
 * The exercise's notes go back as its `pinned_notes`, whole and in order. The read's `notes` string is not sent: Hevy
 * documents it as all of the pinned notes joined into one string, and the update ignores `notes` when `pinned_notes` is set.
 * Ids, titles and timestamps are read-only and dropped.
 */
function putExercise(e: HevyRoutineExercise): PutRoutinesRequestExercise {
  if (!e || typeof e.exercise_template_id !== "string" || e.exercise_template_id === "") malformed("exercise template");
  if (!Array.isArray(e.sets)) malformed("sets");
  if (!Array.isArray(e.pinned_notes)) malformed("pinned notes");
  if (!isIntOrNull(e.superset_id)) malformed("superset id");
  if (!isIntOrNull(e.rest_seconds)) malformed("rest");
  return {
    exercise_template_id: e.exercise_template_id,
    superset_id: e.superset_id ?? null,
    rest_seconds: e.rest_seconds ?? null,
    pinned_notes: e.pinned_notes.map((n) => ({ content: n.content })),
    sets: byIndex(e.sets).map(putSet),
  };
}

/**
 * An added exercise as the update endpoint wants it: no `rep_range: null` on its sets, and its superset id (if any)
 * moved up by `supersetBase` so it never joins one of the routine's own supersets. Does not touch the original.
 */
function putAdded(e: PostRoutinesRequestExercise, supersetBase: number): PutRoutinesRequestExercise {
  return {
    ...e,
    ...(e.superset_id != null ? { superset_id: e.superset_id + supersetBase } : {}),
    sets: e.sets?.map(({ rep_range, ...rest }) => (rep_range ? { ...rest, rep_range } : rest)),
  };
}

/**
 * Hevy's update replaces the whole routine, so this sends back everything that was read,
 * in order, with the new exercises appended last. Throws (writing nothing) if the read is not as expected.
 * `notes` is sent only when the read carried a string; Hevy's documented read response has none.
 */
export function toPutBody(routine: HevyRoutine, added: PostRoutinesRequestExercise[]): PutRoutinesRequestBody {
  if (!routine || typeof routine !== "object" || typeof routine.title !== "string" || routine.title === "") malformed("routine");
  if (!Array.isArray(routine.exercises)) malformed("exercises");
  const supersetBase = firstFreeSupersetId(routine.exercises);
  // The new groups must fit above the routine's own; if they cannot, nothing is written.
  const lastAdded = Math.max(-1, ...added.map((e) => e.superset_id ?? -1));
  if (lastAdded >= 0 && supersetBase + lastAdded > MAX_SUPERSET_ID) malformed("no superset id left");
  return {
    routine: {
      title: routine.title,
      folder_id: routine.folder_id ?? null,
      ...(typeof routine.notes === "string" ? { notes: routine.notes } : {}),
      exercises: [...byIndex(routine.exercises).map(putExercise), ...added.map((e) => putAdded(e, supersetBase))],
    },
  };
}

export { alreadyInRoutine } from "@/lib/already-in-routine";
