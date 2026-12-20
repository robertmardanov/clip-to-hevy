// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { Suspense } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import userEvent from "@testing-library/user-event";

vi.mock("next/font/google", () => ({ Inter: () => ({ variable: "x", className: "x" }) }));
vi.mock("@/app/globals.css", () => ({}));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams("") }));

import RootLayout from "@/app/layout";
import Home from "@/app/page";
import Privacy from "@/app/privacy/page";
import Shortcut from "@/app/shortcut/page";
import AddPage from "@/app/add/page";
import AddFlow from "@/app/add/AddFlow";
import { PERMISSIONS_LINE } from "@/app/copy";
import templates from "./fixtures/templates.json";

const IND = "Clip to Hevy is an independent app. It is not made or endorsed by Hevy.";
const PERMS = "Hevy will ask you to let Clip to Hevy edit your routines and exercises. It never sees your workouts.";

type Handler = () => { status?: number; body: unknown };
let routes: Record<string, Handler>;
const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
  const h = routes[String(input)];
  if (!h) throw new Error(`unexpected fetch ${String(input)}`);
  const { status = 200, body } = h();
  return new Response(JSON.stringify(body), { status });
});
const source = { url: "https://www.tiktok.com/@coach/video/1", handle: "coach", caption: "", overlays: [] };

beforeEach(() => {
  fetchMock.mockClear();
  vi.stubGlobal("fetch", fetchMock);
  routes = {
    "/api/templates": () => ({ body: { templates } }),
    "/api/clip": () => ({
      body: { source, result: { kind: "single", title: null, exercises: [{ name: "Barbell bench press", cues: [], sets: null, reps: null, repRange: null }] } },
    }),
    "/api/save": () => ({ body: { routineId: "R1", title: "Barbell bench press" } }),
  };
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test("the layout renders the independence line once, in one footer landmark", () => {
  const html = renderToStaticMarkup(RootLayout({ children: <p>page</p> } as never));
  expect(html.split(IND)).toHaveLength(2);
  expect(html.match(/<footer/g)).toHaveLength(1);
  expect(html).toMatch(/<footer[^>]*>[^]*Clip to Hevy is an independent app/);
});

test("no page renders the independence line itself, and none mentions Reels or Shorts", () => {
  for (const page of [<Home key="h" />, <Privacy key="p" />, <Shortcut key="s" />, <AddPage key="a" />]) {
    const { container, unmount } = render(page);
    expect(container.textContent).not.toContain(IND);
    expect(container.textContent).not.toMatch(/Reels|Shorts/);
    unmount();
  }
});

test("the permissions sentence is one shared constant", () => {
  expect(PERMISSIONS_LINE).toBe(PERMS);
});

test("/add reconnect panel shows the permissions line under Connect Hevy", async () => {
  routes["/api/templates"] = () => ({ status: 401, body: { code: "reconnect" } });
  render(<AddFlow url="https://www.tiktok.com/@coach/video/1" />);
  const connect = await screen.findByRole("link", { name: "Connect Hevy" });
  expect(connect.nextElementSibling?.textContent).toBe(PERMS);
});

test("an Instagram link goes straight to its message: no gate, templates or clip call", async () => {
  render(<AddFlow url="https://www.instagram.com/reel/abc/" />);
  await screen.findByText(/Instagram doesn’t let apps read a Reel/);
  expect(fetchMock).not.toHaveBeenCalled();
});

test("the /add Loading fallback is a status", () => {
  const find = (node: unknown): { fallback?: React.ReactElement<{ role?: string }> } | null => {
    if (!node || typeof node !== "object") return null;
    const el = node as { type?: unknown; props?: { children?: unknown; fallback?: React.ReactElement<{ role?: string }> } };
    if (el.type === Suspense) return el.props as never;
    for (const c of [el.props?.children].flat()) {
      const hit = find(c);
      if (hit) return hit;
    }
    return null;
  };
  const suspense = find(AddPage());
  // The fallback also carries the page heading now, since AddFlow draws the heading once it runs.
  render(suspense!.fallback!);
  expect(screen.getByRole("status").textContent).toBe("Loading…");
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Add exercise");
});

test("after Save, focus moves to the success status line", async () => {
  render(<AddFlow url="https://www.tiktok.com/@coach/video/1" />);
  await userEvent.click(await screen.findByRole("button", { name: /save to new routine/i }));
  const status = await screen.findByText(/Saved “Barbell bench press” to Hevy\./);
  expect(status.getAttribute("role")).toBe("status");
  expect(status.getAttribute("tabindex")).toBe("-1");
  await waitFor(() => expect(document.activeElement).toBe(status));
});

test("an exercise with none chosen has a placeholder heading marked so it is not styled as a name", async () => {
  routes["/api/clip"] = () => ({
    body: { source, result: { kind: "single", title: null, exercises: [{ name: "Zzyzx qqq widget", cues: [], sets: null, reps: null, repRange: null }] } },
  });
  render(<AddFlow url="https://www.tiktok.com/@coach/video/1" />);
  const h = await screen.findByRole("heading", { name: "Not in your Hevy exercises" });
  expect(h.closest(".exercise-card")?.classList.contains("unchosen")).toBe(true);
});
