import { beforeEach, expect, test, vi } from "vitest";
import type { Session } from "@/lib/session";

let store: Session;
vi.mock("@/lib/session", async (orig) => ({
  ...(await orig<typeof import("@/lib/session")>()),
  getSession: async () => Object.assign(store, { save: async () => {} }),
}));
const { createCustomExercise, listTemplates } = vi.hoisted(() => ({ createCustomExercise: vi.fn(), listTemplates: vi.fn() }));
vi.mock("@/lib/hevy/client", async (orig) => ({ ...(await orig<typeof import("@/lib/hevy/client")>()), createCustomExercise, listTemplates }));

import { HevyError } from "@/lib/hevy/client";
import { POST } from "@/app/api/custom-exercise/route";

const hevy = { accessToken: "a", refreshToken: "r", expiresAt: 1, userId: "u", username: "n" };
const post = (body: unknown) =>
  POST(new Request("http://localhost/api/custom-exercise", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) }));
const good = { title: "  Archer Pull ", exercise_type: "bodyweight_reps", equipment_category: "none", muscle_group: "upper_back" };

beforeEach(() => {
  store = { hevy } as Session;
  createCustomExercise.mockReset().mockResolvedValue({ id: "12345", verified: true });
  listTemplates.mockReset().mockResolvedValue([]);
});

test("401 reconnect without a session", async () => {
  store = {} as Session;
  const res = await post(good);
  expect(res.status).toBe(401);
  expect(await res.json()).toEqual({ code: "reconnect" });
  expect(createCustomExercise).not.toHaveBeenCalled();
});

test("posts { exercise } to Hevy and returns the template with the id as a string", async () => {
  const res = await post(good);
  expect(res.status).toBe(200);
  expect(createCustomExercise.mock.calls[0][1]).toEqual({
    exercise: { title: "Archer Pull", exercise_type: "bodyweight_reps", equipment_category: "none", muscle_group: "upper_back" },
  });
  expect(await res.json()).toEqual({
    template: { id: "12345", title: "Archer Pull", type: "bodyweight_reps", primary_muscle_group: "upper_back", equipment: "none", is_custom: true },
  });
});

test.each([
  ["not JSON", "{nope"],
  ["empty title", { ...good, title: "   " }],
  ["title over 100", { ...good, title: "x".repeat(101) }],
  ["type outside the enum", { ...good, exercise_type: "pull_up" }],
  ["equipment outside the enum", { ...good, equipment_category: "cable" }],
  ["muscle outside the enum", { ...good, muscle_group: "back" }],
  ["a missing field", { title: "A", exercise_type: "weight_reps", equipment_category: "none" }],
])("400 bad-request: %s", async (_n, body) => {
  const res = await post(body);
  expect(res.status).toBe(400);
  expect(await res.json()).toEqual({ code: "bad-request" });
  expect(createCustomExercise).not.toHaveBeenCalled();
});

test("Hevy's custom exercise limit becomes 409 with its message", async () => {
  createCustomExercise.mockRejectedValue(new HevyError("custom-exercise-limit", "Free accounts can have 1 custom exercise"));
  const res = await post(good);
  expect(res.status).toBe(409);
  expect(await res.json()).toEqual({ code: "custom-exercise-limit", message: "Free accounts can have 1 custom exercise" });
});

test("other Hevy failures use the shared mapping", async () => {
  createCustomExercise.mockRejectedValue(new HevyError("rate-limited", "x"));
  expect((await post(good)).status).toBe(429);
});

const tpl = (id: string, title: string, is_custom = true) => ({ id, title, type: "weight_reps", primary_muscle_group: "lats", equipment: "none", is_custom });

test("with an id, the template list is not read", async () => {
  await post(good);
  expect(listTemplates).not.toHaveBeenCalled();
});

test("no id: finds the custom exercise by title after the create and returns its real fields", async () => {
  createCustomExercise.mockResolvedValue({ id: null, verified: false });
  listTemplates.mockResolvedValue([tpl("X1", "Archer Pull", false), tpl("C1", "Archer Pull")]);
  const res = await post(good);
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ template: tpl("C1", "Archer Pull") });
  expect(listTemplates).toHaveBeenCalledTimes(1);
  expect(listTemplates.mock.invocationCallOrder[0]).toBeGreaterThan(createCustomExercise.mock.invocationCallOrder[0]);
});

test("no id: several matches take the last; exact case beats a case-insensitive match", async () => {
  createCustomExercise.mockResolvedValue({ id: null, verified: false });
  listTemplates.mockResolvedValue([tpl("C1", "Archer Pull"), tpl("C2", "Archer Pull"), tpl("C3", "archer pull")]);
  expect(((await (await post(good)).json()) as { template: { id: string } }).template.id).toBe("C2");
  listTemplates.mockResolvedValue([tpl("C1", "archer pull"), tpl("C2", "ARCHER PULL")]);
  expect(((await (await post(good)).json()) as { template: { id: string } }).template.id).toBe("C2");
});

test("no id and nothing found: still 200, created", async () => {
  createCustomExercise.mockResolvedValue({ id: null, verified: false });
  listTemplates.mockResolvedValue([tpl("C9", "Other")]);
  const res = await post(good);
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ template: null, created: true });
});

test("no id and the list read fails: still 200, created", async () => {
  createCustomExercise.mockResolvedValue({ id: null, verified: false });
  listTemplates.mockRejectedValue(new HevyError("unknown"));
  const res = await post(good);
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ template: null, created: true });
});

test("a trusted id (from a JSON object) is used as-is and the template list is not read", async () => {
  createCustomExercise.mockResolvedValue({ id: "777", verified: true });
  const res = await post(good);
  expect(((await res.json()) as { template: { id: string } }).template.id).toBe("777");
  expect(listTemplates).not.toHaveBeenCalled();
});

test("a candidate id found in the list returns that template's real fields, read once after the create", async () => {
  createCustomExercise.mockResolvedValue({ id: "D04AC939", verified: false });
  const real = { id: "D04AC939", title: "Archer Pull (Ring)", type: "reps_only", primary_muscle_group: "lats", equipment: "other", is_custom: true };
  listTemplates.mockResolvedValue([tpl("C1", "Archer Pull"), real]);
  const res = await post(good);
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ template: real });
  expect(listTemplates).toHaveBeenCalledTimes(1);
  expect(listTemplates.mock.invocationCallOrder[0]).toBeGreaterThan(createCustomExercise.mock.invocationCallOrder[0]);
});

test("a candidate like OK that is not in the list falls back to the title match and never returns OK", async () => {
  createCustomExercise.mockResolvedValue({ id: "OK", verified: false });
  listTemplates.mockResolvedValue([tpl("X1", "Archer Pull", false), tpl("C7", "archer pull"), tpl("C8", "Other")]);
  const res = await post(good);
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ template: tpl("C7", "archer pull") });
});

test("a candidate not in the list and no title match: 200 created with no template", async () => {
  createCustomExercise.mockResolvedValue({ id: "OK", verified: false });
  listTemplates.mockResolvedValue([tpl("C9", "Other"), tpl("X1", "Archer Pull", false)]);
  const res = await post(good);
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ template: null, created: true });
});

test("a candidate id and the list read fails: 200 created with no template", async () => {
  createCustomExercise.mockResolvedValue({ id: "456", verified: false });
  listTemplates.mockRejectedValue(new HevyError("unknown"));
  const res = await post(good);
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ template: null, created: true });
  expect(listTemplates).toHaveBeenCalledTimes(1);
});
