import { AlertCircle } from "lucide-react";
import { MESSAGES } from "./copy";

const BY_CODE: Record<string, string> = {
  unsupported: MESSAGES.unsupported,
  instagram: MESSAGES.instagram,
  unreadable: MESSAGES.unreadable,
  blocked: MESSAGES.blocked,
  cap: MESSAGES.cap,
  busy: MESSAGES.busy,
  unavailable: MESSAGES.unavailable,
  "rate-limited": MESSAGES.rateLimited,
  "request-cap": MESSAGES.requestCap,
};

/** The one plain line shown when a link or pasted text could not be turned into exercises. */
export default function ClipProblem({ code, fromText = false }: { code: string; fromText?: boolean }) {
  const text = BY_CODE[code] ?? (fromText ? MESSAGES.unknownText : MESSAGES.unknownLink);
  return <p className="notice error with-icon" role="alert"><AlertCircle size={20} aria-hidden="true" />{text}</p>;
}
