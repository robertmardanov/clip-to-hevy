// Pure link helpers shared by the server and the client bundle. No server code is imported here, so a client
// component can use these without pulling in the page fetch (tiktok.ts) or the subtitle fetch (subtitles.ts).

export function isAllowedUrl(url: string): boolean {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  if (u.protocol !== "https:" || u.port !== "") return false;
  if (u.username || u.password) return false; // "https://evil.com@vm.tiktok.com" and "user:pw@" forms are never a plain TikTok link
  const host = u.hostname.toLowerCase();
  return host === "tiktok.com" || host.endsWith(".tiktok.com");
}

const INSTAGRAM_HOSTS = new Set(["instagram.com", "www.instagram.com", "m.instagram.com", "instagr.am"]);

/** True for an http(s) link whose parsed host is exactly one of Instagram's. */
export function isInstagramUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return (u.protocol === "https:" || u.protocol === "http:") && INSTAGRAM_HOSTS.has(u.hostname.toLowerCase());
  } catch {
    return false;
  }
}

/** Upgrades only the scheme of a plain-http link to a TikTok host; anything else comes back unchanged. */
export function upgradeTikTokScheme(url: string): string {
  try {
    const u = new URL(url);
    if (u.protocol !== "http:") return url;
    u.protocol = "https:";
    return isAllowedUrl(u.toString()) ? u.toString() : url;
  } catch {
    return url;
  }
}

const SHARED_TEXT_SCAN = 5000; // only the start of shared text is looked at
const SHARED_LINK_MAX = 2048; // the same cap /api/clip applies to a link
const TRAILING_JUNK = new Set([".", ",", ";", ":", "!", "?", ">", '"', "'", "’", "”", "…"]);
// TikTok links are ASCII: a link stops at whitespace, "<", ">" or the first non-ASCII character ("。", an emoji).
const LINK = /https?:\/\/[\x21-\x3B\x3D\x3F-\x7E]+/gi;
const CLOSERS: Record<string, string> = { ")": "(", "]": "[", "}": "{" };

/** Removes sentence punctuation and unmatched closing brackets from the end of a link. One pass, linear. */
function trimLinkEnd(link: string): string {
  let end = link.length;
  const open: Record<string, number> = { "(": 0, "[": 0, "{": 0 };
  const close: Record<string, number> = { ")": 0, "]": 0, "}": 0 };
  for (let i = 0; i < end; i++) {
    if (link[i] in open) open[link[i]]++;
    else if (link[i] in close) close[link[i]]++;
  }
  while (end > 0) {
    const c = link[end - 1];
    if (TRAILING_JUNK.has(c)) {
      end--;
    } else if (c in CLOSERS && close[c] > open[CLOSERS[c]]) {
      close[c]--; // an unmatched closing bracket: the sentence's, not the link's
      end--;
    } else break;
  }
  return link.slice(0, end);
}

/**
 * The first allowed TikTok https link in free text (what Android's share sheet sends: a sentence with the link in it),
 * or null. Uses the same host rule as the server (isAllowedUrl); a plain-http TikTok link is upgraded like /api/clip
 * does. A link cut off by the end of the scanned window is not returned. Nothing else in the text is returned.
 * Pure, so the client bundle can use it.
 */
export function firstTikTokLink(text: string): string | null {
  if (typeof text !== "string") return null;
  const window = text.slice(0, SHARED_TEXT_SCAN);
  const cut = text.length > SHARED_TEXT_SCAN;
  for (const m of window.matchAll(LINK)) {
    if (cut && m.index + m[0].length >= window.length) continue; // may have been cut off mid-link
    const link = upgradeTikTokScheme(trimLinkEnd(m[0]));
    if (link.length <= SHARED_LINK_MAX && isAllowedUrl(link)) return link;
  }
  return null;
}

/**
 * True when free text (the start of it, as firstTikTokLink scans) carries an Instagram link. Only a yes or no: nothing
 * in the text is returned, so a share with only an Instagram link shows the Instagram message and reads nothing.
 */
export function hasInstagramLink(text: string): boolean {
  if (typeof text !== "string") return false;
  for (const m of text.slice(0, SHARED_TEXT_SCAN).matchAll(LINK)) {
    if (isInstagramUrl(trimLinkEnd(m[0]))) return true;
  }
  return false;
}
