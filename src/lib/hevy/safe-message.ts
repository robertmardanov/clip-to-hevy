const MAX_MESSAGE = 200;

/** Hevy's own text, made safe to show: one printable line, at most 200 characters. Falls back to the code. */
export function safeMessage(message: unknown, fallback: string): string {
  if (typeof message !== "string") return fallback;
  const clean = message.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, " ").replace(/\s+/g, " ").trim();
  if (!clean) return fallback;
  return clean.length > MAX_MESSAGE ? clean.slice(0, MAX_MESSAGE) + "…" : clean;
}
