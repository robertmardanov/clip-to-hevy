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
const { takeDaily } = vi.hoisted(() => ({ takeDaily: vi.fn() }));
vi.mock("@/lib/limits", async (orig) => {
  const real = await orig<typeof import("@/lib/limits")>();
  takeDaily.mockImplementation(real.takeDailyAllowance);
  return { ...real, takeDailyAllowance: takeDaily };
});
const { extractClip, fetchClipSource } = vi.hoisted(() => ({ extractClip: vi.fn(), fetchClipSource: vi.fn() }));
vi.mock("@/lib/extract", async (orig) => ({ ...(await orig<typeof import("@/lib/extract")>()), extractClip }));
vi.mock("@/lib/tiktok", async (orig) => ({ ...(await orig<typeof import("@/lib/tiktok")>()), fetchClipSource }));

import { ClipError } from "@/lib/tiktok";
import { POST } from "@/app/api/clip/route";

const hevy = { accessToken: "a", refreshToken: "r", expiresAt: 1, userId: "u", username: "n" };
const post = (body: unknown) =>
  POST(new Request("http://localhost/api/clip", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) }));
const result = { kind: "single", title: null, exercises: [{ name: "X", cues: [], sets: null, reps: null, repRange: null, exerciseType: null, equipment: null, muscleGroup: null }] };
const source = { url: "https://www.tiktok.com/@a/video/1", handle: "a", caption: "cap", overlays: ["o"] };

beforeEach(() => {
  takeDaily.mockClear();
  store = { hevy } as Session;
  meta = {};
  save.mockClear();
  mainSave.mockClear();
  extractClip.mockReset().mockResolvedValue(result);
  fetchClipSource.mockReset().mockResolvedValue(source);
});

test("401 reconnect without a session", async () => {
  store = {} as Session;
  const res = await post({ text: "x" });
  expect(res.status).toBe(401);
  expect(await res.json()).toEqual({ code: "reconnect" });
});

test.each([{}, { url: "https://vm.tiktok.com/a", text: "x" }, { text: "   " }, { text: "a".repeat(5001) }, "not json", { url: 5 }])(
  "400 bad-request for %j",
  async (b) => {
    const res = await post(b);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ code: "bad-request" });
    expect(meta.cap).toBeUndefined();
  },
);

test.each([
  "https://instagram.com/reel/abc/",
  "https://www.instagram.com/reel/DLQEDAdx18A/?igsh=abc123",
  "https://m.instagram.com/p/abc",
  "https://instagr.am/p/abc",
  "http://www.instagram.com/reel/abc",
  "HTTPS://WWW.INSTAGRAM.COM/reel/abc",
])("Instagram URL %s: code instagram, no cap use, no fetch, no model", async (url) => {
  const res = await post({ url });
  expect(res.status).toBe(400);
  expect(await res.json()).toEqual({ code: "instagram" });
  expect(meta.cap).toBeUndefined();
  expect(save).not.toHaveBeenCalled();
  expect(fetchClipSource).not.toHaveBeenCalled();
  expect(extractClip).not.toHaveBeenCalled();
});

test("Instagram URL at the daily cap still says instagram, not cap", async () => {
  meta.cap = { day: new Date().toISOString().slice(0, 10), count: 20 };
  const res = await post({ url: "https://www.instagram.com/reel/abc" });
  expect(await res.json()).toEqual({ code: "instagram" });
  expect(meta.cap.count).toBe(20);
});

test.each([
  "https://instagram.com.evil.example/reel/abc",
  "https://evil.example/instagram.com",
  "https://notinstagram.com/reel/abc",
  "https://instagram.com@evil.example/x",
  "https://youtube.com/shorts/abc",
])("look-alike or other host %s stays unsupported", async (url) => {
  const res = await post({ url });
  expect(res.status).toBe(400);
  expect(await res.json()).toEqual({ code: "unsupported" });
  expect(meta.cap).toBeUndefined();
  expect(fetchClipSource).not.toHaveBeenCalled();
});

test("http:// TikTok link is upgraded to https before fetching", async () => {
  const res = await post({ url: "http://vm.tiktok.com/x/" });
  expect(res.status).toBe(200);
  expect(fetchClipSource).toHaveBeenCalledTimes(1);
  expect(fetchClipSource.mock.calls[0][0]).toBe("https://vm.tiktok.com/x/");
  expect(meta.cap?.count).toBe(1);
});

test("http:// TikTok link with a port or a look-alike host is still refused", async () => {
  for (const url of ["http://vm.tiktok.com:8080/x", "http://tiktok.com.evil.io/x", "http://169.254.169.254/"]) {
    const res = await post({ url });
    expect(await res.json()).toEqual({ code: "unsupported" });
  }
  expect(fetchClipSource).not.toHaveBeenCalled();
});

test("429 cap when over the limit", async () => {
  meta.cap = { day: new Date().toISOString().slice(0, 10), count: 20 };
  const res = await post({ text: "x" });
  expect(res.status).toBe(429);
  expect(await res.json()).toEqual({ code: "cap" });
  expect(extractClip).not.toHaveBeenCalled();
});

test("url: fetches, extracts, saves the counter", async () => {
  const res = await post({ url: "https://vm.tiktok.com/abc" });
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ source, result });
  expect(extractClip).toHaveBeenCalledWith({ caption: "cap", overlays: ["o"] });
  expect(meta.cap?.count).toBe(1);
  expect(save).toHaveBeenCalled();
  expect(mainSave).not.toHaveBeenCalled();
});

test("url: speech goes to the model but is not in the answer", async () => {
  fetchClipSource.mockResolvedValue({ ...source, speech: "spoken words" });
  const res = await post({ url: "https://vm.tiktok.com/abc" });
  expect(extractClip).toHaveBeenCalledWith({ caption: "cap", overlays: ["o"], speech: "spoken words" });
  const text = JSON.stringify(await res.json());
  expect(text).not.toContain("spoken words");
  expect(text).not.toContain("speech");
});

test("url: caption and on-screen text sent to the model are cut to 5,000 characters in all", async () => {
  fetchClipSource.mockResolvedValue({ ...source, caption: "c".repeat(3000), overlays: ["a".repeat(1500), "b".repeat(1000), "z"] });
  const res = await post({ url: "https://vm.tiktok.com/abc" });
  expect(res.status).toBe(200);
  const sent = extractClip.mock.calls[0][0];
  expect(sent.caption).toBe("c".repeat(3000));
  expect(sent.overlays).toEqual(["a".repeat(1500), "b".repeat(500)]);
});

test("url: a caption alone over 5,000 characters is cut and no on-screen text is sent", async () => {
  fetchClipSource.mockResolvedValue({ ...source, caption: "c".repeat(6000), overlays: ["o"] });
  await post({ url: "https://vm.tiktok.com/abc" });
  expect(extractClip).toHaveBeenCalledWith({ caption: "c".repeat(5000), overlays: [] });
});

test("url: a link over 2,048 characters is a bad request, with no cap use and no fetch", async () => {
  const res = await post({ url: "https://vm.tiktok.com/" + "a".repeat(2048) });
  expect(res.status).toBe(400);
  expect(await res.json()).toEqual({ code: "bad-request" });
  expect(meta.cap).toBeUndefined();
  expect(fetchClipSource).not.toHaveBeenCalled();
});

test("url: a link of exactly 2,048 characters is accepted", async () => {
  const url = "https://vm.tiktok.com/" + "a".repeat(2048 - "https://vm.tiktok.com/".length);
  expect(url).toHaveLength(2048);
  expect((await post({ url })).status).toBe(200);
});

test("text: source null, trimmed", async () => {
  const res = await post({ text: "  rdl 3x8  " });
  expect(await res.json()).toEqual({ source: null, result });
  expect(extractClip).toHaveBeenCalledWith({ text: "rdl 3x8" });
});

test.each([
  ["unsupported", 400],
  ["unreadable", 400],
  ["blocked", 502],
] as const)("ClipError %s -> %i", async (code, status) => {
  fetchClipSource.mockRejectedValue(new ClipError(code));
  const res = await post({ url: "https://vm.tiktok.com/abc" });
  expect(res.status).toBe(status);
  expect(await res.json()).toEqual({ code });
});

test("model failure -> 502 unknown", async () => {
  extractClip.mockRejectedValue(new Error("boom"));
  const res = await post({ text: "x" });
  expect(res.status).toBe(502);
  expect(await res.json()).toEqual({ code: "unknown" });
});

test.each(["https://evil.com@vm.tiktok.com/x", "https://user:pw@vm.tiktok.com/x"])(
  "a link with credentials (%s) is refused as unsupported before any count or limit store",
  async (url) => {
    const res = await post({ url });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ code: "unsupported" });
    expect(meta.cap).toBeUndefined();
    expect(save).not.toHaveBeenCalled();
    expect(takeDaily).not.toHaveBeenCalled();
    expect(fetchClipSource).not.toHaveBeenCalled();
  },
);
