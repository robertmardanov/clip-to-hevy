// Plain words for Hevy's raw values ("upper_back" -> "Upper back"). Unknown values are still made readable.
const plain = (v: string) => {
  const s = v.replace(/_/g, " ");
  return s.charAt(0).toUpperCase() + s.slice(1);
};

const TYPES: Record<string, string> = {
  weight_reps: "Weight and reps",
  reps_only: "Reps only",
  bodyweight_reps: "Bodyweight reps",
  bodyweight_assisted_reps: "Assisted bodyweight reps",
  duration: "Duration",
  weight_duration: "Weight and duration",
  distance_duration: "Distance and duration",
  short_distance_weight: "Short distance and weight",
};

export const typeLabel = (v: string) => TYPES[v] ?? plain(v);
export const equipmentLabel = (v: string) => (v === "none" ? "No equipment" : plain(v));
export const muscleLabel = (v: string) => plain(v);
