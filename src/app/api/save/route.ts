import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { createRoutine, getRoutine, stoppedBeforeSend, updateRoutine } from "@/lib/hevy/client";
import { hevyErrorResponse, overRequestLimit } from "@/lib/hevy/http";
import { toPutBody, toRoutineExercises } from "@/lib/hevy/routines";
import { SaveRequest } from "@/lib/schema";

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
  const parsed = SaveRequest.safeParse(raw);
  if (!parsed.success) return badRequest();
  const limited = await overRequestLimit(session);
  if (limited) return limited;
  const { source, exercises } = parsed.data;
  const added = toRoutineExercises(exercises, source);

  try {
    // Any 2xx is saved, even when Hevy's answer could not be read; the page is then named by the title that was sent.
    if (parsed.data.dest === "existing") {
      // Hevy's update replaces the whole routine, so read it first (sequentially). If that fails, nothing is written.
      const current = await getRoutine(session, parsed.data.routineId);
      const putBody = toPutBody(current, added);
      const saved = await updateRoutine(session, parsed.data.routineId, putBody);
      return NextResponse.json({ routineId: saved.id, title: saved.title ?? putBody.routine.title });
    }
    const saved = await createRoutine(session, { routine: { title: parsed.data.title, folder_id: null, exercises: added } });
    return NextResponse.json({ routineId: saved.id, title: saved.title ?? parsed.data.title });
  } catch (e) {
    // Marked retryable only when no request reached Hevy (the refresh was refused); never after a write went out.
    if (stoppedBeforeSend(e)) return NextResponse.json({ code: "reconnect", stage: "token" }, { status: 401 });
    return hevyErrorResponse(e);
  }
}
