import { NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { getSignIn } from "@/lib/session";
import { authorizeUrl, safeReturnTo } from "@/lib/hevy/oauth";

// The cookie has a size limit (about 4 KB); a longer return address would make saving it fail.
const MAX_RETURN_TO = 1500;

export async function GET(req: Request) {
  // Its own short-lived cookie: starting a sign-in never re-seals the main cookie (and the token pair it holds).
  const signIn = await getSignIn();
  signIn.oauthState = randomBytes(24).toString("hex");
  const returnTo = safeReturnTo(new URL(req.url).searchParams.get("returnTo"));
  signIn.returnTo = returnTo.length > MAX_RETURN_TO ? "/add" : returnTo;
  await signIn.save();
  return NextResponse.redirect(authorizeUrl(signIn.oauthState));
}
