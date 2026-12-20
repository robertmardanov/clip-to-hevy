// TikTok's own auto-generated subtitles: a small text file named in the page data. The page is attacker-influenced, so
// the address is checked here against an allow-list, fetched without following redirects, and dropped on any doubt.
// Nothing here logs or throws; every failure is "no subtitles".

/** The most characters of speech kept for the model. */
export const SPEECH_LIMIT = 6000;
const MAX_SUBTITLE_BYTES = 200_000;
const SUBTITLE_TIMEOUT_MS = 5000;
const MAX_URL_LENGTH = 2048;
const MAX_INFOS = 50;
const SUBTITLE_DOMAINS = ["tiktokcdn.com", "tiktokcdn-us.com", "tiktokcdn-eu.com"];

/** The address as the URL parser normalises it, when it is an allowed subtitle address; otherwise null. */
function allowedSubtitleHref(url: string): string | null {
  if (typeof url !== "string" || url.length > MAX_URL_LENGTH) return null;
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  if (u.protocol !== "https:" || u.username !== "" || u.password !== "" || u.port !== "") return null;
  const host = u.hostname; // lower-cased and punycoded by the parser; a trailing dot or an IP literal never matches below
  const ok = SUBTITLE_DOMAINS.some((d) => host === d || host.endsWith(`.${d}`));
  return ok ? u.href : null;
}

/** https only, no credentials, default port, host equal to or a subdomain of one of TikTok's subtitle CDN domains. */
export function isSubtitleHost(url: string): boolean {
  return allowedSubtitleHref(url) !== null;
}

const lang = (v: unknown) => (typeof v === "string" ? v.toLowerCase() : "");

function sizeOf(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) && v >= 0 ? v : null;
  if (typeof v === "string" && /^\d{1,9}$/.test(v)) return Number(v);
  return null;
}

/** The subtitle to fetch: a webvtt entry of at most 200 KB on an allowed host; original language first, then eng-US, then any en*, then the first. */
export function pickSubtitle(infos: unknown, originalLanguage: string | null): { url: string } | null {
  if (!Array.isArray(infos)) return null;
  const all: { url: string; code: string; asr: boolean }[] = [];
  for (const info of infos.slice(0, MAX_INFOS)) {
    if (!info || typeof info !== "object") continue;
    const i = info as Record<string, unknown>;
    if (i.Format !== "webvtt" || typeof i.Url !== "string") continue;
    const size = sizeOf(i.Size);
    if (size === null || size > MAX_SUBTITLE_BYTES) continue;
    if (!isSubtitleHost(i.Url)) continue;
    all.push({ url: i.Url, code: lang(i.LanguageCodeName), asr: i.Source === "ASR" });
  }
  if (all.length === 0) return null;
  // Auto-generated (ASR) tracks first; any other track only when the video has no ASR track at all.
  const asr = all.filter((t) => t.asr);
  const usable = asr.length > 0 ? asr : all;
  const original = lang(originalLanguage);
  const chosen =
    (original && usable.find((u) => u.code === original)) ||
    usable.find((u) => u.code === "eng-us") ||
    usable.find((u) => u.code.startsWith("en")) ||
    usable[0];
  return { url: chosen.url };
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", nbsp: " ", quot: '"', apos: "'", "#39": "'" };

/** Removes <...> tags in one pass; a "<" with no closing ">" is kept as text. */
function stripTags(line: string): string {
  let out = "";
  let at = 0;
  for (;;) {
    const open = line.indexOf("<", at);
    if (open < 0) return out + line.slice(at);
    const close = line.indexOf(">", open + 1);
    if (close < 0) return out + line.slice(at);
    out += line.slice(at, open);
    at = close + 1;
  }
}

const cleanLine = (line: string) =>
  stripTags(line)
    .replace(/&(amp|lt|gt|nbsp|quot|apos|#39);/g, (_m, name: string) => ENTITIES[name])
    .replace(/\s+/g, " ")
    .trim();

/** The spoken words of a WebVTT file: no header, notes, cue ids, timestamps or tags; repeated rolling-caption lines once; at most 6,000 characters. Anything that is not WebVTT gives "". */
export function vttToText(vtt: string): string {
  const text = vtt.charCodeAt(0) === 0xfeff ? vtt.slice(1) : vtt;
  const lines = text.split(/\r\n|\r|\n/);
  const head = lines[0] ?? "";
  if (!(head === "WEBVTT" || head.startsWith("WEBVTT ") || head.startsWith("WEBVTT\t"))) return "";

  const out: string[] = [];
  let length = 0;
  let last = "";
  let i = 1;
  while (i < lines.length && lines[i].trim() !== "") i++; // the rest of the header block
  while (i < lines.length && length < SPEECH_LIMIT) {
    if (lines[i].trim() === "") {
      i++;
      continue;
    }
    // One block: lines up to the next blank line.
    const start = i;
    while (i < lines.length && lines[i].trim() !== "") i++;
    const first = lines[start].trim();
    if (/^(NOTE|STYLE|REGION)(\s|$)/.test(first)) continue;
    let at = start;
    while (at < i && !lines[at].includes("-->")) at++;
    if (at >= i) continue; // no timestamp line: not a cue
    for (let k = at + 1; k < i; k++) {
      const line = cleanLine(lines[k]);
      if (line === "" || line === last) continue;
      out.push(line);
      length += line.length + 1;
      last = line;
    }
  }
  let joined = out.join(" ");
  if (joined.length > SPEECH_LIMIT) {
    joined = joined.slice(0, SPEECH_LIMIT);
    const end = joined.charCodeAt(joined.length - 1);
    if (end >= 0xd800 && end <= 0xdbff) joined = joined.slice(0, -1); // do not end on half a surrogate pair
    joined = joined.trimEnd();
  }
  return joined;
}

/** Reads at most MAX_SUBTITLE_BYTES; null when the answer is longer (by header or by what arrives) or the read fails. */
async function readCapped(res: Response): Promise<string | null> {
  const declared = Number(res.headers.get("content-length"));
  if (declared > MAX_SUBTITLE_BYTES) {
    await res.body?.cancel().catch(() => {});
    return null;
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
      if (total > MAX_SUBTITLE_BYTES) {
        await reader.cancel().catch(() => {});
        return null;
      }
      text += decoder.decode(value, { stream: true });
    }
  } catch {
    return null;
  }
  return text + decoder.decode();
}

/** The spoken text of the subtitle file at `url`, or null on any failure. Never throws. */
export async function fetchSubtitleText(url: string): Promise<string | null> {
  try {
    const href = allowedSubtitleHref(url);
    if (href === null) return null;
    const res = await fetch(href, {
      redirect: "error",
      signal: AbortSignal.timeout(SUBTITLE_TIMEOUT_MS),
      headers: { Accept: "text/vtt,text/plain;q=0.9" },
    });
    if (res.status !== 200) {
      await res.body?.cancel().catch(() => {});
      return null;
    }
    const body = await readCapped(res);
    if (body === null) return null;
    const speech = vttToText(body);
    return speech === "" ? null : speech;
  } catch {
    return null;
  }
}
