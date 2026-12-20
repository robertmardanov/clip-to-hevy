import { NextResponse } from "next/server";
import { HevyError } from "@/lib/hevy/client";
import { safeMessage } from "@/lib/hevy/safe-message";
import { takeRequestAllowance } from "@/lib/limits";
import type { Session } from "@/lib/session";

/**
 * Counts one signed-in request to a route that only talks to Hevy. Answers the 429 to send when the account is over
 * today's request limit, else null (go on). A request that is not signed in is not counted: the route answers it as before.
 */
export async function overRequestLimit(session: Session): Promise<NextResponse | null> {
  if (!session.hevy) return null;
  const allowance = await takeRequestAllowance({ userId: session.hevy.userId, username: session.hevy.username });
  // Its own code: this is the app's daily limit, not Hevy asking to slow down, and the page says so.
  return allowance === "over" ? NextResponse.json({ code: "request-cap" }, { status: 429 }) : null;
}

/** Maps any error thrown while talking to Hevy to the JSON response route handlers return. */
export function hevyErrorResponse(e: unknown): NextResponse {
  if (!(e instanceof HevyError)) return NextResponse.json({ code: "unknown" }, { status: 502 });
  switch (e.code) {
    case "reconnect":
      return NextResponse.json({ code: "reconnect" }, { status: 401 });
    case "rate-limited":
      return NextResponse.json({ code: "rate-limited" }, { status: 429 });
    case "routine-limit":
    case "custom-exercise-limit":
      return NextResponse.json({ code: e.code, message: safeMessage(e.message, e.code) }, { status: 409 });
    case "not-found":
      return NextResponse.json({ code: "not-found", message: "That routine is no longer in your Hevy account. Pick another one or save a new routine." }, { status: 404 });
    case "bad-request":
      return NextResponse.json({ code: "bad-request", message: safeMessage(e.message, e.code) }, { status: 400 });
    default:
      return NextResponse.json({ code: "unknown" }, { status: 502 });
  }
}
