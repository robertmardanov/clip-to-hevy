"use client";
import { useState } from "react";
import { AlertCircle } from "lucide-react";
import { MESSAGES } from "./copy";

/** Shown when no exercise could be identified: the person types the name and the app matches it as it would a clip's. */
export default function NamePrompt({ onName }: { onName: (name: string) => void }) {
  const [name, setName] = useState("");
  const trimmed = name.trim();
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        if (trimmed) onName(trimmed);
      }}
    >
      <p className="notice error with-icon" role="alert"><AlertCircle size={20} aria-hidden="true" />{MESSAGES.none}</p>
      <div className="field">
        <label htmlFor="exercise-name">Exercise name</label>
        <input id="exercise-name" type="text" maxLength={100} value={name} autoFocus onChange={(e) => setName(e.target.value)} />
      </div>
      <button className="btn primary" type="submit" disabled={trimmed === ""}>
        Use this name
      </button>
    </form>
  );
}
