/**
 * The page side of the renewal gate. Every page asks /api/me before its other /api calls; /api/me renews the Hevy
 * sign-in when it is close to running out, so the calls that follow carry a fresh token and none of them refreshes.
 */
export type Me = { connected: boolean; username?: string };

/** How long to wait before asking again after /api/me said its refresh was refused (a sibling's cookie may be landing). */
export const RECHECK_MS = 400;
/** A gate answer older than this is asked again before the next data call (a tab left open, or restored from cache). */
export const GATE_FRESH_MS = 5 * 60_000;

let inFlight: { seq: number; promise: Promise<Me> } | null = null;
let started = 0; // gate requests started so far
let lastConnected: number | null = null; // when the gate last said connected

async function askOnce(): Promise<{ connected?: unknown; username?: unknown; retry?: unknown }> {
  const res = await fetch("/api/me", { cache: "no-store" });
  if (!res.ok) throw new Error(`/api/me answered ${res.status}`);
  return res.json();
}

async function ask(): Promise<Me> {
  let me = await askOnce();
  if (me.connected !== true && me.retry === true) {
    await new Promise((r) => setTimeout(r, RECHECK_MS));
    me = await askOnce();
  }
  if (me.connected !== true) {
    lastConnected = null;
    return { connected: false };
  }
  lastConnected = Date.now();
  return { connected: true, ...(typeof me.username === "string" ? { username: me.username } : {}) };
}

/**
 * Asks the gate. Callers at the same moment share one request; once it answers, the next caller asks afresh.
 * With `after`, a request in flight is joined only if it started after that point (see withSession). Rejects if /api/me fails.
 */
export function ensureSession({ after }: { after?: number } = {}): Promise<Me> {
  if (inFlight && (after === undefined || inFlight.seq > after)) return inFlight.promise;
  const seq = ++started;
  const promise = ask().finally(() => {
    if (inFlight?.seq === seq) inFlight = null;
  });
  inFlight = { seq, promise };
  return promise;
}

/**
 * Runs a call to one of our /api routes. If the gate last answered more than GATE_FRESH_MS ago, it is asked first.
 * On a 401 it asks the gate again, with a request that starts after the 401 arrived, and if still connected runs the
 * call once more. With `write`, the call is repeated only when the server says it stopped at the token step
 * (`stage: "token"`), before anything was sent to Hevy: a write that went out is never repeated, since it may have succeeded.
 */
export async function withSession(call: () => Promise<Response>, { write = false }: { write?: boolean } = {}): Promise<Response> {
  if (lastConnected !== null && Date.now() - lastConnected > GATE_FRESH_MS) await ensureSession().catch(() => null);
  const res = await call();
  if (res.status !== 401) return res;
  const mark = started; // any gate request already started may have read the cookie before this 401
  if (write) {
    const body = (await res.clone().json().catch(() => null)) as { stage?: unknown } | null;
    if (body?.stage !== "token") return res;
  }
  const me = await ensureSession({ after: mark }).catch((): Me => ({ connected: false }));
  return me.connected ? call() : res;
}
