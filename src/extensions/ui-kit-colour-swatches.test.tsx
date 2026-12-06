// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// ui.ColourSwatches: a row of colour dots, one chosen, as a colour mixer picks
// the colour it edits. The chosen swatch takes the pressed Button's look, each
// names its colour in a tooltip and to a screen reader, and the row is a
// group of ordinary buttons the keyboard reaches.

import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { ColourSwatches, uiKit } from "./ui-kit";

const ITEMS = [
  { id: "red", label: "Red", colour: "#e74c3c" },
  { id: "green", label: "Green", colour: "#2ecc71" },
  { id: "blue", label: "Blue", colour: "#3498db" },
];

describe("ui.ColourSwatches", () => {
  it("is in the kit", () => {
    expect(uiKit.ColourSwatches).toBe(ColourSwatches);
  });

  it("draws one button per item, named and titled by its label", () => {
    render(<ColourSwatches items={ITEMS} value="red" onChange={() => {}} />);
    const buttons = screen.getAllByRole("button");
    expect(buttons.map((b) => b.getAttribute("aria-label"))).toEqual(["Red", "Green", "Blue"]);
    expect(buttons.map((b) => b.title)).toEqual(["Red", "Green", "Blue"]);
  });

  it("paints each dot in its colour", () => {
    render(<ColourSwatches items={ITEMS} value="red" onChange={() => {}} />);
    const dot = screen.getByRole("button", { name: "Green" }).querySelector("span") as HTMLElement;
    expect(dot.style.background).toBe("rgb(46, 204, 113)");
  });

  it("marks only the chosen swatch as pressed, in the active Button's look", () => {
    render(<ColourSwatches items={ITEMS} value="green" onChange={() => {}} />);
    const pressed = screen.getAllByRole("button").map((b) => b.getAttribute("aria-pressed"));
    expect(pressed).toEqual(["false", "true", "false"]);
    const chosen = screen.getByRole("button", { name: "Green" });
    expect(chosen.classList.contains("bg-slider-fill")).toBe(true);
    expect(screen.getByRole("button", { name: "Red" }).classList.contains("bg-slider-fill")).toBe(false);
  });

  it("calls onChange with the item's id", () => {
    const onChange = vi.fn();
    render(<ColourSwatches items={ITEMS} value="red" onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: "Blue" }));
    expect(onChange).toHaveBeenCalledExactlyOnceWith("blue");
  });

  it("is a named group when given an ariaLabel, and plain buttons for the keyboard", () => {
    render(<ColourSwatches items={ITEMS} value="red" onChange={() => {}} ariaLabel="Colour" />);
    expect(screen.getByRole("group", { name: "Colour" })).toBeTruthy();
    for (const b of screen.getAllByRole("button")) expect(b.getAttribute("tabindex")).not.toBe("-1");
  });

  it("dims and disables every swatch while disabled", () => {
    const onChange = vi.fn();
    render(<ColourSwatches items={ITEMS} value="red" onChange={onChange} disabled />);
    for (const b of screen.getAllByRole("button") as HTMLButtonElement[]) expect(b.disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Blue" }));
    expect(onChange).not.toHaveBeenCalled();
  });

  it("sizes the swatches like a Button's sm and md", () => {
    const { rerender } = render(<ColourSwatches items={ITEMS} value="red" onChange={() => {}} size="sm" />);
    expect(screen.getAllByRole("button")[0].classList.contains("py-1")).toBe(true);
    rerender(<ColourSwatches items={ITEMS} value="red" onChange={() => {}} size="md" />);
    expect(screen.getAllByRole("button")[0].classList.contains("py-1.5")).toBe(true);
  });

  it("keeps each dot round in a narrow row: no side padding to squeeze it, and it never shrinks", () => {
    render(<ColourSwatches items={ITEMS} value="red" onChange={() => {}} />);
    for (const b of screen.getAllByRole("button")) {
      expect(b.classList.contains("px-0")).toBe(true);
      expect(b.querySelector("span")?.classList.contains("shrink-0")).toBe(true);
    }
  });

  it("gives the chosen swatch a border like the others, so the row doesn't shift when you pick", () => {
    render(<ColourSwatches items={ITEMS} value="red" onChange={() => {}} />);
    for (const b of screen.getAllByRole("button")) {
      expect(b.classList.contains("border")).toBe(true);
      expect(b.classList.contains("basis-0")).toBe(true);
    }
  });
});
