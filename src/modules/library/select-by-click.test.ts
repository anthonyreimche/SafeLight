// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// api.catalog.selectByClick: what a click on a photo does to the selection on
// every photo surface, the Library grid's rule.

import { describe, expect, it, vi } from "vitest";
import { selectByClick } from "./select-by-click";

function actions() {
  return { select: vi.fn(), toggleSelect: vi.fn(), selectRange: vi.fn() };
}

const click = (mods: Partial<{ shiftKey: boolean; ctrlKey: boolean; metaKey: boolean }> = {}) => ({
  shiftKey: false,
  ctrlKey: false,
  metaKey: false,
  ...mods,
});

describe("selectByClick", () => {
  it("selects the photo alone on a plain click", () => {
    const a = actions();
    selectByClick(a, "b", click(), ["a", "b", "c"]);
    expect(a.select).toHaveBeenCalledWith("b");
    expect(a.toggleSelect).not.toHaveBeenCalled();
    expect(a.selectRange).not.toHaveBeenCalled();
  });

  it("toggles the photo on Ctrl or Cmd", () => {
    for (const mods of [{ ctrlKey: true }, { metaKey: true }]) {
      const a = actions();
      selectByClick(a, "b", click(mods), ["a", "b"]);
      expect(a.toggleSelect).toHaveBeenCalledWith("b");
      expect(a.select).not.toHaveBeenCalled();
    }
  });

  it("extends to the photo over the surface's order on Shift, before Ctrl", () => {
    const a = actions();
    const order = ["c", "a", "b"];
    selectByClick(a, "b", click({ shiftKey: true, ctrlKey: true }), order);
    expect(a.selectRange).toHaveBeenCalledWith("b", order);
    expect(a.toggleSelect).not.toHaveBeenCalled();
  });
});
