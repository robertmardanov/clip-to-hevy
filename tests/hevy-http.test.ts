import { expect, test } from "vitest";
import { HevyError } from "@/lib/hevy/client";
import { hevyErrorResponse } from "@/lib/hevy/http";

async function msg(m: unknown) {
  const res = hevyErrorResponse(new HevyError("routine-limit", m as string));
  expect(res.status).toBe(409);
  return ((await res.json()) as { message: string }).message;
}

test("a normal short message passes through unchanged", async () =>
  expect(await msg("Free accounts can have 4 routines.")).toBe("Free accounts can have 4 routines."));
test("a 5,000-character message is cut to 200 plus an ellipsis", async () => {
  const out = await msg("a".repeat(5000));
  expect(out).toBe("a".repeat(200) + "…");
});
test("control characters, line breaks and tabs come out on one line", async () =>
  expect(await msg("one\u0000 two\r\nthree\t\tfour\u0007")).toBe("one two three four"));
test.each([{ a: 1 }, 42, null, undefined])("a non-string message (%j) falls back to the code", async (m) => {
  const e = new HevyError("routine-limit");
  Object.defineProperty(e, "message", { value: m }); // Error() stringifies, so set it directly
  const res = hevyErrorResponse(e);
  expect(((await res.json()) as { message: string }).message).toBe("routine-limit");
});
test("a message with nothing printable falls back to the code", async () =>
  expect(await msg("\u0000\r\n\t ")).toBe("routine-limit"));
test("status codes and fixed messages are unchanged", async () => {
  expect(hevyErrorResponse(new HevyError("not-found", "x")).status).toBe(404);
  const r = hevyErrorResponse(new HevyError("bad-request", "bad\u0000 field"));
  expect(r.status).toBe(400);
  expect(await r.json()).toEqual({ code: "bad-request", message: "bad field" });
});
