import { describe, expect, test } from "vitest";
import { matchExercise, rankTemplates } from "@/lib/match";
import type { EquipmentCategory, TemplateLite } from "@/lib/schema";
import raw from "./fixtures/hevy-standard-templates.json";

// Fix round 1 of the niche round (owner brief niche-fix-brief.md): the regression of the "shared" filter, wrong silent
// matches, creator names that reach Hevy's title, and the candidate list.
const real = raw as TemplateLite[];
type Guess = EquipmentCategory | null;
const run = (name: string, guess: Guess = null) => matchExercise(name, real, guess);
const titleOf = (name: string, guess: Guess = null) => {
  const r = run(name, guess);
  return r.kind === "matched" ? r.template.title : r.kind;
};
const optionsOf = (name: string, guess: Guess = null) => {
  const r = run(name, guess);
  return r.kind === "choose" ? r.options.map((o) => o.title) : [];
};
const candidates = (name: string, limit = 5) => rankTemplates(name, real, limit).map((r) => r.template.title);

describe("1: a question stays a question (the shared filter must not turn choose into matched)", () => {
  test.each([
    ["Hammer Curl", "machine", "Hammer Curl (Cable)"], ["Hammer Curls", "machine", "Hammer Curl (Cable)"],
    ["Chest Press", "dumbbell", "Bench Press (Dumbbell)"], ["Chest Press", "barbell", "Bench Press (Barbell)"],
    ["Reverse Curl", "machine", "Reverse Curl (Cable)"], ["Upright Row", "machine", "Upright Row (Cable)"], ["Front Raise", "machine", "Front Raise (Cable)"],
    ["Bicep Curl", "kettlebell", "Kettlebell Curl"], ["Squat", "kettlebell", "Kettlebell Goblet Squat"], ["Squat", "kettlebell", "Sumo Squat (Kettlebell)"],
    ["Bulgarian Split Squat", "kettlebell", "Bulgarian Split Squat (Barbell)"], ["Bulgarian Split Squat", "machine", "Bulgarian Split Squat (Barbell)"],
  ] as const)("%s [%s] asks, and the options include %s", (name, guess, title) => {
    expect(run(name, guess).kind).toBe("choose");
    expect(optionsOf(name, guess)).toContain(title);
  });
  test("Hammer Curl [machine] leads with the cable one", () => {
    expect(optionsOf("Hammer Curl", "machine")[0]).toBe("Hammer Curl (Cable)");
  });
  test("JM Press [machine] still asks only JM Press (Barbell)", () => {
    expect(optionsOf("JM Press", "machine")).toEqual(["JM Press (Barbell)"]);
  });

  // Every name of the hand list that was a question at 3881092 (before the niche round), with the guesses it was one for
  // (_ null, n none, b barbell, d dumbbell, k kettlebell, m machine, p plate, r band, s suspension, o other).
  const WAS_ASKED = [
    "Low Incline DB Press|_nbdkmprso",
    "Pause Bench Press|_nbdkmprso",
    "Floor Press|km",
    "Decline Bench|k",
    "Seated Chest Press|_nbdkmprso",
    "Deficit Push Ups|_nbdkmprso",
    "Wide Push Ups|_nbdkmprso",
    "Pike Push Ups|_nbdkmprso",
    "Archer Push Ups|_nbdkmprso",
    "Weighted Push Ups|_nbdkmprso",
    "Knee Push Ups|_nbdkmprso",
    "Straight Arm Pulldown|_nbdkmprso",
    "Straight Arm Lat Pulldown|bdk",
    "OHP|km",
    "Standing OHP|_nbdkmprso",
    "Seated OHP|km",
    "Military Press|dkm",
    "Standing Military Press|dkm",
    "Arnold Press|bkm",
    "Seated Arnold Press|_nbdkmprso",
    "Lateral Raises|b",
    "Side Lateral Raise|_nbdkmprso",
    "Y Raises|bdk",
    "Seated Lateral Raises|bkm",
    "Front Raises|m",
    "Bent Over Rear Delt Fly|_nbdkmprso",
    "Upright Rows|km",
    "Weighted Pull Ups|_nbdkmprso",
    "Assisted Pull Ups|_nbdkmprso",
    "Machine Assisted Pull Up|_nbdkmprso",
    "Weighted Chin Ups|dk",
    "Wide Grip Lat Pulldown|_nbdkmprso",
    "Close Grip Lat Pulldown|bdk",
    "Neutral Grip Lat Pulldown|_nbdkmprso",
    "Reverse Grip Lat Pulldown|bdk",
    "Underhand Lat Pulldown|bdk",
    "Cable Rows|_nbdkmprso",
    "Seated Rows|bdk",
    "Seated Row|bdk",
    "Seated Cable Rows|_nbdkmprso",
    "Close Grip Seated Row|_nbdkmprso",
    "Chest Supported Row|_nbdkmprso",
    "Seal Row|km",
    "Pendlay Row|dkm",
    "Pendlay Rows|dkm",
    "Bent Over Rows|km",
    "Meadows Row|dkm",
    "Iso Lateral Row|bdk",
    "Renegade Rows|bkm",
    "Gorilla Rows|bdm",
    "SL RDL|_nbdkmprso",
    "Good Mornings|dkm",
    "Seated Good Morning|_nbdkmprso",
    "Back Extensions|bd",
    "Frog Pumps|bkm",
    "Glute Kickbacks|bdk",
    "Squats|k",
    "Box Squats|dkm",
    "Pause Squats|dkm",
    "Hack Squats|dk",
    "Pendulum Squat|bdk",
    "Belt Squat|bdk",
    "Sissy Squats|_nbdkmprso",
    "Split Squats|bkm",
    "BSS|km",
    "Bulgarian Split Squats|km",
    "Curtsy Lunges|bkm",
    "Box Step Ups|_nbdkmprso",
    "Leg Press|bdk",
    "Leg Presses|bdk",
    "Horizontal Leg Press|bdk",
    "Single Leg Leg Press|bdk",
    "Leg Extensions|bdk",
    "Leg Curls|_nbdkmprso",
    "Lying Leg Curls|bdk",
    "Seated Leg Curls|bdk",
    "Seated Hamstring Curls|bdk",
    "Lying Hamstring Curl|bdk",
    "Hamstring Curls|_nbdkmprso",
    "Calf Raises|_nbdkmprso",
    "Leg Press Calf Raise|_nbdkmprso",
    "Donkey Calf Raise|_nbdkmprso",
    "Bicep Curls|k",
    "Biceps Curl|k",
    "Hammer Curls|bkm",
    "Rope Hammer Curl|_nbdkmprso",
    "Preacher Curls|k",
    "EZ Bar Preacher Curl|_nbdkmprso",
    "Incline Curls|bkm",
    "Spider Curls|km",
    "Reverse Curls|km",
    "EZ Bar Reverse Curl|_nbdkmprso",
    "Zottman Curls|bkm",
    "SA Tricep Pushdown|bdk",
    "Overhead Tricep Extension|bdk",
    "Lying Tricep Extension|_nbdkmprso",
    "JM Press|dkm",
    "Close Grip Bench Press|dkm",
    "Wrist Curls|_nbdkmprso",
    "Reverse Wrist Curls|bkm",
    "Suitcase Carry|bkm",
    "Decline Sit Ups|_nbdkmprso",
    "Weighted Sit Ups|_nbdkmprso",
    "Leg Raises|_nbdkmprso",
    "Knee Raises|_nbdkmprso",
    "Prone Y Raise|_nbdkmprso",
    "Incline Y Raise|_nbdkmprso",
    "Kas Glute Bridge|_nbdkmprso",
    "Landmine RDL|_nbdkmprso",
    "Single Leg Press|bdk",
    "Seated Leg Press|_nbdkmprso",
    "Lying Leg Press|_nbdkmprso",
    "Incline Bench|km",
    "Incline Bench Press|km",
    "Incline Chest Press|bdk",
    "Decline Chest Press|_nbdkmprso",
    "Reverse Grip Bench Press|_nbdkmprso",
    "Low Row|_nbdkmpro",
    "Leaning Lateral Raise|_nbdkmprso",
    "Egyptian Lateral Raise|_nbdkmprso",
    "Seated Rear Delt Fly|_nbdkmprso",
    "Incline Rear Delt Fly|_nbdkmprso",
    "Hammer Curl|bkm",
    "Chest Press|bdk",
    "Reverse Curl|km",
    "Upright Row|km",
    "Front Raise|m",
    "Bicep Curl|k",
    "Squat|k",
    "Bulgarian Split Squat|km",
    "Lateral Raise|b",
    "Reverse Curls|km",
    "Upright Rows|km",
    "Chest Presses|bdk",
  ];
  const GUESSES: Record<string, Guess> = { _: null, n: "none", b: "barbell", d: "dumbbell", k: "kettlebell", m: "machine", p: "plate", r: "resistance_band", s: "suspension", o: "other" };
  // Section A of the niche brief: another name for one Hevy title.
  const NOW_ANSWERED = new Set(["Straight Arm Pulldown"]);
  test.each(WAS_ASKED.map((row) => row.split("|") as [string, string]))("%s stays a question for every guess it was one for (%s)", (name, letters) => {
    for (const letter of letters) {
      if (NOW_ANSWERED.has(name)) continue;
      expect(run(name, GUESSES[letter]).kind, `${name} [${GUESSES[letter]}]`).not.toBe("matched");
    }
  });
});

describe("2: wrong silent matches", () => {
  test.each(["45 Degree Hip Extension", "45 Degree Hip Extensions", "45 Degree Back Extension"])("%s is the hyperextension for every guess", (name) => {
    for (const g of ["machine", null, "none"] as const) expect(titleOf(name, g)).toBe("Back Extension (Hyperextension)");
  });

  test.each(["Slow Negative Pull Ups", "Negative Pull Ups", "Eccentric Pull Ups", "Slow Eccentric Pull Ups", "Negative Pull Up"])("%s is Hevy's Negative Pull Up", (name) => {
    const r = run(name);
    const titles = r.kind === "matched" ? [r.template.title] : optionsOf(name);
    expect(titles).toContain("Negative Pull Up");
    expect(r.kind).not.toBe("unmatched");
  });
  test("Eccentric Pull Ups lists Negative Pull Up among the candidates", () => {
    expect(candidates("Eccentric Pull Ups")).toContain("Negative Pull Up");
  });
  test.each(["Negative Chin Ups", "Slow Negative Chin Ups", "Eccentric Chin Ups"])("%s is not silently a Chin Up", (name) => {
    const r = run(name);
    expect(r.kind).not.toBe("matched");
    expect(r.kind === "choose" ? optionsOf(name) : candidates(name)).toContain("Chin Up");
  });

  test.each(["Top Half Deadlift", "Bottom Half Deadlift", "Top Half Squat", "Bottom Half Bench Press"])("%s is not silently the full lift", (name) => {
    expect(run(name).kind).toBe("unmatched");
  });
  test.each(["Top Half Deadlift", "Bottom Half Deadlift"])("%s lists Rack Pull and Deadlift (Barbell) as candidates", (name) => {
    expect(candidates(name)).toEqual(expect.arrayContaining(["Rack Pull", "Deadlift (Barbell)"]));
  });
  test("a top or bottom half of an isolation or machine movement is still the movement", () => {
    expect(titleOf("Bottom Half Range of Motion Calf Press")).toBe("Calf Press (Machine)");
    expect(titleOf("Bottom Half Leg Extension", "machine")).toBe("Leg Extension (Machine)");
  });
});

describe("3: creator names that reach Hevy's title", () => {
  test.each(["Bayesian Cable Bicep Curl", "Bayesian Bicep Curl", "Cable Bayesian Bicep Curl", "Bayesian Curl", "Bayesian Cable Curl"])("%s asks Behind the Back Curl first", (name) => {
    for (const g of [null, "machine"] as const) expect(optionsOf(name, g)).toEqual(["Behind the Back Curl (Cable)", "Bicep Curl (Cable)"]);
  });
  test.each(["Dumbbell Kroc Row", "Kroc Rows", "Kroc Row"])("%s asks Dumbbell Row", (name) => {
    expect(optionsOf(name)).toEqual(["Dumbbell Row"]);
  });
  test.each(["Pec Deck Rear Delt Fly", "Pec Dec Rear Delt Fly", "Reverse Pec Dec Fly", "Reverse Pec Deck Fly", "Reverse Pec Decks"])("%s is the rear delt machine", (name) => {
    expect(titleOf(name)).toBe("Rear Delt Reverse Fly (Machine)");
  });
  test.each([
    ["Low-to-High Cable Flye", "Low Cable Fly Crossovers"], ["Low-to-High Cable Flyes", "Low Cable Fly Crossovers"], ["Low to High Flyes", "Low Cable Fly Crossovers"],
    ["Low to High Cable Flies", "Low Cable Fly Crossovers"], ["High to Low Cable Flyes", "Cable Fly Crossovers"], ["High-to-Low Cable Flye", "Cable Fly Crossovers"],
    ["High to Low Flyes", "Cable Fly Crossovers"],
  ] as const)("%s is %s", (name, title) => {
    expect(titleOf(name)).toBe(title);
  });
  test.each(["Cable Rope Pullover", "Rope Pullover", "Rope Pullovers"])("%s is the rope straight arm pulldown", (name) => {
    for (const g of [null, "machine"] as const) expect(titleOf(name, g)).toBe("Rope Straight Arm Pulldown");
    expect(titleOf(name, "resistance_band")).not.toBe("unmatched");
  });
  test("Rope Pullover with a cable guess", () => {
    expect(titleOf("Rope Pullover", "machine")).toBe("Rope Straight Arm Pulldown");
  });
  test.each(["Long Rope Pushdown", "Rope Pushdown", "Long Rope Tricep Pushdown", "Long Rope Triceps Pushdown"])("%s is the triceps rope pushdown", (name) => {
    expect(titleOf(name)).toBe("Triceps Rope Pushdown");
  });
  test.each(["Trap Bar Deadlift", "Hex Bar Deadlift", "Trap Bar Deadlifts"])("%s is Deadlift (Trap bar)", (name) => {
    for (const g of [null, "barbell"] as const) expect(titleOf(name, g)).toBe("Deadlift (Trap bar)");
  });
  test.each(["Banded Trap Bar Deadlift", "Sumo Trap Bar Deadlift", "High Trap Bar Deadlift", "Bent Over Trap Bar Deadlift", "Straight Arm Trap Bar Deadlift"])("%s is not silently a Hevy title", (name) => {
    expect(run(name).kind).not.toBe("matched");
  });
  test.each(["Bayesian Leg Curl", "Bayesian Hamstring Curl", "Bayesian Cable Row", "Bayesian Cable Lateral Raise"])("%s is no bicep curl", (name) => {
    expect(optionsOf(name)).not.toContain("Behind the Back Curl (Cable)");
  });
  test("Dumbbell Chest Press asks Bench Press (Dumbbell)", () => {
    expect(optionsOf("Dumbbell Chest Press")[0]).toBe("Bench Press (Dumbbell)");
  });
  test.each(["Standing Dumbbell Curl", "Standing DB Curl"])("%s is the dumbbell biceps curl", (name) => {
    expect(titleOf(name)).toBe("Bicep Curl (Dumbbell)");
  });
  test.each(["Straight Bar Pushdown", "V Bar Pushdown", "Straight Bar Tricep Pushdown", "V Bar Triceps Pushdown"])("%s asks Triceps Pushdown", (name) => {
    expect(optionsOf(name)[0]).toBe("Triceps Pushdown");
  });
});

describe("4: candidates and search", () => {
  test.each(["Crossbody Extension", "Cross Body Extension", "Cross Body Tricep Extension", "Cross Body Triceps Extension"])("%s leads with triceps extensions, cable first", (name) => {
    const list = candidates(name, 20);
    expect(list[0]).toMatch(/Triceps Extension \(Cable\)/);
    expect(list.slice(0, 4).every((t) => /Triceps Extension/.test(t))).toBe(true);
    expect(list.some((t) => /Back Extension/.test(t))).toBe(false);
    expect(run(name).kind).toBe("unmatched");
  });
  test("Wide Grip Lat Pulldown: cable, then machine, band not first", () => {
    const list = candidates("Wide Grip Lat Pulldown");
    expect(list.slice(0, 2)).toEqual(["Lat Pulldown (Cable)", "Lat Pulldown (Machine)"]);
    expect(list[0]).not.toMatch(/Band/);
    expect(candidates("Wide Grip Lat Pulldown Band")[0]).toBe("Lat Pulldown (Band)");
  });
  test("among the same movement, band and suspension come after the others unless the name says so", () => {
    for (const name of ["Chest Fly", "Triceps Extension", "Bicep Curl", "Lat Pulldown", "Pull Up"]) {
      const same = candidates(name, 12).filter((t) => t.replace(/\s*\(.*\)$/, "") === name);
      const bandy = (t: string) => /\((?:Band|Suspension)\)/.test(t);
      expect(same.length, name).toBeGreaterThan(1);
      expect(same.findIndex(bandy) === -1 || same.findIndex(bandy) > same.map(bandy).lastIndexOf(false), `${name}: ${same.join(" / ")}`).toBe(true);
    }
  });
  test("Motorcycle Row lists the dumbbell and the single arm cable row", () => {
    expect(candidates("Motorcycle Row")).toEqual(expect.arrayContaining(["Dumbbell Row", "Single Arm Cable Row"]));
  });
  test("search box: calf lists Calf Press (Machine); row lists Dumbbell Row in the top 8; rdl and ohp work", () => {
    expect(candidates("calf", 8)).toContain("Calf Press (Machine)");
    expect(candidates("row", 8)).toContain("Dumbbell Row");
    expect(candidates("rdl")[0]).toBe("Romanian Deadlift (Barbell)");
    expect(candidates("ohp")[0]).toBe("Overhead Press (Barbell)");
  });
});

describe("round 2: search box, padded menus, sagittal", () => {
  test.each(["curl", "press", "row", "squat", "fly", "raise", "deadlift", "lunge", "extension", "pulldown", "pushdown", "shrug", "crunch", "bench", "lat", "calf"])(
    "%s: the plain barbell/dumbbell/cable/machine titles lead, plate, kettlebell, band and suspension not ahead of them",
    (word) => {
      const top = candidates(word, 5);
      const odd = (t: string) => /^(?:Plate|Kettlebell)\b|\((?:Band|Suspension|band)\)/.test(t);
      const firstOdd = top.findIndex(odd);
      const lastPlain = top.map((t) => !odd(t)).lastIndexOf(true);
      expect(firstOdd === -1 || firstOdd > lastPlain, `${word}: ${top.join(" / ")}`).toBe(true);
    },
  );
  test("single words lead as at 035bc9d", () => {
    expect(candidates("curl", 3)).toEqual(["Bicep Curl (Barbell)", "Drag Curl", "Preacher Curl (Barbell)"]);
    expect(candidates("press", 2)).toEqual(["Bench Press (Barbell)", "Overhead Press (Barbell)"]);
    expect(candidates("curl", 5)).toContain("Reverse Curl (Barbell)");
  });
  test("Military Press and Pendlay Row with a machine guess are not padded with loose titles", () => {
    expect(optionsOf("Military Press", "machine")).toEqual(["Standing Military Press (Barbell)"]);
    expect(optionsOf("Pendlay Row", "machine")).not.toEqual(expect.arrayContaining(["Inverted Row"]));
    expect(optionsOf("Pendlay Row", "machine")).not.toEqual(expect.arrayContaining(["Seated Row (Machine)"]));
  });
  test.each(["Sagittal Pull", "Sagittal Rear Delt Pull", "Sagittal Plane Pull"])("%s: rear delt titles lead, Clean Pull and Rack Pull do not, and it is not matched", (name) => {
    const list = candidates(name);
    expect(list.slice(0, 2).some((t) => /Rear Delt|Face Pull/.test(t))).toBe(true);
    expect(list.indexOf("Clean Pull") > list.findIndex((t) => /Rear Delt|Face Pull/.test(t))).toBe(true);
    expect(run(name).kind).not.toBe("matched");
  });
});

describe("round 3", () => {
  test.each([["Heel Elevated Goblet Squat", "dumbbell"], ["Heel Elevated Goblet Squat", null], ["Heels Elevated Goblet Squat", null]] as const)("%s [%s] is unmatched, Goblet Squat first", (name, g) => {
    expect(run(name, g).kind).toBe("unmatched");
    expect(candidates(name)[0]).toBe("Goblet Squat");
  });
  test.each(["Heel Elevated Squat", "Heel-Elevated Dumbbell Squat", "Heel Elevated Barbell Squat"])("%s is unmatched, a plain squat first", (name) => {
    for (const g of [null, "dumbbell", "barbell"] as const) expect(run(name, g).kind).toBe("unmatched");
    expect(candidates(name)[0]).toMatch(/^Squat \((?:Dumbbell|Barbell)\)$|^Squat \(Barbell\)$/);
  });
});
describe("round 3: a name that ends in a movement no offered title has", () => {
  test("Around the World Raise is unmatched, lateral and front raises lead", () => {
    for (const g of [null, "dumbbell"] as const) expect(run("Around the World Raise", g).kind).toBe("unmatched");
    expect(candidates("Around the World Raise", 5)).toEqual(expect.arrayContaining(["Lateral Raise (Dumbbell)", "Front Raise (Dumbbell)"]));
  });
});
describe("round 3: a line that leaves the choice open", () => {
  test.each([
    ["Curl (your choice)", ["Bicep Curl (Dumbbell)", "Bicep Curl (Barbell)", "Hammer Curl (Dumbbell)", "Preacher Curl (Barbell)"]],
    ["Curl Variation", ["Bicep Curl (Dumbbell)", "Bicep Curl (Barbell)", "Hammer Curl (Dumbbell)", "Preacher Curl (Barbell)"]],
    ["Curl Variation of Your Choice", ["Bicep Curl (Dumbbell)", "Bicep Curl (Barbell)", "Hammer Curl (Dumbbell)", "Preacher Curl (Barbell)"]],
    ["Any Curl", ["Bicep Curl (Dumbbell)", "Bicep Curl (Barbell)", "Hammer Curl (Dumbbell)", "Preacher Curl (Barbell)"]],
    ["Row (your choice)", ["Dumbbell Row", "Bent Over Row (Barbell)", "Seated Cable Row - V Grip (Cable)", "Seated Row (Machine)"]],
    ["Press (your choice)", ["Bench Press (Barbell)", "Shoulder Press (Dumbbell)", "Chest Press (Machine)", "Overhead Press (Barbell)"]],
    ["Tricep Extension (your choice)", ["Triceps Extension (Dumbbell)", "Triceps Extension (Cable)", "Triceps Extension (Barbell)", "Skullcrusher (Barbell)"]],
  ] as const)("%s asks among the common titles", (name, titles) => {
    for (const g of [null, "machine", "dumbbell"] as const) expect(optionsOf(name, g)).toEqual(titles);
  });
  test("a movement with no list is unmatched, never matched", () => {
    expect(run("Fly (your choice)").kind).toBe("unmatched");
    expect(run("Any Lunge").kind).toBe("unmatched");
  });
});
