"use client";
import { useEffect, useRef, useState, type Dispatch, type ReactNode } from "react";
import type { ClipSource, TemplateLite } from "@/lib/schema";
import ExerciseCard from "./ExerciseCard";
import { prefersReducedMotion, REMOVE_MS } from "./motion";
import type { CardLock } from "./locks";
import { supersetNames, type Action, type State } from "./state";
import WorkoutRow, { LeavingRow } from "./WorkoutRow";

type Props = {
  state: State;
  templates: TemplateLite[];
  source: ClipSource | null;
  dispatch: Dispatch<Action>;
  /** Removes the card from state and puts focus where it belongs (false when the page refused); the row's leaving picture is drawn here. */
  onRemove: (cardId: number) => boolean;
  labelledBy: string;
  disabled: boolean;
  connectHref: string;
  createdNotFound: ReadonlySet<string>;
  onCreatedNotFound: (name: string) => void;
  alreadyInRoutine: (templateId: string | null) => boolean;
  /** Each card's create and Suggest cues lock, held by the page. */
  lockFor: (cardId: number) => CardLock;
  /** Cards with a create or Suggest cues request in flight. */
  busyCards: ReadonlySet<number>;
  /** The bundled example: its cards do not mention a video. */
  example?: boolean;
};

/** A workout as one list: a row per exercise, in the video's order. One row at a time opens the full exercise card in place. */
export default function WorkoutList({ state, templates, source, dispatch, onRemove, labelledBy, disabled, connectHref, createdNotFound, onCreatedNotFound, alreadyInRoutine, lockFor, busyCards, example = false }: Props) {
  const [openId, setOpenId] = useState<number | null>(null);
  // Rows opened at least once keep their card mounted: closing must not drop a request in flight or half-typed input.
  const [kept, setKept] = useState<ReadonlySet<number>>(() => new Set());
  // Rows whose exercise was picked with a quick choice, so their card shows it as the person's pick.
  const [quickPicked, setQuickPicked] = useState<ReadonlySet<number>>(() => new Set());
  // Pictures of rows just removed. The card itself leaves state at once; this only plays the exit.
  const [leaving, setLeaving] = useState<{ key: number; title: string; index: number; height: number }[]>([]);
  // Where focus should land once the row it asked to open is drawn: the create form's first field, or the search box.
  const want = useRef<{ cardId: number; intent: "create" | "find" } | null>(null);
  const leavingKey = useRef(0);
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());
  const { cards } = state;

  useEffect(() => {
    const pending = timers.current;
    return () => {
      pending.forEach(clearTimeout);
      pending.clear();
    };
  }, []);

  useEffect(() => {
    const wanted = want.current;
    if (wanted === null || openId !== wanted.cardId) return;
    want.current = null;
    const panel = document.getElementById(`c${wanted.cardId}-panel`);
    const field = wanted.intent === "create" ? panel?.querySelector<HTMLElement>(".create input, .create select") : document.getElementById(`c${wanted.cardId}-search`);
    if (!field || (field as HTMLInputElement).disabled) return;
    field.focus({ preventScroll: true });
    field.scrollIntoView?.({ block: "center", behavior: prefersReducedMotion() ? "auto" : "smooth" });
  }, [openId]);

  function remove(cardId: number, title: string) {
    const index = cards.findIndex((c) => c.id === cardId);
    if (index < 0) return;
    const height = document.getElementById(`c${cardId}-item`)?.offsetHeight ?? 0;
    if (!onRemove(cardId)) return; // the page holds removals while any card has a request in flight
    if (openId === cardId) setOpenId(null);
    if (prefersReducedMotion()) return;
    const key = ++leavingKey.current;
    setLeaving((l) => [...l, { key, title, index, height }]);
    const timer = setTimeout(() => {
      timers.current.delete(timer);
      setLeaving((l) => l.filter((g) => g.key !== key));
    }, REMOVE_MS);
    timers.current.add(timer);
  }

  // A request that ends in a problem while no row is open opens its row, so the card's message is seen. If the person
  // is working in another row, nothing moves: the failed row still asks for a pick, and the message is there when opened.
  function reveal(cardId: number) {
    setKept((k) => (k.has(cardId) ? k : new Set(k).add(cardId)));
    setOpenId((o) => (o === null ? cardId : o));
  }

  const items: ReactNode[] = cards.map((card, i) => (
    <WorkoutRow
      key={card.id}
      card={card}
      index={i}
      templates={templates}
      dispatch={dispatch}
      open={openId === card.id}
      keep={kept.has(card.id)}
      onToggle={() => {
        setKept((k) => (k.has(card.id) ? k : new Set(k).add(card.id)));
        setOpenId((o) => (o === card.id ? null : card.id));
      }}
      onOpenFor={(intent) => {
        setKept((k) => (k.has(card.id) ? k : new Set(k).add(card.id)));
        setOpenId(card.id);
        want.current = { cardId: card.id, intent };
      }}
      onQuickPick={() => setQuickPicked((p) => (p.has(card.id) ? p : new Set(p).add(card.id)))}
      onRemove={() => remove(card.id, card.name)}
      canRemove={cards.length > 1}
      disabled={disabled}
      alreadyIn={alreadyInRoutine(card.templateId)}
      busy={busyCards.has(card.id)}
      removeDisabled={disabled || busyCards.size > 0}
    >
      <ExerciseCard
        inRow
        example={example}
        picked={quickPicked.has(card.id)}
        card={card}
        templates={templates}
        source={source}
        dispatch={dispatch}
        onRemove={() => remove(card.id, card.name)}
        disabled={disabled}
        canRemove={false}
        connectHref={connectHref}
        createdNotFound={createdNotFound}
        onCreatedNotFound={onCreatedNotFound}
        alreadyInRoutine={alreadyInRoutine(card.templateId)}
        lock={lockFor(card.id)}
        onProblem={() => reveal(card.id)}
        supersetWith={supersetNames(cards, card.id, templates)}
      />
    </WorkoutRow>
  ));
  // Each picture goes in where its row was (clamped to the end); earlier ones first, so later ones go after them.
  leaving.forEach((g, n) => items.splice(Math.min(g.index + n, items.length), 0, <LeavingRow key={`gone-${g.key}`} title={g.title} height={g.height} />));

  return (
    <ol className="workout-list" role="list" aria-labelledby={labelledBy}>
      {items}
    </ol>
  );
}
