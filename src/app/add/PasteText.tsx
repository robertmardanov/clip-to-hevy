"use client";
import { TEXT_LIMIT } from "@/lib/schema";

type Props = { value: string; onChange: (v: string) => void; onSubmit: () => void; autoFocus?: boolean };

/** Pasted text is only ever shown inside the textarea (as text) and sent to /api/clip as { text } when the button is tapped. */
export default function PasteText({ value, onChange, onSubmit, autoFocus = false }: Props) {
  const length = value.trim().length;
  const over = length > TEXT_LIMIT;
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
    >
      <div className="field">
        <label htmlFor="paste-text">Paste the workout text</label>
        <textarea id="paste-text" rows={6} value={value} autoFocus={autoFocus} aria-describedby="paste-text-note" onChange={(e) => onChange(e.target.value)} />
        <span id="paste-text-note" className="hint" aria-live="polite">
          {over ? `That’s ${length.toLocaleString("en-US")} characters. The limit is ${TEXT_LIMIT.toLocaleString("en-US")} characters. Shorten it to continue.` : ""}
        </span>
      </div>
      <button className="btn primary" type="submit" disabled={length === 0 || over}>
        Get the exercises
      </button>
    </form>
  );
}
