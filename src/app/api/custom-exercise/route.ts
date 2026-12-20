import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { createCustomExercise, listTemplates, stoppedBeforeSend } from "@/lib/hevy/client";
import { hevyErrorResponse, overRequestLimit } from "@/lib/hevy/http";
import { CustomExerciseRequest, type TemplateLite } from "@/lib/schema";

type HevySessionArg = Parameters<typeof listTemplates>[0];

/**
 * Hevy accepted the create but gave no trusted id: read the list once. A candidate id is used only if the list has it;
 * otherwise look the exercise up by title. Never a failure once Hevy accepted it, and an unlisted candidate is never returned.
 */
async function findCreated(session: HevySessionArg, title: string, candidate: string | null): Promise<{ template: TemplateLite } | { template: null; created: true }> {
  try {
    const list = await listTemplates(session);
    const byId = candidate === null ? undefined : list.find((t) => t.id === candidate);
    if (byId) return { template: byId };
    const custom = list.filter((t) => t.is_custom);
    const exact = custom.filter((t) => t.title.trim() === title);
    const loose = custom.filter((t) => t.title.trim().toLowerCase() === title.toLowerCase());
    const found = (exact.length ? exact : loose).at(-1);
    if (found) return { template: found };
  } catch {
    // fall through: the exercise exists in Hevy even though we could not read it back
  }
  return { template: null, created: true };
}

const badRequest = () => NextResponse.json({ code: "bad-request" }, { status: 400 });

export async function POST(req: Request) {
  const session = await getSession();
  if (!session.hevy) return NextResponse.json({ code: "reconnect" }, { status: 401 });

  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return badRequest();
  }
  const parsed = CustomExerciseRequest.safeParse(raw);
  if (!parsed.success) return badRequest();
  const e = parsed.data;
  const limited = await overRequestLimit(session);
  if (limited) return limited;

  try {
    const { id, verified } = await createCustomExercise(session, { exercise: { title: e.title, exercise_type: e.exercise_type, equipment_category: e.equipment_category, muscle_group: e.muscle_group } });
    if (id === null || !verified) return NextResponse.json(await findCreated(session, e.title, id));
    const template: TemplateLite = { id, title: e.title, type: e.exercise_type, primary_muscle_group: e.muscle_group, equipment: e.equipment_category, is_custom: true };
    return NextResponse.json({ template });
  } catch (err) {
    // Marked retryable only when no request reached Hevy (the refresh was refused); never after a write went out.
    if (stoppedBeforeSend(err)) return NextResponse.json({ code: "reconnect", stage: "token" }, { status: 401 });
    return hevyErrorResponse(err);
  }
}
