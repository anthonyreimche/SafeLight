// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The painted area of a brush tool's dabs, tinted over the photo in the colour
// core tints a hovered mask's coverage in, with the coverage bake's rules for
// feather, opacity, flow and erase.

import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BrushDab } from "@/catalog/types";
import { DevelopOverlayProvider, type DevelopOverlayState } from "@/extensions/develop-host";
import { MASK_TINT, MASK_TINT_STRENGTH } from "@/rendering/mask-tint";
import { BrushMaskTint } from "./BrushMaskTint";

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

type Box = { x: number; y: number; w: number; h: number };

interface Disc {
  x: number;
  y: number;
  r: number;
  op: string;
  stops: [number, string][];
  /** The clip the disc was filled within, if any. */
  clip: Box | null;
}

let discs: Disc[] = [];
let clears = 0;
/** Edge-aware dabs, stamped as their stencilled shape. */
let shapes: { x: number; y: number; w: number; h: number; op: string; alpha: number }[] = [];

function fakeContext() {
  let stops: [number, string][] = [];
  let at = { x: 0, y: 0, r: 0 };
  let path: Box | null = null;
  let clip: Box | null = null;
  const saved: (Box | null)[] = [];
  const ctx = {
    globalCompositeOperation: "source-over",
    fillStyle: "" as unknown,
    setTransform: () => {},
    clearRect: () => {
      clears++;
    },
    createRadialGradient: () => {
      stops = [];
      const g = { addColorStop: (o: number, c: string) => stops.push([o, c]) };
      return g;
    },
    save: () => void saved.push(clip),
    restore: () => void (clip = saved.pop() ?? null),
    beginPath: () => void (path = null),
    rect: (x: number, y: number, w: number, h: number) => void (path = { x, y, w, h }),
    clip: () => void (clip = path),
    arc: (x: number, y: number, r: number) => {
      at = { x, y, r };
    },
    fill: () => {
      discs.push({ ...at, op: ctx.globalCompositeOperation, stops: [...stops], clip });
    },
    globalAlpha: 1,
    createImageData: (w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
    putImageData: () => {},
    drawImage: (_shape: unknown, x: number, y: number, w: number, h: number) => {
      shapes.push({ x, y, w, h, op: ctx.globalCompositeOperation, alpha: ctx.globalAlpha });
    },
  };
  return ctx;
}

beforeEach(() => {
  discs = [];
  shapes = [];
  clears = 0;
  const ctx = fakeContext();
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
    () => ctx as unknown as CanvasRenderingContext2D,
  );
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const dab = (over: Partial<BrushDab> = {}): BrushDab => ({ x: 0.5, y: 0.5, radius: 0.1, erase: false, feather: 0.25, ...over });

const tint = (props: Parameters<typeof BrushMaskTint>[0], overlay = SHOWN) =>
  render(
    <DevelopOverlayProvider value={overlay}>
      <BrushMaskTint {...props} />
    </DevelopOverlayProvider>,
  );

const RGB = MASK_TINT.map((c) => Math.round(c * 255)).join(", ");

describe("BrushMaskTint", () => {
  it("tints each dab's disc where it paints, solid to its feather", () => {
    tint({ dabs: [dab({ opacity: 0.5, flow: 0.8 })] });
    expect(discs).toHaveLength(1);
    const [d] = discs;
    expect(d.x).toBeCloseTo(200);
    expect(d.y).toBeCloseTo(150);
    expect(d.r).toBeCloseTo(30);
    expect(d.op).toBe("source-over");
    expect(d.stops).toEqual([
      [0, `rgba(${RGB}, 0.4)`],
      [0.75, `rgba(${RGB}, 0.4)`],
      [1, `rgba(${RGB}, 0)`],
    ]);
  });

  it("is core's mask tint, at core's strength unless asked", () => {
    expect(RGB).toBe("230, 64, 64");
    const canvas = tint({ dabs: [] }).container.querySelector("canvas");
    expect(canvas?.style.opacity).toBe(String(MASK_TINT_STRENGTH));
    expect(canvas?.style.pointerEvents).toBe("none");
    expect(canvas?.getAttribute("aria-hidden")).toBe("true");
    cleanup();
    expect(tint({ dabs: [], opacity: 0.3 }).container.querySelector("canvas")?.style.opacity).toBe("0.3");
  });

  it("takes a dab without opacity or flow at full", () => {
    tint({ dabs: [dab()] });
    expect(discs[0].stops[0]).toEqual([0, `rgba(${RGB}, 1)`]);
  });

  it("cuts an erasing dab out at its flow, whatever its opacity", () => {
    tint({ dabs: [dab(), dab({ erase: true, opacity: 0.2, flow: 0.6 })] });
    expect(discs[1].op).toBe("destination-out");
    expect(discs[1].stops[0]).toEqual([0, `rgba(${RGB}, 0.6)`]);
  });

  it("skips a dab too small to see", () => {
    tint({ dabs: [dab({ radius: 0.0005 }), dab()] });
    expect(discs).toHaveLength(1);
  });

  it("draws only the dabs a growing stroke adds, and everything again for any other change", () => {
    const first = [dab({ x: 0.1 })];
    const { rerender } = tint({ dabs: first });
    expect(clears).toBe(1);
    const grown = [...first, dab({ x: 0.2 })];
    rerender(
      <DevelopOverlayProvider value={SHOWN}>
        <BrushMaskTint dabs={grown} />
      </DevelopOverlayProvider>,
    );
    expect(clears).toBe(1);
    expect(discs.map((d) => Math.round(d.x))).toEqual([40, 80]);
    rerender(
      <DevelopOverlayProvider value={SHOWN}>
        <BrushMaskTint dabs={[dab({ x: 0.3 })]} />
      </DevelopOverlayProvider>,
    );
    expect(clears).toBe(2);
    expect(discs.map((d) => Math.round(d.x))).toEqual([40, 80, 120]);
  });

  it("draws everything again when the view moves", () => {
    const dabs = [dab()];
    const { rerender } = tint({ dabs });
    rerender(
      <DevelopOverlayProvider value={{ ...SHOWN, nonce: 2, toScreen: (u, v) => ({ x: u * 800, y: v * 600 }), radiusToScreen: (r) => r * 600 }}>
        <BrushMaskTint dabs={dabs} />
      </DevelopOverlayProvider>,
    );
    expect(clears).toBe(2);
    expect(discs[1].r).toBeCloseTo(60);
  });

  it("keeps the tint on the photo, off the surround around it", () => {
    const fitted = { ...SHOWN, rect: { x: 40, y: 20, w: 320, h: 240 } };
    const dabs = [dab({ x: 0 })];
    const { rerender } = tint({ dabs }, fitted);
    expect(discs[0].clip).toEqual({ x: 40, y: 20, w: 320, h: 240 });
    rerender(
      <DevelopOverlayProvider value={fitted}>
        <BrushMaskTint dabs={[...dabs, dab({ x: 1 })]} />
      </DevelopOverlayProvider>,
    );
    expect(discs[1].clip).toEqual({ x: 40, y: 20, w: 320, h: 240 });
  });

  it("draws everything again within the new bounds when the photo's place moves alone", () => {
    const dabs = [dab()];
    const { rerender } = tint({ dabs });
    rerender(
      <DevelopOverlayProvider value={{ ...SHOWN, rect: { x: 10, y: 0, w: 380, h: 300 } }}>
        <BrushMaskTint dabs={dabs} />
      </DevelopOverlayProvider>,
    );
    expect(clears).toBe(2);
    expect(discs[1].clip).toEqual({ x: 10, y: 0, w: 380, h: 300 });
  });

  it("stamps an edge-aware dab as its stencilled shape over its disc's square", () => {
    const edge = "_".repeat(8) + "A".repeat(8);
    tint({ dabs: [dab({ edge, opacity: 0.5 }), dab({ edge, erase: true, flow: 0.6 })] });
    expect(discs).toHaveLength(0);
    expect(shapes).toHaveLength(2);
    expect(shapes[0]).toMatchObject({ op: "source-over", alpha: 0.5 });
    expect(shapes[0].x).toBeCloseTo(170);
    expect(shapes[0].y).toBeCloseTo(120);
    expect(shapes[0].w).toBeCloseTo(60);
    expect(shapes[0].h).toBeCloseTo(60);
    expect(shapes[1]).toMatchObject({ op: "destination-out", alpha: 0.6 });
  });

  it("draws nothing before the view lays out", () => {
    const { container } = tint({ dabs: [dab()] }, { ...SHOWN, toScreen: null, radiusToScreen: null });
    expect(container.querySelector("canvas")).toBeNull();
    expect(discs).toHaveLength(0);
  });
});
