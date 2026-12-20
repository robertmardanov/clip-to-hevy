/** True when the routine already has this exercise. Dependency-free, so the page can use it without server code. */
export function alreadyInRoutine(routine: { exercises: { exercise_template_id: string }[] }, templateId: string): boolean {
  return routine.exercises.some((e) => e.exercise_template_id === templateId);
}
