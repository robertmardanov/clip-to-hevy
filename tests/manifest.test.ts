import { expect, test } from "vitest";
import manifest from "@/app/manifest";
import { firstTikTokLink, isAllowedUrl } from "@/lib/tiktok-url";

test("the manifest names the app, opens at the start page and shares to /add", () => {
  const m = manifest();
  expect(m).toMatchObject({
    name: "Clip to Hevy",
    short_name: "Clip to Hevy",
    id: "/",
    scope: "/",
    start_url: "/",
    display: "standalone",
    theme_color: "#2074DA",
    background_color: "#F7F9FB",
    share_target: { action: "/add", method: "GET", params: { title: "title", text: "text", url: "url" } },
  });
  const sizes = m.icons!.map((i) => i.sizes);
  expect(sizes).toContain("192x192");
  expect(sizes).toContain("512x512");
  expect(m.icons!.every((i) => i.type === "image/png" && i.src.startsWith("/icon-"))).toBe(true);
  expect(m.icons!.some((i) => i.purpose === "maskable")).toBe(true);
});

test("the icon routes answer with a PNG at their size", async () => {
  const a = await import("@/app/icon-192.png/route");
  const b = await import("@/app/icon-512.png/route");
  for (const [res, px] of [[a.GET(), 192], [b.GET(), 512]] as const) {
    expect(res.headers.get("content-type")).toBe("image/png");
    const bytes = new DataView(await res.arrayBuffer());
    expect(bytes.getUint32(0)).toBe(0x89504e47); // PNG signature
    expect([bytes.getUint32(16), bytes.getUint32(20)]).toEqual([px, px]); // IHDR width, height
  }
});

const VM = "https://vm.tiktok.com/ZMexample3/";
test.each([
  ["link inside prose", `Check out this video! ${VM}`, VM],
  ["link first, words after", `${VM} so good`, VM],
  ["trailing full stop", `Watch ${VM}.`, VM],
  ["trailing closing bracket", `(see ${VM})`, VM],
  ["trailing ellipsis character", `${VM}…`, VM],
  ["a bracket that closes one inside the link", "https://www.tiktok.com/@a/video/1?x=(1)", "https://www.tiktok.com/@a/video/1?x=(1)"],
  ["credentials before a TikTok host", "https://evil.com@vm.tiktok.com/x", null],
  ["user and password before a TikTok host", "https://user:pw@vm.tiktok.com/x", null],
  ["trailing quote and comma", `"${VM}",`, VM],
  ["two links, first wins", `${VM} and https://www.tiktok.com/@a/video/2`, VM],
  ["a non-TikTok link first is skipped", `https://example.com/x then ${VM}`, VM],
  ["only a non-TikTok link", "https://example.com/x", null],
  ["an Instagram link", "https://www.instagram.com/reel/abc/", null],
  ["http is upgraded like the server does", "http://vm.tiktok.com/x/", "https://vm.tiktok.com/x/"],
  ["lookalike suffix host", "https://tiktok.com.evil.com/x", null],
  ["lookalike prefix host", "https://eviltiktok.com/x", null],
  ["userinfo trick", "https://vm.tiktok.com@evil.com/x", null],
  ["an explicit port", "https://vm.tiktok.com:8443/x", null],
  ["no input", "", null],
  ["no link", "just some words", null],
])("firstTikTokLink: %s", (_n, input, expected) => {
  expect(firstTikTokLink(input)).toBe(expected);
});

test("firstTikTokLink cuts off long input and long links", () => {
  expect(firstTikTokLink("x ".repeat(2600) + VM)).toBeNull(); // past the first 5,000 characters
  expect(firstTikTokLink("a".repeat(4000) + " " + VM)).toBe(VM); // inside them
  expect(firstTikTokLink("https://vm.tiktok.com/" + "a".repeat(2100))).toBeNull(); // longer than a clip request allows
});

test("a ~400-character valid link with tracking parameters is returned", () => {
  const long = "https://www.tiktok.com/@someone/video/7123456789012345678?" + "utm_source=share&".repeat(20) + "_r=1";
  expect(long.length).toBeGreaterThan(380);
  expect(firstTikTokLink(`Look at this ${long} wow`)).toBe(long);
});

test("a link cut off by the 5,000-character window is not returned", () => {
  expect(firstTikTokLink("x ".repeat(2490) + "https://www.tiktok.com/@a/video/12345678" + "9".repeat(100))).toBeNull();
});

test("a long run of trailing punctuation is handled quickly", () => {
  const t0 = performance.now();
  expect(firstTikTokLink(`${VM}${"!".repeat(4000)}`)).toBe(VM);
  expect(performance.now() - t0).toBeLessThan(200);
});

test.each(["https://evil.com@vm.tiktok.com/x", "https://user:pw@vm.tiktok.com/x", "https://user@www.tiktok.com/"])(
  "isAllowedUrl refuses credentials: %s",
  (u) => expect(isAllowedUrl(u)).toBe(false),
);

test.each([
  ["an ideographic full stop", "https://vm.tiktok.com/x/。", "https://vm.tiktok.com/x/"],
  ["an emoji", "https://vm.tiktok.com/x/😀", "https://vm.tiktok.com/x/"],
  ["non-ASCII text glued to the link", "Look https://vm.tiktok.com/ZMabc123/👉follow me", "https://vm.tiktok.com/ZMabc123/"],
  ["a closing curly quote", "“https://vm.tiktok.com/x/”", "https://vm.tiktok.com/x/"],
])("firstTikTokLink stops the link at the first non-ASCII character: %s", (_n, input, expected) => {
  expect(firstTikTokLink(input)).toBe(expected);
});
