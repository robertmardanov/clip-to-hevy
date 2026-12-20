import { describe, expect, test } from "vitest";
import { applyAliases } from "@/lib/aliases";
import { bestMatch, matchExercise, rankTemplates } from "@/lib/match";
import type { TemplateLite } from "@/lib/schema";
import fixture from "./fixtures/templates.json";

const templates = fixture as TemplateLite[];
const templatesFx = templates;
const titles = (name: string, limit?: number) => rankTemplates(name, templates, limit).map((r) => r.template.title);

describe("rankTemplates", () => {
  test("Romanian Deadlift ranks all RDL variants above everything else", () => {
    const ranked = rankTemplates("Romanian Deadlift", templates, 10);
    const top3 = ranked.slice(0, 3).map((r) => r.template.title);
    expect(top3).toEqual(expect.arrayContaining(["Romanian Deadlift (Barbell)", "Romanian Deadlift (Dumbbell)", "Romanian Deadlift (Trap Bar)"]));
    expect(ranked[0].score).toBe(1);
    expect(ranked[3].score).toBeLessThan(1);
  });

  test("tied RDL variants: custom first, then barbell", () => {
    expect(titles("Romanian Deadlift").slice(0, 3)).toEqual([
      "Romanian Deadlift (Trap Bar)",
      "Romanian Deadlift (Barbell)",
      "Romanian Deadlift (Dumbbell)",
    ]);
  });

  test("Deadlift puts the plain barbell deadlift above Romanian and stiff-leg variants", () => {
    const t = titles("Deadlift", 10);
    const d = t.indexOf("Deadlift (Barbell)");
    expect(d).toBe(0);
    expect(d).toBeLessThan(t.indexOf("Romanian Deadlift (Barbell)"));
    expect(d).toBeLessThan(t.indexOf("Stiff Leg Deadlift (Barbell)"));
  });

  test("Incline Press has an incline press variant first", () => {
    const first = rankTemplates("Incline Press", templates)[0].template.title;
    expect(first).toMatch(/^Incline (Bench|Chest) Press/);
  });

  test("plural, lower-case name matches like the singular", () => {
    expect(rankTemplates("romanian deadlifts", templates)).toEqual(rankTemplates("Romanian Deadlift", templates));
  });

  test("ignores punctuation and the equipment suffix", () => {
    expect(rankTemplates("Seated cable row, v-grip", templates)[0].template.title).toBe("Seated Cable Row - V Grip (Cable)");
    expect(rankTemplates("Squat (Barbell)", templates)[0].template.title).toBe("Squat (Barbell)");
  });

  test("respects limit and defaults to 5", () => {
    expect(rankTemplates("Press", templates, 2)).toHaveLength(2);
    expect(rankTemplates("Press", templates)).toHaveLength(5);
  });

  test("empty and whitespace-only names give an empty list", () => {
    expect(rankTemplates("", templates)).toEqual([]);
    expect(rankTemplates("   \t ", templates)).toEqual([]);
  });

  test("omits zero scores", () => {
    expect(rankTemplates("zzz", templates)).toEqual([]);
  });

  test("ordering does not depend on input order", () => {
    const shuffled = [...templates].reverse();
    const rotated = [...templates.slice(7), ...templates.slice(0, 7)];
    for (const name of ["Romanian Deadlift", "Press", "Curl", "Row"]) {
      const base = rankTemplates(name, templates, 50);
      expect(rankTemplates(name, shuffled, 50)).toEqual(base);
      expect(rankTemplates(name, rotated, 50)).toEqual(base);
    }
  });
});

describe("equipment hints in the query", () => {
  test.each([
    ["Dumbbell Bench Press", "Bench Press (Dumbbell)"],
    ["Incline Dumbbell Press", "Incline Bench Press (Dumbbell)"],
    ["DB bench press", "Bench Press (Dumbbell)"],
    ["Barbell Romanian Deadlift", "Romanian Deadlift (Barbell)"],
    ["Cable Lat Pulldown", "Lat Pulldown (Cable)"],
  ])("%s -> %s", (name, title) => {
    expect(bestMatch(name, templates)?.title).toBe(title);
    expect(titles(name)[0]).toBe(title);
  });

  test("an equipment word alone does not throw and returns a list", () => {
    expect(Array.isArray(rankTemplates("Dumbbell", templates))).toBe(true);
  });

  test("a query without an equipment word is unchanged", () => {
    expect(titles("Bench Press").slice(0, 2)).toEqual(["Bench Press (Barbell)", "Bench Press (Dumbbell)"]);
  });
});

describe("equipment hint nobody satisfies", () => {
  test.each(["Smith Machine Squat", "Kettlebell Squat", "Bodyweight Squat"])("%s is listed but not auto-matched", (name) => {
    expect(bestMatch(name, templates)).toBeNull();
    expect(titles(name)).toContain("Squat (Barbell)");
  });

  test("hinted equipment that exists still matches", () => {
    expect(bestMatch("Dumbbell Bench Press", templates)?.title).toBe("Bench Press (Dumbbell)");
    expect(bestMatch("Barbell Squat", templates)?.title).toBe("Squat (Barbell)");
  });

  test("Cable Face Pull: fixture Face Pull has no cable suffix and equipment machine, so no auto-match", () => {
    expect(bestMatch("Cable Face Pull", templates)).toBeNull();
    expect(titles("Cable Face Pull")).toContain("Face Pull");
  });
});

describe("bestMatch", () => {
  test("returns the top template when it scores above 0.5", () => {
    expect(bestMatch("Romanian Deadlift", templates)?.title).toBe("Romanian Deadlift (Trap Bar)");
  });

  test("Archer Pull has no match", () => {
    expect(bestMatch("Archer Pull", templates)).toBeNull();
  });

  test("Archer Pull still ranks Pull Up as a pickable candidate", () => {
    expect(titles("Archer Pull")).toContain("Pull Up");
  });

  test("Incline Press resolves to an incline press variant", () => {
    expect(bestMatch("Incline Press", templates)?.title).toMatch(/^Incline (Bench|Chest) Press/);
  });

  test("Deadlift resolves to the barbell deadlift", () => {
    expect(bestMatch("Deadlift", templates)?.title).toBe("Deadlift (Barbell)");
  });

  test("Bench alone is not auto-matched but is ranked", () => {
    expect(bestMatch("Bench", templates)).toBeNull();
    expect(titles("Bench")).toContain("Bench Press (Barbell)");
  });

  test("Pull Up matches Pull Up exactly", () => {
    expect(bestMatch("Pull Up", templates)?.title).toBe("Pull Up");
  });

  test("an abbreviation alone has no match", () => {
    expect(bestMatch("RDL", templates)).toBeNull();
  });

  test("empty name has no match", () => {
    expect(bestMatch("", templates)).toBeNull();
  });
});

describe("applyAliases", () => {
  test("rewrites common gym names to Hevy's wording", () => {
    expect(applyAliases("Pec Deck Fly")).toBe("Butterfly (Pec Deck)");
    expect(applyAliases("Adduction Machine")).toBe("hip adduction machine");
    expect(applyAliases("Adductor Machine")).toBe("hip adduction machine");
    expect(applyAliases("Abductor Machine")).toBe("hip abduction machine");
    expect(applyAliases("Cable Ab Crunch")).toBe("Cable crunch");
    expect(applyAliases("Hamstring Curl")).toBe("leg curl");
    expect(applyAliases("Flat Press")).toBe("bench press");
  });
  test("skull crushers become Hevy's one word; Nordic hamstring curl is left alone", () => {
    expect(applyAliases("Skull Crushers")).toBe("skullcrusher");
    expect(applyAliases("Nordic Hamstring Curl")).toBe("Nordic Hamstring Curl");
  });
  test("a name with no alias is unchanged; whole words only", () => {
    expect(applyAliases("Lateral Raise")).toBe("Lateral Raise");
    expect(applyAliases("Slab Crunch")).toBe("Slab Crunch");
    expect(applyAliases("hamstring CURL")).toBe("leg curl");
  });
});

const t = (id: string, title: string, equipment: string, is_custom = false): TemplateLite => ({ id, title, type: "weight_reps", primary_muscle_group: "other", equipment, is_custom });
const lateral = [
  t("l1", "Lateral Raise (Dumbbell)", "dumbbell"),
  t("l2", "Lateral Raise (Band)", "resistance_band"),
  t("l3", "Lateral Raise (Cable)", "other"),
  t("l4", "Lateral Raise (Machine)", "machine"),
];

describe("matchExercise", () => {
  const preselected = (r: ReturnType<typeof matchExercise>) => (r.kind === "matched" ? [r.template.title, (r.variants ?? []).map((v) => v.title)] : null);
  test("the same movement in several variants: the default order preselects, the rest are variants", () => {
    expect(preselected(matchExercise("Lateral Raise", lateral))).toEqual([
      "Lateral Raise (Dumbbell)",
      ["Lateral Raise (Dumbbell)", "Lateral Raise (Machine)", "Lateral Raise (Cable)", "Lateral Raise (Band)"],
    ]);
  });
  test("the equipment guess is preselected", () => {
    expect(preselected(matchExercise("Lateral Raise", lateral, "machine"))?.[0]).toBe("Lateral Raise (Machine)");
  });
  test("plural names match the singular title", () => {
    expect(preselected(matchExercise("Lateral Raises", lateral))?.[0]).toBe("Lateral Raise (Dumbbell)");
    expect(matchExercise("Dips", [t("d1", "Triceps Dip", "none")]).kind).toBe("matched");
    expect(matchExercise("Leg Extensions", [t("e1", "Leg Extension (Machine)", "machine")]).kind).toBe("matched");
  });
  test("the video naming the equipment matches that variant", () => {
    const r = matchExercise("Machine Lateral Raise", lateral);
    expect(r.kind === "matched" && r.template.title).toBe("Lateral Raise (Machine)");
  });
  test("a single variant is matched", () => {
    const r = matchExercise("Leg Extension", [t("e1", "Leg Extension (Machine)", "machine")]);
    expect(r.kind === "matched" && r.template.id).toBe("e1");
  });
  test("an alias can name Hevy's own title", () => {
    const r = matchExercise("Pec Deck Fly", [t("c1", "Chest Fly (Machine)", "machine"), t("c2", "Butterfly (Pec Deck)", "machine")]);
    expect(r.kind === "matched" && r.template.title).toBe("Butterfly (Pec Deck)");
  });
  test("nothing above the threshold is unmatched", () => {
    expect(matchExercise("Archer Pull", templatesFx).kind).toBe("unmatched");
    expect(matchExercise("", templatesFx).kind).toBe("unmatched");
  });
  test("a custom exercise with exactly the video's name wins over variants", () => {
    const r = matchExercise("Lateral Raise", [...lateral, t("c9", "lateral raise", "other", true)]);
    expect(r.kind === "matched" && r.template.id).toBe("c9");
  });
  test("at most 4 variants; a custom variant is preselected when the guess matches none", () => {
    const many = [...lateral, t("l5", "Lateral Raise (Smith Machine)", "machine"), t("l6", "Lateral Raise (Kettlebell)", "kettlebell")];
    const r = matchExercise("Lateral Raise", many);
    expect(r.kind === "matched" && r.variants).toHaveLength(4);
    const withCustom = [...lateral, t("l7", "Lateral Raise (Kettlebell)", "kettlebell", true)];
    expect(preselected(matchExercise("Lateral Raise", withCustom, "barbell"))?.[0]).toBe("Lateral Raise (Kettlebell)");
    const withOdd = [...lateral, t("l8", "Lateral Raise (Zed)", "other", true)]; // not an equipment label: never preselected
    expect(preselected(matchExercise("Lateral Raise", withOdd, "barbell"))?.[0]).toBe("Lateral Raise (Dumbbell)");
  });
  test("different movements are asked, the plainest first", () => {
    const r = matchExercise("Dips", [t("a", "Chest Dip", "none"), t("b", "Floor Triceps Dip", "none"), t("c", "Triceps Dip", "none")]);
    expect(r.kind === "choose" && r.options.map((o) => o.title)).toEqual(["Chest Dip", "Triceps Dip", "Floor Triceps Dip"]);
  });
  test("tied different movements are asked, not guessed", () => {
    const r = matchExercise("Incline Press", templatesFx);
    expect(r.kind).toBe("choose");
  });
  test("equipment hint nobody satisfies is unmatched, as before", () => {
    expect(matchExercise("Smith Machine Squat", templatesFx).kind).toBe("unmatched");
  });
  test("fixture: Romanian Deadlift preselects the custom variant, then barbell, then dumbbell", () => {
    const r = matchExercise("Romanian Deadlift", templatesFx);
    expect(preselected(r)).toEqual(["Romanian Deadlift (Trap Bar)", ["Romanian Deadlift (Trap Bar)", "Romanian Deadlift (Barbell)", "Romanian Deadlift (Dumbbell)"]]);
  });
});
