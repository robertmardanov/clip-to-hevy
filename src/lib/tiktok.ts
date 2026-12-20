import type { ClipSource } from "./schema";
import { fetchSubtitleText, pickSubtitle } from "./subtitles";
import { isAllowedUrl, upgradeTikTokScheme } from "./tiktok-url";

export type ClipErrorCode = "unsupported" | "unreadable" | "blocked";

export class ClipError extends Error {
  readonly code: ClipErrorCode;
  constructor(code: ClipErrorCode) {
    super(code);
    this.name = "ClipError";
    this.code = code;
  }
}

const DATA_ID = 'id="__UNIVERSAL_DATA_FOR_REHYDRATION__"';

/**
 * The text of the first <script> tag whose attributes carry the page-data id, or null. One pass with indexOf, so a
 * hostile page (for example "<script" repeated with no ">") takes linear time; a regular expression with two open
 * attribute runs took quadratic time on such a page.
 */
function findDataScript(html: string): string | null {
  let at = 0;
  for (;;) {
    const open = html.indexOf("<script", at);
    if (open < 0) return null;
    const tagEnd = html.indexOf(">", open + 7);
    if (tagEnd < 0) return null; // no tag can close after this point
    if (html.slice(open + 7, tagEnd).includes(DATA_ID)) {
      const close = html.indexOf("</script>", tagEnd + 1);
      return close < 0 ? null : html.slice(tagEnd + 1, close);
    }
    at = tagEnd + 1;
  }
}

type ItemStruct = {
  id?: unknown;
  desc?: unknown;
  author?: { uniqueId?: unknown };
  stickersOnItem?: unknown;
  imagePost?: unknown;
  video?: { subtitleInfos?: unknown; claInfo?: { originalLanguageInfo?: { language?: unknown } } };
};

const collapse = (s: string) => s.replace(/\s+/g, " ").trim();

// finalUrl is part of the planned interface; the canonical URL is rebuilt from handle + id.
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function parseTikTokPage(html: string, _finalUrl: string): ClipSource {
  const script = findDataScript(html);
  if (script === null) throw new ClipError("unreadable");
  return parseDataScript(script).source;
}

/** The page's clip text plus the address of the subtitle file it names (an allowed host, not yet fetched), or null. */
function parseDataScript(script: string): { source: ClipSource; subtitleUrl: string | null } {
  let item: ItemStruct | undefined;
  try {
    const data = JSON.parse(script);
    item = data?.__DEFAULT_SCOPE__?.["webapp.video-detail"]?.itemInfo?.itemStruct;
  } catch {
    throw new ClipError("unreadable");
  }

  const handle = item?.author?.uniqueId;
  if (!item || item.imagePost || typeof handle !== "string" || typeof item.id !== "string") {
    throw new ClipError("unreadable");
  }

  const overlays: string[] = [];
  if (Array.isArray(item.stickersOnItem)) {
    for (const sticker of item.stickersOnItem) {
      const texts = (sticker as { stickerText?: unknown })?.stickerText;
      if (!Array.isArray(texts)) continue;
      for (const t of texts) {
        if (typeof t !== "string") continue;
        const text = collapse(t);
        if (text) overlays.push(text);
      }
    }
  }

  const original = item.video?.claInfo?.originalLanguageInfo?.language;
  const subtitle = pickSubtitle(item.video?.subtitleInfos, typeof original === "string" ? original : null);

  return {
    source: {
      url: `https://www.tiktok.com/@${handle}/video/${item.id}`,
      handle,
      caption: typeof item.desc === "string" ? collapse(item.desc) : "",
      overlays,
      speech: null,
    },
    subtitleUrl: subtitle?.url ?? null,
  };
}

const USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const TIMEOUT_MS = 8000;
const MAX_REDIRECTS = 5;
const MAX_BODY_BYTES = 2 * 1024 * 1024;

/** Reads the body as text, giving up (unreadable) once it passes the size limit. */
async function readLimitedText(res: Response): Promise<string> {
  const declared = Number(res.headers.get("content-length"));
  if (declared > MAX_BODY_BYTES) {
    await res.body?.cancel().catch(() => {});
    throw new ClipError("unreadable");
  }
  if (!res.body) return "";
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let total = 0;
  let text = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_BODY_BYTES) {
        await reader.cancel().catch(() => {});
        throw new ClipError("unreadable");
      }
      text += decoder.decode(value, { stream: true });
    }
  } catch (e) {
    if (e instanceof ClipError) throw e;
    throw new ClipError("blocked"); // timeout or dropped connection mid-body
  }
  return text + decoder.decode();
}

export async function fetchClipSource(url: string): Promise<ClipSource> {
  if (!isAllowedUrl(url)) throw new ClipError("unsupported");

  const signal = AbortSignal.timeout(TIMEOUT_MS);
  let current = url;
  let res: Response | undefined;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    try {
      res = await fetch(current, {
        redirect: "manual",
        signal,
        headers: { "User-Agent": USER_AGENT, "Accept-Language": "en-US,en;q=0.9" },
      });
    } catch {
      throw new ClipError("blocked");
    }
    const location = res.status >= 300 && res.status < 400 ? res.headers.get("location") : null;
    if (!location) break;
    current = upgradeTikTokScheme(new URL(location, current).toString());
    if (!isAllowedUrl(current)) throw new ClipError("unsupported");
    res = undefined;
  }
  if (!res) throw new ClipError("blocked"); // too many redirects

  // Check the final URL again (covers responses that followed redirects themselves).
  if (res.url && !isAllowedUrl(res.url)) throw new ClipError("unsupported");
  if (res.status === 403 || res.status === 429) throw new ClipError("blocked");
  if (!res.ok) throw new ClipError("unreadable");

  const html = await readLimitedText(res);
  // One search over the body: with no page data, a captcha page is a block rather than an unreadable video.
  const script = findDataScript(html);
  if (script === null) throw new ClipError(/captcha/i.test(html) ? "blocked" : "unreadable");
  const { source, subtitleUrl } = parseDataScript(script);
  // Subtitles are a bonus: any failure leaves speech null, and the fetch has its own 5 s limit on top of the page's.
  if (subtitleUrl) source.speech = await fetchSubtitleText(subtitleUrl);
  return source;
}
