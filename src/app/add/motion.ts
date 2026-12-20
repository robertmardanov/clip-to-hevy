import type { CSSProperties } from "react";

/** How long a removed card's ghost lingers while it fades and collapses. Matches `.leaving` in globals.css. */
export const REMOVE_MS = 200;

/** True when the device asks for less motion, or cannot say. Read when called, never at load. */
export function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return true;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Delay for item `index` in a staggered entrance; items past `cap` share the last step. */
export function staggerStyle(index: number, stepMs: number, cap = 5): CSSProperties {
  return { animationDelay: `${Math.min(index, cap) * stepMs}ms` };
}
