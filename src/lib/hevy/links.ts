const HOME = "https://hevy.com/";
const ROUTINE_ID = /^[0-9a-fA-F-]{8,64}$/;

// Hevy's universal links open the app only for paths like /routine/<id>; the bare site opens a web login page.
// An id that does not look like one of Hevy's ids never reaches a URL.
export function hevyRoutineUrl(id: string | null | undefined): string {
  return typeof id === "string" && ROUTINE_ID.test(id) ? `https://hevy.com/routine/${id}` : HOME;
}
