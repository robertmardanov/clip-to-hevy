"use client";
import { useCallback, useEffect, useReducer, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { z } from "zod";
import PasteForm from "../PasteForm";
import { alreadyInRoutine } from "@/lib/already-in-routine";
import { ClipResult, ClipSource, TemplateLite, TEXT_LIMIT } from "@/lib/schema";
import { Check, LoaderCircle } from "lucide-react";
import CardSkeleton from "./CardSkeleton";
import ClipProblem from "./ClipProblem";
import ExerciseCard from "./ExerciseCard";
import { lockKey, RequestLocks, type CardLock, type LockKind } from "./locks";
import { MESSAGES, PASTE_CODES, tooManyMessage, WORKOUT } from "./copy";
import NamePrompt from "./NamePrompt";
import PasteText from "./PasteText";
import SourceChip from "./SourceChip";
import { initialState, PICK_BLOCKER, reduce, saveBlockers, supersetNames, toSaveRequest, type Action } from "./state";
import WorkoutList from "./WorkoutList";
import { ensureSession, withSession } from "../session-client";
import { PERMISSIONS_LINE } from "../copy";
import { isInstagramUrl } from "@/lib/tiktok-url";
import { EXAMPLE_CLIP } from "@/lib/example";
import { hevyRoutineUrl } from "@/lib/hevy/links";

type RoutineChoice = { id: string; title: string; exerciseCount: number; exercises: { exercise_template_id: string }[] };
const RoutineChoices = z.array(
  z.object({
    id: z.string(),
    title: z.string(),
    exerciseCount: z.number(),
    exercises: z.array(z.object({ exercise_template_id: z.string() })),
  }),
);

type Load =
  | { phase: "paste" }
  | { phase: "loading" }
  | { phase: "reconnect" }
  | { phase: "problem"; code: string }
  | { phase: "none"; templates: TemplateLite[]; source: ClipSource | null; routines: RoutineChoice[]; routinesLimited: string | null }
  | { phase: "ready"; templates: TemplateLite[]; source: ClipSource | null; routines: RoutineChoice[]; routinesLimited: string | null; truncated: boolean; listLayout: boolean }
  | { phase: "saved"; title: string; added: boolean; listLayout: boolean; routineId: string | null };

const jsonOf = async (r: Response) => r.json().catch(() => ({}));

const emptyResult = (name: string): ClipResult => ({
  kind: "single",
  title: null,
  truncated: false,
  exercises: [{ name, alternatives: [], cues: [], sets: null, reps: null, repRange: null, exerciseType: null, equipment: null, muscleGroup: null }],
});

/**
 * Reads a link or pasted text (or takes the bundled example, which reads nothing), then loads the user's Hevy exercises
 * and routines. Never throws; every outcome goes to setLoad.
 */
async function loadClip(input: { url: string } | { text: string } | { example: true }, setLoad: (l: Load) => void, dispatch: (a: Action) => void) {
  try {
    // The renewal gate first: /api/me refreshes a token that is close to running out, so the calls below carry a
    // fresh one and none of them refreshes. If the gate itself cannot be reached, the calls below still decide.
    const me = await ensureSession().catch(() => null);
    if (me && !me.connected) return setLoad({ phase: "reconnect" });
    // One call at a time: each response may rewrite the session cookie (the daily count), and two in flight would
    // each write a cookie from the same starting copy. Templates goes first, so a visit that is not connected never
    // reaches /api/clip (and the model). A 401 asks the gate again and, still connected, retries the call once.
    const tplRes = await withSession(() => fetch("/api/templates"));
    if (tplRes.status === 401) return setLoad({ phase: "reconnect" });
    if (tplRes.status === 429) return setLoad({ phase: "problem", code: (await jsonOf(tplRes)).code === "request-cap" ? "request-cap" : "rate-limited" });
    const templates = tplRes.ok ? TemplateLite.array().safeParse((await jsonOf(tplRes)).templates) : null;
    if (!templates?.success) return setLoad({ phase: "problem", code: "unknown" });
    // The example never calls /api/clip: no model, no limit store, no daily count, and no source to credit.
    let clip: { result: ClipResult; source: ClipSource | null };
    if ("example" in input) clip = { result: EXAMPLE_CLIP, source: null };
    else {
      // /api/clip answers 401 before it counts or reads anything, so a retry cannot use up the daily count twice.
      const clipRes = await withSession(() => fetch("/api/clip", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(input) }));
      if (clipRes.status === 401) return setLoad({ phase: "reconnect" });
      const clipBody = await jsonOf(clipRes);
      if (!clipRes.ok) return setLoad({ phase: "problem", code: String(clipBody.code ?? "unknown") });
      const parsed = ClipResult.safeParse(clipBody.result);
      if (!parsed.success) return setLoad({ phase: "problem", code: "unknown" });
      const source = clipBody.source ? ClipSource.safeParse(clipBody.source) : null;
      // The server already cut a long list to 20 and said so; parsing again here sees only the 20, so its flag is kept.
      // Either the server or this parse cutting the list shows the line. Removing rows later never changes it.
      const truncated = parsed.data.truncated || clipBody.result?.truncated === true;
      clip = { result: { ...parsed.data, truncated }, source: source?.success ? source.data : null };
    }
    const parsed = { data: clip.result };
    // Hevy calls go one after another (the token may be refreshed), so routines are fetched after templates.
    let routines: RoutineChoice[] = [];
    let routinesLimited: string | null = null; // the message to show when the list was refused
    try {
      const routinesRes = await withSession(() => fetch("/api/routines"));
      if (routinesRes.status === 401) return setLoad({ phase: "reconnect" });
      if (routinesRes.status === 429) routinesLimited = tooManyMessage(await jsonOf(routinesRes));
      const list = routinesRes.ok ? RoutineChoices.safeParse((await jsonOf(routinesRes)).routines) : null;
      if (list?.success) routines = list.data;
    } catch {
      // Without the list, saving to a new routine still works.
    }
    const found = { templates: templates.data, source: clip.source, routines, routinesLimited };
    if (parsed.data.kind === "none") return setLoad({ phase: "none", ...found });
    dispatch({ type: "load", result: parsed.data, templates: templates.data, hasRoutines: routines.length > 0 });
    // A clip that arrives with two or more exercises is shown as a list until the next clip, even if rows are removed
    // down to one: swapping the list for a bare card would remount the card and lose its requests in flight.
    setLoad({ phase: "ready", ...found, truncated: parsed.data.truncated, listLayout: parsed.data.exercises.length > 1 });
  } catch {
    setLoad({ phase: "problem", code: "unknown" });
  }
}

export default function AddFlow({ url, paste = false, emptyLink = false, example = false }: { url: string | null; paste?: boolean; emptyLink?: boolean; example?: boolean }) {
  // Instagram does not let a server read a Reel from its link: start on that message, before any request.
  const [load, setLoad] = useState<Load>(() =>
    url !== null && isInstagramUrl(url) ? { phase: "problem", code: "instagram" } : url === null && paste ? { phase: "paste" } : { phase: "loading" },
  );
  const [state, dispatch] = useReducer(reduce, initialState);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveNote, setSaveNote] = useState<string | null>(null);
  const [focusRoutine, setFocusRoutine] = useState(false);
  const [pasted, setPasted] = useState("");
  const [fromText, setFromText] = useState(paste && url === null && !example);
  // Exercise names (trimmed, lowercased) Hevy accepted but we could not find in the list; Create stays off for them on every card.
  const [createdNotFound, setCreatedNotFound] = useState<ReadonlySet<string>>(() => new Set());
  const routineSelect = useRef<HTMLSelectElement>(null);
  const successLine = useRef<HTMLParagraphElement>(null);
  const startedFor = useRef<string | null>(null);
  const textInFlight = useRef(false); // a ref, so a second tap in the same tick is ignored
  const saveInFlight = useRef(false); // the same for Save: a second request could add the exercise twice
  const retryInFlight = useRef(false); // and for Try again on a link
  const focusAfter = useRef<number | null>(null); // exercise to focus once a removal has committed
  // Create and Suggest cues requests in flight, one per card and kind. The page holds them, not the cards: a card, its
  // create form or its cue button may unmount or remount while a request is out, and none of that may let a second
  // request for the same card start. `held` mirrors the ref so the page redraws when a lock is taken or released.
  const locks = useRef(new RequestLocks());
  const [held, setHeld] = useState<{ keys: ReadonlySet<string>; cards: ReadonlySet<number> }>(() => ({ keys: new Set(), cards: new Set() }));
  const mirrorLocks = useCallback(() => setHeld({ keys: locks.current.keys(), cards: locks.current.cards() }), []);
  // Every new clip starts with no locks: an answer to a request from the last clip finds its lock gone and is ignored.
  const dispatchLoad = useCallback(
    (a: Action) => {
      if (a.type === "load") {
        locks.current.clear();
        mirrorLocks();
      }
      dispatch(a);
    },
    [mirrorLocks],
  );

  // After the removal commits, the Remove button is gone; put focus on the row that took its place, or on the
  // card's heading when one exercise is left and the list has given way to the single card.
  useEffect(() => {
    if (focusAfter.current === null) return;
    const id = `c${focusAfter.current}`;
    (document.getElementById(`${id}-name`) ?? document.getElementById(`${id}-h`))?.focus();
    focusAfter.current = null;
  }, [state.cards]);

  useEffect(() => {
    if (focusRoutine && state.dest === "existing" && routineSelect.current) {
      routineSelect.current.focus();
      setFocusRoutine(false);
    }
  }, [focusRoutine, state.dest, load]);

  // After Save the form is gone, so focus would be lost; put it on the confirmation.
  const saved = load.phase === "saved";
  useEffect(() => {
    if (saved) successLine.current?.focus();
  }, [saved]);

  useEffect(() => {
    if (!example || startedFor.current === "example") return; // one load per visit, even if React re-runs the effect
    startedFor.current = "example";
    void loadClip({ example: true }, setLoad, dispatchLoad);
  }, [example, dispatchLoad]);

  useEffect(() => {
    if (example || !url || startedFor.current === url) return; // one clip per link, even if React re-runs the effect
    startedFor.current = url;
    if (isInstagramUrl(url)) return; // already in the problem state: no sign-in check, template fetch or clip call
    void loadClip({ url }, setLoad, dispatchLoad);
  }, [url, example, dispatchLoad]);

  const pasting = !example && (url === null || fromText);
  const returnTo = example ? "/add?example=1" : url && !fromText ? `/add?url=${encodeURIComponent(url)}` : "/add?paste=1";
  const connectHref = `/api/oauth/start?returnTo=${encodeURIComponent(returnTo)}`;

  function submitText() {
    const text = pasted.trim();
    if (textInFlight.current || text === "" || text.length > TEXT_LIMIT) return;
    textInFlight.current = true;
    setFromText(true);
    setLoad({ phase: "loading" });
    void loadClip({ text }, setLoad, dispatchLoad).finally(() => {
      textInFlight.current = false;
    });
  }

  function retryLink() {
    if (!url || retryInFlight.current) return;
    retryInFlight.current = true;
    setLoad({ phase: "loading" });
    void loadClip({ url }, setLoad, dispatchLoad).finally(() => {
      retryInFlight.current = false;
    });
  }

  // A clip that loaded with two or more exercises is a workout: the page says so while it is on screen (and after saving it).
  const workout = (load.phase === "ready" || load.phase === "saved") && load.listLayout;
  // The tab says the same as the heading; the page's own metadata title comes back once it is no longer a workout.
  useEffect(() => {
    if (!workout) return;
    const before = document.title;
    document.title = WORKOUT.tabTitle;
    return () => {
      // Only undo our own title: after navigation the next page may already have set its own.
      if (document.title === WORKOUT.tabTitle) document.title = before;
    };
  }, [workout]);
  const withHeading = (body: ReactNode) => (
    <>
      <h1 className="display">{workout ? WORKOUT.heading : WORKOUT.singleHeading}</h1>
      {body}
    </>
  );

  const pasteBox = <PasteText value={pasted} onChange={setPasted} onSubmit={submitText} autoFocus />;

  const noLink = emptyLink && <p className="notice" role="status">No link came through. Paste it here.</p>;
  if (url === null && !example && !fromText && load.phase === "loading")
    return withHeading(
      <div className="stack">
        {noLink}
        <PasteForm autoFocus />
      </div>,
    );
  if (load.phase === "paste") return withHeading(<div className="stack">{noLink}{pasteBox}</div>);
  if (load.phase === "loading")
    return withHeading(
      <>
        <p className="muted" role="status">{example ? "Loading…" : fromText ? "Reading the text…" : "Reading the video…"}</p>
        <CardSkeleton />
      </>,
    );
  if (load.phase === "problem") {
    // An unknown failure on a link (such as a model outage) may pass on a second try, so offer one for the same link.
    const canRetry = !fromText && url !== null && load.code === "unknown";
    // The whole app is at its limit (busy) or its limit store is down (unavailable): no other link or text would help now.
    // The app's request cap for this account: likewise nothing else helps until tomorrow.
    const refusedForNow = load.code === "busy" || load.code === "unavailable" || load.code === "request-cap";
    return withHeading(
      <div className="stack">
        <ClipProblem code={load.code} fromText={fromText} />
        {canRetry && (
          <button type="button" className="btn" style={{ justifySelf: "start" }} onClick={retryLink}>
            Try again
          </button>
        )}
        {(PASTE_CODES.has(load.code) || canRetry || (fromText && load.code !== "cap" && !refusedForNow && load.code !== "rate-limited")) && pasteBox}
        {load.code !== "cap" && !refusedForNow && <PasteForm buttonLabel="Try another link" textLink={false} />}
      </div>,
    );
  }
  if (load.phase === "reconnect")
    return withHeading(
      <div className="stack">
        <p>{pasting || example ? "Connect Hevy to continue." : "Connect Hevy to continue. You’ll come back to this link."}</p>
        {pasting && <p>{MESSAGES.pasteAgain}</p>}
        <a className="btn primary" href={connectHref}>
          Connect Hevy
        </a>
        <p className="hint">{PERMISSIONS_LINE}</p>
      </div>,
    );
  if (load.phase === "none")
    return withHeading(
      <NamePrompt
        onName={(name) => {
          dispatchLoad({ type: "load", result: emptyResult(name), templates: load.templates, hasRoutines: load.routines.length > 0 });
          setLoad({ ...load, phase: "ready", truncated: false, listLayout: false });
        }}
      />,
    );
  if (load.phase === "saved")
    return withHeading(
      <div className="success-panel">
        <span className="tick-circle" aria-hidden="true"><Check size={40} strokeWidth={3} /></span>
        <p className="notice" role="status" tabIndex={-1} ref={successLine}>{load.added ? `Added to “${load.title}” in Hevy.` : `Saved “${load.title}” to Hevy.`}</p>
        <div className="stack">
          <a className="btn primary" href={hevyRoutineUrl(load.routineId)}>Open Hevy</a>
          <Link className="btn" href="/">Clip another</Link>
        </div>
      </div>,
    );

  const { templates, source, routines, routinesLimited, truncated, listLayout } = load;
  const adding = state.dest === "existing";
  const chosenRoutine = adding ? routines.find((r) => r.id === state.routineId) ?? null : null;
  // In a workout the per-exercise lines become one: how many need a choice and how many are not in Hevy at all.
  const blockers = (() => {
    const all = saveBlockers(state);
    if (!listLayout) return all;
    const unresolved = state.cards.filter((c) => c.templateId === null);
    if (unresolved.length === 0) return all;
    const choose = unresolved.filter((c) => templates.some((t) => c.choices.includes(t.id))).length;
    const line = WORKOUT.stillNeed(choose, unresolved.length - choose);
    let said = false;
    return all.flatMap((b) => (b.startsWith(PICK_BLOCKER) ? (said ? [] : ((said = true), [line])) : [b]));
  })();
  const ok = blockers.length === 0;
  const showHint = !ok && !saving && !saveError;
  const hint = showHint ? `${blockers[0]}${blockers.length > 1 ? ` (+${blockers.length - 1} more)` : ""}` : null;

  // The routine-limit message goes away when the user picks a routine or a destination; other errors stay until the next save.
  function clearLimitNotice() {
    if (saveNote === null) return;
    setSaveError(null);
    setSaveNote(null);
  }

  /**
   * The one gate for create and Suggest cues requests. Checked and taken at once, before anything is awaited, so a
   * second request for a card whose request of the same kind is in flight cannot start, whichever component asks.
   * The lock is released when the task settles, however it settles, unless a new clip has cleared it meanwhile.
   */
  function runLocked(kind: LockKind, cardId: number, task: (token: number) => Promise<void>, name?: string): boolean {
    if (saveInFlight.current) return false;
    const token = locks.current.take(kind, cardId, name);
    if (token === null) return false;
    mirrorLocks();
    void (async () => {
      try {
        await task(token);
      } catch {
        // The task shows its own failures; the lock is released below either way.
      } finally {
        if (locks.current.release(kind, cardId, token)) mirrorLocks();
      }
    })();
    return true;
  }

  /** Applies a created exercise only if the create lock it was started under still holds (not after a new clip). */
  function applyCreated(cardId: number, template: TemplateLite, token: number): boolean {
    if (!locks.current.holds("create", cardId, token)) return false;
    setLoad((l) => (l.phase === "ready" && !l.templates.some((t) => t.id === template.id) ? { ...l, templates: [...l.templates, template] } : l));
    dispatch({ type: "pick", id: cardId, templateId: template.id });
    return true;
  }

  function applyCues(cardId: number, cues: string[], token: number): boolean {
    if (!locks.current.holds("suggest", cardId, token)) return false;
    dispatch({ type: "addSuggested", id: cardId, cues });
    return true;
  }

  const lockFor = (cardId: number): CardLock => ({
    creating: held.keys.has(lockKey("create", cardId)),
    suggesting: held.keys.has(lockKey("suggest", cardId)),
    run: (kind, task, name) => runLocked(kind, cardId, task, name),
    applyCreated: (template, token) => applyCreated(cardId, template, token),
    applyCues: (cues, token) => applyCues(cardId, cues, token),
  });

  // The cards' own changes go through here: which exercise a card is cannot change while its request is out.
  const cardDispatch = (a: Action) => {
    if (a.type === "pick" && locks.current.cards().has(a.id)) return;
    dispatch(a);
  };

  function onCreatedNotFound(name: string) {
    setCreatedNotFound((s) => (s.has(name) ? s : new Set(s).add(name)));
  }

  // Only rows can be removed (a single card has no Remove); the row draws its own leaving picture.
  function removeCard(cardId: number): boolean {
    if (locks.current.size > 0) return false; // held while any card has a request in flight
    const index = state.cards.findIndex((c) => c.id === cardId);
    if (index < 0) return false;
    const rest = state.cards.filter((c) => c.id !== cardId);
    dispatch({ type: "removeCard", id: cardId });
    if (rest.length === 0) return true; // the reducer keeps the last card
    focusAfter.current = rest[Math.min(index, rest.length - 1)].id;
    return true;
  }

  const inRoutine = (templateId: string | null) => chosenRoutine !== null && templateId !== null && alreadyInRoutine({ exercises: chosenRoutine.exercises }, templateId);
  const exercises = workout ? (
    <WorkoutList state={state} templates={templates} source={source} dispatch={cardDispatch} onRemove={removeCard} labelledBy="workout-count" disabled={saving} connectHref={connectHref} createdNotFound={createdNotFound} onCreatedNotFound={onCreatedNotFound} alreadyInRoutine={inRoutine} lockFor={lockFor} busyCards={held.cards} example={example} />
  ) : (
    state.cards.map((card, i) => (
      <ExerciseCard key={card.id} index={i} card={card} templates={templates} source={source} dispatch={cardDispatch} onRemove={removeCard} disabled={saving} canRemove={false} connectHref={connectHref} createdNotFound={createdNotFound} onCreatedNotFound={onCreatedNotFound} alreadyInRoutine={inRoutine(card.templateId)} lock={lockFor(card.id)} example={example} supersetWith={supersetNames(state.cards, card.id, templates)} />
    ))
  );

  async function save() {
    // Held while a create or Suggest cues request is out: its answer would change what is being saved.
    if (!ok || saving || saveInFlight.current || locks.current.size > 0) return;
    saveInFlight.current = true;
    setSaving(true);
    setSaveError(null);
    setSaveNote(null);
    try {
      // A write: repeated only if the server stopped before sending anything to Hevy (see withSession).
      const res = await withSession(() => fetch("/api/save", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(toSaveRequest(state, source)) }), { write: true });
      const body = await jsonOf(res);
      // Without a title in the answer, name what was saved to: the chosen routine when adding, else the new routine's name.
      const fallback = adding ? (chosenRoutine?.title ?? "your routine") : state.title.trim();
      if (res.ok) return setLoad({ phase: "saved", title: typeof body.title === "string" && body.title ? body.title : fallback, added: adding, listLayout, routineId: savedRoutineId(body.routineId, adding ? state.routineId : null) });
      if (res.status === 401) return setSaveError("reconnect");
      if (res.status === 429) return setSaveError(tooManyMessage(body));
      if (body.code === "routine-limit" && routines.length > 0 && typeof body.message === "string" && body.message) {
        // A new routine won't fit; adding to one will. Say so, and move to the picker.
        dispatch({ type: "setDest", dest: "existing" });
        setSaveNote("You can add this to one of your routines instead. Choose one below.");
        setFocusRoutine(true);
        return setSaveError(body.message);
      }
      if (body.code === "bad-request") return setSaveError("Hevy didn't accept that. Nothing was changed.");
      setSaveError(typeof body.message === "string" && body.message ? body.message : "Couldn’t save to Hevy. Your changes are still here. Try again.");
    } catch {
      setSaveError("Couldn’t reach Hevy. Your changes are still here. Try again.");
    } finally {
      saveInFlight.current = false;
      setSaving(false);
    }
  }

  return withHeading(
    <>
      {/* Sits where the loading status was, so React keeps that node and its new text is announced (a region that
          appears with its text is often missed). Hidden: the visible count and card already say it. */}
      <p className="sr-only" role="status">{workout ? WORKOUT.count(state.cards.length) : `Found ${state.cards[0]?.name ?? "the exercise"}`}</p>
      <SourceChip source={source} example={example} />
      {workout && (
        <div className="workout-count">
          <p id="workout-count">{WORKOUT.count(state.cards.length)}</p>
          {truncated && <p className="hint">{WORKOUT.truncated}</p>}
        </div>
      )}
      {routinesLimited && <p className="notice error" role="alert">{routinesLimited}</p>}
      {routines.length > 0 && (
        <fieldset className="choices segmented">
          <legend>Where should this go?</legend>
          <div className="segmented-track">
            <label className="choice">
              <input type="radio" name="dest" checked={adding} disabled={saving} onChange={() => { clearLimitNotice(); dispatch({ type: "setDest", dest: "existing" }); }} />
              Add to a routine
            </label>
            <label className="choice">
              <input type="radio" name="dest" checked={!adding} disabled={saving} onChange={() => { clearLimitNotice(); dispatch({ type: "setDest", dest: "new" }); }} />
              New routine
            </label>
          </div>
        </fieldset>
      )}
      {adding ? (
        <div className="field">
          <label htmlFor="routine-pick">Routine</label>
          <select id="routine-pick" ref={routineSelect} value={state.routineId ?? ""} disabled={saving} onChange={(e) => { clearLimitNotice(); dispatch({ type: "setRoutine", routineId: e.target.value || null }); }}>
            <option value="">Choose a routine</option>
            {routines.map((r) => (
              <option key={r.id} value={r.id}>
                {r.title} ({r.exerciseCount} {r.exerciseCount === 1 ? "exercise" : "exercises"})
              </option>
            ))}
          </select>
          <span className="hint">New exercises go at the end. Your existing exercises, sets and notes on them stay as they are.</span>
        </div>
      ) : (
        <div className="field">
          <label htmlFor="routine-title">New routine name</label>
          <input id="routine-title" type="text" value={state.title} maxLength={100} disabled={saving} onChange={(e) => dispatch({ type: "setTitle", title: e.target.value })} />
        </div>
      )}
      {exercises}
      <div className="savebar">
        <div className="inner">
          <div aria-live="polite">{saveError === "reconnect" ? (
              <p className="notice error">
                Hevy needs you to connect again. <a href={connectHref}>Connect Hevy</a>
                {pasting && <span className="after">{MESSAGES.pasteAgain}</span>}
              </p>
            ) : (
              saveError && <p className="notice error"><span>{saveError}</span>{saveNote && <span className="after">{saveNote}</span>}</p>
            )}{hint && <p key={hint} id="save-hint" className="save-hint">{hint}</p>}</div>
          <button type="button" className="btn primary" disabled={!ok || saving || held.cards.size > 0} aria-busy={saving || undefined} aria-describedby={hint ? "save-hint" : undefined} onClick={save}>
            {saving && <LoaderCircle className="spin" size={20} aria-hidden="true" />}
            {saving ? "Saving…" : adding ? "Add to routine" : "Save to new routine"}
          </button>
        </div>
      </div>
    </>,
  );
}

// The routine Hevy answered with; when adding to a routine and the answer has none, the one that was picked.
function savedRoutineId(answered: unknown, picked: string | null): string | null {
  return typeof answered === "string" && answered ? answered : picked;
}
