// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams("") }));

import Home from "@/app/page";
import ConnectionPanel from "@/app/ConnectionPanel";

const A = "From Reels, Shorts or anywhere else, paste the caption instead.";
const C = "Clip to Hevy is an independent app. It is not made or endorsed by Hevy.";
const D = "Hevy will ask you to let Clip to Hevy edit your routines and exercises. It never sees your workouts.";

const meIs = (body: unknown) =>
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(body), { status: 200 })));

beforeEach(() => meIs({ connected: false }));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test("home: the Reels and Shorts sentence is gone", () => {
  render(<Home />);
  expect(screen.queryByText(A)).toBeNull();
  expect(document.body.textContent).not.toMatch(/Reels|Shorts/);
});

test("the independence line is not on the home page itself (the layout footer renders it)", () => {
  render(<Home />);
  expect(screen.queryByText(C)).toBeNull();
  expect(screen.getByRole("link", { name: "Privacy" })).toBeTruthy();
});

test("not connected: permissions line sits directly under Connect Hevy", async () => {
  render(<ConnectionPanel />);
  const connect = await screen.findByRole("link", { name: "Connect Hevy" });
  const line = screen.getByText(D);
  expect(connect.nextElementSibling).toBe(line);
  expect(line.className).toMatch(/hint|muted/);
});

test("connect link failing to load the session still shows the permissions line", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("offline"); }));
  render(<ConnectionPanel />);
  await screen.findByRole("link", { name: "Connect Hevy" });
  expect(screen.getByText(D)).toBeTruthy();
});

test("connected: no permissions line", async () => {
  meIs({ connected: true, username: "lifter" });
  render(<ConnectionPanel />);
  await screen.findByText("Connected to Hevy");
  expect(screen.getByText("@lifter")).toBeTruthy();
  expect(screen.queryByText(D)).toBeNull();
});
