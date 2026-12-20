"use client";
import { useSearchParams } from "next/navigation";
import { isExampleRequest } from "@/lib/example";
import { firstTikTokLink, hasInstagramLink, isInstagramUrl, upgradeTikTokScheme, isAllowedUrl } from "@/lib/tiktok-url";
import AddFlow from "./AddFlow";

const INSTAGRAM_SHARE = "https://www.instagram.com/";

export default function AddRoute() {
  const params = useSearchParams();
  // The bundled example wins over everything else in the address (a link, paste mode): it reads no link at all.
  if (isExampleRequest(params)) return <AddFlow url={null} example />;
  const raw = params.get("url");
  const trimmed = raw?.trim() || null; // an empty or blank link is no link
  // A bare TikTok link typed without its scheme ("vm.tiktok.com/ZMabc/") is the same link with https in front.
  const direct = trimmed !== null && !/\s/.test(trimmed) && !/^[a-z][a-z0-9+.-]*:/i.test(trimmed) && isAllowedUrl(`https://${trimmed}`) ? `https://${trimmed}` : trimmed;
  // Android's share sheet sends title, text and sometimes url. A `url` that is already a TikTok or Instagram link is used
  // as before; otherwise the first TikTok link found in url, text, then title. Nothing else in them is used or shown.
  const isDirect = direct !== null && !/\s/.test(direct) && (isInstagramUrl(direct) || isAllowedUrl(upgradeTikTokScheme(direct)));
  const shared = isDirect ? null : firstTikTokLink(direct ?? "") ?? firstTikTokLink(params.get("text") ?? "") ?? firstTikTokLink(params.get("title") ?? "");
  // An Instagram link that came only in text or title (no url, no TikTok link anywhere) gets the same Instagram message
  // as an Instagram url: the flow is handed a fixed Instagram address, never the shared text.
  // A `url` that is not a link at all (just words) counts as absent here.
  const urlIsNoLink = direct === null || (!isDirect && !/:\/\/|\w\.\w/.test(direct));
  const instagramShare = shared === null && urlIsNoLink && (hasInstagramLink(params.get("text") ?? "") || hasInstagramLink(params.get("title") ?? ""));
  const url = shared ?? (instagramShare ? INSTAGRAM_SHARE : direct);
  // A share that carried words but no TikTok link (and no url) gets the same "No link came through" line as an empty url.
  const sharedWithoutLink = ["text", "title"].some((k) => (params.get(k) ?? "").trim() !== "");
  return <AddFlow url={url} paste={params.get("paste") === "1"} emptyLink={(raw !== null && direct === null && url === null) || (url === null && sharedWithoutLink)} />;
}
