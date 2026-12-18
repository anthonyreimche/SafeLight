// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A path component (#396) covers what its closed outline encloses, feathered
// across the outline, and adds to or takes away from a mask as any component
// does. An outline still being drawn covers nothing.

import { describe, expect, it } from "vitest";
import {
  CURRENT_PROCESS_VERSION,
  DEFAULT_MASK_PANELS,
  defaultMaskAdjustments,
  type Mask,
  type MaskComponent,
  type PathMaskGeo,
} from "@/catalog/types";
import { OPEN_PROBE, builtinStages, floatImage, identityParams, pixelAt, withRenderer, type Frame } from "./webgl.test-support";

const SIZE = 32;
const GREY = 0.18;
const SOURCE = floatImage(SIZE, SIZE, () => [GREY, GREY, GREY]);

const SQUARE = [
  { x: 0.25, y: 0.25 },
  { x: 0.75, y: 0.25 },
  { x: 0.75, y: 0.75 },
  { x: 0.25, y: 0.75 },
];

const path = (over: Partial<PathMaskGeo> = {}, mode: MaskComponent["mode"] = "add"): MaskComponent => ({
  id: "p",
  kind: "path",
  mode,
  invert: false,
  path: { points: SQUARE, feather: 0, closed: true, ...over },
});

const wholeFrame: MaskComponent = { id: "all", kind: "linear", mode: "add", invert: false, linear: { x0: -1, y0: 0, x1: -1 + 1e-4, y1: 0 } };

const brighter = (components: MaskComponent[]): Mask => ({
  id: "m",
  name: "m",
  visible: true,
  invert: false,
  opacity: 100,
  adj: { ...defaultMaskAdjustments(), exposure: 100 },
  panels: [...DEFAULT_MASK_PANELS],
  components,
});

function frameOf(masks: Mask[]): Frame {
  return withRenderer({ stages: builtinStages(), pipeline: OPEN_PROBE, processVersionCap: 3 }, (renderer) => {
    renderer.setImage(SOURCE);
    renderer.setParams(identityParams({ processVersion: CURRENT_PROCESS_VERSION, masks }));
    const frame = renderer.captureFloatFrame();
    if (!frame) throw new Error("captureFloatFrame returned null");
    return frame;
  });
}

const greyAt = (frame: Frame, x: number, y: number) => pixelAt(frame, x, y)[1];
const lifted = (frame: Frame, x: number, y: number) => greyAt(frame, x, y) > GREY * 1.5;
const untouched = (frame: Frame, x: number, y: number) => Math.abs(greyAt(frame, x, y) - GREY) < 1e-3;

describe("a path component", () => {
  it("covers inside its closed outline and nothing outside", () => {
    const frame = frameOf([brighter([path()])]);
    expect(lifted(frame, 16, 16)).toBe(true);
    expect(lifted(frame, 10, 21)).toBe(true);
    expect(untouched(frame, 4, 16)).toBe(true);
    expect(untouched(frame, 16, 28)).toBe(true);
  });

  it("covers a concave outline's notch as outside", () => {
    const notched = [
      { x: 0.1, y: 0.1 },
      { x: 0.9, y: 0.1 },
      { x: 0.9, y: 0.9 },
      { x: 0.5, y: 0.3 },
      { x: 0.1, y: 0.9 },
    ];
    const frame = frameOf([brighter([path({ points: notched })])]);
    expect(lifted(frame, 16, 6)).toBe(true);
    expect(untouched(frame, 16, 26)).toBe(true);
    expect(lifted(frame, 5, 24)).toBe(true);
  });

  it("covers nothing while its outline is open", () => {
    const frame = frameOf([brighter([path({ closed: false })])]);
    expect(untouched(frame, 16, 16)).toBe(true);
  });

  it("takes its outline away from the rest of the mask in subtract mode", () => {
    const frame = frameOf([brighter([wholeFrame, path({}, "subtract")])]);
    expect(untouched(frame, 16, 16)).toBe(true);
    expect(lifted(frame, 4, 4)).toBe(true);
  });

  it("feathers across its outline: about half at the edge, full well inside", () => {
    const hard = frameOf([brighter([path()])]);
    const soft = frameOf([brighter([path({ feather: 1 })])]);
    const full = greyAt(hard, 16, 16);
    const edge = greyAt(soft, 8, 16);
    expect(edge).toBeGreaterThan(GREY * 1.05);
    expect(edge).toBeLessThan(full * 0.95);
    expect(greyAt(soft, 16, 16)).toBeCloseTo(full, 3);
  });
});
