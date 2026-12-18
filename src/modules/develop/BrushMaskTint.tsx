// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A brush tool's painted area over the photo (api.develop.BrushMaskTint), in
// the red core tints a hovered mask's coverage in. It is drawn on screen from
// the dabs with the coverage bake's rules for feather, flow, erase and an
// edge-aware dab's stencil, so it follows a stroke at once; the bake's
// coverage stays the exact one. Opacity is folded into each dab's alpha
// rather than capped per stroke, and the canvas is shown at the tint's
// strength, so a dab a stroke adds is drawn over what the canvas holds and
// nothing else is drawn again.

import { useEffect, useRef } from "react";
import type { BrushDab } from "@/catalog/types";
import { edgeShapeAlpha, edgeStencilLevels, type EdgeStencil } from "@/catalog/brush-edge";
import { useDevelopOverlay, type DevelopOverlayState, type OverlayRect } from "@/extensions/develop-host";
import { MASK_TINT, MASK_TINT_STRENGTH } from "@/rendering/mask-tint";

const TINT_BYTES = MASK_TINT.map((c) => Math.round(c * 255));
const RGB = TINT_BYTES.join(", ");

// Below this a disc is no wider than a pixel's anti-aliasing.
const MIN_RADIUS_PX = 0.3;

// Pixels across the largest edge-aware dab's shape: past it the shape is stretched.
const MAX_SHAPE_PX = 512;

/** An edge-aware dab's tint: its feathered disc times its stencil, in the
 *  tint's colour, about a pixel a screen pixel across its square. */
function edgeTint(stencil: EdgeStencil, feather: number, r: number): HTMLCanvasElement | null {
  const px = Math.min(MAX_SHAPE_PX, Math.max(2, Math.ceil(2 * r)));
  const canvas = document.createElement("canvas");
  canvas.width = px;
  canvas.height = px;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const alpha = edgeShapeAlpha(stencil, feather, px);
  const image = ctx.createImageData(px, px);
  for (let i = 0; i < alpha.length; i++) {
    image.data[i * 4] = TINT_BYTES[0];
    image.data[i * 4 + 1] = TINT_BYTES[1];
    image.data[i * 4 + 2] = TINT_BYTES[2];
    image.data[i * 4 + 3] = alpha[i];
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}

interface Geometry {
  toScreen: NonNullable<DevelopOverlayState["toScreen"]>;
  radiusToScreen: NonNullable<DevelopOverlayState["radiusToScreen"]>;
  /** The photo on screen: a dab past its edge tints only the part on the photo. */
  rect: OverlayRect | null;
}

const sameRect = (a: OverlayRect | null, b: OverlayRect | null): boolean =>
  a === b || (a !== null && b !== null && a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h);

function paintDabs(ctx: CanvasRenderingContext2D, dabs: readonly BrushDab[], geo: Geometry): void {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.save();
  if (geo.rect) {
    ctx.beginPath();
    ctx.rect(geo.rect.x, geo.rect.y, geo.rect.w, geo.rect.h);
    ctx.clip();
  }
  for (const dab of dabs) {
    const r = geo.radiusToScreen(dab.radius);
    if (!(r >= MIN_RADIUS_PX)) continue;
    const { x, y } = geo.toScreen(dab.x, dab.y);
    const core = Math.max(0, Math.min(1, 1 - dab.feather));
    const flow = dab.flow ?? 1;
    const alpha = Math.max(0, Math.min(1, flow * (dab.erase ? 1 : (dab.opacity ?? 1))));
    const stencil = edgeStencilLevels(dab.edge);
    if (stencil) {
      const shape = edgeTint(stencil, dab.feather, r);
      if (!shape) continue;
      ctx.globalAlpha = alpha;
      ctx.globalCompositeOperation = dab.erase ? "destination-out" : "source-over";
      ctx.drawImage(shape, x - r, y - r, 2 * r, 2 * r);
      ctx.globalAlpha = 1;
      continue;
    }
    const grad = ctx.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, `rgba(${RGB}, ${alpha})`);
    grad.addColorStop(core, `rgba(${RGB}, ${alpha})`);
    grad.addColorStop(1, `rgba(${RGB}, 0)`);
    ctx.globalCompositeOperation = dab.erase ? "destination-out" : "source-over";
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  ctx.globalCompositeOperation = "source-over";
}

/** The dabs `next` adds to a tint showing `shown`: the tail past it when every
 *  shown dab is still in place, as a growing stroke leaves them; null when the
 *  tint must be drawn again whole (an undo, a clear, another photo). */
function addedDabs(shown: readonly BrushDab[], next: readonly BrushDab[]): readonly BrushDab[] | null {
  if (next.length < shown.length) return null;
  for (let i = 0; i < shown.length; i++) if (next[i] !== shown[i]) return null;
  return next.slice(shown.length);
}

export interface BrushMaskTintProps {
  /** The dabs painted, in source UV, as the stage reads them. */
  dabs: readonly BrushDab[];
  /** How strongly the tint covers the photo where the dabs fully cover it, 0
   *  to 1; core's mask tint strength by default. */
  opacity?: number;
}

export function BrushMaskTint({ dabs, opacity = MASK_TINT_STRENGTH }: BrushMaskTintProps) {
  const { nonce, toScreen, radiusToScreen, rect } = useDevelopOverlay();
  const ref = useRef<HTMLCanvasElement>(null);
  const shown = useRef<{
    canvas: HTMLCanvasElement;
    dabs: readonly BrushDab[];
    geo: Geometry;
    nonce: number;
    w: number;
    h: number;
  } | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || !toScreen || !radiusToScreen) return;
    const w = Math.max(1, Math.round(el.clientWidth));
    const h = Math.max(1, Math.round(el.clientHeight));
    if (el.width !== w || el.height !== h) {
      el.width = w;
      el.height = h;
    }
    const ctx = el.getContext("2d");
    if (!ctx) return;
    const geo = { toScreen, radiusToScreen, rect };
    const last = shown.current;
    const same =
      last !== null &&
      last.canvas === el &&
      last.nonce === nonce &&
      last.geo.toScreen === toScreen &&
      last.geo.radiusToScreen === radiusToScreen &&
      sameRect(last.geo.rect, rect) &&
      last.w === w &&
      last.h === h;
    const added = same ? addedDabs(last.dabs, dabs) : null;
    if (!added) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = "source-over";
      ctx.clearRect(0, 0, w, h);
    }
    paintDabs(ctx, added ?? dabs, geo);
    shown.current = { canvas: el, dabs, geo, nonce, w, h };
  }, [dabs, nonce, toScreen, radiusToScreen, rect]);

  if (!toScreen || !radiusToScreen) return null;
  return (
    <canvas
      ref={ref}
      aria-hidden
      style={{ position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none", opacity }}
    />
  );
}
