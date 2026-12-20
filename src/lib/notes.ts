import type { SaveSource } from "@/lib/schema";

const MAX_NOTE = 10_000;

/** One pinned note per non-empty cue, then the source line. The deprecated `notes` field is never used. */
export function buildPinnedNotes(cues: string[], source: SaveSource | null): { content: string }[] {
  const notes = cues
    .map((c) => c.trim())
    .filter((c) => c !== "")
    .map((c) => ({ content: c.slice(0, MAX_NOTE) }));
  if (source) notes.push({ content: `From @${source.handle} on TikTok: ${source.url}` });
  return notes;
}
