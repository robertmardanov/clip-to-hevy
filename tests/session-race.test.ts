// Reproduces the hour-later sign-out with a model of the browser's cookie jar: every request starts from the jar as it
// is when the request is sent, and its Set-Cookie (if any) replaces the jar when its response arrives.
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { Meta, Session } from "@/lib/session";

type Ctx = { cookie?: string };
let jar: string; // the cookie the browser holds (here: the session as JSON)
let sending: Ctx | null = null;
let meta: Meta; // the count cookie (its own cookie, not part of this race; see cookie-split.test.ts)

vi.mock("@/lib/session", async (orig) => ({
  ...(await orig<typeof import("@/lib/session")>()),
  getMeta: async () => Object.assign(meta, { save: async () => {} }),
  getSession: async () => {
    const ctx = sending!; // read synchronously: each route calls getSession() as it starts
    const s = JSON.parse(jar) as Session;
    return Object.assign(s, {
      save: async () => {
        ctx.cookie = JSON.stringify(s);
      },
    });
  },
}));
const { extractClip } = vi.hoisted(() => ({ extractClip: vi.fn() }));
vi.mock("@/lib/extract", async (orig) => ({ ...(await orig<typeof import("@/lib/extract")>()), extractClip }));

import { GET as me } from "@/app/api/me/route";
import { GET as templates } from "@/app/api/templates/route";
import { GET as routines } from "@/app/api/routines/route";
import { POST as clipRoute } from "@/app/api/clip/route";

const clip = () => clipRoute(new Request("http://localhost/api/clip", { method: "POST", body: JSON.stringify({ text: "3x10 bench" }) }));

/** Sends a request from the current jar; `arrive()` delivers its response (and cookie) to the jar. */
function send(route: () => Promise<Response>) {
  const ctx: Ctx = {};
  sending = ctx;
  const res = route();
  sending = null;
  return {
    res,
    ctx,
    arrive: async () => {
      const r = await res;
      if (ctx.cookie !== undefined) jar = ctx.cookie;
      return r;
    },
  };
}
const held = () => JSON.parse(jar) as Session;

// Hevy: refresh tokens are single-use. Each refresh spends the presented token and issues the next pair.
let live: Set<string>;
let issued: number;
let tokenCalls: number;
beforeEach(() => {
  process.env.HEVY_CLIENT_ID = "cid";
  process.env.HEVY_CLIENT_SECRET = "csecret";
  process.env.APP_URL = "http://localhost:3000";
  live = new Set(["RT-1"]);
  issued = 1;
  tokenCalls = 0;
  meta = {};
  extractClip.mockReset().mockResolvedValue({ kind: "single", title: null, exercises: [{ name: "Bench", cues: [], sets: null, reps: null, repRange: null }] });
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input);
    if (url === "https://hevy.com/api/token") {
      tokenCalls++;
      const rt = new URLSearchParams(String(init?.body)).get("refresh_token")!;
      if (!live.has(rt)) return new Response(JSON.stringify({ error: "invalid_grant" }), { status: 400 });
      live.delete(rt);
      issued++;
      live.add(`RT-${issued}`);
      return new Response(JSON.stringify({ access_token: `AT-${issued}`, refresh_token: `RT-${issued}`, expires_in: 3600 }), { status: 200 });
    }
    const key = url.includes("exercise_templates") ? "exercise_templates" : "routines";
    return new Response(JSON.stringify({ page: 1, page_count: 1, [key]: [] }), { status: 200 });
  });
  // Connected about 92 minutes ago: the access token ran out half an hour ago.
  jar = JSON.stringify({ hevy: { accessToken: "AT-1", refreshToken: "RT-1", expiresAt: Date.now() - 30 * 60_000, userId: "u", username: "lifter" } });
});
afterEach(() => vi.restoreAllMocks());

test("the add page's visit after expiry: the gate renews, so the cap save and the Hevy reads all carry the new pair", async () => {
  // What the page does now: /api/me first, then the data calls (templates and clip may overlap).
  const gate = send(me);
  expect(await (await gate.arrive()).json()).toEqual({ connected: true, username: "lifter" });

  const t = send(templates);
  const c = send(clip);
  expect((await t.arrive()).status).toBe(200);
  expect((await c.arrive()).status).toBe(200); // the slow clip answers last, as in the log
  const r = send(routines);
  expect((await r.arrive()).status).toBe(200);

  expect(held().hevy?.refreshToken).toBe(`RT-${issued}`); // never a spent token over a newer one
  expect(live.has(held().hevy!.refreshToken)).toBe(true);
  expect(meta.cap?.count).toBe(1);
  expect(c.ctx.cookie).toBeUndefined(); // /api/clip never sets the main cookie
  expect(tokenCalls).toBe(1); // one refresh, at the gate; no data route refreshed
});

test("the old page order (no gate): clip lands after a refresh and no longer re-seals the old pair", async () => {
  const t = send(templates);
  const c = send(clip);
  await t.arrive(); // templates refreshed: RT-1 spent, RT-2 issued
  await c.arrive(); // clip saved only the count cookie
  expect(c.ctx.cookie).toBeUndefined();
  expect(held().hevy?.refreshToken).toBe("RT-2");
  expect((await send(routines).arrive()).status).toBe(200);
});

test("a refused refresh (the cookie holds a spent token) answers reconnect and sets no cookie: nothing is wiped", async () => {
  live = new Set(); // RT-1 was spent elsewhere
  const r = send(routines);
  const res = await r.arrive();
  expect(res.status).toBe(401);
  expect(await res.json()).toEqual({ code: "reconnect" });
  expect(r.ctx.cookie).toBeUndefined();
  expect(held().hevy).toBeDefined();
});

test("two data routes refresh with the same token at once: the loser sets no cookie, so the winner's pair stays", async () => {
  const a = send(templates);
  const b = send(routines);
  const [ra, rb] = await Promise.all([a.res, b.res]);
  const [win, lose] = ra.status === 200 ? [a, b] : [b, a];
  expect([ra.status, rb.status].sort()).toEqual([200, 401]);
  expect(lose.ctx.cookie).toBeUndefined();
  // Deliver the winner first, the loser last (the order that used to end signed out).
  await win.arrive();
  await lose.arrive();
  expect(held().hevy?.refreshToken).toBe("RT-2");
  expect(live.has("RT-2")).toBe(true);
  // The page then asks the gate again and retries: still connected, nothing refreshed twice.
  expect(await (await send(me).arrive()).json()).toEqual({ connected: true, username: "lifter" });
  expect((await send(routines).arrive()).status).toBe(200);
});
