import { NextResponse } from "next/server";
import { z } from "zod";
import { hasCapLeft, spendCap, suggestCues } from "@/lib/extract";
import { takeDailyAllowance } from "@/lib/limits";
import { getMeta, getSession } from "@/lib/session";

const Body = z.object({ exerciseTitle: z.string().trim().min(1).max(100) }).strict();

const fail = (code: string, status: number) => NextResponse.json({ code }, { status });

export async function POST(req: Request) {
  const session = await getSession();
  if (!session.hevy) return fail("reconnect", 401);

  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return fail("bad-request", 400);

  // The count lives in its own cookie: this route never saves the main one, so it cannot re-seal an older token pair.
  // Checked here, spent only once the server count below lets the call go ahead: a refused call uses no cookie count.
  const meta = await getMeta();
  if (!hasCapLeft(meta)) return fail("cap", 429);

  // The server-side count: a cleared or replayed cookie cannot reset it. With no store configured the cookie limit alone applies; a configured store that fails refuses the call (fail closed).
  const allowance = await takeDailyAllowance({ userId: session.hevy.userId, username: session.hevy.username });
  if (allowance === "user-cap") return fail("cap", 429);
  if (allowance === "global-cap") return fail("busy", 429);
  // The store is down or cannot count this account: a temporary refusal, told as one.
  if (allowance === "store-error") return fail("unavailable", 503);
  spendCap(meta);
  await meta.save();

  try {
    return NextResponse.json({ cues: await suggestCues(body.data.exerciseTitle) });
  } catch {
    return fail("unknown", 502);
  }
}
