/** The one daily-cap wording, for clips and Suggest cues alike. */
export const CAP_MESSAGE = "That’s 20 clips today. Come back tomorrow.";

/** The whole-app daily ceiling. Shown like the cap message. */
export const BUSY_MESSAGE = "Clip to Hevy has reached its limit for today. Try again tomorrow.";

/** The app's own daily limit on requests to Hevy, per account (not Hevy's rate limit). */
export const REQUEST_CAP_MESSAGE = "Too many requests today. Try again tomorrow.";

/** The limit store is down, so no clip can be counted: temporary. Shown like the busy message. */
export const UNAVAILABLE_MESSAGE = "Clip to Hevy can’t take new clips right now. Try again in a few minutes.";

export const MESSAGES = {
  unsupported: "Only TikTok links work right now. Paste the workout text instead.",
  instagram: "Instagram doesn’t let apps read a Reel from its link. Paste the caption here.",
  unreadable: "Couldn’t read that video. It may be private, deleted or a photo post. Paste the text instead.",
  blocked: "TikTok didn’t let us read that one. Paste the text instead.",
  cap: CAP_MESSAGE,
  busy: BUSY_MESSAGE,
  unavailable: UNAVAILABLE_MESSAGE,
  none: "Couldn’t tell which exercise this is. Type its name:",
  rateLimited: "Hevy is asking us to slow down. Try again in a few minutes.",
  requestCap: REQUEST_CAP_MESSAGE,
  unknownLink: "Couldn’t read that link.",
  unknownText: "Couldn’t read that text. Try again.",
  pasteAgain: "You’ll need to paste the text again after connecting.",
} as const;

/** The message for a 429 from a Hevy route: the app's own request cap, or Hevy asking to slow down. */
export const tooManyMessage = (body: { code?: unknown } | null | undefined): string =>
  body?.code === "request-cap" ? MESSAGES.requestCap : MESSAGES.rateLimited;

/** Codes whose message is followed by the paste box. */
export const PASTE_CODES: ReadonlySet<string> = new Set(["unsupported", "instagram", "unreadable", "blocked"]);

/** Wording of the workout list (a clip with two or more exercises). */
export const WORKOUT = {
  heading: "Add workout",
  tabTitle: "Add workout · Clip to Hevy",
  singleHeading: "Add exercise",
  count: (n: number) => (n === 1 ? "1 exercise" : `${n} exercises`),
  truncated: "Showing the first 20 exercises in this video.",
  notInHevy: "Not in the Hevy app",
  createIt: "Create custom exercise",
  createItLabel: (name: string) => `Create custom exercise: ${name}`,
  notInHevyNote: "You can create it as a custom exercise.",
  findSimilar: "Find a similar one",
  findSimilarLabel: (name: string) => `Find a similar exercise for ${name}`,
  /** The line above Save: how many exercises still need a Hevy exercise, and why. */
  stillNeed: (choose: number, missing: number) => {
    const n = choose + missing;
    const parts = [choose > 0 && `${choose} to choose`, missing > 0 && `${missing} not in the Hevy app`].filter(Boolean);
    return `${n === 1 ? "1 exercise still needs you" : `${n} exercises still need you`}: ${parts.join(", ")}.`;
  },
  choose: "Choose one",
  alternatives: (names: string[]) => `Or: ${names.join(", ")}`,
  sets: (n: number) => (n === 1 ? "1 set" : `${n} sets`),
  rest: "Rest (seconds)",
  superset: "Superset",
  alreadyInRoutine: "Already in this routine",
  supersetWith: (names: string[]) => `Superset with ${names.join(", ")}`,
  removeSuperset: "Remove superset",
} as const;
