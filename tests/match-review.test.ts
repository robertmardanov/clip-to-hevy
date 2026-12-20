import { describe, expect, test } from "vitest";
import { matchExercise } from "@/lib/match";
import type { EquipmentCategory, TemplateLite } from "@/lib/schema";
import raw from "./fixtures/hevy-standard-templates.json";

const real = raw as TemplateLite[];

// Review of 97c5959: each name was silently matched to a title that drops or contradicts one of its words
// (input, equipment guess, the wrong title). Asked or unmatched is right; the wrong title must never be preselected.
// Left out: "Weighted/Assisted Chin Up" -> "Chin Up (Weighted/Assisted)", the right exercise, and "Flat Dumbbell/Barbell
// Bench Press" -> the flat bench press, which the brief makes the default bench (tested below); and "Paused Barbell Bench
// Press", "Paused Leg Press", "Paused Leg Extension", "Paused Split Squat": the niche round's owner request makes "paused"
// a how-the-set-is-performed word that does not block the base match (tests/match-niche.test.ts).
const WRONG: [string, EquipmentCategory | null, string][] = [
  ["Standing Cable Curl", null, "Standing Leg Curls"],
  ["Cable Calf Raise", null, "Seated Calf Raise"],
  ["Seated Cable Shoulder Press", null, "Seated Triceps Press"],
  ["Cable Leg Curl", null, "Standing Leg Curls"],
  ["Lying Cable Leg Curl", null, "Standing Leg Curls"],
  ["Cable Leg Extension", null, "Single Leg Extensions"],
  ["Cable Chest Fly", null, "Seated Chest Flys (Cable)"],
  ["Seated Barbell Calf Raise", null, "Standing Calf Raise (Barbell)"],
  ["Seated Smith Machine Calf Raise", null, "Standing Calf Raise (Smith)"],
  ["Smith Machine Seated Calf Raise", null, "Standing Calf Raise (Smith)"],
  ["Barbell Seated Calf Raise", null, "Standing Calf Raise (Barbell)"],
  ["Decline Machine Chest Press", null, "Chest Press (Machine)"],
  ["Single Arm Chest Supported Row", null, "Single Arm Cable Row"],
  ["Chest Supported Single Arm Row", null, "Single Arm Cable Row"],
  ["Vertical Leg Press", null, "Leg Press (Machine)"],
  ["Single Arm Landmine Row", null, "Single Arm Cable Row"],
  ["Barbell Split Squat", null, "Bulgarian Split Squat (Barbell)"],
  ["Single Arm Barbell Row", null, "Bent Over Row (Barbell)"],
  ["One Arm Barbell Row", null, "Bent Over Row (Barbell)"],
  ["Single Arm Leg Press", null, "Single Leg Press (Machine)"],
  ["Single Leg Lateral Raise", null, "Lateral Leg Raises"],
  ["Single Leg Tricep Extension", null, "Single Leg Extensions"],
  ["Reverse Leg Press", null, "Leg Press (Machine)"],
  ["Reverse Leg Extension", null, "Leg Extension (Machine)"],
  ["Reverse Split Squat", null, "Split Squat (Dumbbell)"],
  ["Incline Leg Press", null, "Leg Press (Machine)"],
  ["Incline Leg Extension", null, "Leg Extension (Machine)"],
  ["Incline Split Squat", null, "Split Squat (Dumbbell)"],
  ["Decline Leg Press", null, "Leg Press (Machine)"],
  ["Decline Leg Extension", null, "Leg Extension (Machine)"],
  ["Decline Split Squat", null, "Split Squat (Dumbbell)"],
  ["Kneeling Leg Press", null, "Leg Press (Machine)"],
  ["Kneeling Leg Extension", null, "Leg Extension (Machine)"],
  ["Kneeling Split Squat", null, "Split Squat (Dumbbell)"],
  ["Weighted Leg Press", null, "Leg Press (Machine)"],
  ["Weighted Leg Extension", null, "Leg Extension (Machine)"],
  ["Weighted Split Squat", null, "Split Squat (Dumbbell)"],
  ["Assisted Leg Press", null, "Leg Press (Machine)"],
  ["Assisted Leg Extension", null, "Leg Extension (Machine)"],
  ["Assisted Split Squat", null, "Split Squat (Dumbbell)"],
  ["Deficit Leg Press", null, "Leg Press (Machine)"],
  ["Deficit Leg Extension", null, "Leg Extension (Machine)"],
  ["Deficit Split Squat", null, "Split Squat (Dumbbell)"],
  ["Tempo Leg Press", null, "Leg Press (Machine)"],
  ["Tempo Leg Extension", null, "Leg Extension (Machine)"],
  ["Tempo Split Squat", null, "Split Squat (Dumbbell)"],
  ["Front Leg Press", null, "Leg Press (Machine)"],
  ["Front Leg Extension", null, "Leg Extension (Machine)"],
  ["Rear Leg Press", null, "Leg Press (Machine)"],
  ["Rear Leg Extension", null, "Leg Extension (Machine)"],
  ["Rear Split Squat", null, "Split Squat (Dumbbell)"],
  ["Lateral Leg Press", null, "Leg Press (Machine)"],
  ["Lateral Leg Extension", null, "Leg Extension (Machine)"],
  ["Sumo Leg Press", null, "Leg Press (Machine)"],
  ["Sumo Leg Extension", null, "Leg Extension (Machine)"],
  ["Goblet Leg Press", null, "Leg Press (Machine)"],
  ["Goblet Leg Extension", null, "Leg Extension (Machine)"],
  ["Hack Leg Press", null, "Leg Press (Machine)"],
  ["Hack Leg Extension", null, "Leg Extension (Machine)"],
  ["Landmine Leg Press", null, "Leg Press (Machine)"],
  ["Landmine Leg Press", "barbell", "Leg Press (Machine)"],
  ["Landmine Leg Extension", null, "Leg Extension (Machine)"],
  ["Landmine Leg Extension", "barbell", "Leg Extension (Machine)"],
  ["Landmine Split Squat", null, "Split Squat (Dumbbell)"],
  ["Landmine Split Squat", "barbell", "Split Squat (Dumbbell)"],
  ["Cable Calf Raise", "machine", "Seated Calf Raise"],
  ["Cable Leg Curl", "machine", "Standing Leg Curls"],
  ["Cable Leg Extension", "machine", "Single Leg Extensions"],
  ["Flat Leg Press", null, "Leg Press (Machine)"],
  ["Flat Leg Extension", null, "Leg Extension (Machine)"],
  ["Flat Split Squat", null, "Split Squat (Dumbbell)"],
  ["Single Split Squat", null, "Split Squat (Dumbbell)"],
  ["Bulgarian Leg Press", null, "Leg Press (Machine)"],
  ["Bulgarian Leg Extension", null, "Leg Extension (Machine)"],
  ["Walking Leg Press", null, "Leg Press (Machine)"],
  ["Walking Leg Extension", null, "Leg Extension (Machine)"],
  ["Walking Split Squat", null, "Split Squat (Dumbbell)"],
  ["Sissy Leg Press", null, "Leg Press (Machine)"],
  ["Sissy Leg Extension", null, "Leg Extension (Machine)"],
  ["Jefferson Leg Press", null, "Leg Press (Machine)"],
  ["Jefferson Leg Extension", null, "Leg Extension (Machine)"],
  ["Jefferson Split Squat", null, "Split Squat (Dumbbell)"],
  ["Spider Leg Press", null, "Leg Press (Machine)"],
  ["Spider Leg Extension", null, "Leg Extension (Machine)"],
  ["Spider Split Squat", null, "Split Squat (Dumbbell)"],
  ["Preacher Leg Press", null, "Leg Press (Machine)"],
  ["Preacher Leg Extension", null, "Leg Extension (Machine)"],
  ["Preacher Split Squat", null, "Split Squat (Dumbbell)"],
  ["Hammer Leg Press", null, "Leg Press (Machine)"],
  ["Hammer Leg Extension", null, "Leg Extension (Machine)"],
  ["Hammer Split Squat", null, "Split Squat (Dumbbell)"],
  ["Concentration Leg Press", null, "Leg Press (Machine)"],
  ["Concentration Leg Extension", null, "Leg Extension (Machine)"],
  ["Concentration Split Squat", null, "Split Squat (Dumbbell)"],
  ["Bayesian Leg Press", null, "Leg Press (Machine)"],
  ["Bayesian Leg Extension", null, "Leg Extension (Machine)"],
  ["Bayesian Split Squat", null, "Split Squat (Dumbbell)"],
  ["Pendlay Leg Press", null, "Leg Press (Machine)"],
  ["Pendlay Leg Extension", null, "Leg Extension (Machine)"],
  ["Pendlay Split Squat", null, "Split Squat (Dumbbell)"],
  ["Meadows Leg Press", null, "Leg Press (Machine)"],
  ["Meadows Leg Extension", null, "Leg Extension (Machine)"],
  ["Meadows Split Squat", null, "Split Squat (Dumbbell)"],
  ["Seal Leg Press", null, "Leg Press (Machine)"],
  ["Seal Leg Extension", null, "Leg Extension (Machine)"],
  ["Seal Split Squat", null, "Split Squat (Dumbbell)"],
  ["Staggered Leg Press", null, "Leg Press (Machine)"],
  ["Staggered Leg Extension", null, "Leg Extension (Machine)"],
  ["Staggered Split Squat", null, "Split Squat (Dumbbell)"],
  ["Split Leg Press", null, "Leg Press (Machine)"],
  ["Split Leg Extension", null, "Leg Extension (Machine)"],
  ["Cossack Leg Press", null, "Leg Press (Machine)"],
  ["Cossack Leg Extension", null, "Leg Extension (Machine)"],
  ["Cossack Split Squat", null, "Split Squat (Dumbbell)"],
  ["Nordic Leg Press", null, "Leg Press (Machine)"],
  ["Nordic Leg Extension", null, "Leg Extension (Machine)"],
  ["Nordic Split Squat", null, "Split Squat (Dumbbell)"],
  ["Copenhagen Leg Press", null, "Leg Press (Machine)"],
  ["Copenhagen Leg Extension", null, "Leg Extension (Machine)"],
  ["Copenhagen Split Squat", null, "Split Squat (Dumbbell)"],
  ["Rdl Leg Press", null, "Leg Press (Machine)"],
  ["Rdl Leg Extension", null, "Leg Extension (Machine)"],
  ["Rdl Split Squat", null, "Split Squat (Dumbbell)"],
  ["Single Arm Dumbbell Split Squat", null, "Split Squat (Dumbbell)"],
  ["Single Arm Dumbbell Split Squat", "dumbbell", "Split Squat (Dumbbell)"],
  ["Single Arm Barbell Glute Bridge", null, "Glute Bridge (Barbell)"],
  ["Single Arm Barbell Glute Bridge", "barbell", "Glute Bridge (Barbell)"],
  ["Single Arm Cable Leg Extension", null, "Single Leg Extensions"],
  ["Single Arm Cable Leg Extension", "machine", "Single Leg Extensions"],
  ["Single Arm Cable Bench Press", null, "Bench Press (Cable)"],
  ["Single Arm Cable Bench Press", "machine", "Bench Press (Cable)"],
  ["Single Arm Machine Bench Press", null, "Bench Press (Smith Machine)"],
  ["Single Arm Machine Bench Press", "machine", "Bench Press (Smith Machine)"],
  ["Single Arm Machine Chest Press", null, "Chest Press (Machine)"],
  ["Single Arm Machine Chest Press", "machine", "Chest Press (Machine)"],
  ["Single Arm Smith Machine Calf Raise", null, "Standing Calf Raise (Smith)"],
  ["Single Arm Smith Machine Calf Raise", "machine", "Standing Calf Raise (Smith)"],
  ["Single Arm Smith Machine Bench Press", null, "Bench Press (Smith Machine)"],
  ["Single Arm Smith Machine Bench Press", "machine", "Bench Press (Smith Machine)"],
  ["Single Leg Dumbbell Raise", null, "Single Leg Standing Calf Raise (Dumbbell)"],
  ["Single Leg Dumbbell Raise", "dumbbell", "Single Leg Standing Calf Raise (Dumbbell)"],
  ["Single Leg Barbell Raise", null, "Single Leg Standing Calf Raise (Barbell)"],
  ["Single Leg Barbell Raise", "barbell", "Single Leg Standing Calf Raise (Barbell)"],
  ["Single Leg Cable Extension", null, "Single Leg Extensions"],
  ["Single Leg Cable Extension", "machine", "Single Leg Extensions"],
  ["Single Leg Cable Leg Extension", null, "Single Leg Extensions"],
  ["Single Leg Cable Leg Extension", "machine", "Single Leg Extensions"],
  ["Single Leg Cable Tricep Extension", null, "Single Leg Extensions"],
  ["Single Leg Cable Tricep Extension", "machine", "Single Leg Extensions"],
  ["Reverse Dumbbell Leg Curl", null, "Reverse Curl (Dumbbell)"],
  ["Reverse Dumbbell Leg Curl", "dumbbell", "Reverse Curl (Dumbbell)"],
  ["Reverse Dumbbell Bench Press", null, "Bench Press (Dumbbell)"],
  ["Reverse Dumbbell Bench Press", "dumbbell", "Bench Press (Dumbbell)"],
  ["Reverse Dumbbell Split Squat", null, "Split Squat (Dumbbell)"],
  ["Reverse Dumbbell Split Squat", "dumbbell", "Split Squat (Dumbbell)"],
  ["Reverse Barbell Bench Press", null, "Bench Press (Barbell)"],
  ["Reverse Barbell Bench Press", "barbell", "Bench Press (Barbell)"],
  ["Reverse Barbell Glute Bridge", null, "Glute Bridge (Barbell)"],
  ["Reverse Barbell Glute Bridge", "barbell", "Glute Bridge (Barbell)"],
  ["Reverse Cable Calf Raise", null, "Seated Calf Raise"],
  ["Reverse Cable Calf Raise", "machine", "Seated Calf Raise"],
  ["Reverse Cable Tricep Extension", null, "Triceps Extension (Cable)"],
  ["Reverse Cable Tricep Extension", "machine", "Triceps Extension (Cable)"],
  ["Reverse Machine Leg Press", null, "Leg Press (Machine)"],
  ["Reverse Machine Leg Press", "machine", "Leg Press (Machine)"],
  ["Reverse Machine Chest Press", null, "Chest Press (Machine)"],
  ["Reverse Machine Chest Press", "machine", "Chest Press (Machine)"],
  ["Reverse Smith Machine Bench Press", null, "Bench Press (Smith Machine)"],
  ["Reverse Smith Machine Bench Press", "machine", "Bench Press (Smith Machine)"],
  ["Incline Dumbbell Shoulder Press", null, "Shoulder Press (Dumbbell)"],
  ["Incline Dumbbell Shoulder Press", "dumbbell", "Shoulder Press (Dumbbell)"],
  ["Incline Dumbbell Split Squat", null, "Split Squat (Dumbbell)"],
  ["Incline Dumbbell Split Squat", "dumbbell", "Split Squat (Dumbbell)"],
  ["Incline Barbell Glute Bridge", null, "Glute Bridge (Barbell)"],
  ["Incline Barbell Glute Bridge", "barbell", "Glute Bridge (Barbell)"],
  ["Incline Cable Calf Raise", null, "Seated Calf Raise"],
  ["Incline Cable Calf Raise", "machine", "Seated Calf Raise"],
  ["Incline Cable Leg Curl", null, "Standing Leg Curls"],
  ["Incline Cable Leg Curl", "machine", "Standing Leg Curls"],
  ["Incline Cable Bench Press", null, "Bench Press (Cable)"],
  ["Incline Cable Bench Press", "machine", "Bench Press (Cable)"],
  ["Incline Cable Tricep Extension", null, "Triceps Extension (Cable)"],
  ["Incline Cable Tricep Extension", "machine", "Triceps Extension (Cable)"],
  ["Incline Machine Leg Press", null, "Leg Press (Machine)"],
  ["Incline Machine Leg Press", "machine", "Leg Press (Machine)"],
  ["Decline Dumbbell Shoulder Press", null, "Shoulder Press (Dumbbell)"],
  ["Decline Dumbbell Shoulder Press", "dumbbell", "Shoulder Press (Dumbbell)"],
  ["Decline Dumbbell Split Squat", null, "Split Squat (Dumbbell)"],
  ["Decline Dumbbell Split Squat", "dumbbell", "Split Squat (Dumbbell)"],
  ["Decline Barbell Glute Bridge", null, "Glute Bridge (Barbell)"],
  ["Decline Barbell Glute Bridge", "barbell", "Glute Bridge (Barbell)"],
  ["Decline Cable Calf Raise", null, "Seated Calf Raise"],
  ["Decline Cable Calf Raise", "machine", "Seated Calf Raise"],
  ["Decline Cable Leg Curl", null, "Standing Leg Curls"],
  ["Decline Cable Leg Curl", "machine", "Standing Leg Curls"],
  ["Decline Cable Bench Press", null, "Bench Press (Cable)"],
  ["Decline Cable Bench Press", "machine", "Bench Press (Cable)"],
  ["Decline Cable Tricep Extension", null, "Triceps Extension (Cable)"],
  ["Decline Cable Tricep Extension", "machine", "Triceps Extension (Cable)"],
  ["Decline Machine Leg Press", null, "Leg Press (Machine)"],
  ["Decline Machine Leg Press", "machine", "Leg Press (Machine)"],
  ["Decline Machine Chest Press", "machine", "Chest Press (Machine)"],
  ["Seated Barbell Calf Raise", "barbell", "Standing Calf Raise (Barbell)"],
  ["Seated Cable Press", null, "Seated Triceps Press"],
  ["Seated Cable Press", "machine", "Seated Triceps Press"],
  ["Seated Cable Raise", null, "Seated Calf Raise"],
  ["Seated Cable Raise", "machine", "Seated Calf Raise"],
  ["Seated Cable Calf Raise", null, "Seated Calf Raise"],
  ["Seated Cable Calf Raise", "machine", "Seated Calf Raise"],
  ["Seated Cable Leg Press", null, "Seated Triceps Press"],
  ["Seated Cable Leg Press", "machine", "Seated Triceps Press"],
  ["Seated Cable Leg Curl", null, "Standing Leg Curls"],
  ["Seated Cable Leg Curl", "machine", "Standing Leg Curls"],
  ["Seated Cable Leg Extension", null, "Single Leg Extensions"],
  ["Seated Cable Leg Extension", "machine", "Single Leg Extensions"],
  ["Seated Cable Shoulder Press", "machine", "Seated Triceps Press"],
  ["Seated Machine Leg Extension", null, "Leg Extension (Machine)"],
  ["Seated Machine Leg Extension", "machine", "Leg Extension (Machine)"],
  ["Seated Smith Machine Calf Raise", "machine", "Standing Calf Raise (Smith)"],
  ["Standing Cable Curl", "machine", "Standing Leg Curls"],
  ["Standing Cable Leg Curl", null, "Standing Leg Curls"],
  ["Standing Cable Leg Curl", "machine", "Standing Leg Curls"],
  ["Lying Cable Calf Raise", null, "Seated Calf Raise"],
  ["Lying Cable Calf Raise", "machine", "Seated Calf Raise"],
  ["Lying Cable Leg Curl", "machine", "Standing Leg Curls"],
  ["Lying Cable Leg Extension", null, "Single Leg Extensions"],
  ["Lying Cable Leg Extension", "machine", "Single Leg Extensions"],
  ["Lying Machine Leg Extension", null, "Leg Extension (Machine)"],
  ["Lying Machine Leg Extension", "machine", "Leg Extension (Machine)"],
  ["Kneeling Dumbbell Bench Press", null, "Bench Press (Dumbbell)"],
  ["Kneeling Dumbbell Bench Press", "dumbbell", "Bench Press (Dumbbell)"],
  ["Kneeling Dumbbell Split Squat", null, "Split Squat (Dumbbell)"],
  ["Kneeling Dumbbell Split Squat", "dumbbell", "Split Squat (Dumbbell)"],
  ["Kneeling Barbell Bench Press", null, "Bench Press (Barbell)"],
  ["Kneeling Barbell Bench Press", "barbell", "Bench Press (Barbell)"],
  ["Kneeling Barbell Glute Bridge", null, "Glute Bridge (Barbell)"],
  ["Kneeling Barbell Glute Bridge", "barbell", "Glute Bridge (Barbell)"],
  ["Kneeling Cable Calf Raise", null, "Seated Calf Raise"],
  ["Kneeling Cable Calf Raise", "machine", "Seated Calf Raise"],
  ["Kneeling Cable Leg Curl", null, "Standing Leg Curls"],
  ["Kneeling Cable Leg Curl", "machine", "Standing Leg Curls"],
  ["Kneeling Cable Tricep Extension", null, "Triceps Extension (Cable)"],
  ["Kneeling Cable Tricep Extension", "machine", "Triceps Extension (Cable)"],
  ["Kneeling Machine Leg Press", null, "Leg Press (Machine)"],
  ["Kneeling Machine Leg Press", "machine", "Leg Press (Machine)"],
  ["Kneeling Machine Chest Press", null, "Chest Press (Machine)"],
  ["Kneeling Machine Chest Press", "machine", "Chest Press (Machine)"],
  ["Kneeling Smith Machine Bench Press", null, "Bench Press (Smith Machine)"],
  ["Kneeling Smith Machine Bench Press", "machine", "Bench Press (Smith Machine)"],
  ["Front Dumbbell Bench Press", null, "Bench Press (Dumbbell)"],
  ["Front Dumbbell Bench Press", "dumbbell", "Bench Press (Dumbbell)"],
  ["Front Dumbbell Split Squat", null, "Split Squat (Dumbbell)"],
  ["Front Dumbbell Split Squat", "dumbbell", "Split Squat (Dumbbell)"],
  ["Front Barbell Bench Press", null, "Bench Press (Barbell)"],
  ["Front Barbell Bench Press", "barbell", "Bench Press (Barbell)"],
  ["Front Barbell Glute Bridge", null, "Glute Bridge (Barbell)"],
  ["Front Barbell Glute Bridge", "barbell", "Glute Bridge (Barbell)"],
  ["Front Cable Leg Curl", null, "Standing Leg Curls"],
  ["Front Cable Leg Curl", "machine", "Standing Leg Curls"],
  ["Front Cable Tricep Extension", null, "Triceps Extension (Cable)"],
  ["Front Cable Tricep Extension", "machine", "Triceps Extension (Cable)"],
  ["Front Machine Leg Press", null, "Leg Press (Machine)"],
  ["Front Machine Leg Press", "machine", "Leg Press (Machine)"],
  ["Front Machine Chest Press", null, "Chest Press (Machine)"],
  ["Front Machine Chest Press", "machine", "Chest Press (Machine)"],
  ["Front Smith Machine Bench Press", null, "Bench Press (Smith Machine)"],
  ["Front Smith Machine Bench Press", "machine", "Bench Press (Smith Machine)"],
  ["Sumo Dumbbell Bench Press", null, "Bench Press (Dumbbell)"],
  ["Sumo Dumbbell Bench Press", "dumbbell", "Bench Press (Dumbbell)"],
  ["Sumo Barbell Bench Press", null, "Bench Press (Barbell)"],
  ["Sumo Barbell Bench Press", "barbell", "Bench Press (Barbell)"],
  ["Sumo Barbell Split Squat", null, "Sumo Squat (Barbell)"],
  ["Sumo Barbell Split Squat", "barbell", "Sumo Squat (Barbell)"],
  ["Sumo Barbell Glute Bridge", null, "Glute Bridge (Barbell)"],
  ["Sumo Barbell Glute Bridge", "barbell", "Glute Bridge (Barbell)"],
  ["Sumo Cable Calf Raise", null, "Seated Calf Raise"],
  ["Sumo Cable Calf Raise", "machine", "Seated Calf Raise"],
  ["Sumo Cable Leg Curl", null, "Standing Leg Curls"],
  ["Sumo Cable Leg Curl", "machine", "Standing Leg Curls"],
  ["Sumo Cable Tricep Extension", null, "Triceps Extension (Cable)"],
  ["Sumo Cable Tricep Extension", "machine", "Triceps Extension (Cable)"],
  ["Sumo Machine Leg Press", null, "Leg Press (Machine)"],
  ["Sumo Machine Leg Press", "machine", "Leg Press (Machine)"],
  ["Sumo Machine Chest Press", null, "Chest Press (Machine)"],
  ["Sumo Machine Chest Press", "machine", "Chest Press (Machine)"],
  ["Sumo Smith Machine Bench Press", null, "Bench Press (Smith Machine)"],
  ["Sumo Smith Machine Bench Press", "machine", "Bench Press (Smith Machine)"],
  ["Dumbbell Single Arm Split Squat", null, "Split Squat (Dumbbell)"],
  ["Dumbbell Single Arm Split Squat", "dumbbell", "Split Squat (Dumbbell)"],
  ["Dumbbell Single Leg Raise", null, "Single Leg Standing Calf Raise (Dumbbell)"],
  ["Dumbbell Single Leg Raise", "dumbbell", "Single Leg Standing Calf Raise (Dumbbell)"],
  ["Dumbbell Reverse Leg Curl", null, "Reverse Curl (Dumbbell)"],
  ["Dumbbell Reverse Leg Curl", "dumbbell", "Reverse Curl (Dumbbell)"],
  ["Dumbbell Reverse Bench Press", null, "Bench Press (Dumbbell)"],
  ["Dumbbell Reverse Bench Press", "dumbbell", "Bench Press (Dumbbell)"],
  ["Dumbbell Reverse Split Squat", null, "Split Squat (Dumbbell)"],
  ["Dumbbell Reverse Split Squat", "dumbbell", "Split Squat (Dumbbell)"],
  ["Dumbbell Incline Shoulder Press", null, "Shoulder Press (Dumbbell)"],
  ["Dumbbell Incline Shoulder Press", "dumbbell", "Shoulder Press (Dumbbell)"],
  ["Dumbbell Incline Split Squat", null, "Split Squat (Dumbbell)"],
  ["Dumbbell Incline Split Squat", "dumbbell", "Split Squat (Dumbbell)"],
  ["Dumbbell Decline Shoulder Press", null, "Shoulder Press (Dumbbell)"],
  ["Dumbbell Decline Shoulder Press", "dumbbell", "Shoulder Press (Dumbbell)"],
  ["Dumbbell Decline Split Squat", null, "Split Squat (Dumbbell)"],
  ["Dumbbell Decline Split Squat", "dumbbell", "Split Squat (Dumbbell)"],
  ["Dumbbell Kneeling Bench Press", null, "Bench Press (Dumbbell)"],
  ["Dumbbell Kneeling Bench Press", "dumbbell", "Bench Press (Dumbbell)"],
  ["Dumbbell Kneeling Split Squat", null, "Split Squat (Dumbbell)"],
  ["Dumbbell Kneeling Split Squat", "dumbbell", "Split Squat (Dumbbell)"],
  ["Dumbbell Front Bench Press", null, "Bench Press (Dumbbell)"],
  ["Dumbbell Front Bench Press", "dumbbell", "Bench Press (Dumbbell)"],
  ["Dumbbell Front Split Squat", null, "Split Squat (Dumbbell)"],
  ["Dumbbell Front Split Squat", "dumbbell", "Split Squat (Dumbbell)"],
  ["Dumbbell Sumo Bench Press", null, "Bench Press (Dumbbell)"],
  ["Dumbbell Sumo Bench Press", "dumbbell", "Bench Press (Dumbbell)"],
  ["Barbell Single Arm Glute Bridge", null, "Glute Bridge (Barbell)"],
  ["Barbell Single Arm Glute Bridge", "barbell", "Glute Bridge (Barbell)"],
  ["Barbell Single Leg Raise", null, "Single Leg Standing Calf Raise (Barbell)"],
  ["Barbell Single Leg Raise", "barbell", "Single Leg Standing Calf Raise (Barbell)"],
  ["Barbell Reverse Bench Press", null, "Bench Press (Barbell)"],
  ["Barbell Reverse Bench Press", "barbell", "Bench Press (Barbell)"],
  ["Barbell Reverse Glute Bridge", null, "Glute Bridge (Barbell)"],
  ["Barbell Reverse Glute Bridge", "barbell", "Glute Bridge (Barbell)"],
  ["Barbell Incline Glute Bridge", null, "Glute Bridge (Barbell)"],
  ["Barbell Incline Glute Bridge", "barbell", "Glute Bridge (Barbell)"],
  ["Barbell Decline Glute Bridge", null, "Glute Bridge (Barbell)"],
  ["Barbell Decline Glute Bridge", "barbell", "Glute Bridge (Barbell)"],
  ["Barbell Seated Calf Raise", "barbell", "Standing Calf Raise (Barbell)"],
  ["Barbell Kneeling Bench Press", null, "Bench Press (Barbell)"],
  ["Barbell Kneeling Bench Press", "barbell", "Bench Press (Barbell)"],
  ["Barbell Kneeling Glute Bridge", null, "Glute Bridge (Barbell)"],
  ["Barbell Kneeling Glute Bridge", "barbell", "Glute Bridge (Barbell)"],
  ["Barbell Front Bench Press", null, "Bench Press (Barbell)"],
  ["Barbell Front Bench Press", "barbell", "Bench Press (Barbell)"],
  ["Barbell Front Glute Bridge", null, "Glute Bridge (Barbell)"],
  ["Barbell Front Glute Bridge", "barbell", "Glute Bridge (Barbell)"],
  ["Barbell Sumo Bench Press", null, "Bench Press (Barbell)"],
  ["Barbell Sumo Bench Press", "barbell", "Bench Press (Barbell)"],
  ["Barbell Sumo Split Squat", null, "Sumo Squat (Barbell)"],
  ["Barbell Sumo Split Squat", "barbell", "Sumo Squat (Barbell)"],
  ["Barbell Sumo Glute Bridge", null, "Glute Bridge (Barbell)"],
  ["Barbell Sumo Glute Bridge", "barbell", "Glute Bridge (Barbell)"],
  ["Cable Single Arm Leg Extension", null, "Single Leg Extensions"],
  ["Cable Single Arm Leg Extension", "machine", "Single Leg Extensions"],
  ["Cable Single Arm Bench Press", null, "Bench Press (Cable)"],
  ["Cable Single Arm Bench Press", "machine", "Bench Press (Cable)"],
  ["Cable Single Leg Extension", null, "Single Leg Extensions"],
  ["Cable Single Leg Extension", "machine", "Single Leg Extensions"],
  ["Cable Single Leg Leg Extension", null, "Single Leg Extensions"],
  ["Cable Single Leg Leg Extension", "machine", "Single Leg Extensions"],
  ["Cable Single Leg Tricep Extension", null, "Single Leg Extensions"],
  ["Cable Single Leg Tricep Extension", "machine", "Single Leg Extensions"],
  ["Cable Reverse Calf Raise", null, "Seated Calf Raise"],
  ["Cable Reverse Calf Raise", "machine", "Seated Calf Raise"],
  ["Cable Reverse Tricep Extension", null, "Triceps Extension (Cable)"],
  ["Cable Reverse Tricep Extension", "machine", "Triceps Extension (Cable)"],
  ["Cable Incline Calf Raise", null, "Seated Calf Raise"],
  ["Cable Incline Calf Raise", "machine", "Seated Calf Raise"],
  ["Cable Incline Leg Curl", null, "Standing Leg Curls"],
  ["Cable Incline Leg Curl", "machine", "Standing Leg Curls"],
  ["Cable Incline Bench Press", null, "Bench Press (Cable)"],
  ["Cable Incline Bench Press", "machine", "Bench Press (Cable)"],
  ["Cable Incline Tricep Extension", null, "Triceps Extension (Cable)"],
  ["Cable Incline Tricep Extension", "machine", "Triceps Extension (Cable)"],
  ["Cable Decline Calf Raise", null, "Seated Calf Raise"],
  ["Cable Decline Calf Raise", "machine", "Seated Calf Raise"],
  ["Cable Decline Leg Curl", null, "Standing Leg Curls"],
  ["Cable Decline Leg Curl", "machine", "Standing Leg Curls"],
  ["Cable Decline Bench Press", null, "Bench Press (Cable)"],
  ["Cable Decline Bench Press", "machine", "Bench Press (Cable)"],
  ["Cable Decline Tricep Extension", null, "Triceps Extension (Cable)"],
  ["Cable Decline Tricep Extension", "machine", "Triceps Extension (Cable)"],
  ["Cable Seated Press", null, "Seated Triceps Press"],
  ["Cable Seated Press", "machine", "Seated Triceps Press"],
  ["Cable Seated Raise", null, "Seated Calf Raise"],
  ["Cable Seated Raise", "machine", "Seated Calf Raise"],
  ["Cable Seated Calf Raise", null, "Seated Calf Raise"],
  ["Cable Seated Calf Raise", "machine", "Seated Calf Raise"],
  ["Cable Seated Leg Press", null, "Seated Triceps Press"],
  ["Cable Seated Leg Press", "machine", "Seated Triceps Press"],
  ["Cable Seated Leg Curl", null, "Standing Leg Curls"],
  ["Cable Seated Leg Curl", "machine", "Standing Leg Curls"],
  ["Cable Seated Leg Extension", null, "Single Leg Extensions"],
  ["Cable Seated Leg Extension", "machine", "Single Leg Extensions"],
  ["Cable Seated Shoulder Press", null, "Seated Triceps Press"],
  ["Cable Seated Shoulder Press", "machine", "Seated Triceps Press"],
  ["Cable Standing Curl", null, "Standing Leg Curls"],
  ["Cable Standing Curl", "machine", "Standing Leg Curls"],
  ["Cable Standing Leg Curl", null, "Standing Leg Curls"],
  ["Cable Standing Leg Curl", "machine", "Standing Leg Curls"],
  ["Cable Lying Calf Raise", null, "Seated Calf Raise"],
  ["Cable Lying Calf Raise", "machine", "Seated Calf Raise"],
  ["Cable Lying Leg Curl", null, "Standing Leg Curls"],
  ["Cable Lying Leg Curl", "machine", "Standing Leg Curls"],
  ["Cable Lying Leg Extension", null, "Single Leg Extensions"],
  ["Cable Lying Leg Extension", "machine", "Single Leg Extensions"],
  ["Cable Kneeling Calf Raise", null, "Seated Calf Raise"],
  ["Cable Kneeling Calf Raise", "machine", "Seated Calf Raise"],
  ["Cable Kneeling Leg Curl", null, "Standing Leg Curls"],
  ["Cable Kneeling Leg Curl", "machine", "Standing Leg Curls"],
  ["Cable Kneeling Tricep Extension", null, "Triceps Extension (Cable)"],
  ["Cable Kneeling Tricep Extension", "machine", "Triceps Extension (Cable)"],
  ["Cable Front Leg Curl", null, "Standing Leg Curls"],
  ["Cable Front Leg Curl", "machine", "Standing Leg Curls"],
  ["Cable Front Tricep Extension", null, "Triceps Extension (Cable)"],
  ["Cable Front Tricep Extension", "machine", "Triceps Extension (Cable)"],
  ["Cable Sumo Calf Raise", null, "Seated Calf Raise"],
  ["Cable Sumo Calf Raise", "machine", "Seated Calf Raise"],
  ["Cable Sumo Leg Curl", null, "Standing Leg Curls"],
  ["Cable Sumo Leg Curl", "machine", "Standing Leg Curls"],
  ["Cable Sumo Tricep Extension", null, "Triceps Extension (Cable)"],
  ["Cable Sumo Tricep Extension", "machine", "Triceps Extension (Cable)"],
  ["Machine Single Arm Bench Press", null, "Bench Press (Smith Machine)"],
  ["Machine Single Arm Bench Press", "machine", "Bench Press (Smith Machine)"],
  ["Machine Single Arm Chest Press", null, "Chest Press (Machine)"],
  ["Machine Single Arm Chest Press", "machine", "Chest Press (Machine)"],
  ["Machine Reverse Leg Press", null, "Leg Press (Machine)"],
  ["Machine Reverse Leg Press", "machine", "Leg Press (Machine)"],
  ["Machine Reverse Chest Press", null, "Chest Press (Machine)"],
  ["Machine Reverse Chest Press", "machine", "Chest Press (Machine)"],
  ["Machine Incline Leg Press", null, "Leg Press (Machine)"],
  ["Machine Incline Leg Press", "machine", "Leg Press (Machine)"],
  ["Machine Decline Leg Press", null, "Leg Press (Machine)"],
  ["Machine Decline Leg Press", "machine", "Leg Press (Machine)"],
  ["Machine Decline Chest Press", null, "Chest Press (Machine)"],
  ["Machine Decline Chest Press", "machine", "Chest Press (Machine)"],
  ["Machine Seated Leg Extension", null, "Leg Extension (Machine)"],
  ["Machine Seated Leg Extension", "machine", "Leg Extension (Machine)"],
  ["Machine Lying Leg Extension", null, "Leg Extension (Machine)"],
  ["Machine Lying Leg Extension", "machine", "Leg Extension (Machine)"],
  ["Machine Kneeling Leg Press", null, "Leg Press (Machine)"],
  ["Machine Kneeling Leg Press", "machine", "Leg Press (Machine)"],
  ["Machine Kneeling Chest Press", null, "Chest Press (Machine)"],
  ["Machine Kneeling Chest Press", "machine", "Chest Press (Machine)"],
  ["Machine Front Leg Press", null, "Leg Press (Machine)"],
  ["Machine Front Leg Press", "machine", "Leg Press (Machine)"],
  ["Machine Front Chest Press", null, "Chest Press (Machine)"],
  ["Machine Front Chest Press", "machine", "Chest Press (Machine)"],
  ["Machine Sumo Leg Press", null, "Leg Press (Machine)"],
  ["Machine Sumo Leg Press", "machine", "Leg Press (Machine)"],
  ["Machine Sumo Chest Press", null, "Chest Press (Machine)"],
  ["Machine Sumo Chest Press", "machine", "Chest Press (Machine)"],
  ["Smith Machine Single Arm Calf Raise", null, "Standing Calf Raise (Smith)"],
  ["Smith Machine Single Arm Calf Raise", "machine", "Standing Calf Raise (Smith)"],
  ["Smith Machine Single Arm Bench Press", null, "Bench Press (Smith Machine)"],
  ["Smith Machine Single Arm Bench Press", "machine", "Bench Press (Smith Machine)"],
  ["Smith Machine Reverse Bench Press", null, "Bench Press (Smith Machine)"],
  ["Smith Machine Reverse Bench Press", "machine", "Bench Press (Smith Machine)"],
  ["Smith Machine Seated Calf Raise", "machine", "Standing Calf Raise (Smith)"],
  ["Smith Machine Kneeling Bench Press", null, "Bench Press (Smith Machine)"],
  ["Smith Machine Kneeling Bench Press", "machine", "Bench Press (Smith Machine)"],
  ["Smith Machine Front Bench Press", null, "Bench Press (Smith Machine)"],
  ["Smith Machine Front Bench Press", "machine", "Bench Press (Smith Machine)"],
  ["Smith Machine Sumo Bench Press", null, "Bench Press (Smith Machine)"],
  ["Smith Machine Sumo Bench Press", "machine", "Bench Press (Smith Machine)"],
];

describe("never silently a title that drops a word of the name", () => {
  test.each(WRONG)("%s (%s) is not silently %s", (name, guess, title) => {
    const r = matchExercise(name, real, guess);
    expect(r.kind === "matched" ? r.template.title : r.kind).not.toBe(title);
  });

  test("stiff-legged deadlift is Hevy's straight leg deadlift", () => {
    for (const n of ["Stiff Leg Deadlift", "Stiff Legged Deadlift", "Stiff-Leg Deadlifts"]) {
      const r = matchExercise(n, real, "barbell");
      expect(r.kind === "matched" && r.template.title).toBe("Straight Leg Deadlift");
    }
  });
});

describe("the second reading preselects only what is left, word for word", () => {
  test("band-assisted pull ups on a list with only Pull Up is asked, not plain Pull Up", () => {
    const pullOnly = real.filter((t) => !/^Pull Up \(/.test(t.title));
    const r = matchExercise("Band Assisted Pull Ups", pullOnly);
    expect(r.kind === "matched" ? r.template.title : r.kind).not.toBe("Pull Up");
  });
  test("one-arm barbell row is never the bent-over row alias", () => {
    for (const n of ["Single Arm Barbell Row", "One Arm Barbell Row"]) expect(matchExercise(n, real, "barbell").kind).not.toBe("matched");
  });
});

test.each([
  ["Flat Dumbbell Bench Press", "Bench Press (Dumbbell)"],
  ["Flat Barbell Bench Press", "Bench Press (Barbell)"],
])("flat is the default bench: %s is %s", (name, title) => {
  const r = matchExercise(name, real, null);
  expect(r.kind === "matched" && r.template.title).toBe(title);
});

describe("fix round 2", () => {
  const titleOf = (name: string, guess: EquipmentCategory | null = null) => {
    const r = matchExercise(name, real, guess);
    return r.kind === "matched" ? r.template.title : r.kind;
  };
  const optionsOf = (name: string, guess: EquipmentCategory | null = null) => {
    const r = matchExercise(name, real, guess);
    return r.kind === "choose" ? r.options.map((o) => o.title) : [];
  };

  test.each([
    // A: new in the last round
    ["Seated Dumbbell Chest Fly", "Chest Fly (Dumbbell)"], ["DB Seated Chest Fly", "Chest Fly (Dumbbell)"],
    ["Dumbbell Seated Chest Fly", "Chest Fly (Dumbbell)"], ["Seated DB Chest Fly", "Chest Fly (Dumbbell)"],
    // B: a word only one side has
    ["EZ Bar Preacher Curl", "EZ Bar Biceps Curl"], ["EZ Bar Reverse Curl", "EZ Bar Biceps Curl"],
    ["Incline Y Raise", "Standing Y Raise (Cable)"], ["Prone Y Raise", "Standing Y Raise (Cable)"],
    ["Single Arm Hammer Curl", "Single Arm Curl (Cable)"], ["Single Arm Preacher Curl", "Single Arm Curl (Cable)"],
    ["Single Arm Upright Row", "Single Arm Cable Row"], ["Standing Cable Chest Fly", "Seated Chest Flys (Cable)"],
    ["Seated Dumbbell Curl", "Seated Incline Curl (Dumbbell)"], ["Seated DB Hammer Curl", "Seated Incline Hammer Curl (Dumbbell)"],
    ["Lying Dumbbell Tricep Extension", "Triceps Extension (Dumbbell)"], ["Incline Close Grip Bench Press", "Bench Press - Close Grip (Barbell)"],
    ["Decline Close Grip Bench Press", "Bench Press - Close Grip (Barbell)"], ["Low Row", "Low Row (Suspension)"],
    ["Sissy Squats", "Sissy Squat (Weighted)"], ["Reverse Hack Squat", "Hack Squat (Machine)"], ["Seated Good Morning", "Good Morning (Barbell)"],
  ])("%s is never silently %s", (name, wrong) => {
    for (const g of [null, "dumbbell", "barbell", "machine", "none"] as const) expect(titleOf(name, g)).not.toBe(wrong);
  });

  test.each(["none", "resistance_band", "suspension", "dumbbell", "machine", "kettlebell", null] as const)("Back Squats with guess %s is the barbell squat", (g) => {
    expect(titleOf("Back Squats", g)).toBe("Squat (Barbell)");
    expect(titleOf("Back Squat", g)).toBe("Squat (Barbell)");
  });
  test("a back squat on named equipment keeps it", () => {
    expect(titleOf("Smith Machine Back Squat")).toBe("Squat (Smith Machine)");
    expect(titleOf("Dumbbell Back Squat")).toBe("Squat (Dumbbell)");
  });

  test.each([
    ["EZ Bar Preacher Curl", "Preacher Curl (Barbell)"], ["EZ Bar Reverse Curl", "Reverse Curl (Barbell)"],
    ["Single Arm Hammer Curl", "Hammer Curl ("], ["Single Arm Upright Row", "Upright Row"],
  ])("%s offers %s first", (name, first) => {
    expect(optionsOf(name)[0]).toContain(first);
  });

  test.each([
    ["SA Lat Pulldown", "Single Arm Lat Pulldown"], ["SA Cable Lateral Raise", "Single Arm Lateral Raise (Cable)"],
    ["DB RDL", "Romanian Deadlift (Dumbbell)"], ["SA DB Row", "Dumbbell Row"], ["RDL", "Romanian Deadlift (Barbell)"],
    ["RDLs", "Romanian Deadlift (Barbell)"], ["OHP", "Overhead Press (Barbell)"], ["Cable Fly", "Cable Fly Crossovers"],
    ["Cable Flys", "Cable Fly Crossovers"], ["Cable Crossover", "Cable Fly Crossovers"],
  ])("%s is matched to %s", (name, title) => {
    expect(titleOf(name)).toBe(title);
  });
  test("BSS is a Bulgarian split squat", () => {
    expect(titleOf("BSS")).toMatch(/^Bulgarian Split Squat/);
  });
  test.each(["Seated Cable Row", "Seated Cable Rows", "Cable Row"])("%s asks among the seated cable rows", (name) => {
    const o = optionsOf(name);
    expect(o.length).toBeGreaterThan(1);
    for (const t of o) expect(t).toMatch(/^Seated Cable Row - /);
  });

  test("common names stay matched with no guess", () => {
    const names = [
      "Bench Press", "Squat", "Deadlift", "Overhead Press", "Pull Ups", "Lat Pulldown", "Leg Press", "Leg Extension", "Hip Thrust", "Lateral Raise",
      "Bicep Curl", "Tricep Pushdown", "Face Pull", "Romanian Deadlift", "Bulgarian Split Squat", "Incline Dumbbell Press", "Hammer Curl", "Skullcrusher",
      "Plank", "Crunch", "Chin Ups", "Shoulder Press", "Chest Press", "Pec Deck", "Hack Squat",
    ];
    expect(names.filter((n) => matchExercise(n, real, null).kind !== "matched")).toEqual([]);
  });
});

describe("fix round 3: equipment only in the label", () => {
  const run = (name: string, guess: EquipmentCategory | null = null) => matchExercise(name, real, guess);
  const titleOf = (name: string, guess: EquipmentCategory | null = null) => {
    const r = run(name, guess);
    return r.kind === "matched" ? r.template.title : r.kind;
  };
  const optionsOf = (name: string, guess: EquipmentCategory | null = null) => {
    const r = run(name, guess);
    return r.kind === "choose" ? r.options.map((o) => o.title) : [];
  };

  test.each([
    ["SA Curl", null, "Single Arm Curl (Cable)"], ["SA Curls", null, "Single Arm Curl (Cable)"], ["Single Arm Curl", null, "Single Arm Curl (Cable)"],
    ["SA Curl", "dumbbell", "Single Arm Curl (Cable)"], ["Single Arm Curl", "dumbbell", "Single Arm Curl (Cable)"],
    ["SA Lateral Raise", null, "Single Arm Lateral Raise (Cable)"], ["SA Lateral Raises", null, "Single Arm Lateral Raise (Cable)"],
    ["Single Arm Lateral Raise", null, "Single Arm Lateral Raise (Cable)"], ["SA Lateral Raise", "dumbbell", "Single Arm Lateral Raise (Cable)"],
    ["Single Arm Lateral Raise", "dumbbell", "Single Arm Lateral Raise (Cable)"],
    ["SA Reverse Fly", null, "Reverse Fly Single Arm (Cable)"], ["Single Arm Reverse Fly", null, "Reverse Fly Single Arm (Cable)"],
    ["SA Reverse Fly", "dumbbell", "Reverse Fly Single Arm (Cable)"], ["Single Arm Reverse Fly", "dumbbell", "Reverse Fly Single Arm (Cable)"],
    ["Machine SA Row", null, "Single Arm Cable Row"], ["Machine SA Rows", "machine", "Single Arm Cable Row"],
    ["SA Machine Row", null, "Single Arm Cable Row"], ["SA Machine Rows", "machine", "Single Arm Cable Row"],
    ["SA Extension", "machine", "Single Arm Tricep Extension (Dumbbell)"],
    ["Overhead Tricep Extension", "dumbbell", "Overhead Triceps Extension (Cable)"],
    ["Y Raises", "dumbbell", "Standing Y Raise (Cable)"],
    ["OHP", "kettlebell", "Overhead Press (Barbell)"],
  ] as const)("%s (%s) asks and offers %s first", (name, guess, title) => {
    const r = run(name, guess);
    expect(r.kind).toBe("choose");
    expect(optionsOf(name, guess)).toContain(title);
  });

  test("a single-arm cable title is offered first", () => {
    expect(optionsOf("SA Curl")[0]).toBe("Single Arm Curl (Cable)");
    expect(optionsOf("SA Lateral Raise")[0]).toBe("Single Arm Lateral Raise (Cable)");
  });
  test("the machine single-arm row offers the machine row too", () => {
    expect(optionsOf("Machine SA Row")).toEqual(expect.arrayContaining(["Single Arm Cable Row", "Iso-Lateral Row (Machine)"]));
  });
  test("OHP with a kettlebell guess offers the kettlebell press", () => {
    expect(optionsOf("OHP", "kettlebell")).toContain("Kettlebell Shoulder Press");
  });

  test.each([
    ["SA Extension", null, "Single Arm Tricep Extension (Dumbbell)"], ["SA Extension", "dumbbell", "Single Arm Tricep Extension (Dumbbell)"],
    ["SA Lat Pulldown", null, "Single Arm Lat Pulldown"], ["Single Arm Cable Curl", null, "Single Arm Curl (Cable)"],
    ["SA Cable Lateral Raise", null, "Single Arm Lateral Raise (Cable)"], ["Straight Arm Lat Pulldown", "machine", "Straight Arm Lat Pulldown (Cable)"],
    ["Lat Pulldown", null, "Lat Pulldown (Cable)"], ["Tricep Extension", null, "Triceps Extension (Cable)"],
  ] as const)("%s (%s) stays matched to %s", (name, guess, title) => {
    expect(titleOf(name, guess)).toBe(title);
  });

  // (Behind The Back Cable Lateral Raise now asks with Lateral Raise (Cable): niche round, tests/match-niche.test.ts.)
  test.each(["Single Arm Cable Press"])("%s, whose only option is another movement, is unmatched", (name) => {
    expect(titleOf(name)).toBe("unmatched");
  });

  test.each([
    ["Kneeling Single Arm Lat Pulldown", "Single Arm Lat Pulldown"], ["Plank Shoulder Taps", "Shoulder Taps"],
    ["Cable Glute Kickback", "Standing Cable Glute Kickbacks"], ["Cable Glute Kickbacks", "Standing Cable Glute Kickbacks"],
  ])("%s is matched to %s (only a posture or set-up word left over)", (name, title) => {
    expect(titleOf(name)).toBe(title);
  });

  test("Chest Supported Row offers both chest supported rows", () => {
    expect(optionsOf("Chest Supported Row")).toEqual(expect.arrayContaining(["Chest Supported Incline Row (Dumbbell)", "Chest Supported T Bar Row"]));
  });
  test("One Arm and SA give the same lateral raise result", () => {
    expect(run("One Arm Lateral Raise")).toEqual(run("SA Lateral Raise"));
  });
  test("Single Arm Dumbbell Curl reaches the dumbbell biceps curl", () => {
    const r = run("Single Arm Dumbbell Curl", "dumbbell");
    const first = r.kind === "matched" ? r.template.title : r.kind === "choose" ? r.options[0].title : r.kind;
    expect(first).toBe("Bicep Curl (Dumbbell)");
  });
});

describe("fix round 3: what the new rules must not do", () => {
  const titleOf = (name: string, guess: EquipmentCategory | null = null) => {
    const r = matchExercise(name, real, guess);
    return r.kind === "matched" ? r.template.title : r.kind;
  };
  test.each([
    ["Cable SA Crunch", "Cable Crunch"], ["One Arm Cable Crunch", "Cable Crunch"], ["Rdl Plank", "Romanian Deadlift (Barbell)"],
    ["Kneeling Cable Chest Fly", "Seated Chest Flys (Cable)"], ["Kneeling Machine Dip", "Seated Dip Machine"],
    ["Kneeling Machine Shoulder Press", "Seated Shoulder Press (Machine)"], ["Kneeling Hip Abduction", "Hip Abduction (Machine)"],
    ["Kneeling Preacher Curl", "Preacher Curl (Dumbbell)"], ["Cable Chest Fly", "Seated Chest Flys (Cable)"],
  ])("%s is not silently %s", (name, title) => {
    expect(titleOf(name)).not.toBe(title);
  });
  test.each([
    ["SA Tricep Pushdown", "Single Arm Triceps Pushdown (Cable)"], ["SA Pushdown", "Single Arm Triceps Pushdown (Cable)"],
    ["Single Arm Lat Pull Down", "Single Arm Lat Pulldown"], ["Lat Pull Down", "Lat Pulldown (Cable)"],
    ["One Arm Push Up", "One Arm Push Up"], ["One Arm Dumbbell Row", "Dumbbell Row"], ["Kneeling DB Hammer Curl", "Hammer Curl (Dumbbell)"],
  ])("%s stays matched to %s", (name, title) => {
    expect(titleOf(name)).toBe(title);
  });
  test("a one-option question keeps a grip title whose movement the name says", () => {
    const r = matchExercise("Seated EZ Bar Row", real, null);
    expect(r.kind).toBe("choose");
  });
});

describe("fix round 4: plank and pull down", () => {
  const titleOf = (name: string, guess: EquipmentCategory | null = null) => {
    const r = matchExercise(name, real, guess);
    return r.kind === "matched" ? r.template.title : r.kind;
  };
  // Only exercises done from a plank by definition may drop the word "plank".
  const PLANK_DONE = new Set(["Shoulder Taps", "Mountain Climber"]);
  const bodyweight = (real as TemplateLite[]).filter((t) => t.equipment === "none" && !PLANK_DONE.has(t.title) && !/plank/i.test(t.title));
  test.each(bodyweight.map((t) => [`Plank ${t.title}`, t.title]))("%s is not silently %s", (name, title) => {
    expect(titleOf(name)).not.toBe(title);
    expect(titleOf(name, "none")).not.toBe(title);
  });
  test.each([
    ["Plank Jumping Jacks", "Jumping Jack"], ["Plank Toe Touches", "Toe Touch"], ["Plank Knees To Elbows", "Elbow to Knee"],
  ])("%s is not silently %s", (name, title) => {
    expect(titleOf(name)).not.toBe(title);
  });
  test.each([["Plank Shoulder Taps", "Shoulder Taps"], ["Plank Mountain Climbers", "Mountain Climber"], ["Plank", "Plank"], ["Side Plank", "Side Plank"], ["Reverse Plank", "Reverse Plank"], ["Plank Pushup", "Plank Pushup"]])(
    "%s is matched to %s",
    (name, title) => {
      expect(titleOf(name)).toBe(title);
      expect(titleOf(name, "none")).toBe(title);
    },
  );
  test.each(["Tricep Pull Down", "Triceps Pull Down", "Tricep Pull Downs", "Tricep Pulldown"])("%s reaches the triceps pushdown like Tricep Pulldown", (name) => {
    expect(matchExercise(name, real, null)).toEqual(matchExercise("Tricep Pulldown", real, null));
    expect(matchExercise(name, real, "machine")).toEqual(matchExercise("Tricep Pulldown", real, "machine"));
  });
});
