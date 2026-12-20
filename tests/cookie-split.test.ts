// The real session module and iron-session run here, over a model of the browser's cookie jar: each request reads the
// jar as it is when sent, and the cookies it sets replace the jar's when its response arrives (in the order we choose).
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { AsyncLocalStorage } from "node:async_hooks";
import { sealData, unsealData } from "iron-session";

type Written = Map<string, string>;
type Req = { written: Written; seen: Map<string, string> };
let jar: Map<string, string>;
const als = new AsyncLocalStorage<Req>();

vi.mock("next/headers", () => ({
  cookies: async () => {
    const req = als.getStore()!; // the request's own view: the jar as it was when the request was sent
    return {
      get: (name: string) => (req.seen.has(name) ? { name, value: req.seen.get(name)! } : undefined),
      getAll: () => [...req.seen].map(([name, value]) => ({ name, value })),
      set: (name: string, value: string) => {
        req.written.set(name, value);
        req.seen.set(name, value);
      },
    };
  },
}));
const { suggestCues, extractClip } = vi.hoisted(() => ({ suggestCues: vi.fn(), extractClip: vi.fn() }));
vi.mock("@/lib/extract", async (orig) => ({ ...(await orig<typeof import("@/lib/extract")>()), suggestCues, extractClip }));

import { GET as me } from "@/app/api/me/route";
import { POST as suggest } from "@/app/api/suggest-cues/route";
import { POST as clip } from "@/app/api/clip/route";
import { POST as save } from "@/app/api/save/route";
import { GET as start } from "@/app/api/oauth/start/route";
import { POST as disconnect } from "@/app/api/disconnect/route";

const SECRET = "test-secret-that-is-at-least-32-characters-long";
const MAIN = "clip_to_hevy";
const CAP = "clip_to_hevy_cap";
const today = () => new Date().toISOString().slice(0, 10);
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

function send(route: () => Promise<Response>) {
  const written: Written = new Map();
  const res = als.run({ written, seen: new Map(jar) }, route);
  return {
    res,
    written,
    arrive: async () => {
      const r = await res;
      for (const [k, v] of written) {
        if (v === "") jar.delete(k);
        else jar.set(k, v);
      }
      return r;
    },
  };
}
const read = async (name: string) =>
  jar.has(name) ? ((await unsealData(jar.get(name)!, { password: SECRET, ttl: 0 })) as Record<string, unknown>) : null;
const put = async (name: string, data: unknown) => jar.set(name, await sealData(data, { password: SECRET, ttl: 3600 }));
const hevy = (rt: string, msLeft: number) => ({ accessToken: `AT-${rt}`, refreshToken: rt, expiresAt: Date.now() + msLeft, userId: "u", username: "lifter" });
const postJson = (route: (r: Request) => Promise<Response>, body: unknown) => () =>
  route(new Request("http://localhost/x", { method: "POST", body: JSON.stringify(body) }));

let live: Set<string>;
beforeEach(() => {
  process.env.SESSION_SECRET = SECRET;
  process.env.HEVY_CLIENT_ID = "cid";
  process.env.HEVY_CLIENT_SECRET = "csecret";
  process.env.APP_URL = "http://localhost:3000";
  jar = new Map();
  live = new Set(["RT-1"]);
  suggestCues.mockReset().mockResolvedValue(["a"]);
  extractClip.mockReset().mockResolvedValue({ kind: "single", title: null, exercises: [{ name: "Bench", cues: [], sets: null, reps: null, repRange: null }] });
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    if (String(input) === "https://hevy.com/api/token") {
      const rt = new URLSearchParams(String(init?.body)).get("refresh_token")!;
      if (!live.has(rt)) return json({ error: "invalid_grant" }, 400);
      live.delete(rt);
      live.add("RT-2");
      return json({ access_token: "AT-2", refresh_token: "RT-2", expires_in: 3600 });
    }
    return json({ routine: { id: "R1", title: "Arms" } }, 201);
  });
});
afterEach(() => vi.restoreAllMocks());

const saveBody = { dest: "new", title: "Arms", source: null, exercises: [{ templateId: "T1", sets: 3, reps: null, repRange: null, cues: [] }] };

test("the reviewer's sequence: suggest-cues in flight from the old cookie while Save refreshes; the renewed pair survives", async () => {
  await put(MAIN, { hevy: hevy("RT-1", -60 * 60_000) }); // the tab sat for an hour
  let release!: () => void;
  suggestCues.mockImplementation(() => new Promise((r) => (release = () => r(["a"]))));
  const s = send(postJson(suggest, { exerciseTitle: "Squat" }));
  const w = send(postJson(save, saveBody));
  expect((await w.arrive()).status).toBe(200); // Save refreshed: RT-1 spent, RT-2 saved
  expect((await read(MAIN))?.hevy).toMatchObject({ refreshToken: "RT-2" });
  release();
  expect((await s.arrive()).status).toBe(200); // the slow suggestion lands last
  expect([...s.written.keys()]).toEqual([CAP]); // it set only the count cookie
  expect((await read(MAIN))?.hevy).toMatchObject({ refreshToken: "RT-2" });
  expect((await read(CAP))?.cap).toEqual({ day: today(), count: 1 });
});

test("the same for /api/clip: it never sets the main cookie", async () => {
  await put(MAIN, { hevy: hevy("RT-1", 60 * 60_000) });
  const c = send(postJson(clip, { text: "3x10 bench" }));
  expect((await c.arrive()).status).toBe(200);
  expect([...c.written.keys()]).toEqual([CAP]);
});

test("the cap holds at 20 a day across clip and suggest-cues in the count cookie", async () => {
  await put(MAIN, { hevy: hevy("RT-1", 60 * 60_000) });
  for (let i = 0; i < 20; i++) {
    const r = await send(i % 2 ? postJson(clip, { text: "bench" }) : postJson(suggest, { exerciseTitle: "Squat" })).arrive();
    expect(r.status).toBe(200);
  }
  expect((await send(postJson(clip, { text: "bench" })).arrive()).status).toBe(429);
  expect((await send(postJson(suggest, { exerciseTitle: "Squat" })).arrive()).status).toBe(429);
  expect((await read(CAP))?.cap).toEqual({ day: today(), count: 20 });
});

test("an old main cookie with a legacy cap (and sign-in fields) is accepted, ignored and not written back", async () => {
  await put(MAIN, { hevy: hevy("RT-1", 60 * 60_000), cap: { day: today(), count: 20 }, seen: "2026-01-01", oauthState: "old", returnTo: "/add" });
  expect((await send(postJson(clip, { text: "bench" })).arrive()).status).toBe(200); // the count restarts today
  expect(await (await send(me).arrive()).json()).toEqual({ connected: true, username: "lifter" });
  const main = await read(MAIN);
  expect(main?.hevy).toMatchObject({ refreshToken: "RT-1" });
  expect(main).not.toHaveProperty("cap");
  expect(main).not.toHaveProperty("oauthState");
  expect(main).not.toHaveProperty("returnTo");
  expect(main).not.toHaveProperty("seen");
});

test("the gate's daily slide: once a day, outside the refresh window, recorded in the count cookie", async () => {
  await put(MAIN, { hevy: hevy("RT-1", 60 * 60_000) });
  const first = send(me);
  await first.arrive();
  expect(new Set(first.written.keys())).toEqual(new Set([MAIN, CAP])); // the main cookie re-saved once to slide
  expect((await read(CAP))?.seen).toBe(today());
  const second = send(me);
  await second.arrive();
  expect(second.written.size).toBe(0);
});

test("Connect writes the sign-in state to its own cookie, never the main one", async () => {
  await put(MAIN, { hevy: hevy("RT-1", 60 * 60_000) });
  const s = send(() => start(new Request("http://localhost/api/oauth/start?returnTo=%2Fadd")));
  await s.arrive();
  expect([...s.written.keys()]).toEqual(["clip_to_hevy_signin"]);
});

test("Disconnect removes the connection and keeps the count cookie", async () => {
  await put(MAIN, { hevy: hevy("RT-1", 60 * 60_000) });
  await put(CAP, { cap: { day: today(), count: 7 } });
  const d = send(disconnect);
  await d.arrive();
  expect(d.written.has(CAP)).toBe(false);
  expect((await read(MAIN))?.hevy).toBeUndefined();
  expect((await read(CAP))?.cap).toEqual({ day: today(), count: 7 });
});
