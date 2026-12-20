import { afterEach, describe, expect, test, vi } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { ClipResult, SaveRequest } from "@/lib/schema";
import { SYSTEM_PROMPT } from "@/lib/extract";
import { ClipError, fetchClipSource, parseTikTokPage } from "@/lib/tiktok";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

// ---------- 2.6: the TikTok page parser is linear on hostile input ----------

describe("TikTok page data", () => {
  const hostile = "<script".repeat(Math.ceil((2 * 1024 * 1024) / 7)); // 2 MB of "<script" with no ">"

  test("a 2 MB page of <script with no > is unreadable, well under a second", () => {
    const t0 = performance.now();
    let err: unknown;
    try {
      parseTikTokPage(hostile, "https://www.tiktok.com/");
    } catch (e) {
      err = e;
    }
    expect(performance.now() - t0).toBeLessThan(500);
    expect(err).toBeInstanceOf(ClipError);
    expect((err as ClipError).code).toBe("unreadable");
  });

  test("the same page through the fetch path: unreadable, well under a second", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(hostile, { status: 200 })));
    const t0 = performance.now();
    await expect(fetchClipSource("https://www.tiktok.com/@a/video/1")).rejects.toMatchObject({ code: "unreadable" });
    expect(performance.now() - t0).toBeLessThan(500);
  });

  test.each([
    ["many unclosed tags followed by a real one", "<script".repeat(50_000)],
    ["many closed tags without the id first", '<script type="x">1</script>'.repeat(20_000)],
  ])("%s: the data is still found, quickly", (_n, prefix) => {
    const json = JSON.stringify({ __DEFAULT_SCOPE__: { "webapp.video-detail": { itemInfo: { itemStruct: { id: "1", desc: "hi", author: { uniqueId: "a" } } } } } });
    const html = `${prefix}><script id="__UNIVERSAL_DATA_FOR_REHYDRATION__" type="application/json">${json}</script>`;
    const t0 = performance.now();
    expect(parseTikTokPage(html, "https://www.tiktok.com/")).toMatchObject({ handle: "a", caption: "hi" });
    expect(performance.now() - t0).toBeLessThan(500);
  });

  test("a captcha page with no data is still told apart as blocked", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("<html>please solve this captcha</html>", { status: 200 })));
    await expect(fetchClipSource("https://www.tiktok.com/@a/video/1")).rejects.toMatchObject({ code: "blocked" });
  });

  test("a page with the data tag but bad JSON is unreadable, even if it mentions a captcha", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response('captcha <script id="__UNIVERSAL_DATA_FOR_REHYDRATION__">{bad</script>', { status: 200 })));
    await expect(fetchClipSource("https://www.tiktok.com/@a/video/1")).rejects.toMatchObject({ code: "unreadable" });
  });
});

// ---------- 2.8: /api/save input limits ----------

describe("save request limits", () => {
  const ex = { templateId: "T1", sets: 2, reps: 6, repRange: null, cues: ["keep elbows in"] };
  const source = { url: "https://www.tiktok.com/@a/video/1", handle: "a", caption: "c", overlays: ["o"] };
  const body = (o: Record<string, unknown> = {}) => ({ dest: "new", title: "Arms", source, exercises: [ex], ...o });
  const ok = (b: unknown) => SaveRequest.safeParse(b).success;

  test("a TikTok source, a null source and a routine id are accepted", () => {
    expect(ok(body())).toBe(true);
    expect(ok(body({ source: null }))).toBe(true);
    expect(ok({ dest: "existing", routineId: "R1", source: null, exercises: [ex] })).toBe(true);
  });

  test("caption and on-screen text are not taken from the browser: only the link and the handle are kept", () => {
    const parsed = SaveRequest.parse(body());
    expect(parsed.source).toEqual({ url: "https://www.tiktok.com/@a/video/1", handle: "a" });
  });

  test.each([
    ["a non-TikTok link", { ...source, url: "https://evil.example/x" }],
    ["an http link", { ...source, url: "http://www.tiktok.com/@a/video/1" }],
    ["a javascript: link", { ...source, url: "javascript:alert(1)" }],
    ["a link over 300 characters", { ...source, url: `https://www.tiktok.com/@a/video/${"1".repeat(300)}` }],
    ["a handle over 100 characters", { ...source, handle: "a".repeat(101) }],
  ])("refused: %s", (_n, s) => {
    expect(ok(body({ source: s }))).toBe(false);
  });

  test("limits at their edges", () => {
    expect(ok(body({ source: { ...source, handle: "a".repeat(100) } }))).toBe(true);
    expect(ok(body({ source: { ...source, url: `https://www.tiktok.com/${"x".repeat(300 - 23)}` } }))).toBe(true);
    expect(ok(body({ exercises: [{ ...ex, cues: ["x".repeat(300)] }] }))).toBe(true);
    expect(ok(body({ exercises: [{ ...ex, cues: ["x".repeat(301)] }] }))).toBe(false);
    expect(ok(body({ exercises: [{ ...ex, cues: Array(30).fill("c") }] }))).toBe(true);
    expect(ok(body({ exercises: [{ ...ex, cues: Array(31).fill("c") }] }))).toBe(false);
    expect(ok(body({ title: "x".repeat(100) }))).toBe(true);
    expect(ok(body({ title: "x".repeat(101) }))).toBe(false);
  });
});

// ---------- 2.9: what the model sends is read leniently ----------

describe("model answer leniency", () => {
  const ex = { name: "Squat", alternatives: [], cues: [], sets: null, reps: null, repRange: null, exerciseType: null, equipment: null, muscleGroup: null };
  const one = (e: object) => ClipResult.parse({ kind: "single", title: null, exercises: [{ ...ex, ...e }] }).exercises[0];

  test("more than 30 cues keep the first 30", () => {
    const cues = Array.from({ length: 35 }, (_, i) => `cue ${i + 1}`);
    expect(one({ cues }).cues).toEqual(cues.slice(0, 30));
  });

  test.each([
    ["start 0", { start: 0, end: 8 }],
    ["start above end", { start: 12, end: 8 }],
    ["text numbers", { start: "8", end: "12" }],
    ["a missing end", { start: 8 }],
    ["fractions", { start: 8.5, end: 12 }],
    ["not an object", "8-12"],
  ])("an invalid rep range (%s) becomes null; the clip still loads", (_n, repRange) => {
    const e = one({ repRange, sets: 3 });
    expect(e.repRange).toBeNull();
    expect(e.sets).toBe(3);
  });

  test("a valid rep range is kept", () => {
    expect(one({ repRange: { start: 8, end: 12 } }).repRange).toEqual({ start: 8, end: 12 });
  });
});

// ---------- 2.10: ranges in the prompt ----------

test("the prompt takes the lower number for a range of sets only, and puts a rep range in repRange with reps null", () => {
  expect(SYSTEM_PROMPT).toMatch(/When a range of sets is given, use the lower number/);
  expect(SYSTEM_PROMPT).not.toMatch(/range of sets or reps/i);
  expect(SYSTEM_PROMPT).toMatch(/rep range such as "8-12" goes in repRange[^.]*reps is null/i);
});

test("the eval script has a 3x 8-12 case", () => {
  const script = readFileSync(resolve(__dirname, "../scripts/eval-clips.ts"), "utf8");
  expect(script).toContain("3x 8-12");
});

// ---------- 2.7: no client component reaches server-only modules ----------

describe("client bundle hygiene", () => {
  const SRC = resolve(__dirname, "../src");
  const FORBIDDEN = ["lib/hevy/client.ts", "lib/hevy/oauth.ts", "lib/extract.ts", "lib/limits.ts", "lib/session.ts", "lib/tiktok.ts", "lib/subtitles.ts"].map((p) => join(SRC, p));

  const files = (dir: string): string[] =>
    readdirSync(dir).flatMap((name) => {
      const p = join(dir, name);
      return statSync(p).isDirectory() ? files(p) : /\.(ts|tsx)$/.test(name) ? [p] : [];
    });

  function resolveImport(from: string, spec: string): string | null {
    let base: string;
    if (spec.startsWith("@/")) base = join(SRC, spec.slice(2));
    else if (spec.startsWith(".")) base = resolve(dirname(from), spec);
    else return null; // a package
    for (const candidate of [base, `${base}.ts`, `${base}.tsx`, join(base, "index.ts"), join(base, "index.tsx")]) {
      try {
        if (statSync(candidate).isFile()) return candidate;
      } catch {
        // try the next one
      }
    }
    return null; // a stylesheet, an image or a JSON file: none can import code
  }

  const importsOf = (file: string): string[] => {
    const text = readFileSync(file, "utf8");
    const specs = [...text.matchAll(/(?:import|export)\s[^"';]*?from\s*["']([^"']+)["']|import\s*["']([^"']+)["']|import\(\s*["']([^"']+)["']\s*\)/g)].map((m) => m[1] ?? m[2] ?? m[3]);
    return specs.map((s) => resolveImport(file, s)).filter((p): p is string => p !== null);
  };

  const clientFiles = files(SRC).filter((f) => /^\s*["']use client["']/.test(readFileSync(f, "utf8")));

  test("there are client components to check", () => {
    expect(clientFiles.length).toBeGreaterThan(5);
    expect(clientFiles.map((f) => relative(SRC, f))).toContain(join("app", "add", "AddFlow.tsx"));
  });

  test("no client component imports, directly or not, the Hevy client, OAuth, the model calls, the limits, the session or the TikTok page fetch", () => {
    const reached: string[] = [];
    for (const start of clientFiles) {
      const seen = new Set<string>();
      const stack: { file: string; path: string[] }[] = [{ file: start, path: [relative(SRC, start)] }];
      while (stack.length) {
        const { file, path } = stack.pop()!;
        if (seen.has(file)) continue;
        seen.add(file);
        if (FORBIDDEN.includes(file)) {
          reached.push(path.join(" → "));
          continue;
        }
        for (const next of importsOf(file)) stack.push({ file: next, path: [...path, relative(SRC, next)] });
      }
    }
    expect(reached).toEqual([]);
  });

  test("the walk does find a forbidden module when one is imported (the check is not vacuous)", () => {
    const route = join(SRC, "app", "api", "clip", "route.ts");
    const direct = importsOf(route);
    expect(direct).toContain(join(SRC, "lib", "limits.ts"));
    expect(direct).toContain(join(SRC, "lib", "extract.ts"));
    expect(direct).toContain(join(SRC, "lib", "tiktok.ts"));
  });

  test("the link helpers the client uses import nothing, and the page fetch takes them from there", () => {
    expect(importsOf(join(SRC, "lib", "tiktok-url.ts"))).toEqual([]);
    expect(importsOf(join(SRC, "lib", "tiktok.ts"))).toContain(join(SRC, "lib", "tiktok-url.ts"));
    expect(importsOf(join(SRC, "lib", "schema.ts"))).not.toContain(join(SRC, "lib", "tiktok.ts"));
  });
});

// ---------- final fix wave: prompt, eval case, route duration, README ----------

describe("final fix wave", () => {
  test("the prompt's first line says it reads the caption, the on-screen text and, when present, subtitles", () => {
    expect(SYSTEM_PROMPT.split("\n")[0]).toMatch(/^You read the caption, on-screen text and, when present, subtitles of a short gym or fitness video/);
    expect(SYSTEM_PROMPT).not.toMatch(/auto-generated/i);
    expect(SYSTEM_PROMPT).toMatch(/creator's speech, as subtitles under "Spoken"/);
  });

  test("the prompt counts \"no rest between\" as a superset only between two or more different exercises", () => {
    expect(SYSTEM_PROMPT).toMatch(/"no rest between" counts only when it is said about two or more different exercises \(for example "no rest between these two"\), never "no rest between sets" of one exercise/);
  });

  test("the eval script has a case where \"no rest between sets\" on two adjacent exercises makes no superset", () => {
    const script = readFileSync(resolve(__dirname, "../scripts/eval-clips.ts"), "utf8");
    expect(script).toContain('label: "no-rest-between-sets-is-not-a-superset"');
    expect(script).toMatch(/no rest between sets/);
  });

  test("/api/clip may run for up to 60 seconds", async () => {
    const route = readFileSync(resolve(__dirname, "../src/app/api/clip/route.ts"), "utf8");
    expect(route).toMatch(/^export const maxDuration = 60;$/m);
  });

  test("the README says the subtitles are read too, and what the shortcut shares", () => {
    const readme = readFileSync(resolve(__dirname, "../README.md"), "utf8");
    expect(readme).toContain("reads the video's caption, on-screen text and, when TikTok has them, its subtitles");
    expect(readme).not.toContain("reads the video's caption and on-screen text");
    expect(readme).toMatch(/for `\/add\?url=…` includes the TikTok link and any text shared with it/);
  });
});
