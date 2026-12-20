import { describe, expect, test } from "vitest";
import type { Card, State } from "@/app/add/state";
import { DEFAULT_REPS, DEFAULT_SETS, reduce, initialState, toSaveRequest, canSave, saveBlockers } from "@/app/add/state";
import type { ClipResult, ClipSource, TemplateLite } from "@/lib/schema";
import templates from "./fixtures/templates.json";

const T = templates as TemplateLite[];
const source: ClipSource = { url: "https://www.tiktok.com/@a/video/1", handle: "a", caption: "", overlays: [] };
const ex = (o: Partial<ClipResult["exercises"][0]> = {}) => ({ name: "Barbell bench press", alternatives: [] as string[], cues: ["hinge"], sets: null, reps: null, repRange: null, exerciseType: null, equipment: null, muscleGroup: null, ...o });
const single = (o = {}): ClipResult => ({ kind: "single", title: null, truncated: false, exercises: [ex(o)] });
const load = (r: ClipResult) => reduce(initialState, { type: "load", result: r, templates: T });

test("defaults to 2 sets of 6 reps, both flagged as guessed, when the clip gave none", () => {
  const c = load(single()).cards[0];
  expect(c.sets).toBe(DEFAULT_SETS);
  expect(c.reps).toBe(DEFAULT_REPS);
  expect([DEFAULT_SETS, DEFAULT_REPS]).toEqual([2, 6]);
  expect(c.setsGuessed).toBe(true);
  expect(c.repsGuessed).toBe(true);
});
test("the two defaults are independent", () => {
  const a = load(single({ sets: 3 })).cards[0];
  expect([a.sets, a.setsGuessed, a.reps, a.repsGuessed]).toEqual([3, false, 6, true]);
  const b = load(single({ reps: 10 })).cards[0];
  expect([b.sets, b.setsGuessed, b.reps, b.repsGuessed]).toEqual([2, true, 10, false]);
});
test("a rep range is kept and reps are not defaulted", () => {
  const c = load(single({ repRange: { start: 8, end: 12 } })).cards[0];
  expect([c.sets, c.reps, c.repRange, c.repsGuessed]).toEqual([2, null, { start: 8, end: 12 }, false]);
});
test("the save request carries the defaulted reps for the two sets", () => {
  expect(toSaveRequest(load(single()), source).exercises[0]).toMatchObject({ sets: 2, reps: 6, repRange: null });
});
test("editing the defaulted reps clears the tag; clearing the field leaves it blank", () => {
  const s = load(single());
  const id = s.cards[0].id;
  const edited = reduce(s, { type: "setReps", id, reps: 8 }).cards[0];
  expect([edited.reps, edited.repsGuessed]).toEqual([8, false]);
  const cleared = reduce(s, { type: "setReps", id, reps: null }).cards[0];
  expect([cleared.reps, cleared.repsGuessed]).toEqual([null, false]);
});
test("uses the clip's sets, reps and range when given", () => {
  const c = load(single({ sets: 4, reps: 8 })).cards[0];
  expect([c.sets, c.reps, c.setsGuessed, c.repsGuessed]).toEqual([4, 8, false, false]);
  const r = load(single({ sets: 4, repRange: { start: 8, end: 12 } })).cards[0];
  expect([r.repRange, r.repsGuessed]).toEqual([{ start: 8, end: 12 }, false]);
});
test("preselects a confident match and leaves others unmatched", () => {
  expect(load(single()).cards[0].templateId).toBe("A1B2C305");
  expect(load(single({ name: "zzz qqq" })).cards[0].templateId).toBeNull();
});
test("title comes from the clip or the first exercise name", () => {
  expect(load({ ...single(), title: "Pull day" }).title).toBe("Pull day");
  expect(load(single()).title).toBe("Barbell bench press");
});
test("an empty or blank title from the model counts as missing", () => {
  expect(load({ ...single(), title: "" }).title).toBe("Barbell bench press");
  expect(load({ ...single(), title: "   " }).title).toBe("Barbell bench press");
  expect(load({ ...single(), title: "  Pull day " }).title).toBe("Pull day");
});
test("editing sets or reps clears the guessed flag; reps edit drops the range", () => {
  let s = load(single({ repRange: { start: 8, end: 12 } }));
  const id = s.cards[0].id;
  s = reduce(s, { type: "setSets", id, sets: 5 });
  s = reduce(s, { type: "setReps", id, reps: 10 });
  const c = s.cards[0];
  expect([c.sets, c.setsGuessed, c.reps, c.repsGuessed, c.repRange]).toEqual([5, false, 10, false, null]);
});
test("add, edit and remove cues", () => {
  let s = load(single());
  const id = s.cards[0].id;
  s = reduce(s, { type: "addCue", id });
  expect(s.cards[0].cues.map((c) => c.text)).toEqual(["hinge", ""]);
  const [first, added] = s.cards[0].cues;
  s = reduce(s, { type: "editCue", id, cueId: added.id, text: "soft knees" });
  s = reduce(s, { type: "editCue", id, cueId: first.id, text: "hinge hard" });
  expect(s.cards[0].cues.map((c) => c.text)).toEqual(["hinge hard", "soft knees"]);
  s = reduce(s, { type: "removeCue", id, cueId: first.id });
  expect(s.cards[0].cues.map((c) => c.text)).toEqual(["soft knees"]);
});
test("canSave needs a template on every card, a title and valid sets", () => {
  let s = load(single({ name: "zzz qqq" }));
  expect(canSave(s)).toBe(false);
  s = reduce(s, { type: "pick", id: s.cards[0].id, templateId: "A1B2C306" });
  expect(canSave(s)).toBe(true);
  expect(canSave(reduce(s, { type: "setSets", id: s.cards[0].id, sets: null }))).toBe(false);
  expect(canSave(reduce(s, { type: "setTitle", title: "  " }))).toBe(false);
});
test("toSaveRequest builds the request from what is on screen, dropping blank cues", () => {
  let s = load(single({ repRange: { start: 8, end: 12 } }));
  s = reduce(s, { type: "addCue", id: s.cards[0].id });
  expect(toSaveRequest(s, source)).toEqual({
    dest: "new",
    title: "Barbell bench press",
    source,
    exercises: [{ templateId: "A1B2C305", sets: 2, reps: null, repRange: { start: 8, end: 12 }, cues: ["hinge"] }],
  });
});

test("reps of 0, negative or fractional become blank", () => {
  const s = load(single());
  const id = s.cards[0].id;
  for (const bad of [0, -3, 2.5]) expect(reduce(s, { type: "setReps", id, reps: bad }).cards[0].reps).toBeNull();
  expect(reduce(s, { type: "setReps", id, reps: 8 }).cards[0].reps).toBe(8);
});
test("canSave is false for reps the server would reject", () => {
  const s = load(single());
  const bad = { ...s, cards: [{ ...s.cards[0], reps: 0 }] };
  expect(canSave(bad)).toBe(false);
  expect(canSave({ ...s, cards: [{ ...s.cards[0], sets: 21 }] })).toBe(false);
  expect(canSave({ ...s, cards: [{ ...s.cards[0], sets: 2.5 }] })).toBe(false);
});

const workout = (): ClipResult => ({ kind: "workout", title: "Push day", truncated: false, exercises: [ex(), ex({ name: "Incline bench press" })] });
const loadWith = (r: ClipResult, hasRoutines: boolean) => reduce(initialState, { type: "load", result: r, templates: T, hasRoutines });

test("destination defaults: single clip adds to a routine, workout makes a new one, no routines means new only", () => {
  expect(loadWith(single(), true).dest).toBe("existing");
  expect(loadWith(workout(), true).dest).toBe("new");
  expect(loadWith(single(), false).dest).toBe("new");
  expect(load(single()).dest).toBe("new");
});
test("adding to a routine needs a routine picked, not a title", () => {
  let s = reduce(loadWith(single(), true), { type: "setTitle", title: "" });
  expect(canSave(s)).toBe(false);
  s = reduce(s, { type: "setRoutine", routineId: "R1" });
  expect(canSave(s)).toBe(true);
  expect(canSave(reduce(s, { type: "setDest", dest: "new" }))).toBe(false); // title is blank
});
test("toSaveRequest for an existing routine carries the routine id and no title", () => {
  let s = loadWith(single(), true);
  s = reduce(s, { type: "setRoutine", routineId: "R1" });
  expect(toSaveRequest(s, source)).toEqual({
    dest: "existing",
    routineId: "R1",
    source,
    exercises: [{ templateId: "A1B2C305", sets: 2, reps: 6, repRange: null, cues: ["hinge"] }],
  });
});
test("edits survive switching destination back and forth", () => {
  let s = loadWith(single(), true);
  s = reduce(s, { type: "setRoutine", routineId: "R1" });
  s = reduce(s, { type: "setSets", id: s.cards[0].id, sets: 5 });
  s = reduce(reduce(s, { type: "setDest", dest: "new" }), { type: "setDest", dest: "existing" });
  expect([s.cards[0].sets, s.routineId]).toEqual([5, "R1"]);
});

describe("saveBlockers", () => {
  const ready = () => load(single());
  const withCard = (s: State, f: (c: Card) => Card): State => ({ ...s, cards: s.cards.map(f) });

  test("is empty for a saveable state", () => {
    expect(saveBlockers(ready())).toEqual([]);
  });
  test("names each blocker in plain words", () => {
    expect(saveBlockers(withCard(ready(), (c) => ({ ...c, templateId: null })))).toEqual(['Pick or create the Hevy exercise for "Barbell bench press".']);
    expect(saveBlockers({ ...ready(), title: "  " })).toEqual(["Give the routine a name."]);
    expect(saveBlockers({ ...ready(), dest: "existing" })).toEqual(["Choose a routine to add to."]);
    expect(saveBlockers(withCard(ready(), (c) => ({ ...c, sets: null })))).toEqual(['Enter sets from 1 to 20 for "Barbell bench press".']);
    expect(saveBlockers(withCard(ready(), (c) => ({ ...c, sets: 21 })))).toEqual(['Enter sets from 1 to 20 for "Barbell bench press".']);
    const cues = Array.from({ length: 31 }, (_, i) => ({ id: 100 + i, text: "x", from: "user" as const }));
    expect(saveBlockers(withCard(ready(), (c) => ({ ...c, cues })))).toEqual(['Keep it to 30 cues for "Barbell bench press".']);
    const s = ready();
    const many = { ...s, cards: Array.from({ length: 21 }, (_, i) => ({ ...s.cards[0], id: 200 + i })) };
    expect(saveBlockers(many)).toEqual(["Keep it to 20 exercises."]);
  });
  test("lists several blockers in the stated order", () => {
    const s = ready();
    const bad = (id: number, name: string, o: Partial<Card>): Card => ({ ...s.cards[0], id, name, ...o });
    const state: State = {
      ...s,
      dest: "existing",
      cards: [bad(1, "A", { templateId: null, sets: null }), bad(2, "B", { templateId: null }), bad(3, "C", { sets: 0 })],
    };
    expect(saveBlockers(state)).toEqual([
      'Pick or create the Hevy exercise for "A".',
      'Pick or create the Hevy exercise for "B".',
      "Choose a routine to add to.",
      'Enter sets from 1 to 20 for "A".',
      'Enter sets from 1 to 20 for "C".',
    ]);
  });
  test("covers the conditions canSave has beyond the brief", () => {
    expect(saveBlockers({ ...ready(), cards: [] })).toEqual(["Add at least one exercise."]);
    expect(saveBlockers({ ...ready(), title: "x".repeat(101) })).toEqual(["Keep the routine name to 100 characters."]);
    expect(saveBlockers(withCard(ready(), (c) => ({ ...c, reps: 0 })))).toEqual(['Enter reps as a whole number from 1 for "Barbell bench press".']);
  });
  test("agrees with canSave", () => {
    const s = ready();
    const cases: State[] = [
      s,
      withCard(s, (c) => ({ ...c, templateId: null })),
      { ...s, title: "" },
      { ...s, dest: "existing" },
      { ...s, dest: "existing", routineId: "R1" },
      withCard(s, (c) => ({ ...c, sets: null })),
      withCard(s, (c) => ({ ...c, sets: 21 })),
      withCard(s, (c) => ({ ...c, cues: Array.from({ length: 31 }, (_, i) => ({ id: 100 + i, text: "x", from: "user" as const })) })),
      { ...s, cards: Array.from({ length: 21 }, (_, i) => ({ ...s.cards[0], id: 200 + i })) },
      { ...s, cards: [] },
      { ...s, title: "x".repeat(101) },
      withCard(s, (c) => ({ ...c, reps: 0 })),
    ];
    for (const c of cases) expect(canSave(c)).toBe(saveBlockers(c).length === 0);
  });
});

test("a card keeps the model's guess and whether it matched a Hevy exercise", () => {
  const g = load(single({ name: "zzz qqq", exerciseType: "bodyweight_reps", equipment: "none", muscleGroup: "lats" })).cards[0];
  expect(g).toMatchObject({ matched: false, guess: { exerciseType: "bodyweight_reps", equipment: "none", muscleGroup: "lats" } });
  expect(load(single()).cards[0].matched).toBe(true);
});

describe("suggested cues", () => {
  const withSuggested = (cues: string[], videoCues: string[] = []) => {
    let s = load(single({ cues: videoCues }));
    s = reduce(s, { type: "addSuggested", id: s.cards[0].id, cues });
    return s;
  };

  test("video cues start as 'video', added ones as 'user', suggested ones as 'suggested'", () => {
    let s = load(single());
    s = reduce(s, { type: "addCue", id: s.cards[0].id });
    s = reduce(s, { type: "addSuggested", id: s.cards[0].id, cues: ["a"] });
    expect(s.cards[0].cues.map((c) => c.from)).toEqual(["video", "user", "suggested"]);
  });

  test("a suggested cue stays suggested after an edit", () => {
    let s = withSuggested(["Brace"]);
    const q = s.cards[0].cues[0];
    s = reduce(s, { type: "editCue", id: s.cards[0].id, cueId: q.id, text: "Brace hard" });
    expect(s.cards[0].cues[0]).toMatchObject({ text: "Brace hard", from: "suggested" });
  });

  test("saved: video and user cues first, then suggested with 'Suggested: ' exactly once, then the source goes last on the server", () => {
    let s = withSuggested(["Brace", "Chest up", "  "], ["hinge"]);
    const id = s.cards[0].id;
    s = reduce(s, { type: "editCue", id, cueId: s.cards[0].cues[1].id, text: "Brace hard" });
    s = reduce(s, { type: "addCue", id });
    s = reduce(s, { type: "editCue", id, cueId: s.cards[0].cues.at(-1)!.id, text: "my own" });
    const req = toSaveRequest(s, source);
    expect(req.exercises[0].cues).toEqual(["hinge", "my own", "Suggested: Brace hard", "Suggested: Chest up"]);
  });

  test("a user cue that already starts with 'Suggested: ' is not changed", () => {
    const s = load(single({ cues: ["Suggested: mine"] }));
    expect(toSaveRequest(s, source).exercises[0].cues).toEqual(["Suggested: mine"]);
  });
});

describe("removeCard", () => {
  const two = (): ClipResult => ({ kind: "workout", title: "Day", truncated: false, exercises: [ex(), ex({ name: "zzz qqq" })] });

  test("removes that card, so it is neither saved nor blocks Save", () => {
    const s = load(two());
    expect(canSave(s)).toBe(false); // "zzz qqq" has no Hevy exercise
    const after = reduce(s, { type: "removeCard", id: s.cards[1].id });
    expect(after.cards.map((c) => c.name)).toEqual(["Barbell bench press"]);
    expect(canSave(after)).toBe(true);
    expect(toSaveRequest(after, null).exercises).toHaveLength(1);
  });

  test("never removes the last remaining card", () => {
    const s = load(single());
    expect(reduce(s, { type: "removeCard", id: s.cards[0].id })).toBe(s);
  });

  test("an unknown id changes nothing", () => {
    const s = load(two());
    expect(reduce(s, { type: "removeCard", id: 999 }).cards).toHaveLength(2);
  });
});

test("a same-movement exercise is preselected with its variants as choices and does not block saving", () => {
  const s = load(single({ name: "Romanian Deadlift", alternatives: ["SLDL"] }));
  const c = s.cards[0];
  expect([c.templateId, c.matched]).toEqual(["A1B2C302", true]); // the custom variant is preselected
  expect(c.choices).toEqual(["A1B2C302", "A1B2C300", "A1B2C301"]);
  expect(c.alternatives).toEqual(["SLDL"]);
  expect(saveBlockers(s).some((b) => b.includes("Romanian Deadlift"))).toBe(false);
  expect(load(single({ name: "Romanian Deadlift", equipment: "barbell" })).cards[0].templateId).toBe("A1B2C300");
});
test("a different-movement tie loads unselected with its choices and blocks saving like an unmatched card", () => {
  const s = load(single({ name: "Incline Press" }));
  const c = s.cards[0];
  expect([c.templateId, c.matched]).toEqual([null, false]);
  expect(c.choices.length).toBeGreaterThan(1);
  expect(saveBlockers(s)).toContain('Pick or create the Hevy exercise for "Incline Press".');
  const picked = reduce(s, { type: "pick", id: c.id, templateId: c.choices[0] });
  expect(picked.cards[0].templateId).toBe(c.choices[0]);
  expect(picked.cards[0].choices).toEqual(c.choices);
});
test("matched and unmatched cards have no choices", () => {
  expect(load(single()).cards[0].choices).toEqual([]);
  expect(load(single({ name: "zzz qqq" })).cards[0].choices).toEqual([]);
});
test("single-clip names: Incline Press asks, Romanian Deadlift is preselected, Archer Pull is unmatched", () => {
  const inc = load(single({ name: "Incline Press" })).cards[0];
  expect([inc.matched, inc.templateId, inc.choices.length > 1]).toEqual([false, null, true]);
  expect(load(single({ name: "Romanian Deadlift" })).cards[0].matched).toBe(true);
  expect(load(single({ name: "Archer Pull" })).cards[0].templateId).toBeNull();
});
