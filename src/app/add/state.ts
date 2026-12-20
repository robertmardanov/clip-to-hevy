import { matchExercise } from "@/lib/match";
import { keepConsecutiveGroups } from "@/lib/supersets";
import { MAX_REST_SECONDS, type ClipResult, type ClipSource, type EquipmentCategory, type ExerciseType, type MuscleGroup, type RepRange, type SaveRequest, type TemplateLite } from "@/lib/schema";

export const DEFAULT_SETS = 2;
export const DEFAULT_REPS = 6;
export const MAX_SETS = 20;

/** Where a cue came from. A suggested cue stays "suggested" even after the user edits it. */
export type CueFrom = "video" | "user" | "suggested";
export type Cue = { id: number; text: string; from: CueFrom };

export const SUGGESTED_PREFIX = "Suggested: ";

export type Card = {
  id: number;
  name: string; // as the video calls it
  templateId: string | null;
  choices: string[]; // template ids offered while the exercise needs a choice between equipment variants, else []
  alternatives: string[]; // other exercises the video named for this slot
  matched: boolean; // true when the app preselected a Hevy exercise on load
  guess: { exerciseType: ExerciseType | null; equipment: EquipmentCategory | null; muscleGroup: MuscleGroup | null }; // the model's guess, for creating a custom exercise
  sets: number | null; // null only while the field is empty
  setsGuessed: boolean; // true while holding the app's default, not the video's value
  reps: number | null;
  repRange: RepRange | null;
  repsGuessed: boolean;
  cues: Cue[];
  rest: number | null; // seconds; null (blank) = Hevy's default. Only ever filled from the video or by the person.
  supersetGroup: number | null; // cards sharing a number are one superset; always two or more, else null
};

export type Dest = "new" | "existing";

export type State = { dest: Dest; routineId: string | null; title: string; cards: Card[]; nextId: number };

export const initialState: State = { dest: "new", routineId: null, title: "", cards: [], nextId: 1 };

export type Action =
  | { type: "load"; result: ClipResult; templates: TemplateLite[]; hasRoutines?: boolean }
  | { type: "setDest"; dest: Dest }
  | { type: "setRoutine"; routineId: string | null }
  | { type: "setTitle"; title: string }
  | { type: "pick"; id: number; templateId: string }
  | { type: "setSets"; id: number; sets: number | null }
  | { type: "setReps"; id: number; reps: number | null }
  | { type: "addCue"; id: number }
  | { type: "addSuggested"; id: number; cues: string[] }
  | { type: "editCue"; id: number; cueId: number; text: string }
  | { type: "removeCue"; id: number; cueId: number }
  | { type: "setRest"; id: number; rest: number | null }
  | { type: "clearSuperset"; id: number }
  | { type: "removeCard"; id: number };

const update = (s: State, id: number, f: (c: Card) => Card): State => ({
  ...s,
  cards: s.cards.map((c) => (c.id === id ? f(c) : c)),
});

/** A superset is two or more cards sitting together: a group left with fewer, or with a gap, loses it. */
function dropLoneGroups(cards: Card[]): Card[] {
  const kept = keepConsecutiveGroups(cards.map((c) => c.supersetGroup));
  return cards.map((c, i) => (c.supersetGroup !== null && kept[i] === null ? { ...c, supersetGroup: null } : c));
}

/** The other cards in this card's superset, in list order; empty when it is in none. */
export function supersetPartners(cards: Card[], id: number): Card[] {
  const group = cards.find((c) => c.id === id)?.supersetGroup ?? null;
  return group === null ? [] : cards.filter((c) => c.id !== id && c.supersetGroup === group);
}

/** How the card names its superset partners: each partner's chosen Hevy exercise, else what the video called it. */
export const supersetNames = (cards: Card[], id: number, templates: TemplateLite[]): string[] =>
  supersetPartners(cards, id).map((c) => templates.find((t) => t.id === c.templateId)?.title ?? c.name);

export function reduce(s: State, a: Action): State {
  switch (a.type) {
    case "load": {
      let next = 1;
      const groups = new Map<string, number>(); // the video's superset labels, numbered in order of first appearance
      for (const e of a.result.exercises) if (e.superset && !groups.has(e.superset)) groups.set(e.superset, groups.size);
      const cards = a.result.exercises.map((e): Card => {
        const m = matchExercise(e.name, a.templates, e.equipment);
        const templateId = m.kind === "matched" ? m.template.id : null;
        return {
          id: next++,
          name: e.name,
          templateId,
          choices: m.kind === "choose" ? m.options.map((o) => o.id) : m.kind === "matched" ? (m.variants ?? []).map((v) => v.id) : [],
          alternatives: e.alternatives,
          matched: templateId !== null,
          guess: { exerciseType: e.exerciseType, equipment: e.equipment, muscleGroup: e.muscleGroup },
          sets: e.sets ?? DEFAULT_SETS,
          setsGuessed: e.sets === null,
          reps: e.reps ?? (e.repRange === null ? DEFAULT_REPS : null),
          repRange: e.repRange,
          repsGuessed: e.reps === null && e.repRange === null,
          cues: e.cues.map((text): Cue => ({ id: next++, text, from: "video" })),
          rest: e.restSeconds ?? null,
          supersetGroup: e.superset ? (groups.get(e.superset) ?? null) : null,
        };
      });
      const dest: Dest = a.hasRoutines && a.result.kind === "single" ? "existing" : "new";
      return { dest, routineId: null, title: a.result.title?.trim() || (a.result.exercises[0]?.name ?? ""), cards: dropLoneGroups(cards), nextId: next };
    }
    case "setDest":
      return { ...s, dest: a.dest };
    case "setRoutine":
      return { ...s, routineId: a.routineId };
    case "setTitle":
      return { ...s, title: a.title };
    case "pick":
      return update(s, a.id, (c) => ({ ...c, templateId: a.templateId }));
    case "setSets":
      return update(s, a.id, (c) => ({ ...c, sets: a.sets, setsGuessed: false }));
    case "setReps":
      return update(s, a.id, (c) => ({ ...c, reps: repsValid(a.reps) ? a.reps : null, repRange: null, repsGuessed: false }));
    case "addCue":
      return { ...update(s, a.id, (c) => ({ ...c, cues: [...c.cues, { id: s.nextId, text: "", from: "user" as const }] })), nextId: s.nextId + 1 };
    case "addSuggested":
      return {
        ...update(s, a.id, (c) => ({ ...c, cues: [...c.cues, ...a.cues.map((text, i): Cue => ({ id: s.nextId + i, text, from: "suggested" }))] })),
        nextId: s.nextId + a.cues.length,
      };
    case "editCue":
      return update(s, a.id, (c) => ({ ...c, cues: c.cues.map((q) => (q.id === a.cueId ? { ...q, text: a.text } : q)) }));
    case "removeCue":
      return update(s, a.id, (c) => ({ ...c, cues: c.cues.filter((q) => q.id !== a.cueId) }));
    case "setRest":
      return update(s, a.id, (c) => ({ ...c, rest: restValid(a.rest) ? a.rest : null }));
    case "clearSuperset": {
      // This card leaves its superset; if that leaves one card, or splits the rest apart, the superset is gone.
      const cards = s.cards.map((c) => (c.id === a.id ? { ...c, supersetGroup: null } : c));
      return { ...s, cards: dropLoneGroups(cards) };
    }
    case "removeCard":
      // The last card stays: a save needs at least one exercise. A partner left alone is no longer in a superset.
      return s.cards.length > 1 ? { ...s, cards: dropLoneGroups(s.cards.filter((c) => c.id !== a.id)) } : s;
  }
}

const repsValid = (n: number | null): n is number => n !== null && Number.isInteger(n) && n >= 1;
const restValid = (n: number | null): n is number => n !== null && Number.isInteger(n) && n >= 0 && n <= MAX_REST_SECONDS;
const setsValid = (n: number | null): n is number => n !== null && Number.isInteger(n) && n >= 1 && n <= MAX_SETS;

/** The start of the line for a card with no Hevy exercise yet. */
export const PICK_BLOCKER = "Pick or create the Hevy exercise for ";

/** One plain-language line per thing that stops a save, in the order the page asks for them. */
export function saveBlockers(s: State): string[] {
  const out: string[] = [];
  if (s.cards.length === 0) out.push("Add at least one exercise.");
  for (const c of s.cards) if (c.templateId === null) out.push(`${PICK_BLOCKER}"${c.name}".`);
  if (s.dest === "existing") {
    if (s.routineId === null) out.push("Choose a routine to add to.");
  } else if (s.title.trim() === "") out.push("Give the routine a name.");
  else if (s.title.trim().length > 100) out.push("Keep the routine name to 100 characters.");
  for (const c of s.cards) if (!setsValid(c.sets)) out.push(`Enter sets from 1 to ${MAX_SETS} for "${c.name}".`);
  for (const c of s.cards) if (c.reps !== null && !repsValid(c.reps)) out.push(`Enter reps as a whole number from 1 for "${c.name}".`);
  for (const c of s.cards) if (c.cues.filter((q) => q.text.trim() !== "").length > 30) out.push(`Keep it to 30 cues for "${c.name}".`);
  if (s.cards.length > 20) out.push("Keep it to 20 exercises.");
  return out;
}

export const canSave = (s: State): boolean => saveBlockers(s).length === 0;

/** Only call when canSave(s) is true. */
export function toSaveRequest(s: State, source: ClipSource | null): SaveRequest {
  // Video and user cues first, then suggested ones carrying their prefix (applied here, once); the server adds the source line last.
  const noteTexts = (c: Card) => {
    const live = c.cues.map((q) => ({ from: q.from, text: q.text.trim() })).filter((q) => q.text !== "");
    return [
      ...live.filter((q) => q.from !== "suggested").map((q) => q.text),
      ...live.filter((q) => q.from === "suggested").map((q) => SUGGESTED_PREFIX + q.text),
    ];
  };
  // Rest and superset are sent only when set, so a clip without them saves exactly as before.
  const grouped = dropLoneGroups(s.cards);
  const exercises = grouped.map((c) => ({
    templateId: c.templateId as string,
    sets: c.sets as number,
    reps: c.reps,
    repRange: c.repRange,
    cues: noteTexts(c),
    ...(restValid(c.rest) ? { restSeconds: c.rest } : {}),
    ...(c.supersetGroup !== null ? { superset: c.supersetGroup } : {}),
  }));
  return s.dest === "existing"
    ? { dest: "existing", routineId: s.routineId as string, source, exercises }
    : { dest: "new", title: s.title.trim(), source, exercises };
}
