// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The canvas-surround shade buttons shared by Preferences and the welcome
// setup: the active shade carries a check mark, not only a ring.

import { afterEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  CANVAS_SURROUND_SHADES,
  DEFAULT_CANVAS_SURROUND,
  updateSettings,
} from "@/state/settings-store";
import { textIn } from "@/i18n/i18n.test-support";
import { CanvasSurroundSwatches } from "./CanvasSurroundSwatches";

const shades = () =>
  within(screen.getByRole("radiogroup", { name: "Canvas surround shade" })).getAllByRole(
    "radio",
  );

describe("CanvasSurroundSwatches", () => {
  afterEach(() => updateSettings({ language: "system" }));

  it("offers every shade and marks the active one", () => {
    render(
      <CanvasSurroundSwatches value={DEFAULT_CANVAS_SURROUND} enabled onChange={() => {}} />,
    );
    expect(shades().map((b) => b.getAttribute("aria-label"))).toEqual(
      CANVAS_SURROUND_SHADES.map((s) => textIn("en", s.labelKey)),
    );
    const active = screen.getByRole("radio", { name: "Middle grey" });
    expect(active.getAttribute("aria-checked")).toBe("true");
    expect(active.textContent).toBe("✓");
    const other = screen.getByRole("radio", { name: "Black" });
    expect(other.getAttribute("aria-checked")).toBe("false");
    expect(other.textContent).toBe("");
  });

  it("reports the picked shade", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <CanvasSurroundSwatches value={DEFAULT_CANVAS_SURROUND} enabled onChange={onChange} />,
    );
    await user.click(screen.getByRole("radio", { name: "White" }));
    expect(onChange).toHaveBeenCalledWith("#ffffff");
  });

  it("is disabled while the surround follows the theme", () => {
    render(
      <CanvasSurroundSwatches
        value={DEFAULT_CANVAS_SURROUND}
        enabled={false}
        onChange={() => {}}
      />,
    );
    expect(shades().every((b) => (b as HTMLButtonElement).disabled)).toBe(true);
  });

  it("names the row and each shade in the interface's language", () => {
    render(
      <CanvasSurroundSwatches value={DEFAULT_CANVAS_SURROUND} enabled onChange={() => {}} />,
    );
    act(() => updateSettings({ language: "de" }));
    const row = screen.getByRole("radiogroup", {
      name: textIn("de", "settings.canvasSurround.shade"),
    });
    expect(within(row).getAllByRole("radio").map((b) => b.getAttribute("aria-label"))).toEqual(
      CANVAS_SURROUND_SHADES.map((s) => textIn("de", s.labelKey)),
    );
  });
});
