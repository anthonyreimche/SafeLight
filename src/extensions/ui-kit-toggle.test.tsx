// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The kit's Toggle keeps its label on one line, as slider labels do. In a row
// too narrow for it, as Larger text makes "Capture sharpening" beside its Auto
// button, the button could shrink to the label's longest word and wrap it onto
// two lines. The label is now cut with an ellipsis instead, the switch stays
// right after it, and the full label goes in the tooltip. jsdom lays nothing
// out, so the label's widths are stubbed where a test needs them cut.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import { Toggle } from "./ui-kit";

const noop = () => {};

let labelWidth = 0;
let boxWidth = 0;
beforeEach(() => {
  labelWidth = 60;
  boxWidth = 60;
  vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockImplementation(() => labelWidth);
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(() => boxWidth);
});
afterEach(() => vi.restoreAllMocks());

const label = () => screen.getByText("Capture sharpening");
const toggle = () => screen.getByRole("switch");

describe("Toggle's label", () => {
  it("stays on one line, cut with an ellipsis, and lets the row shrink it", () => {
    render(<Toggle checked onChange={noop} label="Capture sharpening" />);
    expect(label().className).toMatch(/\btruncate\b/);
    expect(label().className).toMatch(/\bmin-w-0\b/);
    expect(toggle().className).toMatch(/\bmin-w-0\b/);
    expect(toggle().className).toMatch(/\bmax-w-full\b/);
  });

  it("has no tooltip of its own while it fits", () => {
    render(<Toggle checked onChange={noop} label="Capture sharpening" />);
    expect(toggle().title).toBe("");
  });

  it("gives its full text in the tooltip once it is cut", () => {
    labelWidth = 120;
    render(<Toggle checked onChange={noop} label="Capture sharpening" />);
    expect(toggle().title).toBe("Capture sharpening");
  });

  it("puts the full text above the toggle's own tooltip", () => {
    labelWidth = 120;
    render(<Toggle checked onChange={noop} label="Capture sharpening" title="Raw photos only." />);
    expect(toggle().title).toBe("Capture sharpening\nRaw photos only.");
  });

  it("keeps the toggle's own tooltip alone while the label fits", () => {
    render(<Toggle checked onChange={noop} label="Capture sharpening" title="Raw photos only." />);
    expect(toggle().title).toBe("Raw photos only.");
  });

  it("gives its text in the tooltip when the row narrows after it was shown", () => {
    let resized: () => void = noop;
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(cb: () => void) {
          resized = cb;
        }
        observe() {}
        disconnect() {}
      },
    );
    render(<Toggle checked onChange={noop} label="Capture sharpening" />);
    expect(toggle().title).toBe("");
    boxWidth = 40;
    act(() => resized());
    expect(toggle().title).toBe("Capture sharpening");
    vi.unstubAllGlobals();
  });
});
