// WCAG 2.x contrast helpers, used by tests/contrast.test.ts to check the colour tokens in globals.css.

function rgb(hex: string): [number, number, number] {
  const m = /^#([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) throw new Error(`Not a #RRGGBB colour: ${hex}`);
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function luminance(hex: string): number {
  const [r, g, b] = rgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** The colour you see when `fg` at `alpha` (0..1) is painted over `bg`. */
export function blendOver(fg: string, alpha: number, bg: string): string {
  const f = rgb(fg);
  const b = rgb(bg);
  const out = f.map((v, i) => Math.round(v * alpha + b[i] * (1 - alpha)));
  return "#" + out.map((v) => v.toString(16).padStart(2, "0")).join("").toUpperCase();
}

/** Reads the opacity from `color-mix(in srgb, var(--action) 10%, transparent)`, as 0..1. */
export function washAlpha(value: string): number {
  const m = /(\d+(?:\.\d+)?)%/.exec(value);
  if (!m) throw new Error(`No percentage in ${value}`);
  return Number(m[1]) / 100;
}

function declarations(block: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of block.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/gi)) out[m[1]] = m[2].trim();
  return out;
}

/** Custom properties from the top-level `:root` block and from the dark `:root` block inside the media query. */
export function parseTokens(css: string): { light: Record<string, string>; dark: Record<string, string> } {
  const stripped = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const media = /@media\s*\(prefers-color-scheme:\s*dark\)\s*\{\s*:root\s*\{([^}]*)\}\s*\}/.exec(stripped);
  const light = /(^|\})\s*:root\s*\{([^}]*)\}/.exec(stripped.replace(media?.[0] ?? "", ""));
  const lightTokens = declarations(light?.[2] ?? "");
  return { light: lightTokens, dark: declarations(media?.[1] ?? "") };
}
