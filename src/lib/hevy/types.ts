// Hand-written from Hevy's OpenAPI description (Routine and PostRoutines*/PutRoutines* schemas).

export type HevyPinnedNote = { id: string; content: string; created_at: string };

export type HevySet = {
  index: number;
  type: string; // "normal" | "warmup" | "dropset" | "failure"
  weight_kg: number | null;
  reps: number | null;
  rep_range: { start: number | null; end: number | null } | null;
  distance_meters: number | null;
  duration_seconds: number | null;
  custom_metric: number | null;
};

export type HevyRoutineExercise = {
  index: number;
  title: string;
  rest_seconds: number | null;
  pinned_notes: HevyPinnedNote[];
  notes?: string | null; // derived by Hevy: the pinned notes joined into one string; never sent back
  exercise_template_id: string;
  superset_id: number | null;
  sets: HevySet[];
};

export type HevyRoutine = {
  id: string;
  title: string;
  folder_id: number | null;
  notes?: string | null; // not in Hevy's documented read response; only passed back if it ever appears
  updated_at: string;
  created_at: string;
  exercises: HevyRoutineExercise[];
};

export type PostRoutinesRequestSet = {
  type?: "warmup" | "normal" | "failure" | "dropset";
  weight_kg?: number | null;
  reps?: number | null;
  distance_meters?: number | null;
  duration_seconds?: number | null;
  custom_metric?: number | null;
  rep_range?: { start: number; end: number } | null;
};

export type PutRoutinesRequestSet = Omit<PostRoutinesRequestSet, "rep_range"> & {
  // Hevy's update rejects `rep_range: null`; leave the key out instead.
  rep_range?: { start: number | null; end: number | null };
};

export type ExerciseNoteInput = { content: string };

export type PostRoutinesRequestExercise = {
  exercise_template_id: string;
  superset_id?: number | null;
  rest_seconds?: number | null;
  pinned_notes?: ExerciseNoteInput[];
  sets?: PostRoutinesRequestSet[];
};

export type PutRoutinesRequestExercise = Omit<PostRoutinesRequestExercise, "sets"> & {
  sets?: PutRoutinesRequestSet[];
};

export type PostRoutinesRequestBody = {
  routine: {
    title: string;
    folder_id?: number | null;
    notes?: string;
    exercises: PostRoutinesRequestExercise[];
  };
};

export type PutRoutinesRequestBody = {
  routine: {
    title: string;
    folder_id?: number | null;
    notes?: string | null;
    exercises: PutRoutinesRequestExercise[];
  };
};

export type CreateCustomExerciseRequestBody = {
  exercise: {
    title: string;
    exercise_type: string;
    equipment_category: string;
    muscle_group: string;
    other_muscles?: string[];
  };
};
