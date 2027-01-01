// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The kit's controls speak the app's language: their tooltips and screen-reader
// names, which every panel built from them shows, follow Preferences ▸ Language
// like the rest of the interface.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { textIn } from "@/i18n/i18n.test-support";
import { updateSettings } from "@/state/settings-store";
import { defaultToneCurves } from "@/catalog/types";
import type { HistogramData } from "@/rendering/histogram";
import { ColourField } from "./ColourField";
import { ColourSwatchPicker } from "./ColourSwatchPicker";
import { CurveEditor } from "./CurveEditor";
import { Histogram } from "./Histogram";
import { MarkerStrip } from "./MarkerStrip";
import { NodeCurveEditor } from "./NodeCurveEditor";
import { Rating } from "./Rating";
import { Slider } from "./Slider";

const noop = () => {};
const bins = () => new Uint32Array(256).fill(10);
const data: HistogramData = { r: bins(), g: bins(), b: bins(), luma: bins() };

beforeEach(() => {
  const ctx = new Proxy({}, { get: (_t, prop) => (prop === "measureText" ? () => ({ width: 10 }) : () => {}), set: () => true });
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(ctx as CanvasRenderingContext2D);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  updateSettings({ language: "fr" });
});

afterEach(() => {
  cleanup();
  updateSettings({ language: "system" });
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("in French", () => {
  it("a slider's tooltip and value field", () => {
    render(<Slider label="Exposition" value={0} onChange={noop} />);
    expect(screen.getByRole("slider", { name: "Exposition" }).getAttribute("title")).toBe(textIn("fr", "slider.tip"));
    expect(screen.getByLabelText(textIn("fr", "slider.value", { name: "Exposition" }))).toBeTruthy();
  });

  it("a colour field's swatch and picker", () => {
    render(<ColourField label="Ombres" hue={0} onChange={noop} host={{ owner: "ext.test", sample: async () => null }} />);
    expect(screen.getByRole("button", { name: "Ombres" }).getAttribute("title")).toBe(textIn("fr", "colour.choose", { name: "Ombres" }));
    const pick = screen.getByRole("button", { name: textIn("fr", "colour.pick", { name: "Ombres" }) });
    expect(pick.getAttribute("title")).toBe(textIn("fr", "colour.pick.tip"));
  });

  it("a colour swatch picker", () => {
    render(<ColourSwatchPicker label="Couleur d'accent" value="#ff0000" onChange={noop} onCommit={noop} />);
    expect(screen.getByRole("button", { name: "Couleur d'accent" }).getAttribute("title")).toBe(
      textIn("fr", "colour.choose", { name: "Couleur d'accent" }),
    );
  });

  it("a rating", () => {
    render(<Rating value={3} />);
    expect(screen.getByRole("img", { name: textIn("fr", "rating.label", { value: 3 }) })).toBeTruthy();
  });

  it("a marker strip's tooltip", () => {
    render(<MarkerStrip label="Niveaux" min={0} max={100} values={[10, 90]} onChange={noop} onCommit={noop} />);
    expect(screen.getByRole("group", { name: "Niveaux" }).getAttribute("title")).toBe(textIn("fr", "markers.tip"));
  });

  it("the tone curve's channels, canvas and tooltip", () => {
    render(<CurveEditor curves={defaultToneCurves()} onChange={noop} onCommit={noop} />);
    expect(screen.getByRole("radiogroup", { name: textIn("fr", "curve.channels") })).toBeTruthy();
    const canvas = screen.getByLabelText(/^Courbe des tonalités/);
    expect(canvas.getAttribute("title")).toBe(textIn("fr", "curve.tip"));
  });

  it("a node curve's gestures", () => {
    render(<NodeCurveEditor label="Courbe" nodes={[{ x: 0, y: 0 }, { x: 1, y: 1 }]} onChange={noop} onCommit={noop} />);
    const title = screen.getByRole("img", { name: "Courbe" }).getAttribute("title") ?? "";
    expect(title.startsWith(textIn("fr", "nodes.drag"))).toBe(true);
    expect(title).toContain(textIn("fr", "nodes.flatten"));
  });

  it("the histogram's channels and clipping toggle", () => {
    render(<Histogram data={data} onToggleClipping={noop} showClipping={0} />);
    expect(screen.getByRole("radiogroup", { name: textIn("fr", "histogram.channels") })).toBeTruthy();
    expect(screen.getByRole("button", { name: textIn("fr", "develop.clip") }).getAttribute("title")).toBe(textIn("fr", "histogram.clipping", { key: "J" }));
  });

  it("switches back to English at once", () => {
    render(<Slider label="Exposure" value={0} onChange={noop} />);
    act(() => updateSettings({ language: "en" }));
    expect(screen.getByRole("slider", { name: "Exposure" }).getAttribute("title")).toBe(textIn("en", "slider.tip"));
  });
});
