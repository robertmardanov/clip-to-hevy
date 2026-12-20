import { describe, expect, test } from "vitest";
import { ClipExercise, ClipResult, SaveRequest, type SaveExercise } from "@/lib/schema";
import { initialState, reduce, saveBlockers, supersetPartners, toSaveRequest, type State } from "@/app/add/state";
import { toPutBody, toRoutineExercise, toRoutineExercises } from "@/lib/hevy/routines";
import type { HevyRoutine } from "@/lib/hevy/types";
import type { TemplateLite } from "@/lib/schema";
import { EXAMPLE_CLIP } from "@/lib/example";
import templates from "./fixtures/templates.json";
import superset from "./fixtures/routine-superset.json";

const T = templates as TemplateLite[];
const base = { name: "Squat", alternatives: [], cues: [], sets: null, reps: null, repRange: null, exerciseType: null, equipment: null, muscleGroup: null };
const parse = (o: object) => ClipExercise.parse({ ...base, ...o });

describe("model output: rest is read leniently", () => {
  test.each([
    [90, 90],
    [5, 5],
    [600, 600],
    [90.4, 90],
    ["90", 90],
    ["90s", 90],
    ["90 sec", 90],
    ["90 seconds", 90],
    ["1:30", 90],
    ["2 min", 120],
    ["1.5 min", 90],
    ["2 minutes", 120],
    [" 45S ", 45],
    [4, null],
    [0, null],
    [-30, null],
    [601, null],
    ["11 min", null],
    ["a while", null],
    ["", null],
    [null, null],
    [true, null],
    [{}, null],
    [Number.NaN, null],
  ])("%j → %j", (input, out) => {
    expect(parse({ restSeconds: input }).restSeconds).toBe(out);
  });
});

describe("model output: superset labels are read leniently", () => {
  test.each([
    ["A", "A"],
    [" a1 ", "A"],
    ["b", "B"],
    ["Superset 1", "SUPERSET 1"],
    [2, "2"],
    ["", null],
    ["   ", null],
    [null, null],
    [true, null],
    [[], null],
    ["x".repeat(41), null],
  ])("%j → %j", (input, out) => {
    expect(parse({ superset: input }).superset).toBe(out);
  });
});

test("a model answer without the new fields still loads, with no rest and no superset", () => {
  const r = ClipResult.parse({ kind: "single", title: null, exercises: [base] });
  expect(r.exercises[0].restSeconds ?? null).toBeNull();
  expect(r.exercises[0].superset ?? null).toBeNull();
  const s = reduce(initialState, { type: "load", result: r, templates: T });
  expect([s.cards[0].rest, s.cards[0].supersetGroup]).toEqual([null, null]);
});

test("model labels in A1/A2 style, or differing only in case, are one group", () => {
  const r = ClipResult.parse({
    kind: "workout",
    title: null,
    exercises: [
      { ...base, name: "A", superset: "A1" },
      { ...base, name: "B", superset: "a2" },
      { ...base, name: "C", superset: "b" },
      { ...base, name: "D", superset: "B" },
      { ...base, name: "E", superset: "1" },
      { ...base, name: "F", superset: "2" },
    ],
  });
  expect(r.exercises.map((e) => e.superset)).toEqual(["A", "A", "B", "B", null, null]);
});

test("a number followed by one letter is the number's group; it does not merge with the letter-first style", () => {
  const r = ClipResult.parse({
    kind: "workout",
    title: null,
    exercises: [
      { ...base, name: "A", superset: "1A" },
      { ...base, name: "B", superset: "1b" },
      { ...base, name: "C", superset: "A1" },
      { ...base, name: "D", superset: "a2" },
      { ...base, name: "E", superset: "2a" },
      { ...base, name: "F", superset: "2B" },
    ],
  });
  expect(r.exercises.map((e) => e.superset)).toEqual(["1", "1", "A", "A", "2", "2"]);
});

test("non-adjacent labels from the model are no superset", () => {
  const r = ClipResult.parse({ kind: "workout", title: null, exercises: [{ ...base, name: "A", superset: "x" }, { ...base, name: "B", superset: null }, { ...base, name: "C", superset: "x" }] });
  expect(r.exercises.map((e) => e.superset)).toEqual([null, null, null]);
});

test("a superset label used by only one exercise is not a superset", () => {
  const r = ClipResult.parse({
    kind: "workout",
    title: null,
    exercises: [
      { ...base, name: "A", superset: "x" },
      { ...base, name: "B", superset: "y" },
      { ...base, name: "C", superset: "y" },
    ],
  });
  expect(r.exercises.map((e) => e.superset)).toEqual([null, "Y", "Y"]);
  // Parsing again (the browser re-reads the server's answer) changes nothing.
  expect(ClipResult.parse(r).exercises.map((e) => e.superset)).toEqual([null, "Y", "Y"]);
});

test("a label whose partner was cut past 20 exercises is not a superset", () => {
  const many = Array.from({ length: 21 }, (_, i) => ({ ...base, name: `E${i}`, superset: i === 19 || i === 20 ? "z" : null }));
  const r = ClipResult.parse({ kind: "workout", title: null, exercises: many });
  expect(r.exercises).toHaveLength(20);
  expect(r.exercises[19].superset).toBeNull();
});

// ---------- page state ----------

const clip = (exercises: object[]): ClipResult => ClipResult.parse({ kind: "workout", title: "Day", exercises: exercises.map((e) => ({ ...base, ...e })) });
const load = (r: ClipResult): State => reduce(initialState, { type: "load", result: r, templates: T });
const names = ["Barbell bench press", "Incline bench press", "Romanian Deadlift"];

describe("cards", () => {
  test("load: rest and groups come from the clip; labels become group numbers; no default rest", () => {
    const s = load(clip([
      { name: names[0], superset: "A", restSeconds: 90 },
      { name: names[1], superset: "A" },
      { name: names[2], superset: "B" },
      { name: "Squat", superset: "B" },
      { name: "Pull Up" },
    ]));
    expect(s.cards.map((c) => c.rest)).toEqual([90, null, null, null, null]);
    expect(s.cards.map((c) => c.supersetGroup)).toEqual([0, 0, 1, 1, null]);
  });

  test("setRest keeps whole seconds 0–600, else blank", () => {
    const s = load(clip([{ name: names[0] }, { name: names[1] }]));
    const id = s.cards[0].id;
    expect(reduce(s, { type: "setRest", id, rest: 120 }).cards[0].rest).toBe(120);
    expect(reduce(s, { type: "setRest", id, rest: 0 }).cards[0].rest).toBe(0);
    expect(reduce(s, { type: "setRest", id, rest: 600 }).cards[0].rest).toBe(600);
    for (const bad of [-1, 601, 1.5, null]) expect(reduce(s, { type: "setRest", id, rest: bad }).cards[0].rest).toBeNull();
  });

  test("Remove superset on one of two clears the whole group", () => {
    const s = load(clip([{ name: names[0], superset: "A" }, { name: names[1], superset: "A" }, { name: names[2] }]));
    const after = reduce(s, { type: "clearSuperset", id: s.cards[0].id });
    expect(after.cards.map((c) => c.supersetGroup)).toEqual([null, null, null]);
  });

  test("Remove superset on the last of three leaves the first two together", () => {
    const s = load(clip([{ name: names[0], superset: "A" }, { name: names[1], superset: "A" }, { name: names[2], superset: "A" }]));
    const after = reduce(s, { type: "clearSuperset", id: s.cards[2].id });
    expect(after.cards.map((c) => c.supersetGroup)).toEqual([0, 0, null]);
  });

  test("Remove superset on the middle of three ends the superset: the other two no longer sit together", () => {
    const s = load(clip([{ name: names[0], superset: "A" }, { name: names[1], superset: "A" }, { name: names[2], superset: "A" }]));
    const after = reduce(s, { type: "clearSuperset", id: s.cards[1].id });
    expect(after.cards.map((c) => c.supersetGroup)).toEqual([null, null, null]);
    expect(supersetPartners(after.cards, after.cards[0].id)).toEqual([]);
  });

  test("non-adjacent labels from the model are no superset on the page", () => {
    const s = load(clip([{ name: names[0], superset: "A" }, { name: names[1] }, { name: names[2], superset: "A" }]));
    expect(s.cards.map((c) => c.supersetGroup)).toEqual([null, null, null]);
  });

  test("removing a card between two groups does not merge them", () => {
    const s = load(clip([{ name: "a1", superset: "A" }, { name: "a2", superset: "A" }, { name: "x" }, { name: "b1", superset: "B" }, { name: "b2", superset: "B" }]));
    const after = reduce(s, { type: "removeCard", id: s.cards[2].id });
    expect(after.cards.map((c) => c.supersetGroup)).toEqual([0, 0, 1, 1]);
    expect(supersetPartners(after.cards, after.cards[1].id).map((c) => c.name)).toEqual(["a1"]);
  });

  test("after any sequence of removes, every remaining group is one consecutive run of two or more", () => {
    const labels = ["A", "A", "A", null, "B", "B", "C", "C", "C", null, "D", "D"];
    const start = load(clip(labels.map((l, i) => ({ name: `E${i}`, superset: l }))));
    const isValid = (st: State) => {
      const groups = new Map<number, number[]>();
      st.cards.forEach((c, i) => c.supersetGroup !== null && groups.set(c.supersetGroup, [...(groups.get(c.supersetGroup) ?? []), i]));
      return [...groups.values()].every((ix) => ix.length >= 2 && ix[ix.length - 1] - ix[0] + 1 === ix.length);
    };
    let seed = 7;
    // 32-bit integer steps (Math.imul), so the sequence never loses precision and stays a real mix of choices.
    const rnd = (n: number) => {
      seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
      return (seed >>> 16) % n;
    };
    const used = { removeCard: 0, clearSuperset: 0 };
    for (let run = 0; run < 200; run++) {
      let st = start;
      while (st.cards.length > 1) {
        const c = st.cards[rnd(st.cards.length)];
        const type = rnd(2) ? "removeCard" : "clearSuperset";
        used[type]++;
        st = reduce(st, { type, id: c.id });
        expect(isValid(st)).toBe(true);
      }
    }
    // A real mix of both actions, not one repeated.
    expect(used.removeCard).toBeGreaterThan(1000);
    expect(used.clearSuperset).toBeGreaterThan(500);
  });

  test("removing a card leaves a lone partner out of the superset", () => {
    const s = load(clip([{ name: names[0], superset: "A" }, { name: names[1], superset: "A" }, { name: names[2] }]));
    const after = reduce(s, { type: "removeCard", id: s.cards[0].id });
    expect(after.cards.map((c) => c.supersetGroup)).toEqual([null, null]);
    expect(supersetPartners(after.cards, after.cards[0].id)).toEqual([]);
  });

  test("partners are the other members of the group, in order", () => {
    const s = load(clip([{ name: "Squat" }, { name: names[0], superset: "A" }, { name: names[1], superset: "A" }, { name: names[2], superset: "A" }]));
    expect(supersetPartners(s.cards, s.cards[1].id).map((c) => c.name)).toEqual([names[1], names[2]]);
    expect(supersetPartners(s.cards, s.cards[0].id)).toEqual([]);
  });

  test("an unmatched superset member blocks Save like any unmatched card", () => {
    const s = load(clip([{ name: names[0], superset: "A" }, { name: "Archer Pull", superset: "A" }]));
    expect(saveBlockers(s)).toEqual(['Pick or create the Hevy exercise for "Archer Pull".']);
  });
});

describe("save request from the page", () => {
  test("carries rest and group only when set", () => {
    const s = load(clip([{ name: names[0], superset: "A", restSeconds: 90 }, { name: names[1], superset: "A" }, { name: names[2] }]));
    const ex = toSaveRequest(s, null).exercises;
    expect(ex[0]).toMatchObject({ restSeconds: 90, superset: 0 });
    expect(ex[1]).toMatchObject({ superset: 0 });
    expect("restSeconds" in ex[1]).toBe(false);
    expect("restSeconds" in ex[2] || "superset" in ex[2]).toBe(false);
  });

  test("a clip with no rest or superset gives the same body as before (no new keys)", () => {
    const s = load(clip([{ name: names[0] }]));
    expect(toSaveRequest(s, null).exercises[0]).toEqual({ templateId: "A1B2C305", sets: 2, reps: 6, repRange: null, cues: [] });
  });

  test("the bundled example saves exactly as before", () => {
    const s = reduce(initialState, { type: "load", result: EXAMPLE_CLIP, templates: T });
    for (const e of toSaveRequest(s, null).exercises) expect(Object.keys(e).sort()).toEqual(["cues", "repRange", "reps", "sets", "templateId"]);
  });
});

// ---------- /api/save body ----------

const saveEx = { templateId: "T1", sets: 3, reps: null, repRange: null, cues: [] };
const req = (o: object) => SaveRequest.safeParse({ dest: "new", title: "X", source: null, exercises: [{ ...saveEx, ...o }] });

describe("save body limits", () => {
  test.each([[-1], [601], [1.5], ["90"], [true]])("rejects restSeconds %j", (v) => expect(req({ restSeconds: v }).success).toBe(false));
  test.each([[1.5], [-1], [21], ["0"], [true]])("rejects superset %j", (v) => expect(req({ superset: v }).success).toBe(false));
  test.each([[0], [600], [null]])("takes restSeconds %j", (v) => expect(req({ restSeconds: v }).success).toBe(true));
  test.each([[0], [20], [null]])("takes superset %j", (v) => expect(req({ superset: v }).success).toBe(true));
  test("takes a body without the new keys", () => expect(req({}).success).toBe(true));
});

// ---------- Hevy bodies ----------

const se = (o: Partial<SaveExercise> = {}): SaveExercise => ({ ...saveEx, ...o });

describe("Hevy bodies", () => {
  test("rest goes to rest_seconds; blank stays null", () => {
    expect(toRoutineExercise(se({ restSeconds: 90 }), null).rest_seconds).toBe(90);
    expect(toRoutineExercise(se({ restSeconds: 0 }), null).rest_seconds).toBe(0);
    expect(toRoutineExercise(se({ restSeconds: null }), null).rest_seconds).toBeNull();
    expect(toRoutineExercise(se(), null).rest_seconds).toBeNull();
  });

  test("without rest or superset the exercise is byte-identical to before", () => {
    expect(JSON.stringify(toRoutineExercises([se()], null)[0])).toBe(JSON.stringify(toRoutineExercise(se(), null)));
    expect(JSON.stringify(toRoutineExercise(se(), null))).toBe(
      '{"exercise_template_id":"T1","superset_id":null,"rest_seconds":null,"pinned_notes":[],"sets":[{"type":"normal","reps":null,"rep_range":null},{"type":"normal","reps":null,"rep_range":null},{"type":"normal","reps":null,"rep_range":null}]}',
    );
  });

  test("new routine: groups get ids from 0 in order of first appearance; two groups differ", () => {
    const out = toRoutineExercises([se({ superset: 7 }), se({ superset: 7 }), se(), se({ superset: 2 }), se({ superset: 2 })], null);
    expect(out.map((e) => e.superset_id)).toEqual([0, 0, null, 1, 1]);
  });

  test("a label whose exercises are not all together is sent as no superset", () => {
    expect(toRoutineExercises([se({ superset: 0 }), se(), se({ superset: 0 })], null).map((e) => e.superset_id)).toEqual([null, null, null]);
    expect(toRoutineExercises([se({ superset: 0 }), se({ superset: 0 }), se(), se({ superset: 0 })], null).map((e) => e.superset_id)).toEqual([null, null, null, null]);
    expect(toRoutineExercises([se({ superset: 5 }), se({ superset: 5 }), se({ superset: 2 }), se({ superset: 2 })], null).map((e) => e.superset_id)).toEqual([0, 0, 1, 1]);
  });

  test("a group with one member left is sent as no superset", () => {
    const out = toRoutineExercises([se({ superset: 0 }), se({ superset: 1 }), se({ superset: 1 })], null);
    expect(out.map((e) => e.superset_id)).toEqual([null, 0, 0]);
  });

  const routine = (ids: (number | null)[]): HevyRoutine => {
    const r = structuredClone(superset) as unknown as HevyRoutine;
    r.exercises = ids.map((id, i) => ({ ...structuredClone(r.exercises[i % r.exercises.length]), index: i, superset_id: id }));
    return r;
  };

  test("adding to a routine already using superset ids {0, 3}: new ids are above them, existing unchanged", () => {
    const current = routine([0, 0, 3, 3, null]);
    const before = toPutBody(current, []).routine.exercises;
    const added = toRoutineExercises([se({ superset: 0 }), se({ superset: 0 }), se({ superset: 1, restSeconds: 60 }), se({ superset: 1 })], null);
    const put = toPutBody(current, added).routine.exercises;
    expect(JSON.stringify(put.slice(0, 5))).toBe(JSON.stringify(before));
    expect(put.slice(5).map((e) => e.superset_id)).toEqual([4, 4, 5, 5]);
    expect(put[7].rest_seconds).toBe(60);
    expect(added.map((e) => e.superset_id)).toEqual([0, 0, 1, 1]); // the input is not changed
  });

  test("adding to a routine with supersets 0 and 1 starts at 2", () => {
    const put = toPutBody(routine([0, 0, 1, 1]), toRoutineExercises([se({ superset: 3 }), se({ superset: 3 })], null)).routine.exercises;
    expect(put.slice(4).map((e) => e.superset_id)).toEqual([2, 2]);
  });

  test("adding to a routine with no supersets starts at 0; added exercises without a group stay null", () => {
    const put = toPutBody(routine([null, null]), toRoutineExercises([se({ superset: 0 }), se({ superset: 0 }), se()], null)).routine.exercises;
    expect(put.map((e) => e.superset_id)).toEqual([null, null, 0, 0, null]);
  });
});

// ---------- model prompt ----------

describe("prompt", () => {
  test("rest only when a number is stated; supersets only when the video says so", async () => {
    const { SYSTEM_PROMPT } = await import("@/lib/extract");
    expect(SYSTEM_PROMPT).toMatch(/restSeconds[^\n]*only when the text states a number/);
    expect(SYSTEM_PROMPT).toMatch(/"rest 2 min" is 120/);
    expect(SYSTEM_PROMPT).toMatch(/logged numbers[^\n]*not rest/);
    expect(SYSTEM_PROMPT).toMatch(/superset[^\n]*"back to back", "no rest between"[^\n]*A1\/A2/);
    expect(SYSTEM_PROMPT).toMatch(/circuit or giant set of three or more exercises is one group/);
  });

  test("junk in the new fields never fails a read", async () => {
    const { extractClip } = await import("@/lib/extract");
    const llm = async () => ({ kind: "workout", title: null, exercises: [{ ...base, name: "A", restSeconds: "forever", superset: { x: 1 } }, { ...base, name: "B", restSeconds: -5, superset: 3.5 }] });
    const r = await extractClip({ text: "x" }, llm);
    expect(r.exercises.map((e) => [e.restSeconds, e.superset])).toEqual([[null, null], [null, null]]);
  });
});

// ---------- adding to a routine: what is read must be understood ----------

const set0 = { index: 0, type: "normal", weight_kg: 50, reps: 8, rep_range: null, distance_meters: null, duration_seconds: null, custom_metric: null };
const readEx = (index: number, tpl: string, superset_id: unknown, rest_seconds: unknown) =>
  ({ index, title: tpl, exercise_template_id: tpl, superset_id, rest_seconds, pinned_notes: [], notes: null, sets: [set0] }) as unknown as HevyRoutine["exercises"][number];
const readRoutine = (exercises: HevyRoutine["exercises"]): HevyRoutine => ({ id: "R", title: "Upper", folder_id: null, created_at: "", updated_at: "", exercises });

describe("append guard", () => {
  test("PUT body, written out: existing ids {0, 3} and rest kept; two new groups get 4 and 5", () => {
    const current = readRoutine([readEx(0, "E0", 0, 90), readEx(1, "E1", 0, 60), readEx(2, "E2", 3, 0), readEx(3, "E3", 3, null), readEx(4, "E4", null, 120)]);
    const added = toRoutineExercises([se({ templateId: "N0", sets: 1, superset: 0, restSeconds: 45 }), se({ templateId: "N1", sets: 1, superset: 0 }), se({ templateId: "N2", sets: 1, superset: 1 }), se({ templateId: "N3", sets: 1, superset: 1 })], null);
    const set = { type: "normal", weight_kg: 50, reps: 8, distance_meters: null, duration_seconds: null, custom_metric: null };
    const body = toPutBody(current, added);
    const s = '"sets":[{"type":"normal","weight_kg":50,"reps":8,"distance_meters":null,"duration_seconds":null,"custom_metric":null}]';
    const existing = [["E0", 0, 90], ["E1", 0, 60], ["E2", 3, 0], ["E3", 3, null], ["E4", null, 120]]
      .map(([t, g, r]) => `{"exercise_template_id":"${t}","superset_id":${g},"rest_seconds":${r},"pinned_notes":[],${s}}`)
      .join(",");
    expect(JSON.stringify(body.routine.exercises.slice(0, 5))).toBe(`[${existing}]`);
    expect(body).toEqual({
      routine: {
        title: "Upper",
        folder_id: null,
        exercises: [
          { exercise_template_id: "E0", superset_id: 0, rest_seconds: 90, pinned_notes: [], sets: [set] },
          { exercise_template_id: "E1", superset_id: 0, rest_seconds: 60, pinned_notes: [], sets: [set] },
          { exercise_template_id: "E2", superset_id: 3, rest_seconds: 0, pinned_notes: [], sets: [set] },
          { exercise_template_id: "E3", superset_id: 3, rest_seconds: null, pinned_notes: [], sets: [set] },
          { exercise_template_id: "E4", superset_id: null, rest_seconds: 120, pinned_notes: [], sets: [set] },
          { exercise_template_id: "N0", superset_id: 4, rest_seconds: 45, pinned_notes: [], sets: [{ type: "normal", reps: null }] },
          { exercise_template_id: "N1", superset_id: 4, rest_seconds: null, pinned_notes: [], sets: [{ type: "normal", reps: null }] },
          { exercise_template_id: "N2", superset_id: 5, rest_seconds: null, pinned_notes: [], sets: [{ type: "normal", reps: null }] },
          { exercise_template_id: "N3", superset_id: 5, rest_seconds: null, pinned_notes: [], sets: [{ type: "normal", reps: null }] },
        ],
      },
    });
  });

  test.each([
    ["MAX_SAFE_INTEGER", Number.MAX_SAFE_INTEGER],
    ["1e20", 1e20],
    ['a string "3"', "3"],
    ["a float", 1.5],
    ["negative", -1],
    ["above 2^31-1", 2 ** 31],
    ["NaN", Number.NaN],
    ["true", true],
  ])("an existing superset_id that is %s is refused, nothing written", (_n, id) => {
    const current = readRoutine([readEx(0, "E0", id, null)]);
    expect(() => toPutBody(current, [])).toThrow(/Unexpected routine from Hevy/);
    expect(() => toPutBody(current, toRoutineExercises([se({ superset: 0 }), se({ superset: 0 })], null))).toThrow(/Unexpected routine from Hevy/);
  });

  test.each([
    ["a float", 1.5],
    ['a string "90"', "90"],
    ["NaN", Number.NaN],
    ["an object", {}],
  ])("an existing rest_seconds that is %s is refused", (_n, rest) => {
    expect(() => toPutBody(readRoutine([readEx(0, "E0", null, rest)]), [])).toThrow(/Unexpected routine from Hevy/);
  });

  test("an existing id at 2^31-1 is fine alone, but a new group above it is refused", () => {
    const top = readRoutine([readEx(0, "E0", 2 ** 31 - 1, null)]);
    expect(toPutBody(top, toRoutineExercises([se()], null)).routine.exercises[0].superset_id).toBe(2 ** 31 - 1);
    expect(() => toPutBody(top, toRoutineExercises([se({ superset: 0 }), se({ superset: 0 })], null))).toThrow(/Unexpected routine from Hevy/);
    const nearTop = readRoutine([readEx(0, "E0", 2 ** 31 - 3, null)]);
    const two = toRoutineExercises([se({ superset: 0 }), se({ superset: 0 }), se({ superset: 1 }), se({ superset: 1 })], null);
    expect(toPutBody(nearTop, two).routine.exercises.slice(1).map((e) => e.superset_id)).toEqual([2 ** 31 - 2, 2 ** 31 - 2, 2 ** 31 - 1, 2 ** 31 - 1]);
    const three = toRoutineExercises([se({ superset: 0 }), se({ superset: 0 }), se({ superset: 1 }), se({ superset: 1 }), se({ superset: 2 }), se({ superset: 2 })], null);
    expect(() => toPutBody(nearTop, three)).toThrow(/Unexpected routine from Hevy/);
  });

  test("the real routine fixtures still parse", async () => {
    const mixed = (await import("./fixtures/routine-mixed.json")).default as unknown as HevyRoutine;
    const plain = (await import("./fixtures/routine-plain.json")).default as unknown as HevyRoutine;
    expect(() => toPutBody(mixed, [])).not.toThrow();
    expect(() => toPutBody(plain, [])).not.toThrow();
    expect(() => toPutBody(superset as unknown as HevyRoutine, [])).not.toThrow();
  });
});
