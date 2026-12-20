import { describe, expect, test } from "vitest";
import { matchExercise, rankTemplates } from "@/lib/match";
import type { TemplateLite } from "@/lib/schema";
import raw from "./fixtures/hevy-standard-templates.json";

// Owner report 2026-12-19: "Weighted Dips" found nothing, and "Lying Extension" silently became a neck exercise.
const real = raw as TemplateLite[];
const run = (name: string) => matchExercise(name, real);
const optionsOf = (name: string) => {
  const r = run(name);
  return r.kind === "choose" ? r.options.map((o) => o.title) : [];
};
const hasNeck = (title: string) => /\bneck\b/i.test(title);

describe("weighted dips ask between the two weighted Hevy dips", () => {
  test.each(["Weighted Dips", "Weighted Dip", "Dips (Weighted)", "weighted dips", "Dip (Weighted)"])("%s", (name) => {
    expect(run(name).kind).toBe("choose");
    expect(optionsOf(name).sort()).toEqual(["Chest Dip (Weighted)", "Triceps Dip (Weighted)"]);
  });
  test("plain Dips keeps its question", () => {
    expect(optionsOf("Dips")).toEqual(["Chest Dip", "Triceps Dip", "Floor Triceps Dip", "Chest Dip (Assisted)"]);
  });
});

describe("a neck exercise is never offered for a name that does not say neck", () => {
  test("Lying Extension is not matched to a neck exercise", () => {
    const r = run("Lying Extension");
    expect(r.kind).not.toBe("matched");
  });
  test.each(["Lying Extension", "Lying Tricep Extension", "Lying Triceps Extension", "Lying Cable Leg Extension"])("%s has no neck option", (name) => {
    expect(optionsOf(name).some(hasNeck)).toBe(false);
  });
  test.each(["Lying Tricep Extension", "Lying Triceps Extension", "Tricep Extension", "Triceps Extension Lying", "Lying Extension Tricep"])("%s has no neck candidate", (name) => {
    expect(rankTemplates(name, real, 8).some((r) => hasNeck(r.template.title))).toBe(false);
  });
  test("names that say neck still reach the neck exercises", () => {
    for (const n of ["Lying Neck Extension", "Lying Neck Curls (Weighted)"]) {
      const r = run(n);
      expect(r.kind).toBe("matched");
      expect(r.kind === "matched" && r.template.title).toBe(n);
    }
  });
  test("no name from the Hevy list is silently matched to a neck title unless it says neck", () => {
    for (const t of real) {
      const r = run(t.title);
      if (r.kind === "matched" && hasNeck(r.template.title)) expect(t.title).toMatch(/\bneck\b/i);
    }
  });
});
