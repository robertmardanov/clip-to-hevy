import type { TemplateLite } from "@/lib/schema";

/** The two requests a card can send: creating its exercise in Hevy, and asking for cues. */
export type LockKind = "create" | "suggest";

export const lockKey = (kind: LockKind, cardId: number) => `${kind}:${cardId}`;

/**
 * Requests in flight, at most one per card and kind. AddFlow keeps one of these in a ref, so it outlives every card,
 * row and form that may mount, unmount or remount while a request is out. Each take hands back a token; release and
 * holds check it, so an answer that arrives after the lock was cleared (a new clip) or retaken is recognised as stale.
 */
export class RequestLocks {
  private held = new Map<string, { cardId: number; token: number; name?: string }>();
  private seq = 0;

  /**
   * Takes the lock and returns its token, or null when this card already has a request of this kind in flight. A create
   * also carries the exercise name: it is refused while any card is creating the same name (case and outer spaces
   * ignored), so two rows with the same name cannot make two same-named exercises in Hevy.
   */
  take(kind: LockKind, cardId: number, name?: string): number | null {
    const key = lockKey(kind, cardId);
    if (this.held.has(key)) return null;
    const norm = kind === "create" && name !== undefined ? name.trim().toLowerCase() : undefined;
    if (norm !== undefined && [...this.held.entries()].some(([k, h]) => k.startsWith("create:") && h.name === norm)) return null;
    const token = ++this.seq;
    this.held.set(key, { cardId, token, ...(norm !== undefined ? { name: norm } : {}) });
    return token;
  }

  /** True when the lock is still the one this token took. */
  holds(kind: LockKind, cardId: number, token: number): boolean {
    return this.held.get(lockKey(kind, cardId))?.token === token;
  }

  /** Releases the lock if this token still holds it; true when it did. */
  release(kind: LockKind, cardId: number, token: number): boolean {
    if (!this.holds(kind, cardId, token)) return false;
    this.held.delete(lockKey(kind, cardId));
    return true;
  }

  clear() {
    this.held.clear();
  }

  get size() {
    return this.held.size;
  }

  /** The held locks, as "kind:cardId" keys, for the page to draw from. */
  keys(): ReadonlySet<string> {
    return new Set(this.held.keys());
  }

  /** Ids of the cards with any request in flight. */
  cards(): ReadonlySet<number> {
    return new Set([...this.held.values()].map((h) => h.cardId));
  }
}

/** One card's view of the page's locks. */
export type CardLock = {
  /** A create of this card's exercise is in flight. */
  creating: boolean;
  /** A Suggest cues request of this card is in flight. */
  suggesting: boolean;
  /**
   * Runs `task` under this card's lock of `kind`. The lock is checked and taken at once, before anything else; when it
   * is already held nothing runs and the answer is false. The lock is released when the task settles.
   */
  run: (kind: LockKind, task: (token: number) => Promise<void>, name?: string) => boolean;
  /** Applies a created exercise to the card, only while `token` still holds its create lock. True when applied. */
  applyCreated: (template: TemplateLite, token: number) => boolean;
  /** Adds suggested cues to the card, only while `token` still holds its suggest lock. True when applied. */
  applyCues: (cues: string[], token: number) => boolean;
};
