// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The official brush's settings as every painting tool lays them out
// (api.develop.BrushControls): Masking's Size, Feather, Opacity and Flow as
// percentages, its Erase switch, and the tool's own extras beside it.

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { resetAllBindings, setBinding } from "@/state/keybindings-store";
import { BRUSH_DEFAULTS, type BrushSettings } from "./brush";
import { BrushControls } from "./BrushControls";
import { updateSettings } from "@/state/settings-store";
import { textIn } from "@/i18n/i18n.test-support";

afterEach(() => {
  cleanup();
  resetAllBindings();
});

const SETTINGS: BrushSettings = { size: 0.12, feather: 0.3, opacity: 0.75, flow: 0.5 };

const range = (name: string) => screen.getByRole("slider", { name }) as HTMLInputElement;

describe("BrushControls", () => {
  it("shows the brush as percentages, on Masking's ranges, resetting to the official brush", () => {
    render(<BrushControls settings={SETTINGS} onChange={() => {}} />);
    const rows = ["Size", "Feather", "Opacity", "Flow"].map((n) => {
      const r = range(n);
      return [n, r.value, r.min, r.max, r.step];
    });
    expect(rows).toEqual([
      ["Size", "12", "1", "50", "1"],
      ["Feather", "30", "0", "100", "1"],
      ["Opacity", "75", "1", "100", "1"],
      ["Flow", "50", "1", "100", "1"],
    ]);
  });

  it("hands back the settings a slider leaves, and previews the ring while it moves", () => {
    const onChange = vi.fn();
    const onPreview = vi.fn();
    render(<BrushControls settings={SETTINGS} onChange={onChange} onPreview={onPreview} />);
    fireEvent.change(range("Size"), { target: { value: "20" } });
    expect(onChange).toHaveBeenLastCalledWith({ ...SETTINGS, size: 0.2 });
    expect(onPreview).toHaveBeenLastCalledWith(true);
    fireEvent.keyUp(range("Size"), { key: "ArrowRight" });
    expect(onPreview).toHaveBeenLastCalledWith(false);
  });

  it("resets a slider to the official brush", () => {
    const onChange = vi.fn();
    render(<BrushControls settings={SETTINGS} onChange={onChange} />);
    fireEvent.doubleClick(range("Opacity"));
    expect(onChange).toHaveBeenLastCalledWith({ ...SETTINGS, opacity: BRUSH_DEFAULTS.opacity });
  });

  it("names each setting's shortcuts as they are bound", () => {
    render(<BrushControls settings={SETTINGS} onChange={() => {}} />);
    const sizeRow = range("Size").parentElement?.parentElement;
    expect(sizeRow?.getAttribute("title")).toBe("[ and ] change the size, as does Shift+Wheel over the photo");
    expect(range("Flow").parentElement?.parentElement?.getAttribute("title")).toBe("Shift+, and Shift+. change the flow");
    cleanup();
    setBinding("brush.larger", "Ctrl+]");
    setBinding("brush.wheelSize", "");
    render(<BrushControls settings={SETTINGS} onChange={() => {}} />);
    expect(range("Size").parentElement?.parentElement?.getAttribute("title")).toBe("[ and Ctrl+] change the size");
  });

  it("has an Erase switch only when the tool erases, telling of Alt", () => {
    render(<BrushControls settings={SETTINGS} onChange={() => {}} />);
    expect(screen.queryByRole("switch", { name: "Erase" })).toBeNull();
    cleanup();
    const onEraseChange = vi.fn();
    render(<BrushControls settings={SETTINGS} onChange={() => {}} erase={false} onEraseChange={onEraseChange} />);
    const erase = screen.getByRole("switch", { name: "Erase" });
    expect(erase.closest("[title]")?.getAttribute("title")).toBe("Hold Alt while painting to erase");
    fireEvent.click(erase);
    expect(onEraseChange).toHaveBeenCalledWith(true);
  });

  it("lays the tool's own controls beside Erase", () => {
    render(
      <BrushControls settings={SETTINGS} onChange={() => {}} erase onEraseChange={() => {}} extras={<button type="button">Show mask</button>} />,
    );
    const erase = screen.getByRole("switch", { name: "Erase" });
    const extra = screen.getByRole("button", { name: "Show mask" });
    expect(extra.parentElement).toBe(erase.closest("[title]")?.parentElement);
  });
});

describe("BrushControls in another language", () => {
  afterEach(() => updateSettings({ language: "system" }));

  it("labels the brush and words its shortcuts in it, as whole phrases", () => {
    updateSettings({ language: "de" });
    render(<BrushControls settings={SETTINGS} onChange={() => {}} erase={false} onEraseChange={() => {}} />);
    screen.getByText(textIn("de", "brush.size"));
    screen.getByText(textIn("de", "brush.erase"));
    const titles = [...document.querySelectorAll("[title]")].map((e) => e.getAttribute("title"));
    expect(titles).toContain(textIn("de", "brush.erase.tooltip"));
    expect(titles.some((t) => t?.includes(textIn("de", "brush.inline.size")))).toBe(true);
    expect(titles.some((t) => t?.includes("changes") || t?.includes("change the"))).toBe(false);
  });
});
