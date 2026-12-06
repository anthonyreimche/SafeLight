// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The Develop status bar holds a button or two from each of many extensions,
// more than a window's width with the full set, which cut off the zoom row's
// 200%. The develop-toolbar slot keeps to one line: what doesn't fit wraps onto
// a hidden line, out of reach of Tab and screen readers, and a "»" button lists
// it in a card. jsdom has no layout, so which items wrapped is stubbed through
// their offsetTop.

import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { registerSlot, unregisterSlot } from "./registry";
import { Slot } from "./Slot";

const TOOLS = ["Compare", "Focus", "Inspect", "Loupe"];
const wrapped = new Set<string>();
const overhanging = new Set<string>();

beforeEach(() => {
  wrapped.clear();
  overhanging.clear();
  vi.spyOn(HTMLElement.prototype, "offsetTop", "get").mockImplementation(function (this: HTMLElement) {
    const id = this.dataset.slotItem;
    return id !== undefined && wrapped.has(id) ? 24 : 0;
  });
  vi.spyOn(HTMLElement.prototype, "offsetLeft", "get").mockImplementation(function (this: HTMLElement) {
    const id = this.dataset.slotItem;
    return id !== undefined && overhanging.has(id) ? -20 : 0;
  });
  act(() => {
    for (const name of TOOLS)
      registerSlot("acme", {
        id: `acme.${name}`,
        slot: "develop-toolbar",
        component: () => <button type="button">{name}</button>,
      });
  });
});

afterEach(() => {
  act(() => {
    for (const name of TOOLS) unregisterSlot("acme", `acme.${name}`);
  });
  vi.restoreAllMocks();
});

const more = () => screen.queryByRole("button", { name: "More status bar tools" });

describe("the develop-toolbar slot", () => {
  it("keeps its items on one clipped line, with no overflow button while they fit", () => {
    const { container } = render(<Slot name="develop-toolbar" />);
    const row = container.querySelector<HTMLElement>("[data-slot-row]")!;
    expect(row.className).toMatch(/\bflex-wrap\b/);
    expect(row.className).toMatch(/\boverflow-hidden\b/);
    // Inline, so a bar's stylesheet that keeps its other controls from
    // shrinking (Develop's does) can't keep the row from giving way.
    expect(row.style.flexShrink).toBe("1");
    expect(row.style.minWidth).toBe("0px");
    for (const name of TOOLS) expect(screen.getByRole("button", { name })).toBeTruthy();
    expect(more()).toBeNull();
  });

  it("hides what wrapped and lists it behind a » button", async () => {
    wrapped.add("acme.Inspect").add("acme.Loupe");
    render(<Slot name="develop-toolbar" />);
    expect(screen.queryByRole("button", { name: "Inspect" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Loupe" })).toBeNull();
    expect(screen.getByRole("button", { name: "Focus" })).toBeTruthy();
    const button = more()!;
    expect(button.textContent).toBe("»");
    expect(button.getAttribute("aria-expanded")).toBe("false");

    await userEvent.setup().click(button);
    const card = screen.getByRole("dialog", { name: "More status bar tools" });
    expect(button.getAttribute("aria-expanded")).toBe("true");
    expect(card.textContent).toBe("InspectLoupe");
    expect(screen.getByRole("button", { name: "Loupe" })).toBeTruthy();
  });

  // Under Larger text in a narrow window the row can be narrower than its first
  // item, which then hangs past the row's start and was drawn cut in half.
  it("sends an item wider than the row behind the » button too, drawn nowhere on the bar", async () => {
    overhanging.add("acme.Compare");
    wrapped.add("acme.Focus").add("acme.Inspect").add("acme.Loupe");
    const { container } = render(<Slot name="develop-toolbar" />);
    expect(screen.queryByRole("button", { name: "Compare" })).toBeNull();
    const cell = container.querySelector<HTMLElement>('[data-slot-item="acme.Compare"]')!;
    expect(cell.className).toMatch(/\binvisible\b/);

    await userEvent.setup().click(more()!);
    expect(screen.getByRole("dialog", { name: "More status bar tools" }).textContent).toBe("CompareFocusInspectLoupe");
  });

  it("lets an item back onto the line once it fits again", () => {
    wrapped.add("acme.Loupe");
    const { rerender } = render(<Slot name="develop-toolbar" />);
    expect(more()).not.toBeNull();
    wrapped.clear();
    act(() => window.dispatchEvent(new Event("resize")));
    rerender(<Slot name="develop-toolbar" />);
    expect(more()).toBeNull();
    expect(screen.getByRole("button", { name: "Loupe" })).toBeTruthy();
  });

  it("leaves other slots as they were", () => {
    act(() => registerSlot("acme", { id: "acme.lib", slot: "library-toolbar", component: () => <span>lib</span> }));
    const { container } = render(<Slot name="library-toolbar" />);
    expect(container.querySelector("[data-slot-row]")).toBeNull();
    expect(screen.getByText("lib")).toBeTruthy();
    act(() => unregisterSlot("acme", "acme.lib"));
  });
});
