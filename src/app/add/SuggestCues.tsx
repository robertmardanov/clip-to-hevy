"use client";
import { useState } from "react";
import { z } from "zod";
import { BUSY_MESSAGE, CAP_MESSAGE, UNAVAILABLE_MESSAGE } from "./copy";
import { withSession } from "../session-client";

type Status = "idle" | "loading" | "empty" | "failed" | "cap" | "busy" | "unavailable" | "reconnect";

const Reply = z.object({ cues: z.array(z.string()) });

const TEXT: Record<Status, string> = {
  idle: "",
  loading: "Getting suggestions…",
  empty: "No suggestions for this one.",
  failed: "Couldn’t get suggestions. Try again.",
  cap: CAP_MESSAGE,
  busy: BUSY_MESSAGE,
  unavailable: UNAVAILABLE_MESSAGE,
  reconnect: "Hevy needs you to connect again.",
};

type Props = {
  exerciseName: string;
  hasCues: boolean;
  disabled: boolean;
  /** This card's Suggest cues request is in flight (the page's lock, so it holds however often this is remounted). */
  busy: boolean;
  connectHref: string;
  /** Starts the request under the card's lock; does nothing and answers false while one is already in flight. */
  run: (task: (token: number) => Promise<void>) => boolean;
  /** Hands the cues to the page, which adds them only if `token` still holds the card's lock. */
  onCues: (cues: string[], token: number) => void;
  /** Told when a request ends in a problem, so a closed row can open and show it. */
  onProblem?: () => void;
};

/** Opt-in: nothing is sent until the button is tapped, and only the exercise name is sent. */
export default function SuggestCues({ exerciseName, hasCues, disabled, busy, connectHref, run, onCues, onProblem }: Props) {
  const [status, setStatus] = useState<Status>("idle"); // the last answer, for display only: the lock decides what can be sent

  function suggest() {
    if (busy || disabled) return;
    const title = exerciseName.trim().slice(0, 100);
    run(async (token) => {
      const settle = (s: Status) => {
        setStatus(s);
        if (s !== "idle" && s !== "empty") onProblem?.();
      };
      setStatus("idle");
      try {
        // /api/suggest-cues answers 401 before it counts anything, so a retry after the gate cannot count twice.
        const res = await withSession(() =>
          fetch("/api/suggest-cues", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ exerciseTitle: title }),
          }),
        );
        if (res.status === 401) return settle("reconnect");
        if (res.status === 429) {
          const limit = z.object({ code: z.literal("busy") }).safeParse(await res.json().catch(() => null));
          return settle(limit.success ? "busy" : "cap");
        }
        if (res.status === 503) {
          const down = z.object({ code: z.literal("unavailable") }).safeParse(await res.json().catch(() => null));
          return settle(down.success ? "unavailable" : "failed");
        }
        const body = Reply.safeParse(await res.json().catch(() => null));
        if (!res.ok || !body.success) return settle("failed");
        if (body.data.cues.length === 0) return settle("empty");
        setStatus("idle");
        onCues(body.data.cues, token);
      } catch {
        settle("failed");
      }
    });
  }

  const shown: Status = busy ? "loading" : status;
  return (
    <div className="stack">
      {!hasCues && (
        <button type="button" data-starter="suggest" className="btn small" style={{ justifySelf: "start" }} disabled={disabled || busy} aria-busy={busy || undefined} onClick={suggest}>
          Suggest cues
        </button>
      )}
      <div aria-live="polite" className="stack">
        <p className="muted">{TEXT[shown]}</p>
        {shown === "reconnect" && <a className="btn small" style={{ justifySelf: "start" }} href={connectHref}>Connect Hevy</a>}
      </div>
    </div>
  );
}
