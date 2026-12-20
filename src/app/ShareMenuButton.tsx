"use client";

import { useSyncExternalStore } from "react";
import { SHORTCUT_ICLOUD_URL, shortcutInstallUrl } from "@/lib/shortcut";

const noSubscribe = () => () => {};
const serverHref = () => "/shortcut";

function deviceHref(): string {
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/.test(ua)) return shortcutInstallUrl(SHORTCUT_ICLOUD_URL) ?? "/shortcut";
  if (/Android/.test(ua)) return "/shortcut#android";
  return "/shortcut";
}

/** Server-renders a link to /shortcut; once mounted on a phone it points straight at that phone's install step. */
export default function ShareMenuButton() {
  const href = useSyncExternalStore(noSubscribe, deviceHref, serverHref);
  return (
    <a className="btn primary" href={href}>
      Add to share menu
    </a>
  );
}
