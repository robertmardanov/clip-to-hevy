import { createHmac } from "node:crypto";
import { DAILY_CAP } from "@/lib/extract";

/**
 * not-configured: no store at all (or no SESSION_SECRET to build a key); the routes carry on with the cookie limit alone.
 * store-error: a store is configured (even half: a URL without its token or the reverse) but cannot count this call,
 * because it did not answer correctly or the session carries no id to count it under; the paid routes refuse the call
 * (fail closed).
 */
export type Allowance = "ok" | "user-cap" | "global-cap" | "not-configured" | "store-error";

/** For the Hevy-only routes: "over" is the only refusal; every other answer lets the request through (fail open). */
export type RequestAllowance = "ok" | "over" | "not-configured" | "store-error";

const DEFAULT_GLOBAL_CAP = 2000;
const DEFAULT_REQUEST_CAP = 300;
const EXPIRY_SECONDS = 172800; // two days
const TIMEOUT_MS = 1500;
const LOG_EVERY_MS = 60 * 60 * 1000;
const MAX_REMEMBERED = 10_000;

class Failure extends Error {
  constructor(readonly kind: Allowance, reason: string) {
    super(reason);
  }
}

// Accounts already refused today, so a refused account costs no store request. Cleared when the UTC day changes.
let refusedDay = "";
let refused = new Set<string>();

export function __resetLimitsForTests() {
  refusedDay = "";
  refused = new Set();
  lastLogged.clear();
}

const lastLogged = new Map<string, number>();
// The reason category only: never the URL, token, key, id or hash. Missing configuration is the normal local case and is not logged.
function logUnavailable(reason: string) {
  const now = Date.now();
  const last = lastLogged.get(reason);
  if (last !== undefined && now - last < LOG_EVERY_MS) return;
  lastLogged.set(reason, now);
  console.warn(`[limits] store unavailable: ${reason}`);
}

const positiveInt = (raw: string | undefined, fallback: number): number => {
  const v = raw?.trim();
  return v && /^\d+$/.test(v) && Number(v) > 0 ? Number(v) : fallback;
};
const globalLimit = () => positiveInt(process.env.DAILY_GLOBAL_CAP, DEFAULT_GLOBAL_CAP);
const requestLimit = () => positiveInt(process.env.DAILY_REQUEST_CAP, DEFAULT_REQUEST_CAP);

// A pair is used as a whole; the read-only token is never read. A pair with only one half set is a mistake in the
// configuration, not "no store": it is reported as a store problem rather than silently turning the limit off.
function storeConfig(): { url: string; token: string } | null {
  const e = process.env;
  const pairs = [
    [e.KV_REST_API_URL, e.KV_REST_API_TOKEN],
    [e.UPSTASH_REDIS_REST_URL, e.UPSTASH_REDIS_REST_TOKEN],
  ] as const;
  if (pairs.some(([url, token]) => !url !== !token)) throw new Failure("store-error", "half-configured");
  const pair = pairs.find(([url, token]) => url && token);
  if (!pair) return null;
  const [url, token] = pair as readonly [string, string];
  if (!url.startsWith("https://")) throw new Failure("store-error", "bad-url");
  return { url: url.replace(/\/+$/, ""), token };
}

/** The hashed account id the counts are kept under, or null when the session carries no usable id. */
function accountHash(who: { userId?: string; username?: string }, secret: string): string | null {
  // A user id stored as "null" or "undefined" by an older version is no id (it would put every such account on one key).
  const id = who.userId && who.userId !== "null" && who.userId !== "undefined" ? who.userId : "";
  const name = who.username?.trim().toLowerCase();
  const input = id ? `cap:id:${id}` : name ? `cap:name:${name}` : null;
  return input === null ? null : createHmac("sha256", secret).update(input).digest("hex").slice(0, 32);
}

/** One pipeline: INCR then EXPIRE on a key. Returns the count after the increment. */
async function incr(cfg: { url: string; token: string }, key: string): Promise<number> {
  let res: Response;
  try {
    res = await fetch(`${cfg.url}/pipeline`, {
      method: "POST",
      headers: { Authorization: `Bearer ${cfg.token}`, "Content-Type": "application/json" },
      body: JSON.stringify([["INCR", key], ["EXPIRE", key, EXPIRY_SECONDS]]),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
  } catch (e) {
    throw new Failure("store-error", e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError") ? "timeout" : "network");
  }
  if (!res.ok) throw new Failure("store-error", `http-${res.status}`);
  const data: unknown = await res.json().catch(() => null);
  if (!Array.isArray(data) || data.length < 2 || data.some((x) => x && typeof x === "object" && "error" in x)) throw new Failure("store-error", "bad-answer");
  const n = (data[0] as { result?: unknown } | null)?.result;
  // INCR always answers a whole count of at least 1; anything else means the answer cannot be trusted.
  if (typeof n !== "number" || !Number.isSafeInteger(n) || n < 1) throw new Failure("store-error", "bad-answer");
  return n;
}

/**
 * Counts one paid call on the server, so clearing cookies does not reset it: the account first, the whole app only when
 * the account is within its limit. Never throws.
 */
export async function takeDailyAllowance(who: { userId?: string; username?: string }, now = new Date()): Promise<Allowance> {
  try {
    const cfg = storeConfig();
    const secret = process.env.SESSION_SECRET;
    if (!cfg || !secret) return "not-configured";
    // A store is configured, so a call that cannot be counted is refused, not let through on the cookie alone.
    const h = accountHash(who, secret);
    if (h === null) throw new Failure("store-error", "no-user-id");
    const day = now.toISOString().slice(0, 10);

    if (refusedDay !== day || refused.size > MAX_REMEMBERED) {
      refusedDay = day;
      refused = new Set();
    }
    if (refused.has(h)) return "user-cap";
    // Taken before the await: if the UTC day turns while the store answers, the refusal goes into this day's memory.
    const todays = refused;

    if ((await incr(cfg, `cap:u:${h}:${day}`)) > DAILY_CAP) {
      todays.add(h);
      return "user-cap";
    }
    return (await incr(cfg, `cap:g:${day}`)) > globalLimit() ? "global-cap" : "ok";
  } catch (e) {
    if (e instanceof Failure) {
      logUnavailable(e.message);
      return e.kind;
    }
    logUnavailable("bad-answer");
    return "store-error";
  }
}

/**
 * Counts one request to a route that only talks to Hevy (templates, routines, save, custom exercise), per account and
 * UTC day, under `req:u:<hash>:<day>`. Over the limit the route refuses without calling Hevy. A store that is missing,
 * half set up or failing never blocks these requests (fail open): saving must keep working through a store outage.
 * Never throws.
 */
export async function takeRequestAllowance(who: { userId?: string; username?: string }, now = new Date()): Promise<RequestAllowance> {
  try {
    const cfg = storeConfig();
    const secret = process.env.SESSION_SECRET;
    if (!cfg || !secret) return "not-configured";
    const h = accountHash(who, secret);
    if (h === null) throw new Failure("store-error", "no-user-id");
    const day = now.toISOString().slice(0, 10);
    return (await incr(cfg, `req:u:${h}:${day}`)) > requestLimit() ? "over" : "ok";
  } catch (e) {
    logUnavailable(e instanceof Failure ? e.message : "bad-answer");
    return "store-error";
  }
}
