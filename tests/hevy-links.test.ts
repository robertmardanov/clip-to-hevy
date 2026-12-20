import { expect, test } from "vitest";
import { hevyRoutineUrl } from "@/lib/hevy/links";

const ID = "948f55af-bc84-4732-9180-5949802c0442";

test("a valid routine id gives the routine URL", () => {
  expect(hevyRoutineUrl(ID)).toBe(`https://hevy.com/routine/${ID}`);
});

test.each([null, undefined, "", "../x", "a b", "a".repeat(100), "R1", `${ID}/../x`])("%j falls back to hevy.com", (v) => {
  expect(hevyRoutineUrl(v as string | null | undefined)).toBe("https://hevy.com/");
});
