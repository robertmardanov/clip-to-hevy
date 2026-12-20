import { expect, test } from "vitest";
import { EquipmentCategory, ExerciseType, MuscleGroup } from "@/lib/schema";
import { equipmentLabel, muscleLabel, typeLabel } from "@/lib/labels";

test("shows plain words, not raw values", () => {
  expect(muscleLabel("upper_back")).toBe("Upper back");
  expect(equipmentLabel("dumbbell")).toBe("Dumbbell");
  expect(equipmentLabel("none")).toBe("No equipment");
  expect(typeLabel("bodyweight_assisted_reps")).toBe("Assisted bodyweight reps");
});

test("every Hevy value has a label without an underscore", () => {
  for (const v of MuscleGroup.options) expect(muscleLabel(v)).toMatch(/^[A-Z][a-z ]+$/);
  for (const v of EquipmentCategory.options) expect(equipmentLabel(v)).toMatch(/^[A-Z][a-z ]+$/);
  for (const v of ExerciseType.options) expect(typeLabel(v)).toMatch(/^[A-Z][A-Za-z ]+$/);
});

test("unknown values from Hevy still read plainly", () => {
  expect(muscleLabel("some_new_thing")).toBe("Some new thing");
});
