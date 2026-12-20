"use client";
import { useId, useState } from "react";
import { Check } from "lucide-react";
import { equipmentLabel, muscleLabel } from "@/lib/labels";
import { rankTemplates } from "@/lib/match";
import type { TemplateLite } from "@/lib/schema";

type Props = {
  videoName: string;
  /** The search box's id, so the card can move focus to it. */
  searchId?: string;
  templates: TemplateLite[];
  selectedId: string | null;
  disabled?: boolean;
  /** Template ids to list first while the search is empty (the exercises the app is asking about), best first. */
  preferred?: string[];
  onPick: (templateId: string) => void;
};

export default function ExercisePicker({ videoName, searchId, templates, selectedId, disabled = false, preferred = [], onPick }: Props) {
  const [query, setQuery] = useState("");
  const generatedId = useId();
  const inputId = searchId ?? generatedId;
  const searching = query.trim() !== "";
  const first = searching ? [] : preferred.flatMap((id) => templates.filter((t) => t.id === id)).map((template) => ({ template }));
  const options = [
    ...first,
    ...rankTemplates(query.trim() || videoName, templates, (searching ? 8 : 5) + first.length).filter(({ template }) => !first.some((f) => f.template.id === template.id)),
  ].slice(0, searching ? 8 : Math.max(5, first.length));

  return (
    <div className="picker">
      <div className="field">
        <label htmlFor={inputId}>Search Hevy exercises</label>
        <input id={inputId} type="search" disabled={disabled} value={query} onChange={(e) => setQuery(e.target.value)} placeholder={videoName} autoCapitalize="off" autoCorrect="off" />
      </div>
      {options.length === 0 ? (
        <p className="hint">No exercise found. Try another word.</p>
      ) : (
        <ul className="options" role="list">
          {options.map(({ template: t }) => (
            <li key={t.id}>
              <button type="button" className="option" disabled={disabled} aria-pressed={t.id === selectedId} onClick={() => onPick(t.id)}>
                {t.title}
                {t.id === selectedId && <span className="pill" aria-hidden="true">Selected</span>}
                {t.id === selectedId && <Check className="tick" size={20} aria-hidden="true" />}
                <small>{[t.equipment && t.equipment !== "none" ? equipmentLabel(t.equipment) : "", t.primary_muscle_group ? muscleLabel(t.primary_muscle_group) : ""].filter(Boolean).join(", ")}</small>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
