import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { Session } from "@/lib/session";

// The Hevy-only routes count each signed-in request per account and day (300 by default). Over the limit they answer
// 429 rate-limited without calling Hevy; when the store is missing or failing they let the request through.

let store: Session;
vi.mock("@/lib/session", async (orig) => ({
  ...(await orig<typeof import("@/lib/session")>()),
  getSession: async () => Object.assign(store, { save: async () => {} }),
}));
const hevyFns = vi.hoisted(() => ({
  listTemplates: vi.fn(),
  listRoutines: vi.fn(),
  createRoutine: vi.fn(),
  getRoutine: vi.fn(),
  updateRoutine: vi.fn(),
  createCustomExercise: vi.fn(),
}));
vi.mock("@/lib/hevy/client", async (orig) => ({ ...(await orig<typeof import("@/lib/hevy/client")>()), ...hevyFns }));

import { __resetLimitsForTests } from "@/lib/limits";
import { GET as templates } from "@/app/api/templates/route";
import { GET as routines } from "@/app/api/routines/route";
import { POST as save } from "@/app/api/save/route";
import { POST as customExercise } from "@/app/api/custom-exercise/route";

const hevy = { accessToken: "a", refreshToken: "r", expiresAt: Date.now() + 3600_000, userId: "u", username: "n" };
const ENV = ["KV_REST_API_URL", "KV_REST_API_TOKEN", "UPSTASH_REDIS_REST_URL", "UPSTASH_REDIS_REST_TOKEN", "SESSION_SECRET", "DAILY_REQUEST_CAP"] as const;
let saved: Record<string, string | undefined>;
const fetchMock = vi.fn();
const post = (path: string, body: unknown) => new Request(`http://localhost${path}`, { method: "POST", body: JSON.stringify(body) });
const storeSays = (n: number) => fetchMock.mockResolvedValue(new Response(JSON.stringify([{ result: n }, { result: 1 }]), { status: 200 }));

const routes = [
  { name: "/api/templates", call: () => templates(), hevyCall: () => hevyFns.listTemplates },
  { name: "/api/routines", call: () => routines(), hevyCall: () => hevyFns.listRoutines },
  {
    name: "/api/save",
    call: () => save(post("/api/save", { dest: "new", title: "Arms", source: null, exercises: [{ templateId: "T1", sets: 2, reps: 6, repRange: null, cues: [] }] })),
    hevyCall: () => hevyFns.createRoutine,
  },
  {
    name: "/api/custom-exercise",
    call: () => customExercise(post("/api/custom-exercise", { title: "Archer Pull", exercise_type: "bodyweight_reps", equipment_category: "none", muscle_group: "upper_back" })),
    hevyCall: () => hevyFns.createCustomExercise,
  },
];

beforeEach(() => {
  __resetLimitsForTests();
  saved = Object.fromEntries(ENV.map((n) => [n, process.env[n]]));
  for (const n of ENV) delete process.env[n];
  process.env.KV_REST_API_URL = "https://store.example.io";
  process.env.KV_REST_API_TOKEN = "t";
  process.env.SESSION_SECRET = "s".repeat(40);
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(console, "warn").mockImplementation(() => {});
  store = { hevy } as Session;
  hevyFns.listTemplates.mockReset().mockResolvedValue([]);
  hevyFns.listRoutines.mockReset().mockResolvedValue([]);
  hevyFns.createRoutine.mockReset().mockResolvedValue({ id: "R1", title: "Arms" });
  hevyFns.createCustomExercise.mockReset().mockResolvedValue({ id: "1", verified: true });
});
afterEach(() => {
  for (const n of ENV) {
    if (saved[n] === undefined) delete process.env[n];
    else process.env[n] = saved[n];
  }
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe.each(routes)("$name", ({ call, hevyCall }) => {
  test("the 300th request of the day goes to Hevy", async () => {
    storeSays(300);
    expect((await call()).status).toBe(200);
    expect(hevyCall()).toHaveBeenCalledTimes(1);
    const cmds = JSON.parse(fetchMock.mock.calls[0][1].body) as unknown[][];
    expect(cmds[0][0]).toBe("INCR");
    expect(String(cmds[0][1])).toMatch(/^req:u:[0-9a-f]{32}:\d{4}-\d{2}-\d{2}$/);
    expect(cmds[1]).toEqual(["EXPIRE", cmds[0][1], 172800]);
  });

  test("the 301st is refused with 429 request-cap and no Hevy call", async () => {
    storeSays(301);
    const res = await call();
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ code: "request-cap" });
    expect(hevyCall()).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  test.each([
    ["a 500", () => fetchMock.mockResolvedValue(new Response("x", { status: 500 }))],
    ["a rejected fetch", () => fetchMock.mockRejectedValue(new TypeError("down"))],
    ["half-configured", () => { delete process.env.KV_REST_API_TOKEN; }],
  ])("a store error (%s) lets the request through", async (_n, setup) => {
    setup();
    expect((await call()).status).toBe(200);
    expect(hevyCall()).toHaveBeenCalledTimes(1);
  });

  test("no store configured: the request goes through with no store request", async () => {
    delete process.env.KV_REST_API_URL;
    delete process.env.KV_REST_API_TOKEN;
    expect((await call()).status).toBe(200);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(hevyCall()).toHaveBeenCalledTimes(1);
  });

  test("signed out: no count is taken", async () => {
    store = {} as Session;
    hevyCall().mockRejectedValue(new (await import("@/lib/hevy/client")).HevyError("reconnect", "reconnect", "token"));
    expect((await call()).status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
