// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A brush tool's painted area over the photo (api.develop.BrushMaskTint), in
// the red core tints a hovered mask's coverage in. It is drawn on screen from
// the dabs by the coverage bake's rules (brush-tint.ts), so it follows a
// stroke at once and is as strong as the coverage is; only the dabs a stroke
// adds are drawn. The canvas holds the coverage as grey, which the filter
// turns into the tint's colour at that alpha.

import { useEffect, useId, useRef } from "react";
import type { BrushDab } from "@/catalog/types";
import { useDevelopOverlay, type DevelopOverlayState } from "@/extensions/develop-host";
import { MASK_TINT, MASK_TINT_STRENGTH } from "@/rendering/mask-tint";
import { brushTipsGeneration } from "@/rendering/webgl/brush-tips";
import { BrushTint } from "./brush-tint";

const [RED, GREEN, BLUE] = MASK_TINT;
const GREY_TO_TINT = `0 0 0 0 ${RED}  0 0 0 0 ${GREEN}  0 0 0 0 ${BLUE}  1 0 0 0 0`;

/** The dabs `next` adds to a tint showing `shown`: the tail past it when every
 *  shown dab is still in place, as a growing stroke leaves them; null when the
 *  tint must be drawn again whole (an undo, a clear, another photo). */
function addedDabs(shown: readonly BrushDab[], next: readonly BrushDab[]): readonly BrushDab[] | null {
  if (next.length < shown.length) return null;
  for (let i = 0; i < shown.length; i++) if (next[i] !== shown[i]) return null;
  return next.slice(shown.length);
}

/** What the tint was last drawn with. */
interface Shown {
  tint: BrushTint;
  canvas: HTMLCanvasElement;
  dabs: readonly BrushDab[];
  toScreen: DevelopOverlayState["toScreen"];
  nonce: number;
  imageAspect: number;
  tips: number;
  w: number;
  h: number;
}

export interface BrushMaskTintProps {
  /** The dabs painted, in source UV, as the stage reads them. */
  dabs: readonly BrushDab[];
  /** How strongly the tint covers the photo where the dabs fully cover it, 0
   *  to 1; core's mask tint strength by default. */
  opacity?: number;
}

export function BrushMaskTint({ dabs, opacity = MASK_TINT_STRENGTH }: BrushMaskTintProps) {
  const { nonce, toScreen, radiusToScreen, rect, imageAspect } = useDevelopOverlay();
  const ref = useRef<HTMLCanvasElement>(null);
  const shown = useRef<Shown | null>(null);
  const filter = `brush-tint-${useId().replace(/\W/g, "")}`;

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || !toScreen) return;
    const last = shown.current?.canvas === canvas ? shown.current : null;
    const tint = last?.tint ?? new BrushTint(canvas);
    const now = {
      toScreen,
      nonce,
      imageAspect,
      tips: brushTipsGeneration(),
      w: Math.max(1, Math.round(canvas.clientWidth)),
      h: Math.max(1, Math.round(canvas.clientHeight)),
    };
    const same = last !== null && (Object.keys(now) as (keyof typeof now)[]).every((key) => Object.is(last[key], now[key]));
    const added = same ? addedDabs(last.dabs, dabs) : null;
    if (!added) tint.reset(now.w, now.h);
    tint.add(added ?? dabs, { toScreen, imageAspect });
    shown.current = { tint, canvas, dabs, ...now };
  }, [dabs, nonce, toScreen, imageAspect]);

  if (!toScreen || !radiusToScreen) return null;
  return (
    <>
      <svg aria-hidden width={0} height={0} style={{ position: "absolute" }}>
        <filter id={filter} x="0" y="0" width="1" height="1" colorInterpolationFilters="sRGB">
          <feColorMatrix type="matrix" values={GREY_TO_TINT} />
        </filter>
      </svg>
      <canvas
        ref={ref}
        aria-hidden
        style={{
          position: "absolute",
          inset: 0,
          width: "100%",
          height: "100%",
          pointerEvents: "none",
          filter: `url(#${filter})`,
          // A dab past the photo's edge tints only the part on the photo.
          ...(rect && {
            clipPath: `inset(${rect.y}px calc(100% - ${rect.x + rect.w}px) calc(100% - ${rect.y + rect.h}px) ${rect.x}px)`,
          }),
          opacity,
        }}
      />
    </>
  );
}
