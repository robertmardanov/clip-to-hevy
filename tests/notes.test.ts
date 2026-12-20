import { expect, test } from "vitest";
import { buildPinnedNotes } from "@/lib/notes";

const src = {
  url: "https://www.tiktok.com/@pulls.with.sam/video/7000000000000000001",
  handle: "pulls.with.sam",
  caption: "c",
  overlays: [],
};
const line = "From @pulls.with.sam on TikTok: https://www.tiktok.com/@pulls.with.sam/video/7000000000000000001";

test("trims cues, drops empty ones, appends the source line", () => {
  expect(buildPinnedNotes(["a ", "", "b"], src).map((n) => n.content)).toEqual(["a", "b", line]);
});
test("no cues with a source gives only the source line", () => {
  expect(buildPinnedNotes([], src)).toEqual([{ content: line }]);
});
test("no cues and no source gives nothing", () => {
  expect(buildPinnedNotes(["  "], null)).toEqual([]);
});
test("each cue is cut to 10,000 characters", () => {
  expect(buildPinnedNotes(["x".repeat(10_050)], null)[0].content).toHaveLength(10_000);
});
