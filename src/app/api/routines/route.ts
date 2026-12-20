import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { listRoutines } from "@/lib/hevy/client";
import { hevyErrorResponse, overRequestLimit } from "@/lib/hevy/http";

export async function GET() {
  try {
    const session = await getSession();
    const limited = await overRequestLimit(session);
    if (limited) return limited;
    return NextResponse.json({ routines: await listRoutines(session) });
  } catch (e) {
    return hevyErrorResponse(e);
  }
}
