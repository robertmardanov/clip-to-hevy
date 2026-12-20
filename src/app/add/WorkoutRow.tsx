"use client";
import { useRef, type CSSProperties, type Dispatch, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import type { TemplateLite } from "@/lib/schema";
import { WORKOUT } from "./copy";
import { staggerStyle } from "./motion";
import type { Action, Card } from "./state";

type Props = {
  card: Card;
  index: number;
  templates: TemplateLite[];
  dispatch: Dispatch<Action>;
  open: boolean;
  /** True once the row has been opened: its card then stays mounted (hidden while closed), so nothing in it is lost or sent twice. */
  keep: boolean;
  onToggle: () => void;
  /** Opens the row for one of the two things to do about an exercise that is not in Hevy. */
  onOpenFor: (intent: "create" | "find") => void;
  onQuickPick: () => void;
  onRemove: () => void;
  canRemove: boolean;
  disabled: boolean;
  /** The chosen routine already has this card's exercise. Information only. */
  alreadyIn?: boolean;
  /** This card has a create or Suggest cues request in flight: its quick choices are off until it ends. */
  busy: boolean;
  removeDisabled: boolean; // also off while any card has a request in flight
  children: ReactNode; // the exercise card, drawn from the first time the row is opened
};

/** One exercise of a workout: its place, the video's name (which opens the full card), what still needs deciding, and sets. */
export default function WorkoutRow({ card, index, templates, dispatch, open, keep, onToggle, onOpenFor, onQuickPick, onRemove, canRemove, disabled, alreadyIn = false, busy, removeDisabled, children }: Props) {
  const nameRef = useRef<HTMLButtonElement>(null);
  const id = `c${card.id}`;
  const chosen = templates.find((t) => t.id === card.templateId) ?? null;
  const choices = chosen ? [] : card.choices.flatMap((cid) => templates.filter((t) => t.id === cid));

  return (
    <li id={`${id}-item`} className="workout-item enter" style={staggerStyle(index, 60)}>
      <div className="workout-row">
        <span className="row-num" aria-hidden="true">{index + 1}</span>
        <button type="button" ref={nameRef} id={`${id}-name`} className="row-name" aria-expanded={open} aria-controls={`${id}-panel`} aria-describedby={`${id}-meta`} onClick={onToggle}>
          <span className="row-video">{card.name}</span>
          <ChevronDown className="row-chevron" size={20} aria-hidden="true" />
        </button>
        {canRemove && (
          <button type="button" className="btn small quiet danger-quiet row-remove" aria-label={`Remove ${card.name}`} disabled={removeDisabled} onClick={onRemove}>
            Remove
          </button>
        )}
        <div className="row-meta" id={`${id}-meta`}>
          {chosen ? (
            <span className="row-chosen">{chosen.title}</span>
          ) : (
            <span className="row-need" id={`${id}-need`}>{choices.length > 0 ? WORKOUT.choose : WORKOUT.notInHevy}</span>
          )}
          {card.sets !== null && (
            <span className="row-sets">
              {WORKOUT.sets(card.sets)}
              {card.setsGuessed && <span className="guess">not from the video</span>}
            </span>
          )}
          {/* While the row is open its card says this, so the label shows once. */}
          {chosen && alreadyIn && !open && <span className="row-superset">{WORKOUT.alreadyInRoutine}</span>}
          {card.supersetGroup !== null && <span className="row-superset">{WORKOUT.superset}</span>}
        </div>
        {/* Nothing in Hevy comes close: say so and offer the two ways on. Open, the card itself has the form and the search. */}
        {!chosen && choices.length === 0 && !open && (
          <div className="row-choices" role="group" aria-labelledby={`${id}-need`}>
            <p className="hint row-note">{WORKOUT.notInHevyNote}</p>
            <button type="button" className="btn small primary" aria-label={WORKOUT.createItLabel(card.name)} onClick={() => onOpenFor("create")}>
              {WORKOUT.createIt}
            </button>
            <button type="button" className="btn small quiet" aria-label={WORKOUT.findSimilarLabel(card.name)} onClick={() => onOpenFor("find")}>
              {WORKOUT.findSimilar}
            </button>
          </div>
        )}
        {/* While the row is open the card's picker lists the same choices first, so they are not shown twice. */}
        {choices.length > 0 && !open && (
          <div className="row-choices" role="group" aria-labelledby={`${id}-need`}>
            {choices.map((t) => (
              <button
                key={t.id}
                type="button"
                className="btn small"
                disabled={disabled || busy}
                onClick={() => {
                  dispatch({ type: "pick", id: card.id, templateId: t.id });
                  onQuickPick();
                  nameRef.current?.focus(); // the group is about to go: keep focus on this row
                }}
              >
                {t.title}
              </button>
            ))}
          </div>
        )}
      </div>
      <div id={`${id}-panel`} className="row-panel" hidden={!open}>
        {(open || keep) && children}
      </div>
    </li>
  );
}

/** A picture of a row just removed, kept for REMOVE_MS while it fades and collapses from its own height. Hidden and inert. */
export function LeavingRow({ title, height }: { title: string; height: number }) {
  return (
    <li className="workout-item leaving" aria-hidden="true" inert style={height > 0 ? ({ "--h": `${height}px` } as CSSProperties) : undefined}>
      <span className="leaving-title">{title}</span>
    </li>
  );
}
