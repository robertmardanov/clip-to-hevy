// Writes to Hevy may be retried only when they stopped at the token step, before any write request went out.
// The real client runs here (fetch is mocked), so "went out" means a request to api.hevyapp.com was made.
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { Session } from "@/lib/session";

let store: Session;
vi.mock("@/lib/session", async (orig) => ({
  ...(await orig<typeof import("@/lib/session")>()),
  getSession: async () => Object.assign(store, { save: async () => {} }),
}));

import { POST as save } from "@/app/api/save/route";
import { POST as customExercise } from "@/app/api/custom-exercise/route";

const source = { url: "https://www.tiktok.com/@a/video/1", handle: "a", caption: "c", overlays: [] };
const saveBody = { dest: "new", title: "Arms", source, exercises: [{ templateId: "T1", sets: 3, reps: null, repRange: null, cues: [] }] };
const exerciseBody = { title: "Archer Pull", exercise_type: "weight_reps", equipment_category: "none", muscle_group: "lats" };
const post = (route: (r: Request) => Promise<Response>, body: unknown) =>
  route(new Request("http://localhost/x", { method: "POST", body: JSON.stringify(body) }));

let apiCalls: string[];
function hevyAnswers(token: number, api: number) {
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input);
    if (url === "https://hevy.com/api/token") return new Response(JSON.stringify({ error: "invalid_grant" }), { status: token });
    apiCalls.push(`${init?.method ?? "GET"} ${url}`);
    return new Response(null, { status: api });
  });
}

beforeEach(() => {
  process.env.HEVY_CLIENT_ID = "cid";
  process.env.HEVY_CLIENT_SECRET = "csecret";
  process.env.APP_URL = "http://localhost:3000";
  apiCalls = [];
});
afterEach(() => vi.restoreAllMocks());

const expired = () => ({ hevy: { accessToken: "a", refreshToken: "r", expiresAt: Date.now() - 1000, userId: "u", username: "n" } }) as Session;
const fresh = () => ({ hevy: { accessToken: "a", refreshToken: "r", expiresAt: Date.now() + 3600_000, userId: "u", username: "n" } }) as Session;

test.each([
  ["/api/save", save, saveBody],
  ["/api/custom-exercise", customExercise, exerciseBody],
] as const)("%s: a refused refresh says stage token (nothing was sent, so the page may retry)", async (_n, route, body) => {
  store = expired();
  hevyAnswers(400, 200);
  const res = await post(route, body);
  expect(res.status).toBe(401);
  expect(await res.json()).toEqual({ code: "reconnect", stage: "token" });
  expect(apiCalls).toEqual([]);
});

test.each([
  ["/api/save", save, saveBody],
  ["/api/custom-exercise", customExercise, exerciseBody],
] as const)("%s: a 401 after the write went out is a plain reconnect, never marked for retry", async (_n, route, body) => {
  store = fresh();
  hevyAnswers(200, 401);
  const res = await post(route, body);
  expect(res.status).toBe(401);
  expect(await res.json()).toEqual({ code: "reconnect" });
  expect(apiCalls).toHaveLength(1);
  expect(apiCalls[0]).toMatch(/^POST https:\/\/api\.hevyapp\.com\//);
});
