import { getIronSession, type IronSession, type SessionOptions } from "iron-session";
import { cookies } from "next/headers";

/**
 * The main cookie holds only the Hevy connection. Its writers are the token refresher, the OAuth callback,
 * /api/disconnect and the gate's once-a-day slide; nothing else saves it, so no other response can re-seal an older
 * token pair over a renewed one.
 */
export type Session = {
  hevy?: { accessToken: string; refreshToken: string; expiresAt: number; userId: string; username: string };
};

/** The count cookie: today's clip count, and the UTC date the gate last slid the main cookie's expiry. */
export type Meta = {
  cap?: { day: string; count: number };
  seen?: string;
};

/** The sign-in cookie: lives only between /api/oauth/start and the callback. */
export type SignIn = {
  oauthState?: string;
  returnTo?: string;
};

/** A year, sliding: /api/me re-saves the main cookie at most once a day, so it lapses only after a year without a visit. */
const SESSION_SECONDS = 60 * 60 * 24 * 365;
/** The count is per UTC day; two days covers any time zone. */
const META_SECONDS = 60 * 60 * 24 * 2;
/** Long enough to sign in at Hevy. */
const SIGN_IN_SECONDS = 60 * 15;

/** Fields older cookies carried in the main cookie. They are dropped on read, so they are never written back. */
const LEGACY_FIELDS = ["cap", "seen", "oauthState", "returnTo"] as const;

function options(cookieName: string, seconds: number): SessionOptions {
  const password = process.env.SESSION_SECRET;
  if (!password || password.length < 32) throw new Error("SESSION_SECRET must be set to at least 32 characters");
  return {
    password,
    cookieName,
    ttl: seconds,
    cookieOptions: { httpOnly: true, secure: true, sameSite: "lax", maxAge: seconds, path: "/" },
  };
}

export const sessionOptions = () => options("clip_to_hevy", SESSION_SECONDS);
export const metaOptions = () => options("clip_to_hevy_cap", META_SECONDS);
export const signInOptions = () => options("clip_to_hevy_signin", SIGN_IN_SECONDS);

export async function getSession(): Promise<IronSession<Session>> {
  const session = await getIronSession<Session>(await cookies(), sessionOptions());
  for (const k of LEGACY_FIELDS) delete (session as Record<string, unknown>)[k];
  return session;
}

export async function getMeta(): Promise<IronSession<Meta>> {
  return getIronSession<Meta>(await cookies(), metaOptions());
}

export async function getSignIn(): Promise<IronSession<SignIn>> {
  return getIronSession<SignIn>(await cookies(), signInOptions());
}
