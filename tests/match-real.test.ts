import { describe, expect, test } from "vitest";
import { matchExercise } from "@/lib/match";
import type { EquipmentCategory, TemplateLite } from "@/lib/schema";
import raw from "./fixtures/hevy-standard-templates.json";
import fixture from "./fixtures/templates.json";

const real = raw as TemplateLite[];
const run = (name: string, guess: EquipmentCategory | null = null) => matchExercise(name, real, guess);
const matched = (name: string, guess: EquipmentCategory | null = null) => {
  const r = run(name, guess);
  return r.kind === "matched" ? r.template.title : r.kind;
};
const options = (name: string, guess: EquipmentCategory | null = null) => {
  const r = run(name, guess);
  return r.kind === "choose" ? r.options.map((o) => o.title) : r.kind;
};

const variants = (name: string, guess: EquipmentCategory | null = null) => {
  const r = run(name, guess);
  return r.kind === "matched" ? (r.variants ?? []).map((v) => v.title) : [];
};

describe("matchExercise against Hevy's real standard list", () => {
  test.each([
    ["Adduction Machine", "machine", "Hip Adduction (Machine)"],
    ["Adductor Machine", "machine", "Hip Adduction (Machine)"],
    ["Abductor Machine", "machine", "Hip Abduction (Machine)"],
    ["Incline Chest Press", "machine", "Incline Chest Press (Machine)"],
    ["Pec Deck Fly", "machine", "Butterfly (Pec Deck)"],
    ["Pec Deck", null, "Butterfly (Pec Deck)"],
    ["Hyperextension", "machine", "Back Extension (Hyperextension)"],
    ["Machine Dips", "machine", "Seated Dip Machine"],
    ["Cable Ab Crunch", "machine", "Cable Crunch"],
    ["Cable Crunch", "machine", "Cable Crunch"],
    ["Leg Extension", null, "Leg Extension (Machine)"],
    ["Leg Press", null, "Leg Press (Machine)"],
    ["Calf Press", null, "Calf Press (Machine)"],
  ] as const)("%s (%s) is matched to %s", (name, guess, title) => {
    expect(matched(name, guess)).toBe(title);
  });

  test.each(["Calves", "Calf", "calves"])("%s reaches the calf raise, never unmatched or another exercise", (name) => {
    const r = run(name);
    expect(r.kind).not.toBe("unmatched");
    const titles = r.kind === "matched" ? [r.template.title, ...(r.variants ?? []).map((v) => v.title)] : r.kind === "choose" ? r.options.map((o) => o.title) : [];
    expect(titles.length).toBeGreaterThan(0);
    for (const t of titles) expect(t).toMatch(/Calf Raise/);
  });

  test("Incline Press asks, never a silent match", () => {
    expect(options("Incline Press")).toEqual(expect.arrayContaining(["Incline Bench Press (Barbell)", "Incline Bench Press (Dumbbell)"]));
  });
  test("Hamstring Curl asks between the leg curls", () => {
    expect(options("Hamstring Curl", "machine")).toEqual(expect.arrayContaining(["Lying Leg Curl (Machine)", "Seated Leg Curl (Machine)"]));
  });
  test("Dips asks between chest and triceps dips, the plainest first", () => {
    expect((options("Dips") as string[]).slice(0, 2)).toEqual(["Chest Dip", "Triceps Dip"]);
  });
  test("Leg Raises are different exercises: asked", () => {
    expect(run("Leg Raises").kind).toBe("choose");
  });
  test("Machine/Cable Crunch asks and offers both", () => {
    expect(options("Machine/Cable Crunch")).toEqual(expect.arrayContaining(["Cable Crunch", "Crunch (Machine)"]));
  });
  test.each(["Squat Pattern", "Curl Variant", "Transverse Plane Row", "Archer Pull", "Cable Wrist Curl"])("%s is unmatched", (name) => {
    expect(matched(name)).toBe("unmatched");
  });

  describe("plurals and hyphens read as the singular", () => {
    test.each([
      ["Pull Ups", "Pull Up"], ["Pull-Ups", "Pull Up"], ["Push Ups", "Push Up"], ["Chin Ups", "Chin Up"], ["Sit Ups", "Sit Up"],
      ["Crunches", "Crunch"], ["Chest Flies", "Chest Fly"], ["Dumbbell Rows", "Dumbbell Row"],
    ])("%s gives what %s gives", (plural, singular) => {
      expect(run(singular).kind).not.toBe("unmatched"); // so the comparison below is not two empty answers
      expect(run(plural)).toEqual(run(singular));
    });
    test("Sit Ups is matched to Hevy's standard Sit Up", () => {
      const r = run("Sit Ups");
      expect(r.kind).toBe("matched");
      expect(r.kind === "matched" && r.template.title).toBe("Sit Up");
      expect(r.kind === "matched" && r.template.is_custom).toBe(false);
    });
    test("and preselects the plain singular title", () => {
      for (const [n, title] of [["Pull Ups", "Pull Up"], ["Pull-Ups", "Pull Up"], ["Push Ups", "Push Up"], ["Chin Ups", "Chin Up"], ["Sit Ups", "Sit Up"]]) {
        expect(matched(n)).toBe(title);
      }
    });
  });

  test.each([["Skullcrusher"], ["Skull Crushers"], ["Skull Crusher"]])("%s is one of the two skullcrushers, the barbell with a barbell guess", (name) => {
    expect(matched(name, "barbell")).toBe("Skullcrusher (Barbell)");
    expect([...variants(name)].sort()).toEqual(["Skullcrusher (Barbell)", "Skullcrusher (Dumbbell)"]);
  });

  test.each(["Hamstring Curl", "Dips", "Pec Deck Fly", "Archer Pull"])("a custom exercise named %s wins before aliases", (name) => {
    const custom: TemplateLite = { id: "CUSTOM1", title: name, equipment: "other", is_custom: true } as TemplateLite;
    const r = matchExercise(name, [...real, custom], "machine");
    expect(r.kind === "matched" && r.template.id).toBe("CUSTOM1");
  });

  test.each(["Pec Deck Machine", "Machine Pec Deck"])("%s is the pec deck", (name) => {
    expect(matched(name, "machine")).toBe("Butterfly (Pec Deck)");
  });

  test("smith machine is one equipment hint", () => {
    expect(matched("Smith Machine Squat")).toBe("Squat (Smith Machine)");
    expect(matched("Smith Machine Bench Press")).toBe("Bench Press (Smith Machine)");
  });

  test("Nordic Hamstring Curl is not the hamstring-curl alias", () => {
    expect(matched("Nordic Hamstring Curl")).toBe("Nordic Hamstrings Curls");
  });

  test("regressions", () => {
    expect(matched("Face Pull")).toBe("Face Pull");
    expect(matched("Plank")).toBe("Plank");
    expect(matched("Incline Dumbbell Press")).toBe("Incline Bench Press (Dumbbell)");
    expect(matched("Hack Squat")).toBe("Hack Squat (Machine)"); // default order puts Machine before a bare barbell title
  });

  describe("Task 2c: preselect the equipment variant, ask only between different exercises", () => {
    test.each([
      ["Lateral Raise", "dumbbell", "Lateral Raise (Dumbbell)"],
      ["Lateral Raise", "machine", "Lateral Raise (Machine)"],
      ["Lateral Raise", null, "Lateral Raise (Dumbbell)"],
      ["Lateral Raises", "dumbbell", "Lateral Raise (Dumbbell)"],
      ["Shoulder Press", "machine", "Shoulder Press (Machine Plates)"],
      ["Shoulder Press", null, "Shoulder Press (Dumbbell)"],
      ["Tricep Extension", "machine", "Triceps Extension (Machine)"],
      ["Tricep Extension", null, "Triceps Extension (Cable)"],
      ["Flat Press", null, "Bench Press (Barbell)"],
      ["Bench Press", null, "Bench Press (Barbell)"],
      ["Squat", null, "Squat (Barbell)"],
      ["Romanian Deadlift", null, "Romanian Deadlift (Barbell)"],
      ["Romanian Deadlift", "dumbbell", "Romanian Deadlift (Dumbbell)"],
      ["Hip Thrust", "barbell", "Hip Thrust (Barbell)"],
      ["Hip Thrust", "none", "Hip Thrust (Barbell)"],
      ["Lat Pulldown", null, "Lat Pulldown (Cable)"],
      ["Chest Flies", null, "Chest Fly (Machine)"],
      ["Pull Ups", null, "Pull Up"],
      ["Push Ups", "none", "Push Up"],
      ["Chest Dip", null, "Chest Dip"],
      ["Lunges", null, "Lunge"],
      ["Lunges", "dumbbell", "Lunge (Dumbbell)"],
      ["Lunges", "barbell", "Lunge (Barbell)"],
      ["Russian Twists", null, "Russian Twist (Bodyweight)"],
      ["Hack Squat", null, "Hack Squat (Machine)"],
      ["Skullcrusher", null, "Skullcrusher (Barbell)"],
      ["Skullcrusher", "dumbbell", "Skullcrusher (Dumbbell)"],
    ] as const)("%s (%s) is preselected as %s", (name, guess, title) => {
      expect(matched(name, guess)).toBe(title);
    });

    test("the preselected variant leads a list of at most 4 variants", () => {
      const v = variants("Lateral Raise", "dumbbell");
      expect(v[0]).toBe("Lateral Raise (Dumbbell)");
      expect(v).toEqual(expect.arrayContaining(["Lateral Raise (Band)", "Lateral Raise (Cable)", "Lateral Raise (Machine)"]));
      expect(variants("Bench Press").length).toBeLessThanOrEqual(4);
      expect(variants("Leg Press")).toEqual([]);
    });

    test("different movements are still asked", () => {
      for (const n of ["Incline Press", "Hamstring Curl", "Dips", "Machine/Cable Crunch", "Leg Raises"]) expect(run(n).kind).toBe("choose");
    });

    test("single matches and unmatched names are unchanged", () => {
      expect(matched("Pec Deck Fly")).toBe("Butterfly (Pec Deck)");
      expect(matched("Adduction Machine")).toBe("Hip Adduction (Machine)");
      expect(matched("Machine Dips")).toBe("Seated Dip Machine");
      expect(matched("Smith Machine Squat")).toBe("Squat (Smith Machine)");
      for (const n of ["Archer Pull", "Squat Pattern", "Cable Wrist Curl"]) expect(matched(n)).toBe("unmatched");
    });
  });

  describe("Task 2c fix 1: only equipment differences are preselected between", () => {
    const custom = (title: string): TemplateLite => ({ id: `C-${title}`, title, equipment: "other", is_custom: true }) as TemplateLite;
    const withCustoms = (name: string, extra: string[], guess: EquipmentCategory | null = null) => matchExercise(name, [...real, ...extra.map(custom)], guess);
    const titleOf = (r: ReturnType<typeof run>) => (r.kind === "matched" ? r.template.title : r.kind);
    const variantTitles = (r: ReturnType<typeof run>) => (r.kind === "matched" ? (r.variants ?? []).map((v) => v.title) : []);

    test.each([
      ["Bench Press", "Bench Press (Close Grip)", "Bench Press (Barbell)"],
      ["Squat", "Squat (Pause)", "Squat (Barbell)"],
      ["Pull Ups", "Pull Up (Wide Grip)", "Pull Up"],
      ["Bicep Curl", "Bicep Curl (Single Arm)", "Bicep Curl (Dumbbell)"],
    ])("%s with a custom %s is not silently moved to the custom", (name, extra, title) => {
      const r = withCustoms(name, [extra]);
      expect(titleOf(r)).toBe(title);
      expect(variantTitles(r)).not.toContain(extra);
    });

    test("an exact custom title still wins", () => {
      expect(titleOf(withCustoms("Bench Press (Close Grip)", ["Bench Press (Close Grip)"]))).toBe("Bench Press (Close Grip)");
    });

    test("only grip-labelled customs and no standard exercise: asked", () => {
      const only = [custom("Bench Press (Close Grip)"), custom("Bench Press (Wide Grip)")];
      const r = matchExercise("Bench Press", only);
      expect(r.kind === "choose" && r.options.map((o) => o.title).sort()).toEqual(["Bench Press (Close Grip)", "Bench Press (Wide Grip)"]);
    });

    test("a custom with an equipment label is preferred by the custom rule", () => {
      expect(titleOf(withCustoms("Lateral Raise", ["Lateral Raise (Kettlebell)"]))).toBe("Lateral Raise (Kettlebell)");
    });

    test("Squat: guess none gives the bodyweight one, no guess the barbell", () => {
      expect(matched("Squat", "none")).toBe("Squat (Bodyweight)");
      expect(matched("Squat", null)).toBe("Squat (Barbell)");
      expect(matched("Hip Thrust", "none")).toBe("Hip Thrust (Barbell)");
    });

    test("Back Extension preselects the Hyperextension with Machine as a variant", () => {
      expect(matched("Back Extension")).toBe("Back Extension (Hyperextension)");
      expect(variants("Back Extension")).toContain("Back Extension (Machine)");
      expect(matched("Hyperextension")).toBe("Back Extension (Hyperextension)");
    });

    test("Deadlift with a Trap bar sibling is the barbell", () => {
      expect(matched("Deadlift")).toBe("Deadlift (Barbell)");
    });

    test("Dips does not list the Assisted variant while plainer options exist", () => {
      const o = options("Dips") as string[];
      expect(o.slice(0, 3)).toEqual(["Chest Dip", "Triceps Dip", "Floor Triceps Dip"]);
      expect(o.length).toBeLessThanOrEqual(4);
    });

    test("never Scapular Pull Ups for Pull Ups; every Flat Press candidate is a Bench Press", () => {
      expect(matched("Pull Ups")).not.toBe("Scapular Pull Ups");
      expect(variants("Pull Ups")).not.toContain("Scapular Pull Ups");
      const r = run("Flat Press");
      const titles = r.kind === "matched" ? [r.template.title, ...variantTitles(r)] : r.kind === "choose" ? r.options.map((o) => o.title) : [];
      expect(titles.length).toBeGreaterThan(0);
      expect(titles.every((t) => t.startsWith("Bench Press"))).toBe(true);
    });

    test("variant order for another movement", () => {
      expect(variants("Bench Press")).toEqual(["Bench Press (Barbell)", "Bench Press (Dumbbell)", "Bench Press (Cable)", "Bench Press (Smith Machine)"]);
    });

    test.each(["Lateral Raise", "Bench Press", "Dips", "Incline Press", "Hamstring Curl"])("%s does not depend on the order of the templates", (name) => {
      const base = JSON.stringify(run(name, "dumbbell"));
      const rotated = [...real.slice(97), ...real.slice(0, 97)];
      expect(JSON.stringify(matchExercise(name, [...real].reverse(), "dumbbell"))).toBe(base);
      expect(JSON.stringify(matchExercise(name, rotated, "dumbbell"))).toBe(base);
    });
  });
});

describe("names from twelve more real workouts", () => {
  test.each([
    ["Dumbbell Seated Shoulder Press", "dumbbell", "Shoulder Press (Dumbbell)"],
    ["Seated Dumbbell Shoulder Press", "dumbbell", "Shoulder Press (Dumbbell)"],
    ["Cable Triceps Pushdown", "machine", "Triceps Pushdown"],
    ["Tricep Cable Pulldown", "machine", "Triceps Pushdown"],
    ["Cable Tricep Push Downs", "machine", "Triceps Pushdown"],
    ["Tricep Cable Pushdown", "machine", "Triceps Pushdown"],
    ["Flat Dumbbell Press", "dumbbell", "Bench Press (Dumbbell)"],
    ["Flat DB Press", "dumbbell", "Bench Press (Dumbbell)"],
    ["Dumbbell Bench Press", "dumbbell", "Bench Press (Dumbbell)"],
    ["Barbell Back Squat", "barbell", "Squat (Barbell)"],
    ["Back Squat", "barbell", "Squat (Barbell)"],
    ["Barbell Squat", "barbell", "Squat (Barbell)"],
    ["Single Arm Dumbbell Row", "dumbbell", "Dumbbell Row"],
    ["One Arm Dumbbell Row", "dumbbell", "Dumbbell Row"],
    ["Cable Face Pull", "machine", "Face Pull"],
    ["Rope Face Pull", "machine", "Face Pull"],
    ["Barbell Row", "barbell", "Bent Over Row (Barbell)"],
    ["Dumbbell Curl", "dumbbell", "Bicep Curl (Dumbbell)"],
    ["DB Curl", "dumbbell", "Bicep Curl (Dumbbell)"],
    ["Dumbbell Bicep Curl", "dumbbell", "Bicep Curl (Dumbbell)"],
    ["Band Assisted Chin Ups", "resistance_band", "Chin Up (Assisted)"],
    ["Assisted Chin Up", "machine", "Chin Up (Assisted)"],
    ["Deadhangs", "none", "Dead Hang"],
    ["Dead Hangs", "none", "Dead Hang"],
    ["Deadhang", "none", "Dead Hang"],
    ["Australian Pull Ups", "none", "Inverted Row"],
    ["Scapula Pull Ups", "none", "Scapular Pull Ups"],
    ["Scap Pull Ups", "none", "Scapular Pull Ups"],
    ["Stomach To Wall Handstand Hold", "none", "Handstand Hold"],
    ["Wall Handstand Hold", "none", "Handstand Hold"],
  ] as const)("%s (%s) is matched to %s, with or without the guess", (name, guess, title) => {
    expect(matched(name, guess)).toBe(title);
    expect(matched(name)).toBe(title);
  });

  test("Single Arm Z Press is never silently the landmine press", () => {
    const r = run("Single Arm Z Press");
    expect(r.kind).not.toBe("matched");
    for (const g of ["barbell", "dumbbell", "none", "machine"] as const) expect(run("Single Arm Z Press", g).kind).not.toBe("matched");
  });

  test.each([
    ["Incline Smith Machine Bench Press", "Incline Bench Press (Smith Machine)"],
    ["Tricep Rope Pushdown", "Triceps Rope Pushdown"],
    ["Pec Deck Machine", "Butterfly (Pec Deck)"],
    ["Cable Triceps Kickbacks", "Triceps Kickback (Cable)"],
    ["Standing EZ Bar Curl", "EZ Bar Biceps Curl"],
    ["Seated Wide Grip Cable Row", "Seated Cable Row - Bar Wide Grip"],
    ["Reverse Alternating Lunge", "Reverse Lunge"],
    ["Chair Assisted Pistol Squat", "Assisted Pistol Squats"],
    ["Flat Bench Press", "Bench Press (Barbell)"],
    ["Incline Lying Dumbbell Curl", "Seated Incline Curl (Dumbbell)"],
  ])("%s stays matched to %s", (name, title) => {
    expect(matched(name)).toBe(title);
  });

  test.each([
    ["Kas Glute Bridge", "Glute Bridge"],
    ["Elevated Glute Bridges", "Glute Bridge"],
    ["Partial Dumbbell Lateral Raise", "Lateral Raise (Dumbbell)"],
  ])("%s stays a choice that offers %s", (name, title) => {
    expect(options(name)).toContain(title);
  });

  test.each([
    "Plank Walks", "Elevated Pike Hold", "Squat Pulses", "Hollow Body Hold", "Plate Raise To Press", "Burpee To Overhead Press",
    "Half-Kneeling Pushdown", "B-Stance Kas Glute Bridge", "Heel Elevated Squat", "Unilateral Karate Bridge", "Rear Lunge With Deficit",
  ])("%s stays unmatched", (name) => {
    expect(matched(name)).toBe("unmatched");
  });

  test("Single Kettlebell Bulgarian Split Squat is unmatched or a choice among Bulgarian split squats", () => {
    const r = run("Single Kettlebell Bulgarian Split Squat", "kettlebell");
    expect(r.kind).not.toBe("matched");
    if (r.kind === "choose") for (const o of r.options) expect(o.title).toMatch(/Bulgarian Split Squat/);
  });
});

describe("a word on each side that the other lacks is a different exercise", () => {
  test.each([
    ["Seated Z Press", "Seated Triceps Press"],
    ["Leg Press Calf Raise", "Single Leg Standing Calf Raise"],
  ])("%s is not silently %s", (name, title) => {
    for (const g of [null, "barbell", "dumbbell", "machine", "none"] as const) expect(matched(name, g)).not.toBe(title);
  });
  test("the Z press is offered the landmine press, never given it", () => {
    expect(options("Single Arm Z Press")).toEqual(["Single Arm Landmine Press (Barbell)"]);
  });
  test("the fixture's fly is not silently its press", () => {
    const fx = fixture as TemplateLite[];
    const r = matchExercise("Incline Chest Fly (Dumbbell)", fx.filter((t) => t.title !== "Incline Chest Fly (Dumbbell)"));
    expect(r.kind).not.toBe("matched");
  });
  test("a label the name says picks that variant", () => {
    expect(matched("Weighted Chin Up")).toBe("Chin Up (Weighted)");
    expect(matched("Assisted Chin Up", "none")).toBe("Chin Up (Assisted)");
  });
});

describe("reading again without one-arm, heel-elevated or band-assist words", () => {
  test("only when the whole name finds nothing", () => {
    expect(matched("Band Assisted Pull Ups")).toBe("Pull Up (Band)");
    expect(matched("One Arm Push Up")).toBe("One Arm Push Up");
    expect(matched("Single Arm Lat Pulldown")).toBe("Single Arm Lat Pulldown");
  });
  test("one arm without a named implement is its own exercise", () => {
    const noOneArm = real.filter((t) => t.title !== "One Arm Push Up");
    expect(matchExercise("One Arm Push Up", noOneArm).kind).not.toBe("matched");
  });
  test("never down to a single word", () => {
    expect(matched("Heel Elevated Squat")).toBe("unmatched");
    expect(matched("Single Arm Dumbbell Row", "dumbbell")).toBe("Dumbbell Row");
  });
});
