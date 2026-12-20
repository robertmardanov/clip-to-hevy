import { expect, test } from "vitest";
import { alreadyInRoutine, toPutBody, toRoutineExercise } from "@/lib/hevy/routines";
import type { HevyRoutine } from "@/lib/hevy/types";
import superset from "./fixtures/routine-superset.json";
import plain from "./fixtures/routine-plain.json";
import mixed from "./fixtures/routine-mixed.json";
import realShape from "./fixtures/routine-real-shape.json";

const withSuperset = superset as unknown as HevyRoutine;
const empty = plain as unknown as HevyRoutine;
const added = toRoutineExercise({ templateId: "TPL-NEW", sets: 3, reps: null, repRange: null, cues: ["squeeze"] }, null);

// The update endpoint rejects `rep_range: null`, so the added exercise's sets carry no rep_range key.
const addedPut = { ...added, sets: [1, 2, 3].map(() => ({ type: "normal", reps: null })) };

const existing = [
  {
    exercise_template_id: "TPL-DBBENCH",
    superset_id: 0,
    rest_seconds: 120,
    pinned_notes: [],
    sets: [
      { type: "normal", weight_kg: 32.5, reps: 10, distance_meters: null, duration_seconds: null, custom_metric: null },
      { type: "dropset", weight_kg: 22.5, reps: 12, distance_meters: null, duration_seconds: null, custom_metric: null },
    ],
  },
  {
    exercise_template_id: "TPL-PULLUP",
    superset_id: 0,
    rest_seconds: 90,
    pinned_notes: [
      { content: "Full hang at the bottom" },
      { content: "From @coach on TikTok: https://www.tiktok.com/@coach/video/1" },
    ],
    sets: [
      { type: "warmup", weight_kg: null, reps: 5, distance_meters: null, duration_seconds: null, custom_metric: null },
      { type: "normal", weight_kg: 10, reps: null, distance_meters: null, duration_seconds: null, custom_metric: null, rep_range: { start: 6, end: 8 } },
      { type: "failure", weight_kg: 10, reps: null, distance_meters: null, duration_seconds: null, custom_metric: null, rep_range: { start: 6, end: 8 } },
    ],
  },
  {
    exercise_template_id: "TPL-PLANK",
    superset_id: null,
    rest_seconds: null,
    pinned_notes: [],
    sets: [{ type: "normal", weight_kg: null, reps: null, distance_meters: null, duration_seconds: 60, custom_metric: null }],
  },
];

test("round trip keeps every exercise in index order, with sets, rest, superset, pinned notes, title, folder and notes", () => {
  expect(toPutBody(withSuperset, [])).toEqual({
    routine: { title: "Upper A", folder_id: 4821, exercises: existing },
  });
});

test("the notes key is absent when the read response has none (the documented shape)", () => {
  expect("notes" in toPutBody(withSuperset, [added]).routine).toBe(false);
  expect("notes" in toPutBody(empty, [added]).routine).toBe(false);
});

// Undocumented: Hevy's documented read schema has no routine-level notes. If one ever arrives as a string, keep it.
test("a string notes value on the read is sent back unchanged", () => {
  const body = toPutBody({ ...withSuperset, notes: "Keep rest short." }, [added]);
  expect(body.routine.notes).toBe("Keep rest short.");
});

test("a null notes value on the read is not sent as null", () => {
  expect("notes" in toPutBody({ ...withSuperset, notes: null }, []).routine).toBe(false);
});

test("a mixed routine keeps distance sets, rep ranges and two superset groups", () => {
  const b = toPutBody(mixed as unknown as HevyRoutine, [added]).routine;
  expect(b.exercises.map((e) => [e.exercise_template_id, e.superset_id, e.rest_seconds])).toEqual([
    ["TPL-SQUAT", null, 180], ["TPL-FARMER", null, 60], ["TPL-CURL", 1, 45], ["TPL-PUSHDOWN", 1, 45], ["TPL-NEW", null, null],
  ]);
  expect(b.exercises[1].sets).toEqual([{ type: "normal", weight_kg: 32, reps: null, distance_meters: 40, duration_seconds: null, custom_metric: null }]);
  expect(b.exercises[0].pinned_notes).toEqual([{ content: "Brace before descending" }]);
  expect(b.exercises[2].sets?.[0].rep_range).toEqual({ start: 10, end: 12 });
  expect(b.folder_id).toBeNull();
});

type Rec = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const broken = (mut: (r: Rec) => void) => {
  const r = structuredClone(withSuperset) as unknown as Rec;
  mut(r);
  return r as unknown as HevyRoutine;
};
test.each([
  ["exercises missing", broken((r) => delete r.exercises)],
  ["exercises not an array", broken((r) => (r.exercises = {}))],
  ["exercise without sets", broken((r) => delete r.exercises[0].sets)],
  ["exercise without pinned_notes", broken((r) => delete r.exercises[0].pinned_notes)],
  ["exercise without template id", broken((r) => delete r.exercises[0].exercise_template_id)],
  ["set with unknown type", broken((r) => (r.exercises[0].sets[0].type = "superset"))],
  ["set without type", broken((r) => delete r.exercises[0].sets[0].type)],
  ["empty title", broken((r) => (r.title = ""))],
  ["routine missing", undefined as unknown as HevyRoutine],
])("malformed read throws instead of building a body: %s", (_n, r) => {
  expect(() => toPutBody(r, [added])).toThrow();
});

// Hevy documents the read's per-exercise `notes` as all of the exercise's pinned notes joined into one string, and the
// update ignores `notes` when `pinned_notes` is sent. So the pinned notes are what carry the exercise's notes: they go
// back whole and in order, and the derived `notes` string is not sent.
test("an exercise's notes travel as its pinned notes, in order; the derived notes string is not sent", () => {
  const pull = toPutBody(withSuperset, [added]).routine.exercises[1];
  expect(withSuperset.exercises.find((e) => e.exercise_template_id === "TPL-PULLUP")).toHaveProperty("notes");
  expect(pull.pinned_notes).toEqual([
    { content: "Full hang at the bottom" },
    { content: "From @coach on TikTok: https://www.tiktok.com/@coach/video/1" },
  ]);
  expect("notes" in pull).toBe(false);
});

test("the update body carries no ids, indexes, timestamps or titles on exercises, sets or pinned notes", () => {
  const json = JSON.stringify(toPutBody(withSuperset, [added]).routine.exercises.slice(0, 3));
  expect(json).not.toMatch(/"index"|"id"|created_at|"title"/);
});

test("every set field the update accepts is carried from the read: distance, duration and custom metric too", () => {
  const r = structuredClone(withSuperset) as unknown as HevyRoutine;
  r.exercises[2].sets = [
    { index: 0, type: "normal", weight_kg: 20, reps: 12, rep_range: { start: 10, end: 12 }, distance_meters: 400, duration_seconds: 95, custom_metric: 7 },
    { index: 1, type: "warmup", weight_kg: null, reps: null, rep_range: null, distance_meters: 100, duration_seconds: 30, custom_metric: 3 },
  ];
  expect(toPutBody(r, []).routine.exercises[2].sets).toEqual([
    { type: "normal", weight_kg: 20, reps: 12, rep_range: { start: 10, end: 12 }, distance_meters: 400, duration_seconds: 95, custom_metric: 7 },
    { type: "warmup", weight_kg: null, reps: null, distance_meters: 100, duration_seconds: 30, custom_metric: 3 },
  ]);
});

test("a set field the update does not accept stops the add before anything is written", () => {
  const r = structuredClone(withSuperset) as unknown as Rec;
  r.exercises[0].sets[0].rpe = 8;
  expect(() => toPutBody(r as HevyRoutine, [added])).toThrow(/set field/);
});

test("an added exercise goes last and the earlier ones are unchanged", () => {
  const body = toPutBody(withSuperset, [added]);
  expect(body.routine.exercises).toEqual([...existing, addedPut]);
  expect(body.routine.title).toBe("Upper A");
  expect(body.routine.folder_id).toBe(4821);
});

test("a routine with no exercises gets just the added one; a null folder stays null", () => {
  expect(toPutBody(empty, [added])).toEqual({ routine: { title: "Empty day", folder_id: null, exercises: [addedPut] } });
});

test("sets are kept in set index order even if Hevy sends them shuffled", () => {
  const r = structuredClone(withSuperset);
  r.exercises[1].sets.reverse(); // Bench: dropset first
  const bench = toPutBody(r, []).routine.exercises[0];
  expect(bench.sets?.map((s) => s.type)).toEqual(["normal", "dropset"]);
});

test("alreadyInRoutine", () => {
  expect(alreadyInRoutine(withSuperset, "TPL-PLANK")).toBe(true);
  expect(alreadyInRoutine(withSuperset, "TPL-NEW")).toBe(false);
  expect(alreadyInRoutine(empty, "TPL-PLANK")).toBe(false);
});

test("no set in the update body has a rep_range key when the read value was null, existing or added", () => {
  const sets = toPutBody(withSuperset, [added]).routine.exercises.flatMap((e) => e.sets ?? []);
  expect(sets.length).toBeGreaterThan(0);
  expect(JSON.stringify(sets.filter((s) => !("rep_range" in s)))).not.toContain("rep_range");
  const nullRange = withSuperset.exercises.flatMap((e) => e.sets).filter((s) => s.rep_range === null).length;
  expect(nullRange).toBeGreaterThan(0);
  expect(JSON.stringify(toPutBody(withSuperset, [added])).includes('"rep_range":null')).toBe(false);
});

test("a rep_range object is copied through on read sets and on added sets", () => {
  const b = toPutBody(withSuperset, [toRoutineExercise({ templateId: "N", sets: 1, reps: null, repRange: { start: 8, end: 12 }, cues: [] }, null)]).routine;
  expect(b.exercises[1].sets?.[1].rep_range).toEqual({ start: 6, end: 8 });
  expect(b.exercises[3].sets).toEqual([{ type: "normal", reps: null, rep_range: { start: 8, end: 12 } }]);
});

test("the caller's added exercises are not mutated", () => {
  const before = structuredClone(added);
  toPutBody(withSuperset, [added]);
  expect(added).toEqual(before);
  expect(added.sets?.[0]).toHaveProperty("rep_range", null);
});

// ---------- the shape Hevy actually returns ----------

// Keys as read from a real account: every exercise has exactly these, notes is a string or null, superset_id was null
// in every routine seen (an integer when set) and rest_seconds a number or null.
const real = realShape as unknown as HevyRoutine;
const REAL_EXERCISE_KEYS = ["exercise_template_id", "index", "notes", "pinned_notes", "rest_seconds", "sets", "superset_id", "title"];
const realExisting = [
  {
    exercise_template_id: "D04AC939",
    superset_id: null,
    rest_seconds: 180,
    pinned_notes: [],
    sets: [
      { type: "warmup", weight_kg: 60, reps: 5, distance_meters: null, duration_seconds: null, custom_metric: null },
      { type: "normal", weight_kg: 100, reps: 5, distance_meters: null, duration_seconds: null, custom_metric: null },
    ],
  },
  {
    exercise_template_id: "6A6C31A5",
    superset_id: null,
    rest_seconds: null,
    pinned_notes: [{ content: "Lean back slightly" }],
    sets: [{ type: "normal", weight_kg: 55, reps: null, distance_meters: null, duration_seconds: null, custom_metric: null, rep_range: { start: 8, end: 12 } }],
  },
  {
    exercise_template_id: "C6C9B8A0",
    superset_id: null,
    rest_seconds: 60,
    pinned_notes: [],
    sets: [{ type: "normal", weight_kg: null, reps: null, distance_meters: null, duration_seconds: 60, custom_metric: null }],
  },
];

test("the real-shape fixture has exactly the keys Hevy returns", () => {
  for (const e of realShape.exercises) {
    expect(Object.keys(e).sort()).toEqual(REAL_EXERCISE_KEYS);
    expect(e.notes === null || typeof e.notes === "string").toBe(true);
    expect(Array.isArray(e.pinned_notes)).toBe(true);
    expect(e.superset_id === null || Number.isInteger(e.superset_id)).toBe(true);
    expect(e.rest_seconds === null || typeof e.rest_seconds === "number").toBe(true);
  }
});

test("appending to a routine of the real shape sends its exercises back unchanged, the new one last", () => {
  const body = toPutBody(real, [added]);
  expect(body).toEqual({ routine: { title: "Full Body B", folder_id: null, exercises: [...realExisting, addedPut] } });
});

test("a real-shape exercise with an integer superset_id keeps it, and the added superset goes above it", () => {
  const r = structuredClone(realShape);
  (r.exercises[1] as { superset_id: number | null }).superset_id = 0;
  (r.exercises[2] as { superset_id: number | null }).superset_id = 0;
  const pair = [0, 1].map(() => toRoutineExercise({ templateId: "TPL-NEW", sets: 2, reps: 10, repRange: null, cues: [], superset: 0 }, null, 0));
  const ex = toPutBody(r as unknown as HevyRoutine, pair).routine.exercises;
  expect(ex.map((e) => e.superset_id)).toEqual([null, 0, 0, 1, 1]);
  expect(ex.slice(0, 3)).toEqual([realExisting[0], { ...realExisting[1], superset_id: 0 }, { ...realExisting[2], superset_id: 0 }]);
});
