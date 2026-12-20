import { beforeEach, expect, test, vi } from "vitest";
import type { Meta, Session } from "@/lib/session";

let store: Session;
let meta: Meta; // the count cookie
const save = vi.fn(async () => {}); // saves the count cookie
const mainSave = vi.fn(async () => {}); // would save the main cookie: these routes must never call it
vi.mock("@/lib/session", async (orig) => ({
  ...(await orig<typeof import("@/lib/session")>()),
  getSession: async () => Object.assign(store, { save: mainSave }),
  getMeta: async () => Object.assign(meta, { save }),
}));
const { suggestCues } = vi.hoisted(() => ({ suggestCues: vi.fn() }));
vi.mock("@/lib/extract", async (orig) => ({ ...(await orig<typeof import("@/lib/extract")>()), suggestCues }));

import { POST } from "@/app/api/suggest-cues/route";

const hevy = { accessToken: "a", refreshToken: "r", expiresAt: 1, userId: "u", username: "n" };
const post = (body: unknown) =>
  POST(new Request("http://localhost/api/suggest-cues", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) }));

beforeEach(() => {
  store = { hevy } as Session;
  meta = {};
  save.mockClear();
  mainSave.mockClear();
  suggestCues.mockReset().mockResolvedValue(["a", "b", "c"]);
});

test("401 reconnect without a session, model not called", async () => {
  store = {} as Session;
  const res = await post({ exerciseTitle: "Squat" });
  expect(res.status).toBe(401);
  expect(await res.json()).toEqual({ code: "reconnect" });
  expect(suggestCues).not.toHaveBeenCalled();
});

test.each([{}, { exerciseTitle: "   " }, { exerciseTitle: "a".repeat(101) }, { exerciseTitle: 5 }, { exerciseTitle: "Squat", caption: "x" }, "not json"])(
  "400 bad-request for %j, no cap use",
  async (b) => {
    const res = await post(b);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ code: "bad-request" });
    expect(meta.cap).toBeUndefined();
    expect(suggestCues).not.toHaveBeenCalled();
  },
);

test("429 cap when over the limit, model not called", async () => {
  meta.cap = { day: new Date().toISOString().slice(0, 10), count: 20 };
  const res = await post({ exerciseTitle: "Squat" });
  expect(res.status).toBe(429);
  expect(await res.json()).toEqual({ code: "cap" });
  expect(suggestCues).not.toHaveBeenCalled();
});

test("returns cues, sends only the trimmed title, counts against the daily cap", async () => {
  const res = await post({ exerciseTitle: "  Squat  " });
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ cues: ["a", "b", "c"] });
  expect(suggestCues).toHaveBeenCalledWith("Squat");
  expect(meta.cap?.count).toBe(1);
  expect(save).toHaveBeenCalled();
  expect(mainSave).not.toHaveBeenCalled();
});

test("an empty list is a normal answer", async () => {
  suggestCues.mockResolvedValue([]);
  const res = await post({ exerciseTitle: "qwerty" });
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ cues: [] });
});

test("model failure -> 502 unknown", async () => {
  suggestCues.mockRejectedValue(new Error("boom"));
  const res = await post({ exerciseTitle: "Squat" });
  expect(res.status).toBe(502);
  expect(await res.json()).toEqual({ code: "unknown" });
});
