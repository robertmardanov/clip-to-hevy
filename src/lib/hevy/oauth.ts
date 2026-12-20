import { z } from "zod";

const TOKEN_URL = "https://hevy.com/api/token";

/**
 * A user id or username as Hevy may send it: a string or a number, kept as a string. Null, absent, empty or any other
 * shape is "not given" (undefined), never the string "null" or "undefined", so it can never become a shared limit key.
 */
const optionalId = z
  .union([z.string(), z.number()])
  .nullish()
  .transform((v) => (v === null || v === undefined ? undefined : String(v).trim() || undefined))
  .catch(undefined);

/** A stored id that an older version may have saved as the string "null" or "undefined" counts as none. */
export const storedId = (v: string | undefined): string => (v === undefined || v === "null" || v === "undefined" ? "" : v);

const tokenSchema = z.object({
  access_token: z.string().min(1),
  refresh_token: z.string().min(1),
  expires_in: z.number().positive(),
  user_id: optionalId,
  username: optionalId,
});
export type TokenResponse = z.infer<typeof tokenSchema>;

/** Thrown when the token endpoint answers anything but 200; `status` lets callers tell a rejected grant from an outage. */
export class TokenError extends Error {
  constructor(public readonly status: number) {
    super(`Hevy token endpoint returned ${status}`);
    this.name = "TokenError";
  }
}

function env(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`${name} is not set`);
  return v;
}

export const redirectUri = () => `${env("APP_URL").replace(/\/$/, "")}/api/oauth/callback`;

export function authorizeUrl(state: string): string {
  const q = new URLSearchParams({ client_id: env("HEVY_CLIENT_ID"), redirect_uri: redirectUri(), state });
  return `https://hevy.com/oauth/authorize?${q}`;
}

/** Same-site path only: "/" or a path under /add. Single leading "/", no backslashes or control characters, and it must resolve to the same origin. */
export function safeReturnTo(value: string | null): string {
  if (!value || !value.startsWith("/") || value.startsWith("//") || /[\u0000-\u001f\\]/.test(value)) return "/";
  try {
    if (new URL(value, "http://x").origin !== "http://x") return "/";
  } catch {
    return "/";
  }
  return value === "/" || /^\/add(?:[?#]|$)/.test(value) ? value : "/";
}

async function tokenRequest(params: Record<string, string>): Promise<TokenResponse> {
  const body = new URLSearchParams({
    ...params,
    client_id: env("HEVY_CLIENT_ID"),
    client_secret: env("HEVY_CLIENT_SECRET"),
  });
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body,
    // A hung token endpoint fails like an outage (never a refused grant), so it never signs anyone out.
    signal: AbortSignal.timeout(10_000),
  });
  if (res.status !== 200) throw new TokenError(res.status);
  const parsed = tokenSchema.safeParse(await res.json().catch(() => null));
  if (!parsed.success) throw new Error("Hevy token endpoint returned an unexpected response");
  return parsed.data;
}

export const exchangeCode = (code: string) => tokenRequest({ grant_type: "authorization_code", code });
export const refresh = (refreshToken: string) =>
  tokenRequest({ grant_type: "refresh_token", refresh_token: refreshToken });
