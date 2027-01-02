// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The painted area of a brush tool's dabs over the photo: what it has the tint
// draw as the stroke grows and the view moves, and how the tint's grey turns
// into core's red, on the photo alone. What the tint draws is checked against
// the real coverage in brush-tint.webgl.test.ts.

import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BrushDab } from "@/catalog/types";
import { DevelopOverlayProvider, type DevelopOverlayState } from "@/extensions/develop-host";
import { MASK_TINT, MASK_TINT_STRENGTH } from "@/rendering/mask-tint";
import { setActiveBrushTips } from "@/rendering/webgl/brush-tips";
import { BrushMaskTint } from "./BrushMaskTint";
import { BrushTint } from "./brush-tint";

// A 400 × 300 photo shown at 1:1 from the overlay's top left.
const SHOWN: DevelopOverlayState = {
  rect: { x: 0, y: 0, w: 400, h: 300 },
  imageRect: { x: 0, y: 0, w: 400, h: 300 },
  nonce: 1,
  toScreen: (u, v) => ({ x: u * 400, y: v * 300 }),
  toImage: (x, y) => ({ x: x / 400, y: y / 300 }),
  radiusToScreen: (r) => r * 300,
  radiusToImage: (px) => px / 300,
  region: { x: 0, y: 0, width: 1, height: 1 },
  imageAspect: 4 / 3,
  zoomScale: 1,
};

/** What the tint was asked to draw since its last reset, and how often it was reset. */
let drawn: BrushDab[] = [];
let resets = 0;

beforeEach(() => {
  drawn = [];
  resets = 0;
  vi.spyOn(BrushTint.prototype, "reset").mockImplementation(() => {
    resets++;
    drawn = [];
  });
  vi.spyOn(BrushTint.prototype, "add").mockImplementation((dabs) => void drawn.push(...dabs));
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  setActiveBrushTips({});
});

const dab = (over: Partial<BrushDab> = {}): BrushDab => ({ x: 0.5, y: 0.5, radius: 0.1, erase: false, feather: 0.25, ...over });

const inView = (overlay: DevelopOverlayState, props: Parameters<typeof BrushMaskTint>[0]) => (
  <DevelopOverlayProvider value={overlay}>
    <BrushMaskTint {...props} />
  </DevelopOverlayProvider>
);
const canvasOf = (container: HTMLElement) => container.querySelector("canvas") as HTMLCanvasElement;

describe("BrushMaskTint", () => {
  it("turns the coverage into core's mask tint, at core's strength unless asked", () => {
    const { container, rerender } = render(inView(SHOWN, { dabs: [] }));
    const canvas = canvasOf(container);
    const filter = container.querySelector("filter") as SVGFilterElement;
    expect(canvas.style.filter.replaceAll('"', "")).toBe(`url(#${filter.id})`);
    expect(filter.id).toMatch(/^[\w-]+$/);
    // Red, green and blue are the tint's; alpha is the coverage's grey.
    const [r, g, b] = MASK_TINT;
    const matrix = filter.querySelector("feColorMatrix") as SVGElement;
    expect(matrix.getAttribute("values")?.split(/\s+/).map(Number)).toEqual([0, 0, 0, 0, r, 0, 0, 0, 0, g, 0, 0, 0, 0, b, 1, 0, 0, 0, 0]);
    expect(filter.getAttribute("color-interpolation-filters")).toBe("sRGB");
    expect(canvas.style.opacity).toBe(String(MASK_TINT_STRENGTH));
    expect(canvas.style.pointerEvents).toBe("none");
    expect(canvas.getAttribute("aria-hidden")).toBe("true");
    rerender(inView(SHOWN, { dabs: [], opacity: 0.3 }));
    expect(canvasOf(container).style.opacity).toBe("0.3");
  });

  it("gives two tints on one page a filter each", () => {
    const { container } = render(
      <DevelopOverlayProvider value={SHOWN}>
        <BrushMaskTint dabs={[]} />
        <BrushMaskTint dabs={[]} />
      </DevelopOverlayProvider>,
    );
    expect(new Set([...container.querySelectorAll("filter")].map((f) => f.id)).size).toBe(2);
  });

  it("draws only the dabs a growing stroke adds, and everything again for any other change", () => {
    const first = [dab({ x: 0.1 })];
    const { rerender } = render(inView(SHOWN, { dabs: first }));
    const before = resets;
    const grown = [...first, dab({ x: 0.2 })];
    rerender(inView(SHOWN, { dabs: grown }));
    expect(resets).toBe(before);
    expect(drawn).toEqual(grown);
    rerender(inView(SHOWN, { dabs: [dab({ x: 0.3 })] }));
    expect(resets).toBe(before + 1);
    expect(drawn.map((d) => d.x)).toEqual([0.3]);
  });

  it("draws everything again when the view moves, or the brush tips change", () => {
    const dabs = [dab(), dab({ x: 0.6 })];
    const { rerender } = render(inView(SHOWN, { dabs }));
    const before = resets;
    const moved = { ...SHOWN, nonce: 2, toScreen: (u: number, v: number) => ({ x: u * 800, y: v * 600 }) };
    rerender(inView(moved, { dabs }));
    expect(resets).toBe(before + 1);
    expect(drawn).toEqual(dabs);
    setActiveBrushTips({});
    rerender(inView(moved, { dabs: [...dabs, dab({ x: 0.7 })] }));
    expect(resets).toBe(before + 2);
    expect(drawn).toHaveLength(3);
  });

  it("keeps the tint on the photo, off the surround around it, without drawing it again", () => {
    const dabs = [dab({ x: 0 })];
    const { container, rerender } = render(inView({ ...SHOWN, rect: { x: 40, y: 20, w: 320, h: 240 } }, { dabs }));
    const before = resets;
    const edges = () => canvasOf(container).style.clipPath.match(/-?[\d.]+(?=px)/g)?.map(Number);
    // Top, right edge, bottom edge, left.
    expect(edges()).toEqual([20, 360, 260, 40]);
    rerender(inView({ ...SHOWN, rect: { x: 10, y: 0, w: 380, h: 300 } }, { dabs }));
    expect(edges()).toEqual([0, 390, 300, 10]);
    expect(resets).toBe(before);
  });

  it("draws nothing before the view lays out", () => {
    const { container } = render(inView({ ...SHOWN, toScreen: null, radiusToScreen: null }, { dabs: [dab()] }));
    expect(container.querySelector("canvas")).toBeNull();
    expect(drawn).toHaveLength(0);
  });
});
