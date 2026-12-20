import { NextResponse } from "next/server";
import { getMeta, getSession } from "@/lib/session";
import { GATE_WINDOW_MS, HevyError, renewToken } from "@/lib/hevy/client";

const RESEAL_MARGIN_MS = 120_000;

const answer = (body: unknown) => NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });

/**
 * The renewal gate: pages call this before their other /api calls. It refreshes the token when less than
 * GATE_WINDOW_MS is left, and at most once a UTC day re-saves the main cookie so its year-long expiry slides forward.
 * The day is recorded in the count cookie, so a day's first visit is the only one that re-saves the main cookie.
 */
export async function GET() {
  const session = await getSession();
  const hevy = session.hevy;
  if (!hevy) return answer({ connected: false });

  try {
    const { refreshed } = await renewToken(session, GATE_WINDOW_MS);
    const meta = await getMeta();
    const today = new Date().toISOString().slice(0, 10);
    if (meta.seen !== today) {
      // A refresh above already re-saved the main cookie. Otherwise re-seal the pair just read, but only when it is
      // more than the gate window plus a two-minute margin from expiry: then no request is about to spend it, so the
      // re-seal is not stale. Closer than that, skip both writes; the next visit tries again.
      const current = session.hevy;
      const roomy = current !== undefined && current.expiresAt - Date.now() > GATE_WINDOW_MS + RESEAL_MARGIN_MS;
      if (refreshed || roomy) {
        if (!refreshed) await session.save();
        meta.seen = today;
        await meta.save();
      }
    }
  } catch (e) {
    // Refused: the token was spent, often by another tab whose newer cookie is landing now. The cookie is left as it is
    // (no Set-Cookie), and `retry` tells the page to ask once more. /api/disconnect is the only place that deletes it.
    if (e instanceof HevyError && e.code === "reconnect") return answer({ connected: false, retry: true });
    // Hevy is failing or unreachable: say connected. An outage must not sign anyone out; data calls report it themselves.
  }
  return answer({ connected: true, username: session.hevy?.username ?? hevy.username });
}
