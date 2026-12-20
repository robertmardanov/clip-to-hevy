// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import templates from "./fixtures/templates.json";

let search = "";
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(search) }));
import AddRoute from "@/app/add/AddRoute";

const NO_LINK = "No link came through. Paste it here.";
const defaultFetch = async (input: RequestInfo | URL, init?: RequestInit) => {
  void init;
  if (String(input) === "/api/templates") return new Response(JSON.stringify({ templates }), { status: 200 });
  return new Response(JSON.stringify({ code: "unreadable" }), { status: 400 });
};
const fetchMock = vi.fn(defaultFetch);

beforeEach(() => {
  fetchMock.mockClear();
  fetchMock.mockImplementation(defaultFetch); // a test that swaps the answers never leaks them into the next one
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test.each(["?url=", "?url=%20%20"])("%s shows the link form and the no-link line, and sends nothing", (q) => {
  search = q;
  render(<AddRoute />);
  expect(screen.getByLabelText("TikTok link")).toBeTruthy();
  expect(screen.getByText(NO_LINK)).toBeTruthy();
  expect(screen.queryByText("Reading the video…")).toBeNull();
  expect(fetchMock).not.toHaveBeenCalled();
});

test("plain /add shows the form without the line", () => {
  search = "";
  render(<AddRoute />);
  expect(screen.getByLabelText("TikTok link")).toBeTruthy();
  expect(screen.queryByText(NO_LINK)).toBeNull();
});

test("an empty url with paste=1 shows the paste box", () => {
  search = "?url=&paste=1";
  render(<AddRoute />);
  expect(screen.getByLabelText("Paste the workout text")).toBeTruthy();
  expect(screen.queryByText("Reading the video…")).toBeNull();
});

test("a link with surrounding whitespace is trimmed before use", async () => {
  search = "?url=%20https%3A%2F%2Fvm.tiktok.com%2Fx%2F%20";
  render(<AddRoute />);
  await waitFor(() => expect(fetchMock.mock.calls.some((c) => String(c[0]) === "/api/clip")).toBe(true));
  const call = fetchMock.mock.calls.find((c) => String(c[0]) === "/api/clip")!;
  expect(JSON.parse(String(call[1]!.body))).toEqual({ url: "https://vm.tiktok.com/x/" });
});

test("a raw, un-encoded link after url= is sent as is", async () => {
  search = "?url=https://vm.tiktok.com/ZMexample3/";
  render(<AddRoute />);
  await waitFor(() => expect(fetchMock.mock.calls.some((c) => String(c[0]) === "/api/clip")).toBe(true));
  const call = fetchMock.mock.calls.find((c) => String(c[0]) === "/api/clip")!;
  expect(JSON.parse(String(call[1]!.body))).toEqual({ url: "https://vm.tiktok.com/ZMexample3/" });
});

const SHARED = "https://vm.tiktok.com/ZMexample3/";
const clipBody = () => JSON.parse(String(fetchMock.mock.calls.find((c) => String(c[0]) === "/api/clip")![1]!.body));
const q = (o: Record<string, string>) => "?" + new URLSearchParams(o).toString();

test.each([
  ["text with the link among words", { title: "x", text: `Check out this video! ${SHARED}` }],
  ["link in title only", { title: `Look ${SHARED}` }],
  ["url that is prose around the link", { url: `see ${SHARED}.` }],
  ["a non-TikTok url but a link in text", { url: "https://example.com/a", text: SHARED }],
])("share: %s reads the same link as ?url=", async (_n, p) => {
  search = q(p);
  render(<AddRoute />);
  await waitFor(() => expect(fetchMock.mock.calls.some((c) => String(c[0]) === "/api/clip")).toBe(true));
  expect(clipBody()).toEqual({ url: SHARED });
});

test("share: a real url wins over the text", async () => {
  search = q({ url: SHARED, text: "https://www.tiktok.com/@a/video/2" });
  render(<AddRoute />);
  await waitFor(() => expect(fetchMock.mock.calls.some((c) => String(c[0]) === "/api/clip")).toBe(true));
  expect(clipBody()).toEqual({ url: SHARED });
});

test("share: text with no TikTok link shows the no-link line and the form, reads nothing and does not show the text", () => {
  search = q({ title: "Shopping", text: "milk, eggs https://example.com/x" });
  render(<AddRoute />);
  expect(screen.getByLabelText("TikTok link")).toBeTruthy();
  expect(screen.getByText(NO_LINK)).toBeTruthy();
  expect(screen.queryByText(/milk/)).toBeNull();
  expect(screen.queryByText("Reading the video…")).toBeNull();
  expect(fetchMock).not.toHaveBeenCalled();
});

test("share: an Instagram url keeps the Instagram message and reads nothing", () => {
  search = q({ url: "https://www.instagram.com/reel/abc/", text: SHARED });
  render(<AddRoute />);
  expect(screen.getByText("Instagram doesn’t let apps read a Reel from its link. Paste the caption here.")).toBeTruthy();
  expect(fetchMock).not.toHaveBeenCalled();
});

test("share: example=1 still wins over a shared link", () => {
  search = q({ example: "1", text: SHARED });
  render(<AddRoute />);
  expect(fetchMock.mock.calls.some((c) => String(c[0]) === "/api/clip")).toBe(false);
});

test("share: a title alone with no link also shows the no-link line", () => {
  search = q({ title: "Hello" });
  render(<AddRoute />);
  expect(screen.getByText(NO_LINK)).toBeTruthy();
  expect(fetchMock).not.toHaveBeenCalled();
});

test("share: a url that is a TikTok link followed by words sends only the link", async () => {
  search = q({ url: `${SHARED} Check this` });
  render(<AddRoute />);
  await waitFor(() => expect(fetchMock.mock.calls.some((c) => String(c[0]) === "/api/clip")).toBe(true));
  expect(clipBody()).toEqual({ url: SHARED });
});

test("share: a ~400-character link in text is sent whole", async () => {
  const long = "https://www.tiktok.com/@someone/video/7123456789012345678?" + "utm_source=share&".repeat(20) + "_r=1";
  search = q({ text: `Look ${long}` });
  render(<AddRoute />);
  await waitFor(() => expect(fetchMock.mock.calls.some((c) => String(c[0]) === "/api/clip")).toBe(true));
  expect(clipBody()).toEqual({ url: long });
});

const INSTAGRAM_LINE = "Instagram doesn’t let apps read a Reel from its link. Paste the caption here.";

test.each([
  ["text", { title: "Reel", text: "Look at this https://www.instagram.com/reel/abc/ wow" }],
  ["title", { title: "https://instagram.com/reel/abc/" }],
])("share: an Instagram link only in %s shows the Instagram message and reads nothing", (_n, p) => {
  search = q(p);
  render(<AddRoute />);
  expect(screen.getByText(INSTAGRAM_LINE)).toBeTruthy();
  expect(screen.queryByText(NO_LINK)).toBeNull();
  expect(fetchMock).not.toHaveBeenCalled();
});

test("share: a url that is not a link, with an Instagram link in text, shows the Instagram message", () => {
  search = q({ url: "hello", text: "Look https://www.instagram.com/reel/abc/ wow" });
  render(<AddRoute />);
  expect(screen.getByText(INSTAGRAM_LINE)).toBeTruthy();
  expect(fetchMock).not.toHaveBeenCalled();
});

test("share: a TikTok link anywhere wins over an Instagram link in the text", async () => {
  search = q({ title: `Look ${SHARED}`, text: "https://www.instagram.com/reel/abc/" });
  render(<AddRoute />);
  await waitFor(() => expect(fetchMock.mock.calls.some((c) => String(c[0]) === "/api/clip")).toBe(true));
  expect(clipBody()).toEqual({ url: SHARED });
  expect(screen.queryByText(INSTAGRAM_LINE)).toBeNull();
});

test("share: signed out, the connect link returns to the extracted link, not the text", async () => {
  fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
    if (String(input) === "/api/me") return new Response(JSON.stringify({ connected: false }), { status: 200 });
    return new Response(JSON.stringify({ code: "reconnect" }), { status: 401 });
  });
  search = q({ text: "milk " + SHARED });
  render(<AddRoute />);
  const link = (await screen.findByRole("link", { name: "Connect Hevy" })) as HTMLAnchorElement;
  const href = link.getAttribute("href")!;
  expect(href).toBe("/api/oauth/start?returnTo=" + encodeURIComponent("/add?url=" + encodeURIComponent(SHARED)));
  expect(href).not.toContain("milk");
  expect(fetchMock.mock.calls.some((c) => String(c[0]) === "/api/clip")).toBe(false);
});

