import { describe, expect, test } from "vitest";
import { matchExercise, rankTemplates } from "@/lib/match";
import type { EquipmentCategory, TemplateLite } from "@/lib/schema";
import raw from "./fixtures/hevy-standard-templates.json";

// Niche and creator-named exercises (owner request 2026-12-19): Hevy's own title when Hevy has the exercise under another
// name; `unmatched` (so the page offers "create it as your own exercise") with the base movements as candidates when it does not.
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

describe("A: Hevy has it under another name", () => {
  test.each([
    ["Reverse Pec Deck", null, "Rear Delt Reverse Fly (Machine)"], ["Reverse Pec Deck", "machine", "Rear Delt Reverse Fly (Machine)"],
    ["Rear Delt Fly Machine", null, "Rear Delt Reverse Fly (Machine)"], ["Machine Rear Delt Fly", null, "Rear Delt Reverse Fly (Machine)"],
    ["Cable Rear Delt Fly", null, "Rear Delt Reverse Fly (Cable)"],
    ["Low to High Fly", null, "Low Cable Fly Crossovers"], ["Low to High Cable Fly", null, "Low Cable Fly Crossovers"],
    ["Low to High Cable Flys", "machine", "Low Cable Fly Crossovers"], ["Low Cable Fly", null, "Low Cable Fly Crossovers"],
    ["High to Low Fly", null, "Cable Fly Crossovers"], ["High to Low Cable Fly", "machine", "Cable Fly Crossovers"],
    ["Cable Pullover", null, "Straight Arm Lat Pulldown (Cable)"], ["Lat Prayer", null, "Straight Arm Lat Pulldown (Cable)"],
    ["Straight Arm Pulldown", null, "Straight Arm Lat Pulldown (Cable)"], ["Straight Arm Pulldown", "machine", "Straight Arm Lat Pulldown (Cable)"],
    ["Straight Arm Lat Pulldown", null, "Straight Arm Lat Pulldown (Cable)"],
    ["Rope Straight Arm Pulldown", null, "Rope Straight Arm Pulldown"], ["Rope Straight Arm Lat Pulldown", null, "Rope Straight Arm Pulldown"],
    ["Rope Cable Pullover", null, "Rope Straight Arm Pulldown"],
    ["45 Degree Hip Extension", null, "Back Extension (Hyperextension)"], ["45 Degree Back Extension", null, "Back Extension (Hyperextension)"],
    ["Hyperextension", null, "Back Extension (Hyperextension)"], ["Back Extension", null, "Back Extension (Hyperextension)"],
    ["Weighted 45 Degree Hip Extension", null, "Back Extension (Weighted Hyperextension)"],
    ["Weighted Hyperextension", null, "Back Extension (Weighted Hyperextension)"], ["Weighted Back Extension", null, "Back Extension (Weighted Hyperextension)"],
    ["Reverse Hyper", null, "Reverse Hyperextension"], ["Reverse Hypers", null, "Reverse Hyperextension"],
    ["Farmer's Carry", null, "Farmers Walk"], ["Farmers Carry", null, "Farmers Walk"], ["Farmer Walk", null, "Farmers Walk"],
    ["Farmer Walks", null, "Farmers Walk"], ["Farmer's Walk", null, "Farmers Walk"],
    ["Paused Squat", null, "Pause Squat (Barbell)"], ["Pause Squat", null, "Pause Squat (Barbell)"],
    ["JM Press", null, "JM Press (Barbell)"],
  ] as const)("%s (%s) is matched to %s", (name, guess, title) => {
    expect(titleOf(name, guess)).toBe(title);
  });

  test("Rear Delt Fly with no equipment asks among the three rear delt flies", () => {
    expect(run("Rear Delt Fly").kind).toBe("choose");
    expect(optionsOf("Rear Delt Fly")).toEqual(
      expect.arrayContaining(["Rear Delt Reverse Fly (Cable)", "Rear Delt Reverse Fly (Dumbbell)", "Rear Delt Reverse Fly (Machine)"]),
    );
    expect(optionsOf("Rear Delt Flys")).toHaveLength(3);
  });

  test.each(["Pec Fly", "Machine Fly", "Machine Chest Fly", "Pec Fly Machine", "Pec Flys"])("%s asks between the two chest fly machines", (name) => {
    for (const g of [null, "machine"] as const) expect(optionsOf(name, g)).toEqual(["Chest Fly (Machine)", "Butterfly (Pec Deck)"]);
  });

  test("Banded 45 Degree Hip Extension asks between the two hyperextensions", () => {
    for (const g of [null, "resistance_band"] as const)
      expect(optionsOf("Banded 45 Degree Hip Extension", g)).toEqual(["Back Extension (Hyperextension)", "Back Extension (Weighted Hyperextension)"]);
  });

  test.each([
    ["Landmine Press", null, ["Single Arm Landmine Press (Barbell)"]], ["Landmine Press", "barbell", ["Single Arm Landmine Press (Barbell)"]],
    ["Half Kneeling Landmine Press", null, ["Single Arm Landmine Press (Barbell)"]],
    ["Bayesian Curl", null, ["Behind the Back Curl (Cable)", "Bicep Curl (Cable)"]],
    ["Cable Bayesian Curl", "machine", ["Behind the Back Curl (Cable)", "Bicep Curl (Cable)"]],
    ["Face Away Cable Curl", null, ["Behind the Back Curl (Cable)", "Bicep Curl (Cable)"]],
    ["Recline Curl", null, ["Seated Incline Curl (Dumbbell)"]], ["Reclined Curl", null, ["Seated Incline Curl (Dumbbell)"]],
    ["Kroc Row", null, ["Dumbbell Row"]], ["Kroc Rows", "dumbbell", ["Dumbbell Row"]], ["Helms Row", null, ["Chest Supported Incline Row (Dumbbell)"]],
    ["JM Press", "machine", ["JM Press (Barbell)"]],
    ["Behind the Back Lateral Raise", null, ["Lateral Raise (Cable)"]], ["Behind The Back Cable Lateral Raise", null, ["Lateral Raise (Cable)"]],
    ["Behind The Back Cable Lateral Raise", "machine", ["Lateral Raise (Cable)"]],
  ] as const)("%s (%s) asks with exactly %j", (name, guess, options) => {
    expect(optionsOf(name, guess)).toEqual(options);
  });

  test.each(["Close Grip Row", "Narrow Grip Row", "Close Grip Cable Row", "Close Grip Seated Row", "Narrow Grip Cable Rows"])(
    "%s asks among the seated rows, the V grip first without a machine guess",
    (name) => {
      const options = optionsOf(name);
      expect(options[0]).toBe("Seated Cable Row - V Grip (Cable)");
      expect(options).toEqual(expect.arrayContaining(["Seated Cable Row - Bar Grip", "Seated Cable Row - Bar Wide Grip"]));
    },
  );
  test.each(["Close Grip Row", "Narrow Grip Row", "Close Grip Seated Row"])("%s with a machine guess offers the row machine first", (name) => {
    expect(optionsOf(name, "machine")[0]).toBe("Seated Row (Machine)");
  });
  test("a name that says cable keeps the cable row first whatever the guess", () => {
    expect(optionsOf("Close Grip Cable Row", "machine")[0]).toBe("Seated Cable Row - V Grip (Cable)");
  });

  test("left as they are: Sissy Squat asks, Deficit Push Up offers Push Up first", () => {
    expect(optionsOf("Sissy Squat")).toEqual(["Sissy Squat (Weighted)"]);
    expect(optionsOf("Deficit Push Up")[0]).toBe("Push Up");
  });
});

describe("B: a named variant Hevy does not list is unmatched, with the base movements as candidates", () => {
  const B = [
    "Cable Romanian Deadlift", "Cable RDL", "Zercher Cable RDL", "Single Leg Cable RDL", "B-Stance RDL", "TNF Press", "Reverse Grip Incline Smith Press",
    "Supinated Incline Press", "Reverse Grip Bench Press", "Trap Extension", "Kelso Shrug", "Cable Concentration Curl", "Machine Behind the Neck Press",
    "Behind The Neck Press", "Smith Machine Split Squat", "Z Press", "Larsen Press", "Spoto Press", "Pin Press", "Guillotine Press", "Snatch Grip Deadlift",
    "Hatfield Squat", "Tate Press", "Katana Extension", "Cross Body Tricep Extension", "PJR Pullover", "Reverse Nordic", "Copenhagen Plank",
    "Jefferson Curl", "Tibialis Raise", "Lu Raise", "Motorcycle Row", "Cross Body Lat Pull Around", "Sagittal Rear Delt Pull", "Contracted Front Raise",
    "Cuffed Cable Lateral Raise", "Descending Cable Lateral Raise", "Iliac Lat Pulldown", "Converging Chest Press", "Descending Converging Chest Press",
    "Preacher Hammer Curl", "Smith Machine JM Press",
  ];
  test.each(B)("%s is unmatched with any guess", (name) => {
    for (const g of [null, "machine", "dumbbell", "barbell", "none"] as const) expect(run(name, g).kind).toBe("unmatched");
  });

  test.each([
    ["Cable Romanian Deadlift", ["Romanian Deadlift (Barbell)", "Romanian Deadlift (Dumbbell)", "Cable Pull Through"]],
    ["Cable RDL", ["Romanian Deadlift (Barbell)", "Romanian Deadlift (Dumbbell)", "Cable Pull Through"]],
    ["Zercher Cable RDL", ["Romanian Deadlift (Barbell)", "Romanian Deadlift (Dumbbell)"]],
    ["B-Stance RDL", ["Romanian Deadlift (Barbell)", "Romanian Deadlift (Dumbbell)"]],
    ["Single Leg Cable RDL", ["Single Leg Romanian Deadlift (Barbell)", "Single Leg Romanian Deadlift (Dumbbell)"]],
    ["Kelso Shrug", ["Shrug (Barbell)", "Shrug (Dumbbell)"]], ["Trap Extension", ["Shrug (Barbell)", "Shrug (Dumbbell)"]],
    ["Cable Concentration Curl", ["Concentration Curl", "Single Arm Curl (Cable)"]],
    ["Machine Behind the Neck Press", ["Shoulder Press (Machine Plates)", "Overhead Press (Barbell)"]],
    ["Behind The Neck Press", ["Overhead Press (Barbell)"]],
    ["Smith Machine Split Squat", ["Split Squat (Dumbbell)", "Bulgarian Split Squat (Barbell)"]],
    ["Z Press", ["Overhead Press (Barbell)"]], ["Tate Press", ["Triceps Extension (Dumbbell)"]], ["Katana Extension", ["Overhead Triceps Extension (Cable)"]],
    ["Cross Body Tricep Extension", ["Triceps Extension (Cable)"]], ["PJR Pullover", ["Pullover (Dumbbell)"]],
    ["Sagittal Rear Delt Pull", ["Rear Delt Reverse Fly (Cable)"]], ["Lu Raise", ["Lateral Raise (Dumbbell)", "Front Raise (Dumbbell)"]],
    ["Preacher Hammer Curl", ["Preacher Curl (Dumbbell)", "Hammer Curl (Dumbbell)"]],
    ["Smith Machine JM Press", ["JM Press (Barbell)"]],
    ["Contracted Front Raise", ["Front Raise (Dumbbell)"]], ["Cuffed Cable Lateral Raise", ["Lateral Raise (Cable)"]],
    ["Descending Cable Lateral Raise", ["Lateral Raise (Cable)"]], ["Iliac Lat Pulldown", ["Lat Pulldown (Cable)"]],
    ["Converging Chest Press", ["Chest Press (Machine)"]], ["Descending Converging Chest Press", ["Chest Press (Machine)"]],
  ] as const)("%s lists %j among its candidates", (name, wanted) => {
    expect(candidates(name)).toEqual(expect.arrayContaining([...wanted]));
  });

  test.each([
    ["TNF Press", "Incline Bench Press (Smith Machine)"], ["Reverse Grip Incline Smith Press", "Incline Bench Press (Smith Machine)"],
    ["Supinated Incline Press", "Incline Bench Press (Smith Machine)"], ["Reverse Grip Bench Press", "Bench Press (Barbell)"],
    ["Larsen Press", "Bench Press (Barbell)"], ["Spoto Press", "Bench Press (Barbell)"], ["Pin Press", "Bench Press (Barbell)"],
    ["Guillotine Press", "Bench Press (Barbell)"], ["Snatch Grip Deadlift", "Deadlift (Barbell)"], ["Hatfield Squat", "Squat (Barbell)"],
    ["Smith Machine JM Press", "JM Press (Barbell)"], ["Cable Romanian Deadlift", "Romanian Deadlift (Barbell)"],
  ])("%s lists %s first", (name, title) => {
    expect(candidates(name)[0]).toBe(title);
  });

  test("a set-up word is no second exercise: Rope Hammer Curl still asks", () => {
    expect(optionsOf("Rope Hammer Curl")).toContain("Hammer Curl (Cable)");
  });
  test.each(["Wide Grip Lat Pulldown", "Single Arm Front Raise"])("%s is unmatched with its base movement first among the candidates", (name) => {
    expect(run(name).kind).toBe("unmatched");
    expect(candidates(name)[0]).toMatch(/^(Lat Pulldown|Front Raise) \(/);
  });
  test("a modifier word alone pulls in no unrelated movement", () => {
    for (const name of ["Reverse Nordic", "Behind The Neck Press", "Machine Behind the Neck Press", "Tibialis Raise", "Jefferson Curl"]) {
      for (const t of candidates(name)) expect(t).not.toMatch(/Reverse Curl|Reverse Lunge|Reverse Crunch|Behind the Back|Front Raise \(|Bicep Curl/);
    }
  });
  test("candidates still read RDL and other gym short names when searching", () => {
    expect(candidates("RDL")[0]).toMatch(/^Romanian Deadlift/);
    expect(candidates("OHP")[0]).toMatch(/^Overhead Press/);
  });
});

describe("B: how the set is performed does not block the base match", () => {
  test.each([
    ["Seated Leg Curl Lengthened Partials", null, "Seated Leg Curl (Machine)"], ["Seated Leg Curl Lengthened Partials", "machine", "Seated Leg Curl (Machine)"],
    ["Lengthened Partial Lat Pulldown", null, "Lat Pulldown (Cable)"], ["1.5 Rep Goblet Squat", null, "Goblet Squat"],
    ["Paused Bench Press", null, "Bench Press (Barbell)"], ["Slow Eccentric Leg Extension", null, "Leg Extension (Machine)"],
    ["Leg Extension Drop Set", null, "Leg Extension (Machine)"], ["Hack Squat Drop Sets", null, "Hack Squat (Machine)"],
  ] as const)("%s (%s) is matched to %s", (name, guess, title) => {
    expect(titleOf(name, guess)).toBe(title);
  });
  test.each(["Paused Squat", "Paused Squats", "Paused Barbell Squat", "Paused Back Squat"])("%s is Hevy's own pause squat", (name) => {
    expect(titleOf(name)).toBe("Pause Squat (Barbell)");
  });
  test.each(["Paused DB Squat", "Paused Goblet Squat"])("%s is not silently a squat without the pause", (name) => {
    expect(run(name).kind).not.toBe("matched");
  });
});

describe("names the reader gave on the real videos of this round", () => {
  test.each([
    ["Pec Dec", null, "Butterfly (Pec Deck)"], ["Pec Dec Fly", null, "Butterfly (Pec Deck)"], ["Reverse Pec Dec", null, "Rear Delt Reverse Fly (Machine)"],
    ["Tri Extension", "machine", "Triceps Extension (Machine)"], ["Bottom Half Range of Motion Calf Press", null, "Calf Press (Machine)"],
    ["Top Half Leg Press", null, "Leg Press (Machine)"],
  ] as const)("%s (%s) is matched to %s", (name, guess, title) => {
    expect(titleOf(name, guess)).toBe(title);
  });
  test("Reclining Curl asks with the seated incline curl", () => {
    expect(optionsOf("Reclining Curl")).toEqual(["Seated Incline Curl (Dumbbell)"]);
  });
  test("Banded 45s asks between the two hyperextensions", () => {
    expect(optionsOf("Banded 45s")).toEqual(["Back Extension (Hyperextension)", "Back Extension (Weighted Hyperextension)"]);
  });
  test("Half Kneeling is not a half-range word", () => {
    expect(titleOf("Half Kneeling Lat Pulldown")).not.toBe("Lat Pulldown (Cable)");
  });
});
