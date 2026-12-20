"use client";
import { useEffect, useReducer, useRef, useState, type Dispatch } from "react";
import { Dumbbell, Lock, Plus } from "lucide-react";
import { MAX_CUE_TEXT, MAX_REST_SECONDS, type ClipSource, type TemplateLite } from "@/lib/schema";
import CreateExercise from "./CreateExercise";
import ExercisePicker from "./ExercisePicker";
import SetsTable from "./SetsTable";
import SuggestCues from "./SuggestCues";
import type { CardLock } from "./locks";
import { WORKOUT } from "./copy";
import { staggerStyle } from "./motion";
import { MAX_SETS, SUGGESTED_PREFIX, type Action, type Card } from "./state";

type Props = {
  card: Card;
  templates: TemplateLite[];
  source: ClipSource | null;
  dispatch: Dispatch<Action>;
  index?: number; // position in the result list, for the staggered entrance
  onRemove: (cardId: number, title: string) => void;
  disabled: boolean;
  alreadyInRoutine?: boolean;
  canRemove?: boolean; // false on the last remaining card
  connectHref: string;
  createdNotFound: ReadonlySet<string>;
  onCreatedNotFound: (name: string) => void;
  /** This card's create and Suggest cues requests, gated and applied by the page. */
  lock: CardLock;
  /** Opened inside a workout row: shares the row's surface, and arrives with no entrance of its own. */
  inRow?: boolean;
  /** The exercise was picked by the person outside the card (a quick choice on its row): show it as their pick. */
  picked?: boolean;
  /** The bundled example: there is no video, so the card does not say what the video called the exercise. */
  example?: boolean;
  /** Told when a request of this card ends in a problem, so a closed row can open and show it. */
  onProblem?: () => void;
  /** The names of the other exercises in this card's superset; empty when it is in none. */
  supersetWith?: string[];
};

/** Positive whole numbers only; anything else (empty, 0, negative, fractional) is blank. */
const toInt = (v: string): number | null => (/^\d+$/.test(v) && Number(v) >= 1 ? Number(v) : null);
/** Whole seconds, 0 included, up to the most a save takes; anything else is blank. */
const toRest = (v: string): number | null => (/^\d+$/.test(v) ? Math.min(Number(v), MAX_REST_SECONDS) : null);

export default function ExerciseCard({ card, templates, source, dispatch, index = 0, onRemove, disabled, alreadyInRoutine = false, canRemove = false, connectHref, createdNotFound, onCreatedNotFound, lock, inRow = false, picked = false, example = false, onProblem, supersetWith = [] }: Props) {
  const [changing, setChanging] = useState(false);
  const [userPicked, setUserPicked] = useState(false);
  // Focus moves are requested by the handlers and made here once React has committed: the element that had focus
  // (Change, a picker option, a cue's x) is gone by then. Ids are tried in order; a hidden or missing one is skipped.
  const sectionRef = useRef<HTMLElement>(null);
  const focusWanted = useRef<{ ids: string[]; starter: string | null } | null>(null);
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const wantFocus = (...ids: string[]) => {
    focusWanted.current = { ids, starter: null };
    redraw();
  };
  // A result that arrives later (Suggest cues, Create) moves focus only if the person is still where they started it:
  // on nothing, or on the button that sent the request. A field they went on to type in keeps it.
  const wantFocusLate = (starter: "suggest" | "create", ...ids: string[]) => {
    focusWanted.current = { ids, starter };
    redraw();
  };
  // While a create or Suggest cues request of this card is out, nothing may change which exercise it is.
  const busy = lock.creating || lock.suggesting;
  const chosen = templates.find((t) => t.id === card.templateId) ?? null;
  const picking = chosen === null || changing;
  const id = `c${card.id}`;
  const own = card.cues.filter((q) => q.from !== "suggested");
  const suggested = card.cues.filter((q) => q.from === "suggested");
  const range = card.repRange ? `${card.repRange.start}–${card.repRange.end}` : "";

  useEffect(() => {
    const wanted = focusWanted.current;
    if (!wanted) return;
    const { ids, starter } = wanted;
    focusWanted.current = null;
    // Only move focus the person left behind: on nothing, or on this card. Never pull it from somewhere they went since.
    const active = document.activeElement;
    if (active && active !== document.body && !sectionRef.current?.contains(active)) return;
    if (starter && active && active !== document.body && active.getAttribute("data-starter") !== starter) return;
    for (const want of ids) {
      const el = document.getElementById(want);
      if (el && !el.closest("[hidden]")) return el.focus();
    }
  });

  return (
    <section ref={sectionRef} className={`card exercise-card${inRow ? " in-row" : " enter"}${chosen ? "" : " unchosen"}`} style={inRow ? undefined : staggerStyle(index, 60)} aria-labelledby={`${id}-h`}>
      <div className="stack">
        <div className="card-head">
          <span className="badge"><Dumbbell size={20} aria-hidden="true" /></span>
          <h2 id={`${id}-h`} tabIndex={-1}>{chosen ? chosen.title : "Not in your Hevy exercises"}</h2>
          {((chosen && !changing) || canRemove) && (
            <div className="card-actions">
              {chosen && !changing && (
                <button type="button" className="btn small quiet" aria-label={`Change exercise for ${card.name}`} onClick={() => { setChanging(true); wantFocus(`${id}-search`); }} disabled={disabled || busy}>
                  Change
                </button>
              )}
              {canRemove && (
                <button type="button" className="btn small quiet danger-quiet" aria-label={`Remove ${card.name}`} disabled={disabled} onClick={() => onRemove(card.id, chosen ? chosen.title : card.name)}>
                  Remove
                </button>
              )}
            </div>
          )}
        </div>
        {chosen && (userPicked || picked) && !changing && <span className="pill"><span aria-hidden="true">✓ </span>Selected</span>}
        {!example && <p className="heard">In the video: {card.name}</p>}
        {card.alternatives.length > 0 && <p className="heard">{WORKOUT.alternatives(card.alternatives)}</p>}
        {chosen && alreadyInRoutine && <p className="heard already">{WORKOUT.alreadyInRoutine}</p>}
        {supersetWith.length > 0 && (
          <div className="superset-line">
            <p className="heard">{WORKOUT.supersetWith(supersetWith)}</p>
            <button type="button" className="btn small quiet" aria-label={`${WORKOUT.removeSuperset} from ${card.name}`} disabled={disabled || busy} onClick={() => dispatch({ type: "clearSuperset", id: card.id })}>
              {WORKOUT.removeSuperset}
            </button>
          </div>
        )}
      </div>

      {picking && !card.matched && (
        <CreateExercise
          card={card}
          templates={templates}
          connectHref={connectHref}
          disabled={disabled || lock.suggesting}
          createdNotFound={createdNotFound}
          onCreatedNotFound={onCreatedNotFound}
          busy={lock.creating}
          run={(task, name) => lock.run("create", task, name)}
          onProblem={onProblem}
          onCreated={(template, token) => {
            if (!lock.applyCreated(template, token)) return; // a stale answer (a new clip came in): ignored
            setChanging(false);
            setUserPicked(true);
            wantFocusLate("create", `${id}-h`);
          }}
        />
      )}

      {!chosen && <p className="pick-prompt">Tap one below, or search.</p>}
      {picking && (
        <ExercisePicker
          videoName={card.name}
          searchId={`${id}-search`}
          templates={templates}
          selectedId={card.templateId}
          preferred={card.choices}
          disabled={busy}
          onPick={(templateId) => {
            dispatch({ type: "pick", id: card.id, templateId });
            setChanging(false);
            setUserPicked(true);
            wantFocus(`${id}-h`);
          }}
        />
      )}

      <div className="numbers">
        <div className="field">
          <label htmlFor={`${id}-sets`}>Sets</label>
          <input
            id={`${id}-sets`}
            type="number"
            inputMode="numeric"
            min={1}
            max={MAX_SETS}
            value={card.sets ?? ""}
            disabled={disabled}
            onChange={(e) => dispatch({ type: "setSets", id: card.id, sets: toInt(e.target.value) })}
          />
          {card.setsGuessed && <span className="guess">not from the video</span>}
        </div>
        <div className="field">
          <label htmlFor={`${id}-reps`}>Reps</label>
          <input
            id={`${id}-reps`}
            type="number"
            inputMode="numeric"
            min={1}
            value={card.reps ?? ""}
            placeholder={range}
            disabled={disabled}
            onChange={(e) => dispatch({ type: "setReps", id: card.id, reps: toInt(e.target.value) })}
          />
          {card.repsGuessed && <span className="guess">not from the video</span>}
        </div>
        <div className="field">
          <label htmlFor={`${id}-rest`}>{WORKOUT.rest}</label>
          <input
            id={`${id}-rest`}
            type="number"
            inputMode="numeric"
            min={0}
            max={MAX_REST_SECONDS}
            value={card.rest ?? ""}
            disabled={disabled || busy}
            onChange={(e) => dispatch({ type: "setRest", id: card.id, rest: toRest(e.target.value) })}
          />
        </div>
      </div>
      <SetsTable sets={card.sets} reps={card.reps} range={range} />

      <div className="stack">
        <span className="label" id={`${id}-cues`}>Technique cues</span>
        <ul className="cues" role="list" aria-labelledby={`${id}-cues`}>
          {own.map((q, i) => (
            <li key={q.id} className="cue note-row">
              <input
                id={`${id}-cue-own-${i}`}
                type="text"
                aria-label={`Cue ${i + 1}`}
                maxLength={MAX_CUE_TEXT}
                value={q.text}
                disabled={disabled}
                onChange={(e) => dispatch({ type: "editCue", id: card.id, cueId: q.id, text: e.target.value })}
              />
              <button type="button" id={`${id}-rm-own-${i}`} className="icon-btn" aria-label={`Remove cue ${i + 1}`} disabled={disabled} onClick={() => { dispatch({ type: "removeCue", id: card.id, cueId: q.id }); wantFocus(`${id}-rm-own-${i}`, `${id}-rm-own-${i - 1}`, `${id}-add-cue`); }}>
                ×
              </button>
            </li>
          ))}
          {source && <li className="cue locked note-row"><Lock size={16} aria-hidden="true" />{`From @${source.handle} on TikTok: ${source.url}`}</li>}
        </ul>
        <button type="button" id={`${id}-add-cue`} className="btn small" style={{ justifySelf: "start" }} disabled={disabled} onClick={() => { dispatch({ type: "addCue", id: card.id }); wantFocus(`${id}-cue-own-${own.length}`); }}>
          <Plus size={18} aria-hidden="true" />
          Add a cue
        </button>
        <SuggestCues
          exerciseName={chosen ? chosen.title : card.name}
          hasCues={card.cues.length > 0}
          disabled={disabled || lock.creating}
          busy={lock.suggesting}
          connectHref={connectHref}
          run={(task) => lock.run("suggest", task)}
          onCues={(cues, token) => {
            if (!lock.applyCues(cues, token)) return false;
            wantFocusLate("suggest", `${id}-cue-sug-${suggested.length}`); // the first new cue
            return true;
          }}
          onProblem={onProblem}
        />
      </div>
      {suggested.length > 0 && (
        <div className="stack">
          <span className="label guess" id={`${id}-suggested`}>Suggested by the app, not from the video</span>
          <ul className="cues" role="list" aria-labelledby={`${id}-suggested`}>
            {suggested.map((q, i) => (
              <li key={q.id} className="cue note-row">
                <input
                  id={`${id}-cue-sug-${i}`}
                  type="text"
                  aria-label={`Suggested cue ${i + 1}`}
                  maxLength={MAX_CUE_TEXT - SUGGESTED_PREFIX.length} // saved with the prefix in front
                  value={q.text}
                  disabled={disabled}
                  onChange={(e) => dispatch({ type: "editCue", id: card.id, cueId: q.id, text: e.target.value })}
                />
                <button type="button" id={`${id}-rm-sug-${i}`} className="icon-btn" aria-label={`Remove suggested cue ${i + 1}`} disabled={disabled} onClick={() => { dispatch({ type: "removeCue", id: card.id, cueId: q.id }); wantFocus(`${id}-rm-sug-${i}`, `${id}-rm-sug-${i - 1}`, `${id}-add-cue`); }}>
                  ×
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
