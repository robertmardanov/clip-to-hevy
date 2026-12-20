import { NextResponse } from "next/server";
import { getSession, getSignIn } from "@/lib/session";

/** Removes the Hevy connection and any sign-in in progress. The daily count stays, so disconnecting does not reset it. */
export async function POST() {
  const session = await getSession();
  delete session.hevy;
  await session.save();
  (await getSignIn()).destroy();
  return NextResponse.json({ ok: true });
}
