import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { blendOver, contrastRatio, parseTokens, washAlpha } from "@/lib/contrast";

const css = readFileSync(path.resolve(import.meta.dirname, "../src/app/globals.css"), "utf8");
const tokens = parseTokens(css);

test("contrastRatio matches the WCAG reference values", () => {
  expect(contrastRatio("#000000", "#FFFFFF")).toBeCloseTo(21, 2);
  const grey = contrastRatio("#777777", "#FFFFFF");
  expect(grey).toBeGreaterThan(4.4);
  expect(grey).toBeLessThan(4.6);
});

test("blendOver composites a translucent colour over a background", () => {
  expect(blendOver("#000000", 0.5, "#FFFFFF").toLowerCase()).toBe("#808080");
});

for (const mode of ["light", "dark"] as const) {
  describe(`${mode} mode`, () => {
    const t = tokens[mode];
    const backgrounds = ["--page", "--surface", "--raised"];

    test("every token is defined", () => {
      for (const name of ["--page", "--surface", "--raised", "--ink", "--muted", "--line", "--action", "--action-text", "--action-wash", "--on-action", "--success", "--danger", "--tag-bg", "--tag-ink"]) {
        expect(t[name], name).toBeTruthy();
      }
    });

    for (const fg of ["--ink", "--muted", "--action-text", "--danger"]) {
      for (const bg of backgrounds) {
        test(`${fg} on ${bg} is at least 4.5:1`, () => {
          expect(contrastRatio(t[fg], t[bg])).toBeGreaterThanOrEqual(4.5);
        });
      }
    }

    for (const fg of ["--ink", "--muted", "--action-text"]) {
      test(`${fg} on the action wash (over surface and over page) is at least 4.5:1`, () => {
        const alpha = washAlpha(t["--action-wash"]);
        for (const bg of ["--surface", "--page", "--raised"]) {
          const wash = blendOver(t["--action"], alpha, t[bg]);
          expect(contrastRatio(t[fg], wash), `${fg} over wash on ${bg}`).toBeGreaterThanOrEqual(4.5);
        }
      });
    }

    test("white on the action fill is at least 4.5:1", () => {
      expect(contrastRatio(t["--on-action"], t["--action"])).toBeGreaterThanOrEqual(4.5);
    });

    test("tag ink on tag background is at least 4.5:1", () => {
      expect(contrastRatio(t["--tag-ink"], t["--tag-bg"])).toBeGreaterThanOrEqual(4.5);
    });

    test("on-success on success is at least 3:1 (the tick in the success circle)", () => {
      expect(t["--on-success"], "--on-success").toBeTruthy();
      expect(contrastRatio(t["--on-success"], t["--success"])).toBeGreaterThanOrEqual(3);
    });

    test("success on surface is at least 3:1", () => {
      expect(contrastRatio(t["--success"], t["--surface"])).toBeGreaterThanOrEqual(3);
    });
  });
}
