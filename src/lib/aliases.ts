// Common gym names mapped to Hevy's wording. An alias only rewrites the name; matching still decides the result.
// `whole` aliases apply only when they are the entire name ("Reverse Hyperextension" is another exercise).
// A phrase may use regular-expression groups ("fl(?:y|ie)"); its spaces match any run of spaces or hyphens.
const ALIASES: [phrase: string, hevy: string, whole?: true, unless?: RegExp][] = [
  // Creators' names for exercises Hevy lists under its own wording (niche round).
  ["pec deck? rear delt (?:reverse )?fl(?:ye?|ie)", "rear delt reverse fly machine"],
  ["reverse pec deck?", "rear delt reverse fly machine"],
  ["low to high (?:cable )?fl(?:ye?|ie)", "Low Cable Fly Crossovers"],
  ["high to low (?:cable )?fl(?:ye?|ie)", "Cable Fly Crossovers"],
  ["low cable fl(?:ye?|ie)", "Low Cable Fly Crossovers"],
  ["(?:cable )?rope (?:straight arm (?:lat )?pull[\\s-]*down|(?:cable )?pullover|lat prayer)", "Rope Straight Arm Pulldown"],
  // "Long" names the rope attachment: Hevy's triceps rope pushdown.
  ["long rope (?:triceps? )?push[\\s-]*down", "triceps rope pushdown"],
  ["(?:trap|hex) bar deadlift", "Deadlift (Trap bar)", true],
  ["standing (dumbbell|db|barbell|bb|cable) curl", "$1 bicep curl", true],
  ["(?:cable pullover|lat prayer|straight arm pull[\\s-]*down)", "straight arm lat pulldown", undefined, /rope/i],
  ["45 degree (?:hip|back) extension", "Back Extension (Hyperextension)", undefined, /weighted/i],
  ["45 degree (?:hip|back) extension", "back extension"],
  ["weighted hyperextension", "weighted back extension"],
  ["reverse hyper", "Reverse Hyperextension"],
  ["farmer(?:['\u2019]?s)? (?:carr(?:y|ie)|walk)", "Farmers Walk"],
  ["paused (?:barbell |bb |back )?squat", "pause squat"],
  ["pec deck machine", "Butterfly (Pec Deck)"],
  ["machine pec deck", "Butterfly (Pec Deck)"],
  ["pec deck fly", "Butterfly (Pec Deck)"],
  ["pec deck", "Butterfly (Pec Deck)"],
  ["pec dec fly", "Butterfly (Pec Deck)"],
  ["pec dec", "Butterfly (Pec Deck)"],
  ["tri extension", "triceps extension"],
  ["adduction machine", "hip adduction machine"],
  ["adductor machine", "hip adduction machine"],
  ["abduction machine", "hip abduction machine"],
  ["abductor machine", "hip abduction machine"],
  ["ab crunch", "crunch"],
  ["hamstring curl", "leg curl", undefined, /nordic/i],
  ["flat bench press", "bench press"],
  ["flat press", "bench press"],
  // "Flat" is the default bench: "Flat Dumbbell Press" is the dumbbell bench press.
  ["flat dumbbell bench press", "dumbbell bench press"],
  ["flat db bench press", "dumbbell bench press"],
  ["flat barbell bench press", "barbell bench press"],
  ["flat dumbbell press", "dumbbell bench press"],
  ["flat db press", "dumbbell bench press"],
  ["flat barbell press", "barbell bench press"],
  ["flat bb press", "barbell bench press"],
  // A back squat is the barbell squat, unless the name says other equipment.
  ["back squat", "barbell squat", undefined, /smith|dumbbell|\bdb\b|kettlebell|\bkb\b|band|belt|machine|cable/i],
  ["back squat", "squat"],
  ["stiff leg deadlift", "Straight Leg Deadlift"],
  ["stiff legged deadlift", "Straight Leg Deadlift"],
  ["barbell row", "Bent Over Row (Barbell)", true],
  ["bb row", "Bent Over Row (Barbell)", true],
  // A curl named only by its equipment is the biceps curl; longer names ("Incline Dumbbell Curl") are left to matching.
  ["dumbbell curl", "dumbbell bicep curl", true],
  ["db curl", "dumbbell bicep curl", true],
  ["barbell curl", "barbell bicep curl", true],
  ["bb curl", "barbell bicep curl", true],
  ["cable curl", "cable bicep curl", true],
  ["tricep cable pulldown", "cable triceps pushdown"],
  ["triceps cable pulldown", "cable triceps pushdown"],
  ["tricep pulldown", "triceps pushdown"],
  ["triceps pulldown", "triceps pushdown"],
  ["tricep cable pull down", "cable triceps pushdown"],
  ["triceps cable pull down", "cable triceps pushdown"],
  ["tricep pull down", "triceps pushdown"],
  ["triceps pull down", "triceps pushdown"],
  ["push down", "pushdown"],
  ["pull down", "pulldown"],
  ["deadhang", "dead hang"],
  ["australian pull up", "inverted row"],
  ["australian pullup", "inverted row"],
  ["scapula", "scapular"],
  ["scap", "scapular"],
  ["stomach to wall", "wall"],
  ["chest to wall", "wall"],
  ["rear delt fly", "rear delt reverse fly"],
  ["underhand lat pulldown", "reverse grip lat pulldown"],
  ["chest supported dumbbell row", "Chest Supported Incline Row (Dumbbell)"],
  ["chest supported db row", "Chest Supported Incline Row (Dumbbell)"],
  ["ab wheel rollout", "ab wheel"],
  ["medicine ball", "ball"],
  ["med ball", "ball"],
  ["cable fly", "Cable Fly Crossovers", true],
  ["cable flies", "Cable Fly Crossovers", true],
  ["cable crossover", "Cable Fly Crossovers", true],
  ["cable row", "seated cable row", true],
  ["skull crusher", "skullcrusher"],
  ["machine dip", "Seated Dip Machine"],
  ["hyperextension", "Back Extension (Hyperextension)", true],
  ["calves", "calf raise", true],
  ["calf", "calf raise", true],
  ["dip", "chest dip triceps dip", true], // both dip movements tie, so the person is asked
  // Abbreviations last, so a longer gym name in the same name wins.
  ["rdl", "romanian deadlift"],
  ["ohp", "overhead press"],
  ["bss", "bulgarian split squat"],
  ["sa", "single arm"],
  // Hevy says "Single Arm" for every one-arm title but the push-up.
  ["one arm", "single arm", undefined, /push[\s-]?ups?/i],
  ["1 arm", "single arm", undefined, /push[\s-]?ups?/i],
];

const COMPILED = ALIASES.map(([phrase, hevy, whole, unless]) => {
  const body = `${phrase.replace(/ /g, "[\\s-]+")}(?:e?s)?`;
  return { re: new RegExp(whole ? `^\\s*${body}\\s*$` : `(?<![a-z0-9])${body}(?![a-z0-9])`, "i"), hevy, unless, isWhole: whole === true };
});

/**
 * Names that are another name for one or a few Hevy titles, asked rather than preselected because the title is not what the
 * creator calls it ("Bayesian Curl" is Hevy's "Behind the Back Curl (Cable)") or Hevy has near-identical titles ("Pec Fly").
 * Whole names only, any plural; titles in the order offered (named or guessed equipment first).
 */
export const ASK_NAMES: [names: string[], titles: string[]][] = [
  [["rear delt fly", "rear delt flye"], ["Rear Delt Reverse Fly (Machine)", "Rear Delt Reverse Fly (Cable)", "Rear Delt Reverse Fly (Dumbbell)"]],
  [["pec fly", "pec flye", "machine fly", "machine chest fly", "pec fly machine"], ["Chest Fly (Machine)", "Butterfly (Pec Deck)"]],
  [
    ["banded 45 degree hip extension", "banded 45 degree back extension", "banded back extension", "banded hyperextension", "band 45 degree hip extension", "banded 45"],
    ["Back Extension (Hyperextension)", "Back Extension (Weighted Hyperextension)"],
  ],
  [["landmine press", "half kneeling landmine press", "kneeling landmine press"], ["Single Arm Landmine Press (Barbell)"]],
  [
    [
      "close grip row", "narrow grip row", "close grip cable row", "narrow grip cable row", "cable close grip row", "close grip seated row",
      "narrow grip seated row", "close grip seated cable row", "narrow grip seated cable row", "seated close grip row", "seated close grip cable row",
    ],
    ["Seated Cable Row - V Grip (Cable)", "Seated Cable Row - Bar Grip", "Seated Cable Row - Bar Wide Grip", "Seated Row (Machine)"],
  ],
  [["bayesian curl", "cable bayesian curl", "bayesian cable curl", "face away cable curl", "face away curl"], ["Behind the Back Curl (Cable)", "Bicep Curl (Cable)"]],
  [["recline curl", "reclined curl", "reclining curl"], ["Seated Incline Curl (Dumbbell)"]],
  [["kroc row"], ["Dumbbell Row"]],
  // Hevy has no plain weighted dip, only a chest and a triceps one.
  [["weighted dip", "dip weighted", "weighted dips", "dips weighted"], ["Chest Dip (Weighted)", "Triceps Dip (Weighted)"]],
  [["dumbbell chest press", "db chest press"], ["Bench Press (Dumbbell)"]],
  [["helms row"], ["Chest Supported Incline Row (Dumbbell)"]],
  [["behind the back lateral raise", "behind the back cable lateral raise", "cable behind the back lateral raise"], ["Lateral Raise (Cable)"]],
];

/** Names that hold a creator's word, whatever else they say ("Cable Bayesian Bicep Curl"): the same asked titles. */
export const ASK_PATTERNS: [pattern: RegExp, titles: string[]][] = [
  [/^(?!.*\b(?:leg|hamstring|wrist|nordic|tricep|triceps)\b)(?=.*\bbayesian\b)(?=.*\b(?:curl|bicep|biceps)\b)/i, ["Behind the Back Curl (Cable)", "Bicep Curl (Cable)"]],
  [/\bkroc[\s-]+rows?\b/i, ["Dumbbell Row"]],
  [/^\s*(?:straight|v)[\s-]*bar[\s-]+(?:triceps?[\s-]+)?push[\s-]*downs?\s*$/i, ["Triceps Pushdown"]],
];

/**
 * Hevy titles worth listing as candidates for a creator-named exercise Hevy does not have, where its words alone would not
 * find them ("TNF Press" is a reverse-grip incline Smith press). `first`: before the word-ranked candidates, else after the
 * first two. `only`: the word-ranked candidates are look-alikes, list these alone.
 */
export const CANDIDATE_HINTS: { re: RegExp; titles: string[]; first?: true; only?: true }[] = [
  { re: /\bcross[\s-]?body (?:triceps? )?extension/i, titles: ["Triceps Extension (Cable)", "Triceps Extension (Dumbbell)", "Overhead Triceps Extension (Cable)", "Triceps Extension (Machine)", "Triceps Extension (Barbell)"], first: true, only: true },
  { re: /\bsagittal\b/i, titles: ["Rear Delt Reverse Fly (Cable)", "Face Pull"], first: true },
  { re: /\baround the world raise/i, titles: ["Lateral Raise (Dumbbell)", "Front Raise (Dumbbell)"], first: true, only: true },
  { re: /\bmotorcycle row/i, titles: ["Dumbbell Row", "Single Arm Cable Row"], first: true },
  { re: /\b(?:top|bottom) half deadlift/i, titles: ["Rack Pull", "Deadlift (Barbell)"], first: true },
  { re: /\bcable\b.*\b(?:romanian deadlift|rdl)|\b(?:romanian deadlift|rdl)s?\b.*\bcable\b/i, titles: ["Cable Pull Through"] },
  { re: /\btnf press|\b(?:reverse grip|supinated) incline\b/i, titles: ["Incline Bench Press (Smith Machine)"], first: true },
  { re: /\btraps? extension|\bkelso shrug/i, titles: ["Shrug (Barbell)", "Shrug (Dumbbell)", "Shrug (Cable)"], first: true },
  { re: /\bconcentration curl/i, titles: ["Concentration Curl", "Single Arm Curl (Cable)"], first: true },
  { re: /\bbehind the neck press/i, titles: ["Overhead Press (Barbell)", "Shoulder Press (Machine Plates)", "Seated Shoulder Press (Machine)"], first: true },
  { re: /^\s*z press/i, titles: ["Overhead Press (Barbell)", "Overhead Press (Dumbbell)", "Seated Overhead Press (Dumbbell)"], first: true },
  { re: /\btate press/i, titles: ["Triceps Extension (Dumbbell)", "Skullcrusher (Dumbbell)"], first: true, only: true },
  { re: /\bkatana extension/i, titles: ["Overhead Triceps Extension (Cable)", "Triceps Extension (Cable)"], first: true, only: true },
  { re: /\bjefferson curl/i, titles: ["Straight Leg Deadlift", "Good Morning (Barbell)"], only: true },
  { re: /\btibialis raise/i, titles: [], only: true },
  { re: /\blu raise/i, titles: ["Lateral Raise (Dumbbell)", "Front Raise (Dumbbell)"], first: true, only: true },
  { re: /\bpreacher hammer curl/i, titles: ["Preacher Curl (Dumbbell)", "Hammer Curl (Dumbbell)", "Seated Incline Hammer Curl (Dumbbell)"], first: true },
  { re: /\bcontracted front raise/i, titles: ["Front Raise (Dumbbell)", "Front Raise (Cable)"], first: true },
  { re: /\bconverging chest press/i, titles: ["Chest Press (Machine)", "Iso-Lateral Chest Press (Machine)"], first: true },
  { re: /\biliac lat pulldown/i, titles: ["Lat Pulldown (Cable)", "Single Arm Lat Pulldown"], first: true },
  { re: /\bcross body lat pull around/i, titles: ["Single Arm Lat Pulldown", "Straight Arm Lat Pulldown (Cable)"], first: true, only: true },
];

/** True when `name` is one of the names whose alias lists several movements on purpose ("Dips"). */
export function isTieAlias(name: string): boolean {
  return TIE.test(name);
}
const TIE = COMPILED[ALIASES.findIndex(([phrase]) => phrase === "dip")].re;

/** Replaces the first known gym name found in `name` (whole words, any case) with Hevy's wording; `whole: false` skips whole-name aliases. */
export function applyAliases(name: string, whole = true): string {
  for (const { re, hevy, unless, isWhole } of COMPILED) if ((whole || !isWhole) && re.test(name) && !unless?.test(name)) return name.replace(re, hevy);
  return name;
}

// A line that leaves the choice open ("Curl (your choice)", "Row Variation", "any press"): never matched, the person picks. The
// common Hevy titles of the movement, common equipment first; a movement with no list is left to the candidate search.
const OPEN_SUFFIX = /\s*(?:\(\s*your choice\s*\)|\bvariations?(?:\s+of\s+(?:your\s+)?choice)?|\bof\s+(?:your\s+)?(?:choice|choosing))\s*$/i;
const OPEN_PREFIX = /^\s*any\s+/i;
const TRICEPS_EXTENSIONS = ["Triceps Extension (Dumbbell)", "Triceps Extension (Cable)", "Triceps Extension (Barbell)", "Skullcrusher (Barbell)"];
const OPEN_LISTS: Record<string, string[]> = {
  curl: ["Bicep Curl (Dumbbell)", "Bicep Curl (Barbell)", "Hammer Curl (Dumbbell)", "Preacher Curl (Barbell)"],
  row: ["Dumbbell Row", "Bent Over Row (Barbell)", "Seated Cable Row - V Grip (Cable)", "Seated Row (Machine)"],
  press: ["Bench Press (Barbell)", "Shoulder Press (Dumbbell)", "Chest Press (Machine)", "Overhead Press (Barbell)"],
  "tricep extension": TRICEPS_EXTENSIONS,
  "triceps extension": TRICEPS_EXTENSIONS,
};
/** null: not an open-choice name. Else the movement as said (lower case, singular) and its Hevy titles (empty if none listed). */
export function openChoice(name: string): { movement: string; titles: string[] } | null {
  if (!OPEN_SUFFIX.test(name) && !OPEN_PREFIX.test(name)) return null;
  const movement = name.replace(OPEN_SUFFIX, "").replace(OPEN_PREFIX, "").trim().toLowerCase().replace(/(?<=[a-z])(?<!s)s$/, "");
  return movement === "" ? null : { movement, titles: OPEN_LISTS[movement] ?? [] };
}
