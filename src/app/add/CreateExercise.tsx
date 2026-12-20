"use client";
import { useId, useState } from "react";
import { equipmentLabel, muscleLabel, typeLabel } from "@/lib/labels";
import { EquipmentCategory, ExerciseType, MuscleGroup, TemplateLite } from "@/lib/schema";
import { tooManyMessage } from "./copy";
import type { Card } from "./state";
import { withSession } from "../session-client";

type Props = {
  card: Card;
  templates: TemplateLite[];
  connectHref: string;
  disabled: boolean;
  /** Names (trimmed, lowercased) Hevy accepted on this page but we could not find in the list; never created again here. */
  createdNotFound: ReadonlySet<string>;
  /** Hands the exercise to the page, which applies it only if `token` still holds the card's create lock. */
  onCreated: (template: TemplateLite, token: number) => void;
  onCreatedNotFound: (name: string) => void;
  /** This card's create is in flight (the page's lock, so it holds however often this form is remounted). */
  busy: boolean;
  /** Starts the request under the card's lock; does nothing and answers false while one is already in flight. */
  run: (task: (token: number) => Promise<void>, name: string) => boolean;
  /** Told when a create ends in a problem, so a closed row can open and show it. */
  onProblem?: () => void;
};

type Fields = { type: string; equipment: string; muscle: string };

const CREATED_NOT_FOUND = "Created in Hevy, but we couldn't find it yet. Reload this page and pick it from the list.";

/** Creates the video's exercise as a custom exercise in Hevy. Nothing is sent until the button is tapped. */
export default function CreateExercise({ card, templates, connectHref, disabled, createdNotFound, onCreated, onCreatedNotFound, busy, run, onProblem }: Props) {
  const id = useId();
  const [name, setName] = useState(card.name.trim().slice(0, 100));
  const [fields, setFields] = useState<Fields>({ type: card.guess.exerciseType ?? "", equipment: card.guess.equipment ?? "", muscle: card.guess.muscleGroup ?? "" });
  const [changed, setChanged] = useState<Record<keyof Fields, boolean>>({ type: false, equipment: false, muscle: false });
  const [error, setError] = useState<{ kind: "limit" | "reconnect" | "other"; message: string } | null>(null);

  const trimmed = name.trim();
  const missing = [fields.type === "" && "type", fields.equipment === "" && "equipment", fields.muscle === "" && "muscle group"].filter((x): x is string => !!x);
  const duplicate = trimmed !== "" && templates.some((t) => t.title.trim().toLowerCase() === trimmed.toLowerCase());
  const alreadyCreated = !duplicate && createdNotFound.has(trimmed.toLowerCase());
  const problem = duplicate
    ? `“${trimmed}” is already in your Hevy exercises. Pick it below, or change the name.`
    : missing.length > 0
      ? `Choose the ${missing.join(" and ")} to create it.`
      : null;
  const canCreate = trimmed !== "" && trimmed.length <= 100 && problem === null && !busy && !disabled && !alreadyCreated;
  const shown = error ?? (alreadyCreated ? { kind: "other" as const, message: CREATED_NOT_FOUND } : null);

  const set = (key: keyof Fields) => (value: string) => {
    setFields((f) => ({ ...f, [key]: value }));
    setChanged((c) => ({ ...c, [key]: true }));
  };

  /** After an unclear result, ask Hevy's list whether the exercise exists now (a custom one with exactly this name). */
  async function lookup(title: string): Promise<TemplateLite | null> {
    try {
      const res = await withSession(() => fetch("/api/templates"));
      if (!res.ok) return null;
      const list = TemplateLite.array().safeParse((await res.json().catch(() => ({}))).templates);
      if (!list.success) return null;
      const custom = list.data.filter((t) => t.is_custom);
      const exact = custom.filter((t) => t.title.trim() === title);
      return (exact.length ? exact : custom.filter((t) => t.title.trim().toLowerCase() === title.toLowerCase())).at(-1) ?? null;
    } catch {
      return null;
    }
  }

  function create() {
    if (!canCreate) return;
    const title = trimmed;
    const sent = { title, exercise_type: fields.type, equipment_category: fields.equipment, muscle_group: fields.muscle };
    run(async (token) => {
      const fail = (e: NonNullable<typeof error>) => {
        setError(e);
        onProblem?.();
      };
      setError(null);
      let reachedHevy = true;
      let res: Pick<Response, "ok" | "status" | "json">;
      try {
        // A write: repeated only if the server stopped before sending anything to Hevy (see withSession).
        res = await withSession(
          () =>
            fetch("/api/custom-exercise", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify(sent),
            }),
          { write: true },
        );
      } catch {
        reachedHevy = false;
        res = { ok: false, status: 0, json: async () => ({}) };
      }
      const body = await res.json().catch(() => ({}));
      const template = res.ok ? TemplateLite.safeParse(body.template) : null;
      if (template?.success) return onCreated(template.data, token);
      if (res.status === 401) return fail({ kind: "reconnect", message: "Hevy needs you to connect again." });
      if (body.code === "custom-exercise-limit" && typeof body.message === "string" && body.message)
        return fail({ kind: "limit", message: body.message });
      const created = res.ok && body.created === true;
      // A rejected request (bad request, rate limit) did not create anything; any other failure might have.
      if (!created && res.status === 429) return fail({ kind: "other", message: tooManyMessage(body) });
      if (!created && res.status === 400) return fail({ kind: "other", message: "Couldn’t create the exercise in Hevy. Your edits are still here. Try again." });
      const found = await lookup(title);
      if (found) return onCreated(found, token);
      if (created) {
        onCreatedNotFound(title.toLowerCase()); // the message shows for this name on every card from now on
        return onProblem?.();
      }
      fail({
        kind: "other",
        message: reachedHevy
          ? "Couldn’t create the exercise in Hevy. Your edits are still here. Try again."
          : "Couldn't reach Hevy. Check your exercise list in the Hevy app before trying again, so it isn't created twice.",
      });
    }, title);
  }

  const showGuess = (key: keyof Fields) => !changed[key] && fields[key] !== "";

  const select = (key: keyof Fields, label: string, values: readonly string[], text: (v: string) => string) => (
    <div className="field">
      <label htmlFor={`${id}-${key}`}>{label}</label>
      <select id={`${id}-${key}`} aria-describedby={showGuess(key) ? `${id}-${key}-guess` : undefined} value={fields[key]} disabled={busy || disabled} onChange={(e) => set(key)(e.target.value)}>
        <option value="">Choose…</option>
        {values.map((v) => (
          <option key={v} value={v}>
            {text(v)}
          </option>
        ))}
      </select>
      {showGuess(key) && <span className="guess" id={`${id}-${key}-guess`}>our guess, check it</span>}
    </div>
  );

  return (
    <div className="create stack">
      <h3>Create it as your own exercise</h3>
      <div className="field">
        <label htmlFor={`${id}-name`}>Name</label>
        <input id={`${id}-name`} type="text" value={name} maxLength={100} disabled={busy || disabled} onChange={(e) => setName(e.target.value)} />
      </div>
      {select("type", "Type", ExerciseType.options, typeLabel)}
      {select("equipment", "Equipment", EquipmentCategory.options, equipmentLabel)}
      {select("muscle", "Muscle group", MuscleGroup.options, muscleLabel)}
      <div aria-live="polite" className="stack">
        {problem && <p className="hint" id={`${id}-why`}>{problem}</p>}
        {shown && (
          <p className="notice error">
            <span>{shown.message}</span>
            {shown.kind === "limit" && <span className="after">You can still pick an existing exercise below.</span>}
            {shown.kind === "reconnect" && <a className="after" href={connectHref}>Connect Hevy</a>}
          </p>
        )}
      </div>
      <button type="button" data-starter="create" className="btn" disabled={!canCreate} aria-describedby={problem ? `${id}-why` : undefined} onClick={create}>
        {busy ? "Creating…" : "Create custom exercise"}
      </button>
    </div>
  );
}
