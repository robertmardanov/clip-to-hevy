import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import { ClipError, fetchClipSource, parseTikTokPage } from "@/lib/tiktok";
import { isAllowedUrl } from "@/lib/tiktok-url";

const u = "https://www.tiktok.com/@someone/video/1234567890";

function fixture(name: string): Record<string, unknown> {
  return JSON.parse(readFileSync(join(__dirname, "fixtures", `tiktok-${name}.json`), "utf8"));
}
function wrap(data: unknown): string {
  const json = JSON.stringify({ __DEFAULT_SCOPE__: { "webapp.video-detail": data } });
  return `<html><body><script id="__UNIVERSAL_DATA_FOR_REHYDRATION__" type="application/json">${json}</script></body></html>`;
}
const page = (name: string) => wrap(fixture(name));

afterEach(() => vi.unstubAllGlobals());

test("archer: caption, handle, overlays in order", () => {
  const s = parseTikTokPage(page("archer"), "https://www.tiktok.com/@pulls.with.sam/video/7000000000000000001?_r=1");
  expect(s.handle).toBe("pulls.with.sam");
  expect(s.url).toBe("https://www.tiktok.com/@pulls.with.sam/video/7000000000000000001");
  expect(s.caption).toMatch(/^Setting up archer pulls/);
  expect(s.overlays).toHaveLength(6);
  expect(s.overlays[1]).toBe("Cable Set To Shoulder Level ✅"); // newlines collapsed to one space
});
test("rdl: overlays", () =>
  expect(parseTikTokPage(page("rdl"), u).overlays).toEqual(["my favourite glute lift, never skipping it", "RDL’s"]));
test("incline: overlay and handle", () => {
  const s = parseTikTokPage(page("incline"), u);
  expect(s.handle).toBe("lifts.with.sam");
  expect(s.overlays).toEqual(["trying the PRX method"]);
});
test("private video throws unreadable", () => expect(() => parseTikTokPage(page("private"), u)).toThrow(/unreadable/));
test("page with no data script throws unreadable", () => expect(() => parseTikTokPage("<html></html>", u)).toThrow(/unreadable/));
test("image post throws unreadable", () => {
  const data = fixture("incline");
  (data.itemInfo as { itemStruct: Record<string, unknown> }).itemStruct.imagePost = { images: [{}] };
  expect(() => parseTikTokPage(wrap(data), u)).toThrow(/unreadable/);
});
test("ClipError exposes code", () => {
  try {
    parseTikTokPage("<html></html>", u);
    expect.unreachable();
  } catch (e) {
    expect(e).toBeInstanceOf(ClipError);
    expect((e as ClipError).code).toBe("unreadable");
  }
});
test.each([
  ["https://vm.tiktok.com/ZMexample1/", true], ["https://www.tiktok.com/@a/video/1", true],
  ["https://tiktok.com.evil.io/x", false], ["http://169.254.169.254/", false],
  ["https://instagram.com/reel/x", false], ["not a url", false],
])("isAllowedUrl(%s)", (url, ok) => expect(isAllowedUrl(url)).toBe(ok));

test("fetchClipSource rejects a non-TikTok URL without any request", async () => {
  const f = vi.fn();
  vi.stubGlobal("fetch", f);
  await expect(fetchClipSource("https://evil.example/x")).rejects.toMatchObject({ code: "unsupported" });
  expect(f).not.toHaveBeenCalled();
});
test("fetchClipSource rejects a redirect to a non-TikTok final URL", async () => {
  const res = new Response(page("rdl"), { status: 200 });
  Object.defineProperty(res, "url", { value: "https://evil.example/landing" });
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(res));
  await expect(fetchClipSource("https://vm.tiktok.com/ZMexample1/")).rejects.toMatchObject({ code: "unsupported" });
});
test("fetchClipSource parses a page after redirect to the canonical URL", async () => {
  const res = new Response(page("rdl"), { status: 200 });
  Object.defineProperty(res, "url", { value: "https://www.tiktok.com/@glutes.by.ana/video/7000000000000000002?_r=1" });
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(res));
  const s = await fetchClipSource("https://vm.tiktok.com/ZMexample2/");
  expect(s.handle).toBe("glutes.by.ana");
  expect(s.url).toBe("https://www.tiktok.com/@glutes.by.ana/video/7000000000000000002");
});
test.each([403, 429])("fetchClipSource maps HTTP %i to blocked", async (status) => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("", { status })));
  await expect(fetchClipSource(u)).rejects.toMatchObject({ code: "blocked" });
});

function redirect(location: string) {
  return new Response(null, { status: 302, headers: { location } });
}
test("a 302 to a non-TikTok host is refused after exactly one request", async () => {
  const f = vi.fn().mockResolvedValue(redirect("https://evil.example/"));
  vi.stubGlobal("fetch", f);
  await expect(fetchClipSource("https://vm.tiktok.com/ZMexample1/")).rejects.toMatchObject({ code: "unsupported" });
  expect(f).toHaveBeenCalledTimes(1);
});
test("a TikTok -> TikTok -> 200 redirect chain is followed", async () => {
  const f = vi
    .fn()
    .mockResolvedValueOnce(redirect("https://m.tiktok.com/v/1"))
    .mockResolvedValueOnce(redirect("/@glutes.by.ana/video/7000000000000000002"))
    .mockResolvedValueOnce(new Response(page("rdl"), { status: 200 }));
  vi.stubGlobal("fetch", f);
  const s = await fetchClipSource("https://vm.tiktok.com/ZMexample2/");
  expect(s.handle).toBe("glutes.by.ana");
  expect(f).toHaveBeenCalledTimes(3);
  expect(f.mock.calls[2][0]).toBe("https://m.tiktok.com/@glutes.by.ana/video/7000000000000000002");
});
test("more than the redirect cap is blocked", async () => {
  const f = vi.fn().mockImplementation(async () => redirect("https://www.tiktok.com/loop"));
  vi.stubGlobal("fetch", f);
  await expect(fetchClipSource(u)).rejects.toMatchObject({ code: "blocked" });
  expect(f).toHaveBeenCalledTimes(6);
});
test("a body read failure (abort/drop) becomes blocked", async () => {
  const body = new ReadableStream<Uint8Array>({ pull: (c) => c.error(new DOMException("aborted", "AbortError")) });
  const res = new Response(body, { status: 200 });
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(res));
  await expect(fetchClipSource(u)).rejects.toMatchObject({ code: "blocked" });
});

test.each([
  "http://www.tiktok.com/@a/video/1",
  "https://www.tiktok.com:8443/@a/video/1",
])("fetchClipSource rejects %s without any request", async (url) => {
  const f = vi.fn();
  vi.stubGlobal("fetch", f);
  await expect(fetchClipSource(url)).rejects.toMatchObject({ code: "unsupported" });
  expect(f).not.toHaveBeenCalled();
});
test("a redirect to plain http on a non-TikTok host is refused", async () => {
  const f = vi.fn().mockResolvedValue(redirect("http://evil.example/x"));
  vi.stubGlobal("fetch", f);
  await expect(fetchClipSource(u)).rejects.toMatchObject({ code: "unsupported" });
  expect(f).toHaveBeenCalledTimes(1);
});
test("a redirect to plain-http TikTok is upgraded to https and followed", async () => {
  const f = vi
    .fn()
    .mockResolvedValueOnce(redirect("http://vm.tiktok.com/x"))
    .mockResolvedValueOnce(new Response(page("rdl"), { status: 200 }));
  vi.stubGlobal("fetch", f);
  const s = await fetchClipSource(u);
  expect(s.handle).toBe("glutes.by.ana");
  expect(f).toHaveBeenCalledTimes(2);
  expect(f.mock.calls[1][0]).toBe("https://vm.tiktok.com/x");
});
test("a redirect to an explicit port is refused", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(redirect("https://vm.tiktok.com:444/x")));
  await expect(fetchClipSource(u)).rejects.toMatchObject({ code: "unsupported" });
});
test("a body over 2 MB is unreadable and is not read to the end", async () => {
  let pulled = 0;
  const chunk = new Uint8Array(256 * 1024).fill(97);
  const body = new ReadableStream<Uint8Array>({
    pull(c) {
      pulled++;
      if (pulled > 200) return c.close();
      c.enqueue(chunk);
    },
  });
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(body, { status: 200 })));
  await expect(fetchClipSource(u)).rejects.toMatchObject({ code: "unreadable" });
  expect(pulled).toBeLessThan(20);
});
test("an oversized Content-Length is unreadable", async () => {
  const res = new Response("x", { status: 200, headers: { "content-length": String(3 * 1024 * 1024) } });
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(res));
  await expect(fetchClipSource(u)).rejects.toMatchObject({ code: "unreadable" });
});
