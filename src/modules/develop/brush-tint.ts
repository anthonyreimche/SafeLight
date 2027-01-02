// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// What BrushMaskTint shows: the coverage of a brush's dabs, drawn on screen by
// the bake's own rules (rendering/webgl/mask-coverage.ts). A stroke builds up
// its flow, is held to the highest opacity its dabs reached at each place, and
// stacks over the strokes before it or erases from them.
//
// Every canvas here is opaque grey, black for none and white for full, so the
// 2D canvas does that maths by itself, without reading a pixel back: "lighten"
// raises the ceiling, "darken" holds the flow to it, "screen" stacks a stroke
// and "multiply" erases one. The component turns the grey into the tint.
//
// A dab at full flow builds up at least what its opacity lets through, so a
// stroke of nothing else is its ceiling. Its flow, half the work of drawing a
// heavily brushed photo again as it pans, is left out.

import { edgeShapeAlpha, edgeStencilLevels, type EdgeStencil } from "@/catalog/brush-edge";
import type { BrushDab } from "@/catalog/types";
import type { BrushTipContribution } from "@/extensions/api/contributions";
import type { OverlayPoint } from "@/extensions/develop-host";
import { brushTip, scratchCanvas, tipCoverageShape, tipLevelShape, type TipCanvas } from "@/rendering/webgl/brush-tips";
import { RUN_START, strokeRuns, unionBox, type PixelBox, type RunCursor, type StrokeRun } from "@/rendering/webgl/mask-coverage";

/** Where the photo is on the canvas. */
export interface TintView {
  toScreen(u: number, v: number): OverlayPoint;
  /** The photo's width over its height. */
  imageAspect: number;
}

/** Below this a dab is no wider than a pixel's anti-aliasing. */
const MIN_RADIUS_PX = 0.3;

/** Pixels across the largest edge-aware dab's shape: past it the shape is stretched. */
const MAX_SHAPE_PX = 512;

/** The most pixels a canvas holds: a larger view is drawn smaller and stretched. */
const MAX_PIXELS = 2 ** 21;

type Context = CanvasRenderingContext2D;

/** The canvases a stroke is put together on. */
interface Layers {
  /** Every stroke but the last. */
  before: Context;
  /** The last stroke's flow as it built up, and the opacity it is held to. */
  flow: Context;
  ceiling: Context;
  /** Where the two are put together. */
  stroke: Context;
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

/** An edge-aware dab's shape: white, its alpha the dab's feathered disc times
 *  its stencil. */
function edgeShape(stencil: EdgeStencil, feather: number, radius: number): TipCanvas | null {
  const px = Math.min(MAX_SHAPE_PX, Math.max(2, Math.ceil(2 * radius)));
  const canvas = scratchCanvas(px, px);
  const ctx = canvas.getContext("2d") as Context | null;
  if (!ctx) return null;
  const alpha = edgeShapeAlpha(stencil, feather, px);
  const image = ctx.createImageData(px, px);
  image.data.fill(255);
  for (let i = 0; i < alpha.length; i++) image.data[i * 4 + 3] = alpha[i];
  ctx.putImageData(image, 0, 0);
  return canvas;
}

/** Whether the dab's ceiling alone is its coverage. An edge-aware dab's
 *  stencil shapes its flow, and a dab that erases within a run takes flow away. */
const isCeiling = (dab: BrushDab, run: StrokeRun): boolean => (dab.flow ?? 1) >= 1 && !dab.edge && dab.erase === run.erase;

/** A dab's place on the canvas: the transform that takes the unit disc to it,
 *  which a turned, stretched or tilted photo turns and stretches too. */
interface Placed {
  transform: [number, number, number, number, number, number];
  radius: number;
  box: PixelBox;
}

export class BrushTint {
  private readonly canvas: HTMLCanvasElement;
  private width = 0;
  private height = 0;
  private scale = 1;
  private cursor: RunCursor<BrushDab> = RUN_START;
  private layers: Layers | null = null;
  /** The pixels the last stroke reaches. */
  private reached: PixelBox | null = null;
  /** The last stroke's dabs while its ceiling is all it needs; null once its
   *  flow is drawn. */
  private unflowed: BrushDab[] | null = [];

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
  }

  /** Clears the tint, for a view `width` by `height`. */
  reset(width: number, height: number): void {
    this.scale = Math.min(1, Math.sqrt(MAX_PIXELS / (width * height)));
    this.width = Math.max(1, Math.round(width * this.scale));
    this.height = Math.max(1, Math.round(height * this.scale));
    this.cursor = RUN_START;
    this.reached = null;
    this.unflowed = [];
    for (const ctx of [this.canvas.getContext("2d"), ...Object.values(this.layers ?? {})]) {
      if (!ctx) continue;
      // Setting a canvas's size clears it, costly for one that keeps its size.
      if (ctx.canvas.width !== this.width || ctx.canvas.height !== this.height) {
        ctx.canvas.width = this.width;
        ctx.canvas.height = this.height;
      }
      this.blacken(ctx, { x: 0, y: 0, w: this.width, h: this.height });
    }
  }

  /** Draws `dabs`, which carry on from those drawn since the last reset. */
  add(dabs: readonly BrushDab[], view: TintView): void {
    const shown = this.canvas.getContext("2d");
    if (!shown || dabs.length === 0) return;
    const layers = (this.layers ??= this.makeLayers());
    if (!layers) return;

    const { runs, continues, cursor } = strokeRuns(this.cursor, [...dabs]);
    this.cursor = cursor;
    runs.forEach((run, i) => {
      if (!(i === 0 && continues)) this.endStroke(shown, layers);
      const box = this.layRun(run, view, layers);
      if (!box) return;
      this.reached = unionBox(this.reached, box);
      this.stack(run.erase, box, shown, layers);
    });
  }

  private makeLayers(): Layers | null {
    const make = () => {
      const canvas = document.createElement("canvas");
      canvas.width = this.width;
      canvas.height = this.height;
      const ctx = canvas.getContext("2d");
      if (ctx) this.blacken(ctx, { x: 0, y: 0, w: this.width, h: this.height });
      return ctx;
    };
    const [before, flow, ceiling, stroke] = [make(), make(), make(), make()];
    return before && flow && ceiling && stroke ? { before, flow, ceiling, stroke } : null;
  }

  /** What is shown goes under the stroke that starts now. */
  private endStroke(shown: Context, { before, flow, ceiling }: Layers): void {
    if (this.reached) {
      this.copy(shown, before, this.reached);
      if (!this.unflowed) this.blacken(flow, this.reached);
      this.blacken(ceiling, this.reached);
    }
    this.reached = null;
    this.unflowed = [];
  }

  private blacken(ctx: Context, box: PixelBox): void {
    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = "#000";
    ctx.fillRect(box.x, box.y, box.w, box.h);
  }

  private copy(from: Context, to: Context, { x, y, w, h }: PixelBox, op: GlobalCompositeOperation = "source-over"): void {
    to.globalCompositeOperation = op;
    to.drawImage(from.canvas, x, y, w, h, x, y, w, h);
  }

  /** The last stroke over the ones before it, within `box`. */
  private stack(erase: boolean, box: PixelBox, shown: Context, { before, flow, ceiling, stroke }: Layers): void {
    this.copy(ceiling, stroke, box);
    if (!this.unflowed) this.copy(flow, stroke, box, "darken");
    if (erase) {
      // What is left is what the stroke doesn't cover: its negative.
      stroke.globalCompositeOperation = "difference";
      stroke.fillStyle = "#fff";
      stroke.fillRect(box.x, box.y, box.w, box.h);
    }
    this.copy(before, shown, box);
    this.copy(stroke, shown, box, erase ? "multiply" : "screen");
  }

  /** Adds a run's dabs to the stroke's flow and ceiling; the pixels they
   *  reach, or null for none in view. */
  private layRun(run: StrokeRun, view: TintView, { flow, ceiling }: Layers): PixelBox | null {
    if (this.unflowed && run.dabs.every((dab) => isCeiling(dab, run))) this.unflowed.push(...run.dabs);
    else {
      for (const dab of this.unflowed ?? []) this.layFlow(flow, dab, run, view);
      for (const dab of run.dabs) this.layFlow(flow, dab, run, view);
      this.unflowed = null;
    }
    let reached: PixelBox | null = null;
    for (const dab of run.dabs) {
      const placed = this.place(dab, view);
      if (!placed) continue;
      reached = unionBox(reached, placed.box);
      // Only dabs from before strokes were recorded erase within a run, and those cap nothing.
      if (dab.erase !== run.erase) continue;
      const level = Math.round(clamp01(dab.opacity ?? 1) * 255);
      const tip = brushTip(run.tip);
      const shape = tip && tipLevelShape(tip, level);
      if (tip && shape) this.stampTip(ceiling, placed, "lighten", 1, shape, tip, dab, run);
      else this.disc(ceiling, placed, "lighten", dab.feather, `rgb(${level},${level},${level})`, "#000");
    }
    return reached;
  }

  private layFlow(ctx: Context, dab: BrushDab, run: StrokeRun, view: TintView): void {
    const placed = this.place(dab, view);
    if (!placed) return;
    const flow = clamp01(dab.flow ?? 1);
    const tip = brushTip(run.tip);
    const shape = tip && tipCoverageShape(tip);
    if (tip && shape) {
      this.stampTip(ctx, placed, "source-over", flow, shape, tip, dab, run);
      return;
    }
    const stencil = edgeStencilLevels(dab.edge);
    const edge = stencil && edgeShape(stencil, dab.feather, placed.radius);
    if (edge) {
      this.stamp(ctx, placed, "source-over", flow, edge, { w: 1, h: 1 }, 0);
      return;
    }
    const grey = dab.erase === run.erase ? "255,255,255" : "0,0,0";
    this.disc(ctx, placed, "source-over", dab.feather, `rgba(${grey},${flow.toFixed(4)})`, `rgba(${grey},0)`);
  }

  private stampTip(
    ctx: Context,
    placed: Placed,
    op: GlobalCompositeOperation,
    alpha: number,
    shape: TipCanvas,
    { alpha: { width, height } }: BrushTipContribution,
    dab: BrushDab,
    run: StrokeRun,
  ): void {
    const half = { w: Math.min(1, width / height), h: Math.min(1, height / width) };
    this.stamp(ctx, placed, op, alpha, shape, half, dab.angle ?? run.angle ?? 0);
  }

  private place(dab: BrushDab, view: TintView): Placed | null {
    const at = view.toScreen(dab.x, dab.y);
    const across = view.toScreen(dab.x + dab.radius / view.imageAspect, dab.y);
    const down = view.toScreen(dab.x, dab.y + dab.radius);
    const s = this.scale;
    const [a, b, c, d] = [(across.x - at.x) * s, (across.y - at.y) * s, (down.x - at.x) * s, (down.y - at.y) * s];
    const [x, y] = [at.x * s, at.y * s];
    const [rx, ry] = [Math.hypot(a, c), Math.hypot(b, d)];
    if (!(Math.min(rx, ry) >= MIN_RADIUS_PX) || !Number.isFinite(x + y + rx + ry)) return null;
    // A tip's corners reach past the disc it replaces.
    const reach = Math.SQRT2;
    const x0 = Math.max(0, Math.floor(x - rx * reach) - 1);
    const y0 = Math.max(0, Math.floor(y - ry * reach) - 1);
    const x1 = Math.min(this.width, Math.ceil(x + rx * reach) + 1);
    const y1 = Math.min(this.height, Math.ceil(y + ry * reach) + 1);
    if (x1 <= x0 || y1 <= y0) return null;
    return { transform: [a, b, c, d, x, y], radius: Math.max(rx, ry), box: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } };
  }

  /** A dab's disc: `inner` out to where its feather starts, then to `outer` at its edge. */
  private disc(ctx: Context, { transform }: Placed, op: GlobalCompositeOperation, feather: number, inner: string, outer: string): void {
    ctx.setTransform(...transform);
    const fade = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    fade.addColorStop(0, inner);
    fade.addColorStop(clamp01(1 - feather), inner);
    fade.addColorStop(1, outer);
    ctx.globalCompositeOperation = op;
    ctx.fillStyle = fade;
    ctx.beginPath();
    ctx.arc(0, 0, 1, 0, Math.PI * 2);
    ctx.fill();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }

  /** A dab's shape in place of the disc, its longest side across the disc, turned by `angle`. */
  private stamp(
    ctx: Context,
    { transform }: Placed,
    op: GlobalCompositeOperation,
    alpha: number,
    shape: TipCanvas,
    half: { w: number; h: number },
    angle: number,
  ): void {
    ctx.setTransform(...transform);
    ctx.rotate(angle);
    ctx.globalCompositeOperation = op;
    ctx.globalAlpha = alpha;
    ctx.drawImage(shape, -half.w, -half.h, half.w * 2, half.h * 2);
    ctx.globalAlpha = 1;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }
}
