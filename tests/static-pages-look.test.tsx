// @vitest-environment jsdom
import { afterEach, expect, test, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import Privacy from "@/app/privacy/page";

afterEach(() => { cleanup(); vi.doUnmock("@/lib/shortcut"); vi.resetModules(); });

const LINK = "https://www.icloud.com/shortcuts/0123456789abcdef";
const ADDRESS = "https://clip-to-hevy.vercel.app/add?url=";

test("privacy: every section heading is still a heading and sits in its own card", () => {
  render(<Privacy />);
  for (const name of ["What it reads", "What goes to an AI model", "What is stored", "What it asks Hevy for", "How to disconnect"]) {
    const h = screen.getByRole("heading", { level: 2, name });
    const card = h.closest(".card");
    expect(card, name).not.toBeNull();
    expect(card!.parentElement!.closest(".card")).toBeNull();
  }
  expect(screen.getByRole("heading", { level: 1, name: "Privacy" })).toBeTruthy();
  expect(document.querySelectorAll(".card")).toHaveLength(5);
});

test("privacy: Back to home sits last, outside the cards; retention text and link are in the AI card", () => {
  render(<Privacy />);
  const back = screen.getByRole("link", { name: "Back to home" });
  expect(back.closest(".card")).toBeNull();
  expect(screen.queryByText("Clip to Hevy is an independent app. It is not made or endorsed by Hevy.")).toBeNull();
  const para = screen.getByText(/^Anthropic deletes what is sent to it within 30 days, unless it has to keep it longer to enforce its usage policy or to comply with the law, and does not use it to train its models\. Clip to Hevy itself keeps none of it\./);
  const card = para.closest(".card")!;
  expect(within(card as HTMLElement).getByRole("heading", { name: "What goes to an AI model" })).toBeTruthy();
  expect(card.lastElementChild!.textContent).toContain("Anthropic’s data retention policy");
  const link = screen.getByRole("link", { name: "Anthropic’s data retention policy" });
  expect(link.getAttribute("href")).toBe("https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-my-organization-s-data");
  expect(link.getAttribute("rel")).toBe("noopener noreferrer");
  expect(link.closest(".card")).toBe(card);
  expect(screen.queryByRole("link", { name: /30 days/ })).toBeNull();
});

test("privacy: wording is untouched", () => {
  render(<Privacy />);
  const t = document.body.textContent ?? "";
  expect(t).toContain("text you paste yourself is sent to the AI model");
  expect(t).toContain("The app keeps no copy of your clips or your Hevy data.");
  expect(t).toContain("Nothing is written to");
  expect(t).toContain("Tap Disconnect on the home page.");
});

async function renderShortcut(constant: string) {
  vi.resetModules();
  vi.doMock("@/lib/shortcut", async (orig) => ({ ...(await orig<typeof import("@/lib/shortcut")>()), SHORTCUT_ICLOUD_URL: constant }));
  const { default: Page } = await import("@/app/shortcut/page");
  return render(<Page />);
}

test("shortcut: install link is a primary button, steps stay ordered lists", async () => {
  await renderShortcut(LINK);
  const a = screen.getByRole("link", { name: "Add to share menu" });
  expect(a.classList.contains("primary")).toBe(true);
  expect(a.classList.contains("btn")).toBe(true);
  const lists = document.querySelectorAll("ol");
  expect(lists).toHaveLength(3);
  expect(within(lists[0] as HTMLElement).getAllByRole("listitem")).toHaveLength(3);
  expect(within(lists[1] as HTMLElement).getAllByRole("listitem")).toHaveLength(5);
  for (const li of document.querySelectorAll("ol li")) expect(li.querySelector("svg, img")).toBeNull();
});

test("shortcut: the address stays in a code element with the exact text", async () => {
  await renderShortcut("");
  const code = document.querySelector("code")!;
  expect(code.textContent).toBe(ADDRESS);
  expect(code.classList.contains("copy")).toBe(true);
  expect(document.querySelectorAll("ol")).toHaveLength(2);
  expect((document.querySelectorAll("ol")[0] as HTMLElement).querySelectorAll("li")).toHaveLength(5);
});
