import { NextResponse } from "next/server";
import { z } from "zod";
import { hasCapLeft, spendCap, extractClip, limitVideoText } from "@/lib/extract";
import { takeDailyAllowance } from "@/lib/limits";
import { getMeta, getSession } from "@/lib/session";
import { ClipError, fetchClipSource } from "@/lib/tiktok";
import { isAllowedUrl, isInstagramUrl, upgradeTikTokScheme } from "@/lib/tiktok-url";
import { TEXT_LIMIT, type ClipSource } from "@/lib/schema";

const Body = z.union([
  z.object({ url: z.string().min(1).max(2048) }).strict(),
  z.object({ text: z.string().trim().min(1).max(TEXT_LIMIT) }).strict(),
]);

const fail = (code: string, status: number) => NextResponse.json({ code }, { status });

// A slow TikTok page, its subtitles and the model call together can pass the platform's default limit.
export const maxDuration = 60;

export async function POST(req: Request) {
  const session = await getSession();
  if (!session.hevy) return fail("reconnect", 401);

  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return fail("bad-request", 400);
  let input = body.data;

  // Disallowed URLs must not use up the daily cap. Instagram is told apart so the page can ask for the caption.
  if ("url" in input) {
    if (isInstagramUrl(input.url)) return fail("instagram", 400);
    input = { url: upgradeTikTokScheme(input.url) };
    if (!isAllowedUrl(input.url)) return fail("unsupported", 400);
  }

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
    let shown: Omit<ClipSource, "speech"> | null = null;
    let result;
    if ("url" in input) {
      const source = await fetchClipSource(input.url);
      result = await extractClip(limitVideoText(source));
      // The speech goes to the model only; the browser has no use for it, so it is left out of the answer.
      shown = { url: source.url, handle: source.handle, caption: source.caption, overlays: source.overlays };
    } else {
      result = await extractClip({ text: input.text });
    }
    return NextResponse.json({ source: shown, result });
  } catch (e) {
    if (e instanceof ClipError) return fail(e.code, e.code === "blocked" ? 502 : 400);
    return fail("unknown", 502);
  }
}
