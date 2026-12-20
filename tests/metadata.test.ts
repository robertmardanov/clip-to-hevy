import { expect, test, vi } from "vitest";

vi.mock("next/font/google", () => ({ Inter: () => ({ variable: "x", className: "x" }) }));
vi.mock("next/og", () => ({ ImageResponse: class {} }));
vi.mock("@/app/globals.css", () => ({}));

import { metadata } from "@/app/layout";
import * as apple from "@/app/apple-icon";
import * as og from "@/app/opengraph-image";

test("link-preview metadata", () => {
  expect((metadata.metadataBase as URL).href).toBe("https://clip-to-hevy.vercel.app/");
  expect(metadata.openGraph).toMatchObject({
    title: "Clip to Hevy",
    description: "Save a TikTok exercise to Hevy",
    type: "website",
  });
  expect((metadata.twitter as { card: string }).card).toBe("summary_large_image");
});

test("home-screen icon is 180 px PNG", () => {
  expect(apple.size).toEqual({ width: 180, height: 180 });
  expect(apple.contentType).toBe("image/png");
});

test("link-preview image is 1200x630 PNG with alt text", () => {
  expect(og.size).toEqual({ width: 1200, height: 630 });
  expect(og.contentType).toBe("image/png");
  expect(og.alt).toBe("Clip to Hevy: save a TikTok exercise to Hevy");
});
