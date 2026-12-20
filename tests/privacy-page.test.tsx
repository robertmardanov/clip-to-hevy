// @vitest-environment jsdom
import { afterEach, expect, test } from "vitest";
import { cleanup, render } from "@testing-library/react";
import Privacy from "@/app/privacy/page";

afterEach(cleanup);

const text = () => {
  render(<Privacy />);
  return document.body.textContent ?? "";
};

test("says that text you paste yourself also goes to the model", () => {
  expect(text()).toMatch(/text you paste yourself is sent to the AI model/i);
});

test("says a second cookie holds the daily counter, which Disconnect keeps", () => {
  const t = text();
  expect(t).toMatch(/A second cookie holds a count of today’s clips and cue suggestions/i);
  expect(t).not.toMatch(/removes the cookie from your browser/i);
  expect(t).toMatch(/Disconnect .*removes your Hevy connection/i);
});

test("names all three cookies: the connection, the count with the last-visit date, and the short-lived sign-in one", () => {
  const t = text();
  expect(t).toContain("A second cookie holds a count of today’s clips and cue suggestions, so the app can stop at 20 a day, and the date of your last visit.");
  expect(t).toContain("it holds the page to return to and a one-time code that checks the reply came from Hevy.");
  expect(t).toContain("Your Hevy connection is stored only in an encrypted cookie in your browser. It lasts for up to a year after your last visit.");
});

test("says the host's request log records page addresses, including the TikTok link on /add", () => {
  expect(text()).toMatch(/request log records the address of each page you open.*TikTok link and any text shared with it/i);
});

test("no longer claims nothing else is sent", () => {
  expect(text()).not.toMatch(/Nothing else is sent unless/);
});

test("says what the server keeps for the daily limit and no longer says there is no database", () => {
  const t = text();
  expect(t).toContain(
    "The app keeps no copy of your clips or your Hevy data. To enforce the daily limits, its server keeps two numbers per connected account, the count of today’s clips and cue suggestions and the count of today’s requests to Hevy, under a scrambled ID, and one number for the whole app. Each is deleted within three days. These counts are held by Upstash, the app’s data store.",
  );
  expect(t).not.toMatch(/no database/i);
  expect(t).not.toMatch(/for two days/);
});

test("says the subtitles are read from TikTok and sent to the model, and that video and audio are not downloaded", () => {
  const t = text();
  expect(t).toContain("the app reads the caption, the text shown on screen and, when TikTok provides them, the video’s subtitles. It never downloads or keeps the video itself.");
  expect(t).toContain("That caption, on-screen text and subtitles are sent to an AI model (Anthropic’s Claude)");
});
