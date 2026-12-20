import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { Session } from "@/lib/session";

let store: Session;
const events: string[] = [];
const save = vi.fn(async () => {
  events.push(`save:${store.hevy?.refreshToken ?? "none"}`);
});
vi.mock("@/lib/session", async (orig) => ({
  ...(await orig<typeof import("@/lib/session")>()),
  getSession: async () => Object.assign(store, { save }),
}));

import { createCustomExercise, createRoutine, getRoutine, hevy, HevyError, listRoutines, listTemplates, updateRoutine } from "@/lib/hevy/client";
import { GET as templatesRoute } from "@/app/api/templates/route";
import { GET as routinesRoute } from "@/app/api/routines/route";
import type { IronSession } from "iron-session";

const session = () => Object.assign(store, { save }) as unknown as IronSession<Session>;
const setHevy = (expiresAt: number) => {
  store.hevy = { accessToken: "AT-old", refreshToken: "RT-old", expiresAt, userId: "u1", username: "lifter" };
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

type Handler = (url: string, init?: RequestInit) => Response | Promise<Response>;
function mockFetch(handler: Handler) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => handler(String(input), init));
}
const tokenOk = { access_token: "AT-new", refresh_token: "RT-new", expires_in: 3600, user_id: "u1", username: "lifter" };

beforeEach(() => {
  process.env.HEVY_CLIENT_ID = "cid";
  process.env.HEVY_CLIENT_SECRET = "csecret";
  process.env.APP_URL = "http://localhost:3000";
  store = {} as Session;
  events.length = 0;
  save.mockClear();
});
afterEach(() => vi.restoreAllMocks());

test("expired token: one refresh, and the new refresh token is saved before the API request is sent", async () => {
  setHevy(Date.now() + 10_000); // inside the 60 s window
  const seenAtApi: string[] = [];
  const f = mockFetch((url, init) => {
    if (url === "https://hevy.com/api/token") return json(tokenOk);
    events.push("api");
    seenAtApi.push(String((init?.headers as Record<string, string>).Authorization));
    return json({ ok: 1 });
  });
  await hevy(session(), "/v1/routines");
  expect(f.mock.calls.filter(([u]) => String(u) === "https://hevy.com/api/token")).toHaveLength(1);
  expect(events).toEqual(["save:RT-new", "api"]); // save happened first, holding the new refresh token
  expect(seenAtApi).toEqual(["Bearer AT-new"]);
  expect(store.hevy).toMatchObject({ accessToken: "AT-new", refreshToken: "RT-new", userId: "u1", username: "lifter" });
  expect(store.hevy!.expiresAt).toBeGreaterThan(Date.now() + 3500_000);
});

test("token valid for more than 60 s triggers no refresh", async () => {
  setHevy(Date.now() + 120_000);
  const f = mockFetch(() => json({}));
  await hevy(session(), "/v1/routines");
  expect(f).toHaveBeenCalledTimes(1);
  expect(String(f.mock.calls[0][0])).toBe("https://api.hevyapp.com/v1/routines");
  expect((f.mock.calls[0][1]!.headers as Record<string, string>).Authorization).toBe("Bearer AT-old");
  expect(save).not.toHaveBeenCalled();
});

test("no session.hevy: reconnect with zero network calls", async () => {
  const f = mockFetch(() => json({}));
  await expect(hevy(session(), "/v1/routines")).rejects.toMatchObject({ code: "reconnect" });
  expect(f).not.toHaveBeenCalled();
});

test("refresh rejected with 401 (and 400) throws reconnect from the token step and leaves the cookie alone", async () => {
  // A sibling request may already have set a newer pair; a response that sets no cookie cannot overwrite it.
  for (const status of [401, 400]) {
    setHevy(Date.now() - 1000);
    const before = { ...store.hevy! };
    save.mockClear();
    vi.restoreAllMocks();
    const f = mockFetch(() => json({ error: "invalid_grant" }, status));
    await expect(hevy(session(), "/v1/routines")).rejects.toMatchObject({ code: "reconnect", stage: "token" });
    expect(store.hevy).toEqual(before);
    expect(save).not.toHaveBeenCalled();
    expect(f).toHaveBeenCalledTimes(1); // no API call
  }
});

test("5xx or network failure on refresh leaves the session untouched and throws unknown", async () => {
  setHevy(Date.now() - 1000);
  const before = { ...store.hevy! };
  mockFetch(() => json({}, 503));
  await expect(hevy(session(), "/v1/routines")).rejects.toMatchObject({ code: "unknown" });
  expect(store.hevy).toEqual(before);
  expect(save).not.toHaveBeenCalled();
  vi.restoreAllMocks();
  vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("fetch failed"));
  await expect(hevy(session(), "/v1/routines")).rejects.toMatchObject({ code: "unknown" });
  expect(store.hevy).toEqual(before);
  expect(save).not.toHaveBeenCalled();
});

test("API 401 throws reconnect from the request step and leaves the cookie alone", async () => {
  setHevy(Date.now() + 600_000);
  const before = { ...store.hevy! };
  mockFetch(() => new Response(null, { status: 401 }));
  await expect(hevy(session(), "/v1/routines")).rejects.toMatchObject({ code: "reconnect", stage: "request" });
  expect(store.hevy).toEqual(before);
  expect(save).not.toHaveBeenCalled();
});

test("429 maps to rate-limited", async () => {
  setHevy(Date.now() + 600_000);
  mockFetch(() => new Response(null, { status: 429 }));
  await expect(getRoutine(session(), "r1")).rejects.toMatchObject({ code: "rate-limited" });
});

test("403 limit bodies map to the two limit codes and carry Hevy's message", async () => {
  setHevy(Date.now() + 600_000);
  mockFetch(() => json({ error: "routine-limit-exceeded", message: "Free plan: 4 routines" }, 403));
  const e1 = await createRoutine(session(), { routine: { title: "t", exercises: [] } }).catch((e) => e);
  expect(e1).toBeInstanceOf(HevyError);
  expect(e1).toMatchObject({ code: "routine-limit", message: "Free plan: 4 routines" });
  mockFetch(() => json({ error: "exceeds-custom-exercise-limit", message: "7 custom exercises max" }, 403));
  await expect(
    createCustomExercise(session(), { exercise: { title: "x", exercise_type: "weight_reps", equipment_category: "other", muscle_group: "other" } }),
  ).rejects.toMatchObject({ code: "custom-exercise-limit", message: "7 custom exercises max" });
});

test("400 maps to bad-request; other failures to unknown", async () => {
  setHevy(Date.now() + 600_000);
  vi.spyOn(console, "error").mockImplementation(() => {});
  mockFetch(() => json({ error: "nope" }, 400));
  await expect(getRoutine(session(), "r1")).rejects.toMatchObject({ code: "bad-request" });
  mockFetch(() => json({}, 500));
  await expect(getRoutine(session(), "r1")).rejects.toMatchObject({ code: "unknown" });
  mockFetch(() => json({ error: "other" }, 403));
  await expect(getRoutine(session(), "r1")).rejects.toMatchObject({ code: "unknown" });
});

test("a 400 logs Hevy's error text with status and path only, and the HevyError has no raw text for users", async () => {
  setHevy(Date.now() + 600_000);
  const spy = vi.spyOn(console, "error").mockImplementation(() => {});
  mockFetch(() => json({ error: "Expected object, received null" }, 400));
  await expect(updateRoutine(session(), "r1", { routine: { title: "t", exercises: [] } })).rejects.toMatchObject({ code: "bad-request" });
  expect(spy).toHaveBeenCalledTimes(1);
  const logged = spy.mock.calls[0].map(String).join(" ");
  expect(logged).toContain("400");
  expect(logged).toContain("/v1/routines/:id");
  expect(logged).not.toContain("r1");
  expect(logged).toContain("Expected object, received null");
  expect(logged).not.toMatch(/Bearer|"title"|access/i);
  spy.mockRestore();
});

test("a 400 log line caps Hevy's error text at 200 characters", async () => {
  setHevy(Date.now() + 600_000);
  const spy = vi.spyOn(console, "error").mockImplementation(() => {});
  mockFetch(() => json({ error: "x".repeat(5000) }, 400));
  await expect(updateRoutine(session(), "r1", { routine: { title: "t", exercises: [] } })).rejects.toMatchObject({ code: "bad-request" });
  const logged = spy.mock.calls[0].map(String).join(" ");
  expect(logged.length).toBeLessThan(300);
  spy.mockRestore();
});

test("404 maps to not-found", async () => {
  setHevy(Date.now() + 600_000);
  mockFetch(() => json({ error: "Routine not found" }, 404));
  await expect(getRoutine(session(), "r1")).rejects.toMatchObject({ code: "not-found" });
});

test("listTemplates pages 1..page_count, concatenates and maps to TemplateLite", async () => {
  setHevy(Date.now() + 600_000);
  const row = (id: string) => ({
    id, title: `T${id}`, type: "weight_reps", primary_muscle_group: "chest", secondary_muscle_groups: ["triceps"],
    equipment: "barbell", is_custom: false, thumbnail_url: null,
  });
  const f = mockFetch((url) => {
    const u = new URL(url);
    const page = Number(u.searchParams.get("page"));
    return json({ page, page_count: 3, exercise_templates: [row(`${page}a`), row(`${page}b`)] });
  });
  const out = await listTemplates(session());
  expect(out.map((t) => t.id)).toEqual(["1a", "1b", "2a", "2b", "3a", "3b"]);
  expect(out[0]).toEqual({ id: "1a", title: "T1a", type: "weight_reps", primary_muscle_group: "chest", equipment: "barbell", is_custom: false });
  expect(f).toHaveBeenCalledTimes(3);
  expect(new URL(String(f.mock.calls[0][0])).searchParams.get("pageSize")).toBe("100");
});

test("listRoutines pages with pageSize=10 and maps exerciseCount", async () => {
  setHevy(Date.now() + 600_000);
  const f = mockFetch((url) => {
    const page = Number(new URL(url).searchParams.get("page"));
    return json({
      page, page_count: 2,
      routines: [{ id: `r${page}`, title: `R${page}`, exercises: Array.from({ length: page + 1 }, (_, i) => ({ exercise_template_id: `t${i}`, title: "x" })) }],
    });
  });
  expect(await listRoutines(session())).toEqual([
    { id: "r1", title: "R1", exerciseCount: 2, exercises: [{ exercise_template_id: "t0" }, { exercise_template_id: "t1" }] },
    { id: "r2", title: "R2", exerciseCount: 3, exercises: [{ exercise_template_id: "t0" }, { exercise_template_id: "t1" }, { exercise_template_id: "t2" }] },
  ]);
  expect(new URL(String(f.mock.calls[0][0])).searchParams.get("pageSize")).toBe("10");
});

test("getRoutine unwraps { routine }; create/update send JSON bodies", async () => {
  setHevy(Date.now() + 600_000);
  const f = mockFetch((url, init) =>
    init?.method === "POST" ? json({ routine: { id: "new" } }, 201) : json({ routine: { id: "r1", title: "x", exercises: [] } }),
  );
  expect((await getRoutine(session(), "r1")).id).toBe("r1");
  expect(String(f.mock.calls[0][0])).toBe("https://api.hevyapp.com/v1/routines/r1");
  const body = { routine: { title: "t", exercises: [] } };
  await createRoutine(session(), body);
  const [, postInit] = f.mock.calls[1];
  expect(postInit).toMatchObject({ method: "POST", body: JSON.stringify(body) });
  expect((postInit!.headers as Record<string, string>)["Content-Type"]).toBe("application/json");
  await updateRoutine(session(), "r1", body);
  expect(String(f.mock.calls[2][0])).toBe("https://api.hevyapp.com/v1/routines/r1");
  expect(f.mock.calls[2][1]).toMatchObject({ method: "PUT" });
});

test.each([
  ["documented { routine }", JSON.stringify({ routine: { id: "r9", title: "Legs" } }), { id: "r9", title: "Legs" }],
  ["routine as a one-item list", JSON.stringify({ routine: [{ id: "r9", title: "Legs" }] }), { id: "r9", title: "Legs" }],
  ["empty object", "{}", { id: null, title: null }],
  ["routine without id or title", JSON.stringify({ routine: { id: 5 } }), { id: null, title: null }],
  ["plain text", "OK", { id: null, title: null }],
  ["empty body", "", { id: null, title: null }],
  ["null", "null", { id: null, title: null }],
])("a 2xx on routine create or update is a success whatever the body (%s)", async (_n, text, expected) => {
  setHevy(Date.now() + 600_000);
  mockFetch(() => new Response(text, { status: 201 }));
  const body = { routine: { title: "t", exercises: [] } };
  expect(await createRoutine(session(), body)).toEqual(expected);
  mockFetch(() => new Response(text, { status: 200 }));
  expect(await updateRoutine(session(), "r1", body)).toEqual(expected);
});

test("createCustomExercise returns the id as a string even when Hevy returns a number", async () => {
  setHevy(Date.now() + 600_000);
  mockFetch(() => json({ id: 12345 }));
  const id = await createCustomExercise(session(), {
    exercise: { title: "x", exercise_type: "weight_reps", equipment_category: "other", muscle_group: "other" },
  });
  expect(id).toEqual({ id: "12345", verified: true });
});

test.each([
  ['{"id":123}', "123", true],
  ['{"id":"abc"}', "abc", true],
  ["456", "456", false],
  ['"xyz"', "xyz", false],
  ["D04AC939", "D04AC939", false],
  ["  D04AC939\n", "D04AC939", false],
  ["OK", "OK", false],
  ["", null, false],
  ["null", null, false],
  ["true", null, false],
  ["false", null, false],
  ["<html><body>Created</body></html>", null, false],
  ["Created the exercise OK", null, false],
  ["x".repeat(65), null, false],
  ["{not json", null, false],
  ['{"other":1}', null, false],
])("createCustomExercise reads a 2xx body %j as id %j (trusted: %j) and never throws", async (text, expected, verified) => {
  setHevy(Date.now() + 600_000);
  mockFetch(() => new Response(text, { status: 200 }));
  const result = await createCustomExercise(session(), {
    exercise: { title: "x", exercise_type: "weight_reps", equipment_category: "other", muscle_group: "other" },
  });
  expect(result).toEqual({ id: expected, verified });
});

test("GET /api/templates and /api/routines: 200 shapes", async () => {
  setHevy(Date.now() + 600_000);
  mockFetch((url) =>
    url.includes("exercise_templates")
      ? json({ page: 1, page_count: 1, exercise_templates: [{ id: "a", title: "A", type: "t", primary_muscle_group: "m", equipment: "e", is_custom: true }] })
      : json({ page: 1, page_count: 1, routines: [{ id: "r", title: "R", exercises: [] }] }),
  );
  const t = await templatesRoute();
  expect(t.status).toBe(200);
  expect(await t.json()).toEqual({ templates: [{ id: "a", title: "A", type: "t", primary_muscle_group: "m", equipment: "e", is_custom: true }] });
  const r = await routinesRoute();
  expect(r.status).toBe(200);
  expect(await r.json()).toEqual({ routines: [{ id: "r", title: "R", exerciseCount: 0, exercises: [] }] });
});

test("GET /api/routines carries only ids and exercise template ids: no notes, no sets, a routine with none, repeats kept as read", async () => {
  setHevy(Date.now() + 600_000);
  mockFetch(() =>
    json({
      page: 1,
      page_count: 1,
      routines: [
        { id: "a", title: "A", notes: "secret", exercises: [{ exercise_template_id: "T1", notes: "n", sets: [{ reps: 5 }] }, { exercise_template_id: "T1", sets: [] }] },
        { id: "b", title: "B", exercises: [] },
        { id: "c", title: "C" },
      ],
    }),
  );
  const body = await (await routinesRoute()).json();
  expect(body).toEqual({
    routines: [
      { id: "a", title: "A", exerciseCount: 2, exercises: [{ exercise_template_id: "T1" }, { exercise_template_id: "T1" }] },
      { id: "b", title: "B", exerciseCount: 0, exercises: [] },
      { id: "c", title: "C", exerciseCount: 0, exercises: [] },
    ],
  });
});

test("GET /api/templates and /api/routines: 401 reconnect when not connected", async () => {
  const f = mockFetch(() => json({}));
  for (const route of [templatesRoute, routinesRoute]) {
    const res = await route();
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ code: "reconnect" });
  }
  expect(f).not.toHaveBeenCalled();
});

test("routes map rate-limited to 429 and other failures to 502", async () => {
  setHevy(Date.now() + 600_000);
  mockFetch(() => new Response(null, { status: 429 }));
  const a = await routinesRoute();
  expect(a.status).toBe(429);
  expect(await a.json()).toEqual({ code: "rate-limited" });
  mockFetch(() => json({}, 500));
  const b = await templatesRoute();
  expect(b.status).toBe(502);
  expect(await b.json()).toEqual({ code: "unknown" });
});

// ---------- final wave: a refresh never stores "null" or "undefined" as an id ----------

test.each([
  ["null ids keep the stored ones", { user_id: null, username: null }, { userId: "u1", username: "lifter" }],
  ["absent ids keep the stored ones", {}, { userId: "u1", username: "lifter" }],
  ["a numeric id is stored as a string", { user_id: 42, username: "new" }, { userId: "42", username: "new" }],
])("refresh: %s", async (_n, ids, want) => {
  setHevy(Date.now() + 10_000);
  const rest: Record<string, unknown> = { ...tokenOk };
  delete rest.user_id;
  delete rest.username;
  mockFetch((url) => (url === "https://hevy.com/api/token" ? json({ ...rest, ...ids }) : json({ ok: 1 })));
  await hevy(session(), "/v1/routines");
  expect(store.hevy).toMatchObject(want);
});

test("refresh repairs a stored id that an older version saved as the string null", async () => {
  setHevy(Date.now() + 10_000);
  store.hevy!.userId = "null";
  store.hevy!.username = "undefined";
  const rest: Record<string, unknown> = { ...tokenOk };
  delete rest.user_id;
  delete rest.username;
  mockFetch((url) => (url === "https://hevy.com/api/token" ? json(rest) : json({ ok: 1 })));
  await hevy(session(), "/v1/routines");
  expect(store.hevy).toMatchObject({ userId: "", username: "" });
});

test("every Hevy request carries a time limit, so a hung Hevy cannot hang the page", async () => {
  setHevy(Date.now() + 3_600_000);
  let seen: RequestInit | undefined;
  vi.spyOn(globalThis, "fetch").mockImplementation(async (_input, init) => {
    seen = init;
    return new Response("{}", { status: 200 });
  });
  await hevy(session(), "/v1/routines");
  expect(seen?.signal).toBeInstanceOf(AbortSignal);
  expect(seen?.signal?.aborted).toBe(false);
});

test("a request that runs out of time is reported as unknown, not retried", async () => {
  setHevy(Date.now() + 3_600_000);
  const f = vi.spyOn(globalThis, "fetch").mockRejectedValue(new DOMException("The operation timed out.", "TimeoutError"));
  await expect(hevy(session(), "/v1/routines")).rejects.toMatchObject({ code: "unknown" });
  expect(f).toHaveBeenCalledTimes(1);
});
