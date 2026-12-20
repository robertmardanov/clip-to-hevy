/** A plain GET form: works before any JavaScript has loaded. */
export default function PasteForm({ autoFocus = false, buttonLabel = "Get the exercises", textLink = true }: { autoFocus?: boolean; buttonLabel?: string; textLink?: boolean }) {
  return (
    <form action="/add" method="get" className="stack">
      <div className="field">
        <label htmlFor="tiktok-link">TikTok link</label>
        <input id="tiktok-link" name="url" type="text" inputMode="url" required placeholder="Paste a TikTok link" autoFocus={autoFocus} autoCapitalize="none" autoCorrect="off" spellCheck={false} enterKeyHint="go" />
      </div>
      <button className="btn primary" type="submit">{buttonLabel}</button>
      {textLink && <a className="btn small" href="/add?paste=1">Paste text instead</a>}
    </form>
  );
}
