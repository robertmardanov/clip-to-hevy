// Public, not a secret. The iCloud share link of the finished shortcut.
export const SHORTCUT_ICLOUD_URL = "https://www.icloud.com/shortcuts/1a558b641226425fbbd4560bf9854b99";

// The name the shared shortcut installs under; the page tells people to pick or type this.
export const SHORTCUT_NAME = "Share To Hevy";

export const SITE_ORIGIN = "https://clip-to-hevy.vercel.app";
export const SHORTCUT_TARGET = `${SITE_ORIGIN}/add?url=`;

const ICLOUD_SHORTCUT = /^https:\/\/www\.icloud\.com\/shortcuts\/[A-Za-z0-9-]{1,64}\/?$/;

/** Returns the value only if it is an iCloud shortcut share address, otherwise null. */
export function shortcutInstallUrl(value: string): string | null {
  return ICLOUD_SHORTCUT.test(value) ? value : null;
}

/**
 * Shows the Android section of /shortcut. Seen working on 2026-12-19 on an Android 16 emulator with Chrome: Play installed
 * the app, it appeared in the share sheet, and a shared TikTok message opened /add with its link.
 */
export const ANDROID_STEPS_VISIBLE = true;
