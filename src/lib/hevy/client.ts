import type { IronSession } from "iron-session";
import type { Session } from "@/lib/session";
import type { TemplateLite } from "@/lib/schema";
import { safeMessage } from "@/lib/hevy/safe-message";
import { refresh, storedId, TokenError } from "@/lib/hevy/oauth";
import type {
  CreateCustomExerciseRequestBody,
  HevyRoutine,
  PostRoutinesRequestBody,
  PutRoutinesRequestBody,
} from "@/lib/hevy/types";

const BASE_URL = "https://api.hevyapp.com";
export const HEVY_TIMEOUT_MS = 15_000;
/** Data routes refresh only this close to expiry: a fallback, since the page renews at /api/me first. */
export const REFRESH_WINDOW_MS = 60_000;
/**
 * The renewal gate (/api/me) refreshes this early. Every page asks the gate before its data calls, so the token those
 * calls carry has at least this long left and none of them refreshes; a cookie they re-save (the daily count) then
 * carries the same pair the gate just saved, not an older one.
 */
export const GATE_WINDOW_MS = 10 * 60_000;

export type HevyErrorCode =
  | "reconnect"
  | "rate-limited"
  | "routine-limit"
  | "custom-exercise-limit"
  | "bad-request"
  | "not-found"
  | "unknown";

/** Where a call stopped: "token" is before any request went to the Hevy API (so a write was not sent); "request" is after. */
export type HevyStage = "token" | "request";

export class HevyError extends Error {
  constructor(
    public readonly code: HevyErrorCode,
    message: string = code,
    public readonly stage: HevyStage = "request",
  ) {
    super(message);
    this.name = "HevyError";
  }
}

type HevySession = IronSession<Session>;

/**
 * Refreshes when fewer than `windowMs` remain, and saves the new pair before returning (refresh tokens are single-use).
 * A refused refresh (400/401) throws reconnect and saves nothing: the refresh token was usually spent by a sibling
 * request that has set, or is about to set, a newer pair, and a response that sets no cookie cannot overwrite it.
 */
export async function renewToken(session: HevySession, windowMs: number = REFRESH_WINDOW_MS): Promise<{ accessToken: string; refreshed: boolean }> {
  const current = session.hevy;
  if (!current) throw new HevyError("reconnect", "reconnect", "token");
  if (current.expiresAt - Date.now() > windowMs) return { accessToken: current.accessToken, refreshed: false };

  let t;
  try {
    t = await refresh(current.refreshToken);
  } catch (e) {
    if (e instanceof TokenError && (e.status === 400 || e.status === 401)) throw new HevyError("reconnect", "reconnect", "token");
    throw new HevyError("unknown", "unknown", "token");
  }
  session.hevy = {
    accessToken: t.access_token,
    refreshToken: t.refresh_token,
    expiresAt: Date.now() + t.expires_in * 1000,
    userId: t.user_id ?? storedId(current.userId),
    username: t.username ?? storedId(current.username),
  };
  await session.save();
  return { accessToken: t.access_token, refreshed: true };
}

/** Authenticated fetch against the Hevy API. Throws for "not connected", 401 and 429; callers handle other statuses. */
export async function hevy(session: HevySession, path: string, init: RequestInit = {}): Promise<Response> {
  const { accessToken } = await renewToken(session);
  const headers: Record<string, string> = {
    ...(init.headers as Record<string, string> | undefined),
    Authorization: `Bearer ${accessToken}`,
  };
  if (init.body !== undefined) headers["Content-Type"] = "application/json";
  let res: Response;
  try {
    // A hung Hevy must not hang the page: give up after 15 s (the caller's own signal, if any, wins).
    res = await fetch(`${BASE_URL}${path}`, { ...init, headers, signal: init.signal ?? AbortSignal.timeout(HEVY_TIMEOUT_MS) });
  } catch {
    throw new HevyError("unknown");
  }
  // No wipe: the token may be older than a sibling's fresh one (the cookie stays as it is; the page asks /api/me again).
  if (res.status === 401) throw new HevyError("reconnect");
  if (res.status === 429) throw new HevyError("rate-limited");
  return res;
}

/** True for a reconnect that stopped at the token step: no request reached the Hevy API, so a write was not sent. */
export const stoppedBeforeSend = (e: unknown): boolean => e instanceof HevyError && e.code === "reconnect" && e.stage === "token";

async function errorFor(res: Response, path: string): Promise<HevyError> {
  const body = (await res.json().catch(() => null)) as { error?: unknown; message?: unknown } | null;
  const message = typeof body?.message === "string" ? body.message : undefined;
  if (res.status === 403 && body?.error === "routine-limit-exceeded") return new HevyError("routine-limit", message);
  if (res.status === 403 && body?.error === "exceeds-custom-exercise-limit")
    return new HevyError("custom-exercise-limit", message);
  if (res.status === 404) return new HevyError("not-found", message);
  if (res.status === 400) {
    // Hevy's text goes to the server log only (status and path, never tokens or bodies); users see a fixed message.
    console.error(`Hevy rejected a request: ${res.status} ${path.replace(/^(\/v1\/[a-z_]+)\/[^/?]+/, "$1/:id")}: ${safeMessage(body?.error, "(no error text)")}`);
  }
  if (res.status === 400) return new HevyError("bad-request", message);
  return new HevyError("unknown", message);
}

async function call<T>(session: HevySession, path: string, init?: RequestInit): Promise<T> {
  const res = await hevy(session, path, init);
  if (!res.ok) throw await errorFor(res, path.split("?")[0]);
  try {
    return (await res.json()) as T;
  } catch {
    throw new HevyError("unknown");
  }
}

async function allPages<Row>(session: HevySession, path: string, pageSize: number, key: string): Promise<Row[]> {
  const rows: Row[] = [];
  let pageCount = 1;
  for (let page = 1; page <= pageCount; page++) {
    const data = await call<Record<string, unknown>>(session, `${path}?page=${page}&pageSize=${pageSize}`);
    rows.push(...((data[key] as Row[] | undefined) ?? []));
    pageCount = typeof data.page_count === "number" ? data.page_count : 1;
  }
  return rows;
}

export async function listTemplates(session: HevySession): Promise<TemplateLite[]> {
  const rows = await allPages<TemplateLite>(session, "/v1/exercise_templates", 100, "exercise_templates");
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    type: r.type,
    primary_muscle_group: r.primary_muscle_group,
    equipment: r.equipment,
    is_custom: r.is_custom,
  }));
}

export type RoutineSummary = { id: string; title: string; exerciseCount: number; exercises: { exercise_template_id: string }[] };

export async function listRoutines(session: HevySession): Promise<RoutineSummary[]> {
  const rows = await allPages<{ id: string; title: string; exercises?: { exercise_template_id: string }[] }>(session, "/v1/routines", 10, "routines");
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    exerciseCount: r.exercises?.length ?? 0,
    exercises: (r.exercises ?? []).map((e) => ({ exercise_template_id: e.exercise_template_id })),
  }));
}

const jsonInit = (method: string, body: unknown): RequestInit => ({ method, body: JSON.stringify(body) });

export async function getRoutine(session: HevySession, id: string): Promise<HevyRoutine> {
  return (await call<{ routine: HevyRoutine }>(session, `/v1/routines/${encodeURIComponent(id)}`)).routine;
}

/** What a 2xx routine create or update said about the routine; either field is null when the body did not say. */
export type SavedRoutine = { id: string | null; title: string | null };

/** Reads `{ routine: { id, title } }` (or a one-item list in its place); any other body gives nulls. Never throws. */
function savedFrom(text: string): SavedRoutine {
  let parsed: unknown = null;
  try {
    parsed = JSON.parse(text);
  } catch {
    // Not JSON: still a success.
  }
  const raw = parsed !== null && typeof parsed === "object" ? (parsed as { routine?: unknown }).routine : undefined;
  const r = (Array.isArray(raw) ? raw[0] : raw) as { id?: unknown; title?: unknown } | null | undefined;
  const str = (v: unknown) => (typeof v === "string" && v !== "" ? v : null);
  return { id: str(r?.id), title: str(r?.title) };
}

/**
 * A routine write: any 2xx is a success, whatever the body holds. Hevy has answered a 2xx with an undocumented body
 * before, and calling a written routine a failure invites a retry that adds the exercise (or creates the routine) twice.
 */
async function writeRoutine(session: HevySession, path: string, init: RequestInit): Promise<SavedRoutine> {
  const res = await hevy(session, path, init);
  if (!res.ok) throw await errorFor(res, path);
  return savedFrom(await res.text().catch(() => ""));
}

export async function createRoutine(session: HevySession, body: PostRoutinesRequestBody): Promise<SavedRoutine> {
  return writeRoutine(session, "/v1/routines", jsonInit("POST", body));
}

export async function updateRoutine(session: HevySession, id: string, body: PutRoutinesRequestBody): Promise<SavedRoutine> {
  return writeRoutine(session, `/v1/routines/${encodeURIComponent(id)}`, jsonInit("PUT", body));
}

/**
 * What a 2xx create body said about the new exercise's id. `verified` is true only for the documented form, a JSON
 * object's `id`; any other form (bare number or string, one plain token such as "OK") is a candidate to check against the list.
 */
export type CreatedId = { id: string | null; verified: boolean };

/** Pulls an id out of Hevy's create response, whose real form is not documented: JSON object, bare number or string, or one plain token. */
function idFromBody(text: string): CreatedId {
  const none: CreatedId = { id: null, verified: false };
  const t = text.trim();
  if (t === "") return none;
  const asId = (v: unknown): string | null =>
    typeof v === "number" && Number.isFinite(v) ? String(v) : typeof v === "string" && v.trim() !== "" ? v.trim() : null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(t);
  } catch {
    return /^[^\s{}<>[\]]{1,64}$/.test(t) ? { id: t, verified: false } : none;
  }
  if (parsed !== null && typeof parsed === "object") {
    const id = asId((parsed as { id?: unknown }).id);
    return { id, verified: id !== null };
  }
  return { id: asId(parsed), verified: false };
}

/** Reads the new exercise's id from Hevy's 2xx answer; `id` is null when the body held none. Never throws for a 2xx. */
export async function createCustomExercise(session: HevySession, body: CreateCustomExerciseRequestBody): Promise<CreatedId> {
  const res = await hevy(session, "/v1/exercise_templates", jsonInit("POST", body));
  if (!res.ok) throw await errorFor(res, "/v1/exercise_templates");
  return idFromBody(await res.text().catch(() => ""));
}
