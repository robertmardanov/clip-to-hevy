import { applyAliases, ASK_NAMES, ASK_PATTERNS, CANDIDATE_HINTS, isTieAlias, openChoice } from "@/lib/aliases";
import type { EquipmentCategory, TemplateLite } from "@/lib/schema";

export type Ranked = { template: TemplateLite; score: number };
type Candidate = Ranked & { equipmentMatch: boolean };

// Strict (score > this): one shared word out of two ("Bench" vs "Bench Press") must not auto-match.
const MIN_BEST_SCORE = 0.5;

// Equipment words a video may use, mapped to a hint compared with a template's suffix and `equipment`.
const EQUIPMENT_WORDS: Record<string, string> = {
  barbell: "barbell", bb: "barbell",
  dumbbell: "dumbbell", dumbbells: "dumbbell", db: "dumbbell",
  kettlebell: "kettlebell", kb: "kettlebell",
  machine: "machine",
  cable: "cable", cables: "cable",
  band: "band", bands: "band", banded: "band",
  smith: "smith",
  plate: "plate",
  trx: "suspension",
  bodyweight: "bodyweight",
};

const EQUIPMENT_VALUES = new Set(Object.values(EQUIPMENT_WORDS));
const CABLE_ONLY = /\b(?:push|press|pull)downs?\b|\bface pulls?\b/i;

// Hint -> extra values of the `equipment` field that also count as having it.
const EQUIPMENT_FIELD: Record<string, string[]> = {
  band: ["resistance_band"],
  bodyweight: ["none"],
  suspension: ["suspension"],
};

function rawTokens(text: string): string[] {
  return text.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
}

/** One singular form for a word, applied to the video's name and to titles alike ("flies" -> "fly", "crunches" -> "crunch"). */
function normalise(t: string): string {
  if (t.length > 4 && t.endsWith("ies")) return `${t.slice(0, -3)}y`;
  if (/(ch|sh|ss|x)es$/.test(t) && t.length > 4) return t.slice(0, -2);
  return t.length >= 3 && t.endsWith("s") && !t.endsWith("ss") ? t.slice(0, -1) : t;
}

// Exact-title comparisons read "DB Row" as "Dumbbell Row".
const SHORT: Record<string, string> = { db: "dumbbell", bb: "barbell", kb: "kettlebell" };
const key = (text: string): string => rawTokens(text).map((w) => SHORT[w] ?? normalise(w)).join(" ");

/** Name tokens with equipment words removed (kept if nothing else is left), plus the hints found. */
function parseQuery(name: string): { tokens: string[]; hints: string[] } {
  // "Smith Machine" is one piece of equipment, not Smith plus Machine.
  const raw = rawTokens(stripEquipment(name.trim())).filter((t, i, all) => !(t === "machine" && all[i - 1] === "smith"));
  const hints = [...new Set(raw.filter((t) => t in EQUIPMENT_WORDS).map((t) => EQUIPMENT_WORDS[t]))];
  const rest = raw.filter((t) => !(t in EQUIPMENT_WORDS));
  return { tokens: [...new Set((rest.length > 0 ? rest : raw).map(normalise))], hints };
}

function hasEquipment(t: TemplateLite, hints: string[]): boolean {
  const suffix = new Set(rawTokens(/\(([^)]*)\)\s*$/.exec(t.title)?.[1] ?? "").map((w) => EQUIPMENT_WORDS[w] ?? w));
  return hints.some((h) => suffix.has(h) || t.equipment === h || (EQUIPMENT_FIELD[h] ?? []).includes(t.equipment));
}

function tokens(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .map(normalise);
}

function stripEquipment(title: string): string {
  return title.replace(/\s*\([^)]*\)\s*$/, "");
}

function score(query: string[], title: string[]): number {
  if (query.length === 0 || title.length === 0) return 0;
  const set = new Set(title);
  const hits = query.filter((t) => set.has(t)).length;
  return hits / Math.max(query.length, title.length);
}

function compare(a: Candidate, b: Candidate): number {
  if (b.score !== a.score) return b.score - a.score;
  if (a.equipmentMatch !== b.equipmentMatch) return a.equipmentMatch ? -1 : 1;
  if (a.template.is_custom !== b.template.is_custom) return a.template.is_custom ? -1 : 1;
  const aBar = a.template.equipment === "barbell";
  const bBar = b.template.equipment === "barbell";
  if (aBar !== bBar) return aBar ? -1 : 1;
  return a.template.title.localeCompare(b.template.title) || a.template.id.localeCompare(b.template.id);
}

/** The matcher's ranking: shared words over the longer side's word count. */
function rankByWords(name: string, templates: TemplateLite[], limit = 5): Ranked[] {
  const { tokens: query, hints } = parseQuery(name);
  return templates
    .map((template) => ({
      template,
      score: score(query, tokens(stripEquipment(template.title))),
      equipmentMatch: hints.length > 0 && hasEquipment(template, hints),
    }))
    .filter((r) => r.score > 0)
    .sort(compare)
    .slice(0, limit)
    .map(({ template, score }) => ({ template, score }));
}

// Words that say how the set is performed, not which exercise it is: "Seated Leg Curl Lengthened Partials" is the seated
// leg curl. Hevy has its own Pause Squat, so "paused" stays in any squat ("Paused Barbell Squat" is that one).
const PERFORMED = /(?<![a-z0-9])(?:lengthened[\s-]+partials?(?:[\s-]+reps?)?|partial[\s-]+reps?|(?:1\.5|one[\s-]+and[\s-]+a[\s-]+half|1[\s-]+and[\s-]+a[\s-]+half)[\s-]*reps?|paused(?!.*squat)|slow[\s-]+(?:eccentrics?|negatives?)|drop[\s-]*sets?|partial[\s-]+range[\s-]+of[\s-]+motion)(?![a-z0-9])/gi;
// A top or bottom half is a way to do an isolation or machine movement, but of a barbell lift it is another exercise
// (a bottom-half deadlift is a deficit pull, a top-half one a rack pull): never stripped there.
const HALF = /(?<![a-z0-9])(?:bottom|top)[\s-]+half(?:[\s-]+(?:range[\s-]+of[\s-]+motion|rom|reps?))?(?![a-z0-9])/gi;
const BARBELL_LIFT = /deadlift|\brdl\b|squat|bench|overhead press|\bohp\b/i;
const NEGATIVE = /(?<![a-z0-9])(?:slow[\s-]+)?(?:eccentrics?|negatives?)(?![a-z0-9])/gi;
/**
 * The name without how-the-set-is-performed words (unchanged if nothing else would be left). With the templates, "slow
 * negative" and "eccentric" stay (as "Negative") where Hevy has a "Negative X" title for the movement ("Eccentric Pull
 * Ups" is its Negative Pull Up); a chin up is read as a pull up for that.
 */
export function withoutPerformance(name: string, templates: TemplateLite[] = []): string {
  let said = name;
  if (templates.length > 0 && new RegExp(NEGATIVE.source, "i").test(name)) {
    const movement = key(name.replace(NEGATIVE, " ")).replace(/\bchin\b/g, "pull");
    if (movement !== "" && templates.some((t) => key(stripEquipment(t.title)) === `negative ${movement}`)) said = `Negative ${name.replace(NEGATIVE, " ")}`;
  }
  const rest = said.replace(PERFORMED, " ").replace(BARBELL_LIFT.test(said) ? /(?!)/g : HALF, " ").replace(/\(\s*\)/g, " ").replace(/(?:^|\s)(?:with|w\/|and|\+|-)\s*$/i, " ").replace(/\s+/g, " ").trim();
  return rawTokens(rest).length > 0 ? rest : name;
}

// Candidate ranking (the page's "Not in your Hevy exercises" list and its search): a base-movement word counts fully, a
// modifier word half (single/one/arm a quarter), a grip or filler word not at all; a title that shares only modifier words is no candidate.
const FILLER_WORDS = new Set(["the", "to", "a", "of", "on", "with", "and", "grip"]);
const MODIFIER_WORDS = new Set([
  "behind", "low", "high", "bar", "rope", "bench", "chair", "wall", "single", "one", "arm", "flat", "tempo", "underhand", "overhand", "neutral",
  "half", "stance",
]);
// The usual equipment a title may carry in its name ("Dumbbell Row"): little weight, so a plain "row" lists it. Plate, kettlebell and the like stay full words.
const COMMON_KIT = new Set(["dumbbell", "barbell", "cable", "machine"]);
const weightOf = (w: string) => (FILLER_WORDS.has(w) ? 0 : ARM_WORDS.has(w) || COMMON_KIT.has(w) ? 0.25 : MODIFIER_WORDS.has(w) || VARIANT_WORDS.has(w) || LOOSE_WORDS.has(w) || POSTURE_WORDS.has(w) ? 0.5 : 1);

/**
 * Hevy titles closest to a name, for the person to pick from: gym short names read ("RDL"), how the set is performed
 * ignored, a few creator-named exercises pointed at their base movement (CANDIDATE_HINTS). Ties: the named equipment, the
 * person's own exercises, the plainer title, barbell, then alphabetical.
 */
const TITLE_WORDS = new WeakMap<TemplateLite[], Set<string>>();
export function rankTemplates(name: string, templates: TemplateLite[], limit = 5): Ranked[] {
  const said = withoutPerformance(name, templates);
  // A gym short name is read through its alias only where the name is not already in Hevy's words: "calf" lists the
  // calf press too, "RDL" has no title word of its own.
  let words = TITLE_WORDS.get(templates);
  if (words === undefined) {
    words = new Set(templates.flatMap((t) => tokens(stripEquipment(t.title))));
    TITLE_WORDS.set(templates, words);
  }
  const known = tokens(said).every((w) => words.has(w) || w in EQUIPMENT_WORDS);
  const forms = [...new Set(known ? [said] : [said, applyAliases(said)])].map((f) => parseQuery(f));
  const hints = [...new Set(forms.flatMap((f) => f.hints))];
  const scoreOf = (title: string[]) => {
    let best = 0;
    for (const { tokens: q } of forms) {
      if (q.length === 0 || title.length === 0) continue;
      const set = new Set(title);
      const hit = q.filter((w) => set.has(w));
      if (q.some((w) => weightOf(w) === 1) && !hit.some((w) => weightOf(w) === 1)) continue; // modifier words alone
      const sum = (ws: string[]) => ws.reduce((n, w) => n + weightOf(w), 0);
      const total = Math.max(sum(q), sum(title));
      if (total > 0 && hit.length > 0) best = Math.max(best, sum(hit) / total);
    }
    return best;
  };
  const size = (t: TemplateLite) => tokens(stripEquipment(t.title)).length;
  // A band or suspension version comes after the others unless the name asks for it.
  const bandy = (t: TemplateLite) => (equipWords(labelOf(t) ?? "").some((w) => (w === "band" || w === "suspension") && !hints.includes(w)) ? 1 : 0);
  const all = templates.map((template) => ({
    template,
    score: scoreOf(tokens(stripEquipment(template.title))) * (bandy(template) === 1 ? 0.5 : 1),
    equipmentMatch: hints.length > 0 && hasEquipment(template, hints),
  }));
  const order = (a: Candidate, b: Candidate) =>
    b.score - a.score || Number(b.equipmentMatch) - Number(a.equipmentMatch) || Number(b.template.is_custom) - Number(a.template.is_custom) ||
    bandy(a.template) - bandy(b.template) || size(a.template) - size(b.template) || compare(a, b);
  let ranked = all.filter((r) => r.score > 0).sort(order);
  for (const hint of CANDIDATE_HINTS.filter((h) => h.re.test(said))) {
    const hinted = hint.titles.flatMap((title) => all.filter((r) => r.template.title === title)).sort((a, b) => Number(b.equipmentMatch) - Number(a.equipmentMatch));
    const rest = hint.only ? [] : ranked.filter((r) => !hinted.includes(r));
    ranked = hint.first ? [...hinted, ...rest] : [...rest.slice(0, 2), ...hinted, ...rest.slice(2)];
  }
  if (SAYS_TRICEPS.test(name) && !SAYS_NECK.test(name)) ranked = ranked.filter((r) => !isNeck(r.template));
  return ranked.slice(0, limit).map(({ template, score }) => ({ template, score }));
}

export function bestMatch(name: string, templates: TemplateLite[]): TemplateLite | null {
  const top = rankByWords(name, templates, 1)[0];
  if (!top || top.score <= MIN_BEST_SCORE) return null;
  // A named piece of equipment that the top result lacks means the video's variant is missing: let the user pick.
  const { hints } = parseQuery(name);
  if (hints.length > 0 && !hasEquipment(top.template, hints)) return null;
  return top.template;
}

export type MatchResult =
  | { kind: "matched"; template: TemplateLite; variants?: TemplateLite[] } // variants: the same movement in other equipment, preselected one first (max 4)
  | { kind: "choose"; options: TemplateLite[] }
  | { kind: "unmatched" };

const MAX_OPTIONS = 4;

const labelOf = (t: TemplateLite): string | null => /\(([^)]*)\)\s*$/.exec(t.title)?.[1] ?? null;
const equipWords = (text: string): string[] => rawTokens(text).map((w) => EQUIPMENT_WORDS[w] ?? w);

/**
 * How well a template has the equipment `hint`: 3 the label is exactly it, 2 the label contains it, 1 no label and
 * the title words or the coarse `equipment` field have it, 0 not. The label in the title wins: Hevy's `equipment`
 * says "machine" for cable variants too.
 */
function equipLevel(t: TemplateLite, hint: string, name?: string[]): number {
  const label = labelOf(t);
  if (label !== null) {
    const words = equipWords(label);
    if (hint === "machine" && words.includes("smith")) return 0; // a Smith machine is its own equipment, not "a machine"
    return words.length === 1 && words[0] === hint ? 3 : words.includes(hint) ? 2 : 0;
  }
  const titleWords = equipWords(t.title);
  if (titleWords.includes(hint) || t.equipment === hint || (EQUIPMENT_FIELD[hint] ?? []).includes(t.equipment)) return 1;
  // Hevy files cable exercises under "machine": a bare title of a cable-only movement ("Triceps Pushdown", "Face Pull") is
  // the cable one when the name says every word of it. Other bare machine titles are machines ("Seated Calf Raise").
  const plain = hint === "cable" && t.equipment === "machine" && CABLE_ONLY.test(t.title) && !titleWords.some((w) => EQUIPMENT_VALUES.has(w));
  return plain && name !== undefined && tokens(t.title).every((w) => name.includes(w)) ? 1 : 0;
}

function guessLevel(t: TemplateLite, guess: EquipmentCategory | null): number {
  if (guess === null) return 0;
  const label = labelOf(t)?.trim().toLowerCase() ?? null;
  if (guess === "none") return label === null ? 2 : label === "bodyweight" ? 1 : 0;
  if (guess === "other") return label === null && t.equipment === guess ? 1 : 0;
  return equipLevel(t, guess === "resistance_band" ? "band" : guess);
}

// Which variant to preselect for a movement when the video and the guess say nothing: a person's usual choice.
const DEFAULT_LABEL: Record<string, string> = {};
for (const [movement, label] of [
  ["Bench Press", "barbell"], ["Incline Bench Press", "barbell"], ["Squat", "barbell"], ["Deadlift", "barbell"], ["Romanian Deadlift", "barbell"],
  ["Overhead Press", "barbell"], ["Hip Thrust", "barbell"], ["Triceps Extension", "cable"], ["Lat Pulldown", "cable"], ["Chest Fly", "machine"],
  ["Skullcrusher", "barbell"], ["Back Extension", "hyperextension"],
]) DEFAULT_LABEL[key(movement)] = label;

// A label is about equipment only if every word is one of these. "(Close Grip)", "(Pause)", "(Single Arm)" are other exercises.
const EQUIPMENT_LABEL_WORDS = new Set([
  ...Object.keys(EQUIPMENT_WORDS), ...Object.values(EQUIPMENT_WORDS),
  "assisted", "weighted", "bodyweight", "plates", "plate", "smith", "machine", "trap", "bar", "sandbag", "band", "suspension",
  "kettlebell", "cable", "dumbbell", "barbell", "ez", "landmine", "trx", "rings",
]);
// `extra` is the one label word this movement's usual variant uses ("Back Extension (Hyperextension)").
function equipmentOnly(t: TemplateLite, extra?: string): boolean {
  const label = labelOf(t);
  return label === null || rawTokens(label).every((w) => EQUIPMENT_LABEL_WORDS.has(w) || w === extra);
}
const demoted = (t: TemplateLite): boolean => {
  const label = labelOf(t);
  return label !== null && equipWords(label).some((w) => w === "assisted" || w === "weighted" || w === "band");
};

const ORDER = ["dumbbell", "barbell", "machine", "cable", "", "smith", "kettlebell", "band", "suspension"];
/** Fixed default order; a bodyweight variant (bare title with no equipment, or "(Bodyweight)") first, Assisted/Weighted last. */
function defaultRank(t: TemplateLite): number {
  const label = labelOf(t);
  if (label === null) return t.equipment === "none" ? -1 : ORDER.indexOf("");
  const words = equipWords(label);
  if (words.includes("bodyweight")) return -1;
  if (words.includes("assisted") || words.includes("weighted")) return ORDER.length + 1;
  if (words.length === 1 && ORDER.includes(words[0])) return ORDER.indexOf(words[0]);
  if (words.includes("smith")) return ORDER.indexOf("smith");
  return ORDER.length;
}

// Words that say how a movement is done, not which movement it is: "Standing EZ Bar Curl" is the "EZ Bar Biceps Curl".
const LOOSE_WORDS = new Set(["standing", "seated", "sitting", "lying", "alternating", "alternate", "bicep", "tricep"]);
const STANDING = new Set(["standing"]);
const STANCE_WORDS = new Set(["standing", "seated", "sitting"]);
const POSTURE_WORDS = new Set([...STANCE_WORDS, "lying"]);
const NONE = new Set<string>();
// Movements whose Hevy title fits a seated or standing version alike ("Seated Dumbbell Shoulder Press" is the shoulder
// press). For any other movement a seated, standing or lying the title does not say is another exercise: Hevy's dumbbell
// fly is lying, its good morning standing.
const STANCE_FREE = [["shoulder", "press"], ["overhead", "press"], ["curl"], ["lateral", "raise"], ["front", "raise"], ["shrug"], ["tricep", "extension"], ["cable", "row"], ["hip", "abduction"], ["hip", "adduction"], ["pulldown"]];
const stanceFree = (title: string[]) => !title.includes("leg") && !title.includes("nordic") && STANCE_FREE.some((m) => m.every((w) => title.includes(w)));
// Kneeling is a way to do fewer of them: a curl, raise, overhead press, pulldown or triceps extension, never one whose
// title has a posture of its own ("Kneeling Cable Chest Fly" is not "Seated Chest Flys (Cable)").
const KNEEL_FREE = [["shoulder", "press"], ["overhead", "press"], ["curl"], ["lateral", "raise"], ["front", "raise"], ["tricep", "extension"], ["pulldown"]];
const kneelFree = (title: string[]) =>
  !title.some((w) => w === "leg" || w === "preacher" || w === "concentration" || w === "spider" || POSTURE_WORDS.has(w)) && KNEEL_FREE.some((m) => m.every((w) => title.includes(w)));
// Set-up words a name or title may add to the movement it is ("Rope Face Pull", "Wall Handstand Hold", "Chair Assisted
// Pistol Squat", "Seated Cable Row - Bar Wide Grip", "Incline Bench Press (Dumbbell)" for "Incline Dumbbell Press").
const SETUP_WORDS = new Set(["rope", "bar", "chair", "wall", "bench", "grip"]);
// Words that make a title another exercise when the name does not say them ("Seated Incline Curl" is not a seated curl).
// Other title words only name the movement more fully ("Incline DB Flys" is the "Incline Chest Fly (Dumbbell)").
const VARIANT_WORDS = new Set([
  "incline", "decline", "reverse", "single", "one", "close", "wide", "narrow", "sumo", "front", "overhead", "deficit", "pause",
  "paused", "kneeling", "split", "jump", "jumping", "negative", "kipping", "pistol", "bulgarian", "romanian", "stiff", "straight",
  "hack", "goblet", "zercher", "pendlay", "seal", "renegade", "meadow", "landmine", "spider", "preacher", "concentration", "hammer",
  "drag", "zottman", "cross", "lateral", "upright", "iso", "unilateral", "alternating", "partial", "weighted", "assisted", "elevated",
]);
// Read again without these when the whole name finds nothing: a one-sided or stance version of a movement Hevy lists
// once ("Single Arm Dumbbell Row", "Heel Elevated Goblet Squat"), or a band that only assists ("Band Assisted Chin Ups").
const PLANK_DONE = new Set(["shoulder tap", "mountain climber"]);
const SAME_WORDS: Record<string, string[]> = { overhead: ["shoulder"], shoulder: ["overhead"], chest: ["bench"], bench: ["chest"] };
const ARM_WORDS = new Set(["single", "one", "arm"]);
/** A title for another body part is not the same movement in other equipment ("Leg Extension" for a triceps one). */
const BODY_PARTS = new Set(["leg", "back", "hip", "calf", "glute", "chest", "neck", "wrist", "ab", "oblique"]);
const KIT_GUESSES = new Set<EquipmentCategory>(["dumbbell", "barbell", "kettlebell", "machine"]);
const ONE_ARM = /(?<![a-z0-9])(?:(?:single|one|1)[\s-]+arm(?:ed)?|sa)(?![a-z0-9])/gi;
const ASSIST_BAND = /(?<![a-z0-9])band(?:ed)?[\s-]+(?=assisted(?![a-z0-9]))/gi;

/**
 * Preselect only a single clear winner. Anything tied (the same movement in several equipment variants, or different
 * movements) is a "choose"; nothing near is "unmatched". Equipment named in the video narrows the tie by the title's label.
 */
export function matchExercise(name: string, templates: TemplateLite[], equipmentGuess: EquipmentCategory | null = null): MatchResult {
  const result = matchOnce(name, templates, equipmentGuess);
  if (SAYS_NECK.test(name)) return result;
  // A neck exercise is a neck exercise only when the name says so ("Lying Extension" is not "Lying Neck Extension").
  if (result.kind === "matched") return isNeck(result.template) ? { kind: "unmatched" } : { ...result, ...(result.variants ? { variants: result.variants.filter((v) => !isNeck(v)) } : {}) };
  if (result.kind === "choose") {
    const options = result.options.filter((o) => !isNeck(o));
    return options.length === result.options.length ? result : options.length > 0 ? { kind: "choose", options } : { kind: "unmatched" };
  }
  return result;
}

const SAYS_NECK = /(?<![a-z0-9])neck(?![a-z0-9])/i;
const SAYS_TRICEPS = /(?<![a-z0-9])triceps?(?![a-z0-9])/i;
const isNeck = (t: TemplateLite): boolean => SAYS_NECK.test(t.title);

function matchOnce(name: string, templates: TemplateLite[], equipmentGuess: EquipmentCategory | null): MatchResult {
  const own = templates.filter((t) => t.is_custom && key(t.title) === key(name) && key(name) !== "");
  if (own.length > 0) return { kind: "matched", template: own.sort((a, b) => a.id.localeCompare(b.id))[0] };
  const open = openChoice(name);
  if (open !== null) {
    const options = open.titles.flatMap((title) => templates.filter((t) => t.title === title && !t.is_custom));
    return options.length > 0 ? { kind: "choose", options } : { kind: "unmatched" };
  }
  const said = withoutPerformance(name, templates);
  const asked = askName(said, templates, equipmentGuess);
  if (asked !== null) return asked;
  const result = readName(said, templates, equipmentGuess);
  return result.kind === "choose" && (namedVariant(said, result.options, templates) || otherMovement(said, result.options, templates)) ? { kind: "unmatched" } : result;
}

const MOVEMENT_ENDS = new WeakMap<TemplateLite[], Set<string>>();
/**
 * A name that ends in a movement word (raise, press, row, curl, squat...) that none of the offered titles has is not what
 * they are ("Around the World Raise" is no kettlebell Around the World): nothing is offered but the candidate list.
 */
function otherMovement(name: string, options: TemplateLite[], templates: TemplateLite[]): boolean {
  let ends = MOVEMENT_ENDS.get(templates);
  if (ends === undefined) {
    const count = new Map<string, number>();
    for (const t of templates) {
      const last = tokens(stripEquipment(t.title)).at(-1);
      if (last !== undefined) count.set(last, (count.get(last) ?? 0) + 1);
    }
    ends = new Set([...count].filter(([, n]) => n >= 3).map(([w]) => w));
    MOVEMENT_ENDS.set(templates, ends);
  }
  const last = tokens(stripEquipment(name)).at(-1);
  if (last === undefined || !ends.has(last) || isTieAlias(name)) return false;
  return !options.some((o) => tokens(o.title).includes(last));
}

/** One of ASK_NAMES: its Hevy titles, the named equipment first, then the guessed. */
function askName(name: string, templates: TemplateLite[], equipmentGuess: EquipmentCategory | null): MatchResult | null {
  const k = key(name);
  const titles = ASK_NAMES.find(([names]) => names.some((n) => key(n) === k))?.[1] ?? ASK_PATTERNS.find(([pattern]) => pattern.test(name))?.[1];
  if (titles === undefined) return null;
  const options = titles.flatMap((title) => templates.filter((t) => t.title === title && !t.is_custom));
  if (options.length === 0) return null;
  const { hints } = parseQuery(name);
  const named = (t: TemplateLite) => Math.max(0, ...hints.map((h) => equipLevel(t, h)));
  const rank = (t: TemplateLite) => [named(t), guessLevel(t, equipmentGuess)];
  const sorted = options
    .map((t, i) => ({ t, i, r: rank(t) }))
    .sort((a, b) => b.r[0] - a.r[0] || b.r[1] - a.r[1] || a.i - b.i)
    .map(({ t }) => t);
  return { kind: "choose", options: sorted.slice(0, MAX_OPTIONS) };
}

const VOCABULARY = new WeakMap<TemplateLite[], Set<string>>();
/**
 * A named variant Hevy does not list, for the person to create as their own exercise rather than pick a near title:
 * a word of four letters or more that no title has and that is no known modifier ("Supinated Incline Press", "Cuffed Cable
 * Lateral Raise"; short ones are initials or shapes: "KAS", "Z"); a variant word no option has while every option has
 * another ("Reverse Grip Bench Press"); or the distinguishing words of two different titles together ("Preacher Hammer Curl").
 */
function namedVariant(name: string, options: TemplateLite[], templates: TemplateLite[]): boolean {
  let vocabulary = VOCABULARY.get(templates);
  if (vocabulary === undefined) {
    vocabulary = new Set(templates.flatMap((t) => tokens(t.title)));
    VOCABULARY.set(templates, vocabulary);
  }
  const words = tokens(applyAliases(name));
  const known = (w: string) =>
    w.length < 4 || /\d/.test(w) || vocabulary.has(w) || w in EQUIPMENT_WORDS || VARIANT_WORDS.has(w) || LOOSE_WORDS.has(w) || SETUP_WORDS.has(w) ||
    POSTURE_WORDS.has(w) || ARM_WORDS.has(w) || MODIFIER_WORDS.has(w) || FILLER_WORDS.has(w);
  if (words.some((w) => !known(w))) return true;
  // Every option is another variant than the name's ("Reverse Grip Bench Press": the close- and wide-grip ones).
  const variantOf = (ws: string[]) => ws.filter((w) => VARIANT_WORDS.has(w) && !ARM_WORDS.has(w));
  const optionWords = options.map((o) => tokens(o.title));
  if (variantOf(words).some((w) => optionWords.every((ws) => !ws.includes(w))) && optionWords.every((ws) => variantOf(ws).some((w) => !words.includes(w)))) return true;
  if (isTieAlias(name)) return false;
  const own = tokens(name);
  const inside = options.map((o) => movementWords(o.title)).filter((ws) => ws.every((w) => own.includes(w)) && !own.every((w) => ws.includes(w) || w in EQUIPMENT_WORDS));
  const own2 = (a: string[], b: string[]) => a.some((w) => !b.includes(w) && !LOOSE_WORDS.has(w) && !POSTURE_WORDS.has(w) && !ARM_WORDS.has(w) && !SETUP_WORDS.has(w));
  return inside.some((a) => inside.some((b) => own2(a, b) && own2(b, a)));
}

function readName(name: string, templates: TemplateLite[], equipmentGuess: EquipmentCategory | null): MatchResult {
  const first = matchName(name, templates, equipmentGuess, true);
  const result = onlyOtherMovement(name, first);
  if (result.kind !== "unmatched") return result;
  // A first reading that only found another movement keeps the second one to a question ("Single Arm Cable Crunch" is
  // offered "Cable Crunch", not given it).
  const askedFirst = first.kind === "choose";
  // Never down to a single word ("Heel Elevated Squat" is not the barbell squat). One arm only with a named implement:
  // "One Arm Push Up" is its own skill, a one-arm dumbbell row is the dumbbell row.
  const tidy = (s: string) => s.replace(/\s+/g, " ").trim();
  const unassisted = tidy(name.replace(ASSIST_BAND, ""));
  let plain = unassisted;
  const oneArm = tidy(plain.replace(ONE_ARM, " "));
  if (parseQuery(oneArm).hints.length > 0) plain = oneArm;
  if (plain === tidy(name) || rawTokens(plain).length < 2) return result;
  const again = onlyOtherMovement(name, matchName(plain, templates, equipmentGuess, false));
  if (again.kind === "unmatched") {
    // What is left may be a whole gym name ("Single Arm Dumbbell Curl" -> "Dumbbell Curl", Bicep Curl (Dumbbell)): offered only.
    const aliased = matchName(plain, templates, equipmentGuess, true);
    return aliased.kind === "matched" ? { kind: "choose", options: aliased.variants ?? [aliased.template] } : onlyOtherMovement(name, aliased);
  }
  // The second reading preselects only a title that is word for word what is left ("Dumbbell Row", "Goblet Squat");
  // anything else is offered ("Single Arm Machine Chest Press" -> Chest Press (Machine) is asked; "Single Arm Barbell Row"
  // is not silently the "Barbell Row" alias's bent-over row).
  // Without only the band, the words may come in any order ("Assisted Chin Ups": "Chin Up (Assisted)", never plain "Pull Up").
  if (again.kind !== "matched") return again;
  const sorted = (s: string) => key(s).split(" ").sort().join(" ");
  const same = plain === unassisted ? sorted(again.template.title) === sorted(plain) : key(again.template.title) === key(plain);
  return same && !askedFirst ? again : { kind: "choose", options: again.variants ?? [again.template] };
}

/** Words of a title's movement: no label, no equipment words (unless that is all there is). */
function movementWords(title: string): string[] {
  const all = tokens(stripEquipment(title));
  const rest = all.filter((w) => !(w in EQUIPMENT_WORDS));
  return rest.length > 0 ? rest : all;
}

/**
 * A question with one option whose movement word the name never says is no help ("Single Arm Cable Press" offered only
 * "Single Arm Curl (Cable)"). The movement word is the title's last, a grip after " - " and single/one/arm aside
 * ("Seated Cable Row - Bar Grip": row; "Reverse Fly Single Arm": fly).
 */
function onlyOtherMovement(name: string, r: MatchResult): MatchResult {
  if (r.kind !== "choose" || r.options.length !== 1) return r;
  const said = new Set([...tokens(name), ...tokens(applyAliases(name))]);
  const words = movementWords(r.options[0].title.replace(/\s+-\s+[^(]*/, " ")).filter((w) => !ARM_WORDS.has(w));
  return words.length === 0 || said.has(words[words.length - 1]) ? r : { kind: "unmatched" };
}

function matchName(name: string, templates: TemplateLite[], equipmentGuess: EquipmentCategory | null, wholeAliases: boolean): MatchResult {
  const query = applyAliases(name, wholeAliases);
  const tieAlias = isTieAlias(name);
  const movement = (t: TemplateLite) => stripEquipment(t.title).trim().toLowerCase();
  // The name as said is tried before its alias: a list that has "Stiff Leg Deadlift (Barbell)" keeps it.
  for (const wanted of new Set([key(name), key(query)])) {
    if (wanted === "") continue;
    const exact = templates.filter((t) => key(t.title) === wanted);
    // A bare title beside labelled siblings ("Hip Thrust" vs "Hip Thrust (Barbell)") is one variant among several, unless the user made it.
    const wins = exact.filter((t) => t.is_custom || labelOf(t) !== null || !templates.some((o) => o !== t && labelOf(o) !== null && movement(o) === movement(t)));
    if (wins.length > 0) return { kind: "matched", template: wins.sort((a, b) => Number(b.is_custom) - Number(a.is_custom) || a.id.localeCompare(b.id))[0] };
  }

  const { tokens: q, hints } = parseQuery(query);
  const oneArm = new RegExp(ONE_ARM.source, "i").test(name);
  const namesCable = (t: TemplateLite) => rawTokens(stripEquipment(t.title)).some((w) => EQUIPMENT_WORDS[w] === "cable") || equipWords(labelOf(t) ?? "").includes("cable");
  // "Machine/Cable Crunch": with several equipment words, equipment words in titles are not part of the movement.
  const bare = movementWords;
  const topOf = (pool: TemplateLite[]): TemplateLite[] => {
    if (hints.length > 1) {
      const scored = pool.map((template) => ({ template, score: score(q, bare(template.title)) }));
      const top = Math.max(0, ...scored.map((r) => r.score));
      return top > MIN_BEST_SCORE ? scored.filter((r) => r.score === top).map((r) => r.template) : [];
    }
    const ranked = rankByWords(query, pool, pool.length);
    const top = ranked[0]?.score ?? 0;
    return top > MIN_BEST_SCORE ? ranked.filter((r) => r.score === top).map((r) => r.template) : [];
  };
  const words = (t: TemplateLite) => rawTokens(t.title).length;
  // Different exercises: the plainest first (fewest words), then the guess, custom, alphabetical.
  const ask = (list: TemplateLite[]): { kind: "choose"; options: TemplateLite[] } => {
    const sorted = [...list].sort(
      (a, b) =>
        Number(demoted(a)) - Number(demoted(b)) || words(a) - words(b) || guessLevel(b, equipmentGuess) - guessLevel(a, equipmentGuess) || Number(b.is_custom) - Number(a.is_custom) ||
        a.title.localeCompare(b.title) || a.id.localeCompare(b.id),
    );
    // One option per movement first, so a long run of variants of one movement does not crowd out another.
    const seen = new Set<string>();
    const firsts = sorted.filter((t) => !seen.has(movement(t)) && !!seen.add(movement(t)));
    return { kind: "choose", options: [...firsts, ...sorted.filter((t) => !firsts.includes(t))].slice(0, MAX_OPTIONS) };
  };

  // Shared words are not the same exercise when each side also has a word of its own: "Single Arm Z Press" is not
  // "Single Arm Landmine Press". Such a title is offered, never preselected.
  const distinct = (t: TemplateLite) => {
    const title = new Set(bare(t.title));
    const counts = (w: string) => !LOOSE_WORDS.has(w) && !(w in EQUIPMENT_WORDS);
    return q.some((w) => counts(w) && !title.has(w)) && [...title].some((w) => counts(w) && !q.includes(w));
  };
  // Equipment words aside, the title has no word the name lacks (posture words included: "Standing Calf Raise" is not a
  // seated one) and the name has none the title lacks, except the words in `spare`.
  const sameWords = (t: TemplateLite, spare: Set<string> = NONE, titleSpare: Set<string> = NONE) => {
    const title = bare(t.title).filter((w) => !titleSpare.has(w));
    return title.every((w) => q.includes(w) || w in EQUIPMENT_WORDS) && q.every((w) => spare.has(w) || w in EQUIPMENT_WORDS || title.includes(w));
  };
  let tied = topOf(templates);
  if (tied.length === 0) return { kind: "unmatched" };

  if (hints.length > 0) {
    const level = (t: TemplateLite) => Math.max(...hints.map((h) => equipLevel(t, h, q)));
    // The closest titles lack the video's equipment: look again among titles that have it, where the same movement may
    // carry fewer of the name's words ("Dumbbell Seated Shoulder Press" -> "Shoulder Press (Dumbbell)"). None: let the person pick.
    if (Math.max(...tied.map(level)) === 0) {
      const pool = templates.filter((t) => level(t) > 0);
      // "Standing", the posture a name leaves unsaid, only the title has is fine where it is the pool's one title of that
      // movement ("Cable Glute Kickback": Hevy's only one is "Standing Cable Glute Kickbacks"). "Seated" is a version of its own.
      const unstanced = (t: TemplateLite) => bare(t.title).filter((w) => w !== "standing").join(" ");
      const lone = (t: TemplateLite) => pool.filter((o) => unstanced(o) === unstanced(t)).length === 1 && sameWords(t, NONE, STANDING);
      tied = topOf(pool);
      if (tied.length === 0) {
        // Nothing close, but titles with that equipment that hold all the name's words are worth offering
        // ("Seated Cable Row": the three "Seated Cable Row - ..." grips).
        const holding = pool.filter((t) => q.every((w) => bare(t.title).includes(w)));
        if (holding.length === 0) return { kind: "unmatched" };
        if (holding.filter(lone).length !== 1) return ask(holding);
        tied = holding.filter(lone);
      }
      // A title found this way is preselected only if it has the name's words, bar seated/standing ("Dumbbell Seated
      // Shoulder Press"), and none of its own ("Seated Barbell Calf Raise" is not "Standing Calf Raise (Barbell)",
      // "Barbell Split Squat" is not the Bulgarian one); otherwise the person picks.
      const exactly = tied.filter((t) => sameWords(t, new Set([...(stanceFree(tokens(t.title)) ? STANCE_WORDS : []), ...(kneelFree(tokens(t.title)) ? ["kneeling"] : [])])) || lone(t));
      if (exactly.length === 0) return ask(tied);
      tied = exactly;
    }
    const best = Math.max(...tied.map(level));
    tied = tied.filter((t) => (hints.length > 1 ? level(t) > 0 : level(t) === best));
  }

  if (tied.every(distinct)) return ask(tied);
  // And when exactly one tied title has the name's words and no other while every other one is such a different exercise,
  // it is the one the name describes ("Flat Dumbbell Bench Press": "Bench Press (Dumbbell)", not the incline or decline one).
  const consistent = tied.filter((t) => sameWords(t));
  if (consistent.length === 1 && tied.every((t) => t === consistent[0] || distinct(t))) tied = consistent;
  // Preselect only a title the name fully describes: no word of the name's left unused (posture, muscle and set-up words
  // aside), none of the title's own unsaid, no standing against seated, no Weighted/Assisted the name does not say, and no
  // band or suspension version nothing asked for. Otherwise offer it, after any title that has the name's unused words
  // ("EZ Bar Preacher Curl": "Preacher Curl (Barbell)" before "EZ Bar Biceps Curl").
  const unused = (t: TemplateLite) => {
    const title = bare(t.title);
    const label = tokens(labelOf(t) ?? "");
    // A band is what assists: "Band Assisted Pull Ups" is "Pull Up (Band)".
    const assisted = (w: string) => w === "assisted" && label.includes("band");
    // An exercise done from a plank by definition ("Plank Shoulder Taps"; "Plank Jumping Jacks" is another exercise), and a
    // movement done kneeling as well as standing.
    const setup = (w: string) => (w === "plank" && PLANK_DONE.has(key(t.title))) || (w === "kneeling" && kneelFree(tokens(t.title)));
    return q.filter((w) => !title.includes(w) && !label.includes(w) && !(w in EQUIPMENT_WORDS) && !SETUP_WORDS.has(w) && !(LOOSE_WORDS.has(w) && !POSTURE_WORDS.has(w)) && !assisted(w) && !setup(w));
  };
  const describes = (t: TemplateLite) => {
    if (tieAlias) return true;
    const title = bare(t.title);
    const label = equipWords(labelOf(t) ?? "");
    const postures = title.filter((w) => POSTURE_WORDS.has(w));
    // A posture word the title lacks is fine where the title has its own (a clash is checked below: "Incline Lying Dumbbell
    // Curl" is the "Seated Incline Curl"), or for a seated/standing version of a movement done either way.
    const said = unused(t).filter((w) => !(POSTURE_WORDS.has(w) && (postures.length > 0 || (STANCE_WORDS.has(w) && stanceFree(tokens(t.title))))));
    const unsaid = title.filter((w) => !q.includes(w) && VARIANT_WORDS.has(w));
    const clash = q.some((w) => POSTURE_WORDS.has(w) && postures.length > 0 && !postures.includes(w) && (w === "standing" || postures.includes("standing")));
    const variant = label.some((w) => (w === "weighted" || w === "assisted") && !q.includes(w));
    const niche = hints.length === 0 && label.some((w) => w === "suspension" || w === "band") && guessLevel(t, equipmentGuess) === 0;
    // A title that names its equipment in the movement ("Single Arm Cable Row") for a name that names none: asked.
    // (Cable only: a kettlebell title such as "Kettlebell Turkish Get Up" is the only way Hevy lists that movement.)
    const bodyKit = rawTokens(stripEquipment(t.title)).some((w) => EQUIPMENT_WORDS[w] === "cable");
    const unnamedKit = hints.length === 0 && bodyKit && guessLevel(t, equipmentGuess) === 0;
    // Every piece of equipment the name names is on the title, a band aside ("Barbell Single Arm Cable Row" is asked).
    const missingKit = hints.length > 1 && hints.some((h) => h !== "band" && equipLevel(t, h, q) === 0);
    return said.length === 0 && unsaid.length === 0 && !clash && !variant && !niche && !unnamedKit && !missingKit && !kitDoubt(t);
  };
  // The same movement (its last word, no other body part) in the equipment the name or the guess gives: "OHP" with a
  // kettlebell -> Kettlebell Shoulder Press; "Machine SA Row" -> the Iso-Lateral rows, Hevy's one-arm machines, first. A
  // one-arm name with no equipment whose title is the cable one: the dumbbell version, the usual one.
  const guessKit = equipmentGuess !== null && KIT_GUESSES.has(equipmentGuess) ? [equipmentGuess] : [];
  const lastWord = (t: TemplateLite) => bare(t.title).filter((w) => !ARM_WORDS.has(w)).at(-1);
  const iso = (t: TemplateLite) => (oneArm && tokens(t.title).includes("iso") ? 0 : 1);
  let scores: Map<TemplateLite, number> | undefined;
  const kitSiblings = (t: TemplateLite, not: TemplateLite[], listing = false) => {
    const usualKit = hints.length === 0 && guessKit.length === 0 && oneArm && namesCable(t) ? ["dumbbell"] : [];
    const kit = [...hints.filter((h) => h !== "cable" && h !== "band"), ...guessKit, ...usualKit];
    if (kit.length === 0) return [];
    scores ??= new Map(rankByWords(query, templates, templates.length).map((r) => [r.template, r.score]));
    const own = bare(t.title);
    const otherPart = (o: TemplateLite) => bare(o.title).some((w) => BODY_PARTS.has(w) && !own.includes(w));
    // Besides the movement word, a word of the title in common ("Overhead Triceps Extension": a triceps extension; overhead
    // and shoulder alike), unless it is the one-arm machine or the usual dumbbell version: "JM Press" is no shoulder press.
    // Only for a title led by initials (JM): any other lead word names its own movement, and the same movement in the guessed
    // equipment under another name ("Bench Press (Dumbbell)" for "Chest Press", a curl for a hammer curl) is still worth asking.
    const lead = own.slice(0, -1).filter((w) => !POSTURE_WORDS.has(w) && !ARM_WORDS.has(w));
    const initials = lead.length > 0 && lead.every((w) => w.length < 4);
    // The same movement in other equipment under a plainer name ("Bicep Curl" is Hevy's "Kettlebell Curl"): the same words but the loose ones.
    const core = (ws: string[]) => ws.filter((w) => !LOOSE_WORDS.has(w)).join(" ");
    const sameMovement = (o: TemplateLite) => core(bare(o.title)) === core(own);
    // Another name for the word counts only for a title that has every variant word the name says (an incline chest press is no flat bench press).
    const variantsSaid = (o: TemplateLite, word: string) => own.every((w) => w === word || !VARIANT_WORDS.has(w) || bare(o.title).includes(w));
    const shared = (o: TemplateLite) =>
      !(initials || listing) || own.length === 1 || usualKit.length > 0 || sameMovement(o) || iso(o) === 0 || lead.some((w) => bare(o.title).includes(w) || (variantsSaid(o, w) && (SAME_WORDS[w] ?? []).some((k) => bare(o.title).includes(k))));
    const score = (o: TemplateLite) => scores?.get(o) ?? 0;
    return templates
      .filter((o) => !not.includes(o) && lastWord(o) === lastWord(t) && !otherPart(o) && shared(o) && kit.some((k) => equipLevel(o, k, q) > 0) && !(namesCable(o) && !hints.includes("cable")))
      .sort((a, b) => iso(a) - iso(b) || score(b) - score(a) || bare(a.title).length - bare(b.title).length || a.title.localeCompare(b.title));
  };
  // Equipment only the title's label (or its cable body) gives is taken on trust only when nothing contradicts it (the
  // person's own variant aside). Asked: a dumbbell, barbell, kettlebell or machine guess the title does not have, where
  // Hevy lists the movement only this way or lists it in the guessed equipment under another name ("Y Raises" with
  // dumbbells is not silently the cable Y raise; a movement with several variants and none in the guessed one keeps its
  // usual: "Lateral Raise" with a barbell); a one-arm name with no equipment whose only title is the cable one ("SA Curl"
  // is mostly a dumbbell curl); a machine name that reaches a cable title only because Hevy files cable under "machine".
  const kitDoubt = (t: TemplateLite) => {
    const label = equipWords(labelOf(t) ?? "");
    const bodyKit = namesCable(t) && labelOf(t) === null;
    const kitSaid = hints.some((h) => equipLevel(t, h, q) > 0);
    const alone = !templates.some((o) => o !== t && labelOf(o) !== null && movement(o) === movement(t));
    const contradicted = (labelOf(t) !== null || bodyKit) && !t.is_custom && !kitSaid && guessKit.length > 0 && guessLevel(t, equipmentGuess) === 0 &&
      !(equipmentGuess === "machine" && t.equipment === "machine") && // Hevy files cable and assisted-machine titles under "machine"
      (alone || kitSiblings(t, [t]).length > 0);
    // (A pushdown or face pull is a cable movement whatever the name says.)
    const oneArmCable = label.length === 1 && label[0] === "cable" && alone && !kitSaid && equipmentGuess === null && oneArm && !CABLE_ONLY.test(t.title);
    const cableForMachine = hints.includes("machine") && bodyKit && !hints.includes("cable");
    return contradicted || oneArmCable || cableForMachine;
  };
  const offer = (list: TemplateLite[]): MatchResult => {
    const missing = unused(list[0]).filter((w) => !POSTURE_WORDS.has(w));
    const better = missing.length === 0 ? [] : rankByWords(query, templates, templates.length)
      .filter((r) => r.score >= MIN_BEST_SCORE && missing.every((w) => bare(r.template.title).includes(w)) && !list.includes(r.template))
      .map((r) => r.template);
    // Also offered: where the equipment is in doubt, the same movement in the equipment the name or the guess gives; and
    // titles holding every word of the name ("Chest Supported Row": the T bar one too).
    const inKit = kitDoubt(list[0]) ? kitSiblings(list[0], list, true) : [];
    const holders = templates.filter((t) => !list.includes(t) && q.every((w) => bare(t.title).includes(w) || w in EQUIPMENT_WORDS));
    const first = ask(list).options;
    const options = [...ask(better.slice(0, MAX_OPTIONS)).options, first[0], ...inKit.slice(0, 2), ...first.slice(1), ...ask(holders).options];
    return { kind: "choose", options: [...new Set(options)].slice(0, MAX_OPTIONS) };
  };
  if (tied.length === 1) return describes(tied[0]) ? { kind: "matched", template: tied[0] } : offer(tied);

  if (new Set(tied.map(movement)).size === 1) {
    // The same movement: preselect among its EQUIPMENT variants, keep the rest one tap away. A grip, tempo or other
    // labelled sibling (usually a custom exercise) is never preselected; it stays reachable through Change and search.
    const usual = DEFAULT_LABEL[key(movement(tied[0]))];
    const variantsOnly = tied.filter((t) => equipmentOnly(t, usual));
    if (variantsOnly.length === 1) return describes(variantsOnly[0]) ? { kind: "matched", template: variantsOnly[0] } : offer(variantsOnly);
    if (variantsOnly.length > 1) {
      // A named usual variant beats a "bodyweight" guess for lifts like Hip Thrust, unless the movement has its own Bodyweight variant.
      const hasBodyweight = variantsOnly.some((t) => equipWords(labelOf(t) ?? "").includes("bodyweight"));
      const guess = equipmentGuess === "none" && usual !== undefined && !hasBodyweight ? null : equipmentGuess;
      const usualRank = (t: TemplateLite) => (usual !== undefined && labelOf(t) !== null && equipLevel(t, usual) === 3 ? 0 : 1);
      // The name saying the label ("Assisted Chin Up") picks that variant before any guess.
      const named = (t: TemplateLite) => (tokens(labelOf(t) ?? "").some((w) => q.includes(w)) ? 1 : 0);
      const ordered = [...variantsOnly].sort(
        (a, b) =>
          named(b) - named(a) || guessLevel(b, guess) - guessLevel(a, guess) || Number(b.is_custom) - Number(a.is_custom) || usualRank(a) - usualRank(b) ||
          defaultRank(a) - defaultRank(b) || a.title.localeCompare(b.title) || a.id.localeCompare(b.id),
      );
      if (!describes(ordered[0])) return offer(ordered);
      return { kind: "matched", template: ordered[0], variants: ordered.slice(0, MAX_OPTIONS) };
    }
  }
  return ask(tied);
}
