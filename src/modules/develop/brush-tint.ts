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

import { edgeShapeAlpha, edgeStencilLevels, type EdgeStencil } from "@/catalog/brush-edge";
import type { BrushDab } from "@/catalog/types";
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
  /** Every stroke but the last, and the last one's flow and ceiling. */
  private before: Context | null = null;
  private flow: Context | null = null;
  private ceiling: Context | null = null;
  private stroke: Context | null = null;
  /** The pixels the last stroke reaches. */
  private reached: PixelBox | null = null;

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
    for (const ctx of [this.canvas.getContext("2d"), this.before, this.flow, this.ceiling, this.stroke]) {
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
    const before = (this.before ??= this.layer());
    const flow = (this.flow ??= this.layer());
    const ceiling = (this.ceiling ??= this.layer());
    const stroke = (this.stroke ??= this.layer());
    if (!before || !flow || !ceiling || !stroke) return;

    const { runs, continues, cursor } = strokeRuns(this.cursor, [...dabs]);
    this.cursor = cursor;
    runs.forEach((run, i) => {
      if (!(i === 0 && continues) && this.reached) {
        this.copy(shown, before, this.reached);
        this.blacken(flow, this.reached);
        this.blacken(ceiling, this.reached);
        this.reached = null;
      }
      const box = this.layRun(run, view, flow, ceiling);
      if (!box) return;
      this.reached = unionBox(this.reached, box);
      this.stack(run.erase, box, { shown, before, flow, ceiling, stroke });
    });
  }

  private layer(): Context | null {
    const canvas = document.createElement("canvas");
    canvas.width = this.width;
    canvas.height = this.height;
    const ctx = canvas.getContext("2d");
    if (ctx) this.blacken(ctx, { x: 0, y: 0, w: this.width, h: this.height });
    return ctx;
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
  private stack(
    erase: boolean,
    box: PixelBox,
    { shown, before, flow, ceiling, stroke }: Record<"shown" | "before" | "flow" | "ceiling" | "stroke", Context>,
  ): void {
    this.copy(flow, stroke, box);
    this.copy(ceiling, stroke, box, "darken");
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
  private layRun(run: StrokeRun, view: TintView, flow: Context, ceiling: Context): PixelBox | null {
    const tip = brushTip(run.tip);
    let reached: PixelBox | null = null;
    for (const dab of run.dabs) {
      const placed = this.place(dab, view);
      if (!placed) continue;
      reached = unionBox(reached, placed.box);
      const level = Math.round(clamp01(dab.opacity ?? 1) * 255);
      // Only dabs from before strokes were recorded erase within a run.
      const caps = dab.erase === run.erase;
      const cover = tip && tipCoverageShape(tip);
      const levels = tip && tipLevelShape(tip, level);
      if (tip && cover && levels) {
        const { width, height } = tip.alpha;
        const half = { w: Math.min(1, width / height), h: Math.min(1, height / width) };
        const angle = dab.angle ?? run.angle ?? 0;
        this.stamp(flow, placed, "source-over", clamp01(dab.flow ?? 1), cover, half, angle);
        if (caps) this.stamp(ceiling, placed, "lighten", 1, levels, half, angle);
        continue;
      }
      const stencil = edgeStencilLevels(dab.edge);
      const edge = stencil && edgeShape(stencil, dab.feather, placed.radius);
      if (edge) this.stamp(flow, placed, "source-over", clamp01(dab.flow ?? 1), edge, { w: 1, h: 1 }, 0);
      else {
        const grey = caps ? "255,255,255" : "0,0,0";
        const a = clamp01(dab.flow ?? 1).toFixed(4);
        this.disc(flow, placed, "source-over", dab.feather, `rgba(${grey},${a})`, `rgba(${grey},0)`);
      }
      if (caps) this.disc(ceiling, placed, "lighten", dab.feather, `rgb(${level},${level},${level})`, "#000");
    }
    return reached;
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
