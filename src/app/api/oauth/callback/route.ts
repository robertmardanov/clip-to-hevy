import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { getSession, getSignIn } from "@/lib/session";
import { exchangeCode, safeReturnTo } from "@/lib/hevy/oauth";

const to = (path: string) => NextResponse.redirect(new URL(path, process.env.APP_URL));

function sameState(a: string, b: string) {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  // The state and return address live in their own cookie; the main cookie is written only once Hevy gives tokens.
  const signIn = await getSignIn();
  const expected = signIn.oauthState;
  const state = params.get("state");

  // Hevy may omit state on an error redirect: there is nothing to exchange, so just clear and go home.
  if (params.get("error") && !state) {
    signIn.destroy();
    return to("/?denied=1");
  }

  // State is verified before anything else, including before any token exchange. A mismatch (a second tab, the back
  // button, the callback opening in another browser) goes home with a plain line; the cookies are left as they were.
  if (!expected || !state || !sameState(expected, state)) return to("/?error=connect");

  const returnTo = safeReturnTo(signIn.returnTo ?? null);
  signIn.destroy();

  const code = params.get("code");
  if (params.get("error") || !code) return to(params.get("error") === "access_denied" ? "/?denied=1" : "/?error=connect");

  let t;
  try {
    t = await exchangeCode(code);
  } catch {
    return to("/?error=connect");
  }
  const session = await getSession();
  session.hevy = {
    accessToken: t.access_token,
    refreshToken: t.refresh_token,
    expiresAt: Date.now() + t.expires_in * 1000,
    userId: t.user_id ?? "",
    username: t.username ?? "",
  };
  await session.save();
  return to(returnTo);
}
