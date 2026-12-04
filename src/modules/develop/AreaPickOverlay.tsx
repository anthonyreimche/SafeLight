// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { useDevelopOverlay } from "@/extensions/develop-host";
import { resolveCursorCss, useCursorStore } from "@/state/cursor-store";
import { frameLocalPoint } from "@/ui/frame-point";
import { holdTextSelection } from "@/ui/hold-text-selection";
import { armAreaPick, dropAreaPick, finishAreaPick, type AreaPick } from "./area-pick";
import { useCanvasToolStore, type CanvasTool } from "./canvas-tool";
import type { FrameUv } from "./pick-drag";

/** A press that moves less than this, in layout px, is a click. */
const CLICK_PX = 4;

/** Hand the canvas to `owner`'s area pick, cancelling the one waiting, or with
 *  null drop `owner`'s pick without a word (area-pick.ts). */
export function setAreaPick(owner: string, pick: AreaPick | null): void {
  if (pick) armAreaPick(owner, { overlay: AreaPickOverlay, zoomable: true } satisfies CanvasTool, pick);
  else dropAreaPick(owner);
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

interface Drag {
  from: FrameUv;
  to: FrameUv;
  /** The press, in the surface's layout px. */
  x: number;
  y: number;
}

/** The area pick's surface: over the pixels the canvas holds (the overlay's
 *  `rect`), so its UV is the frame's. It sets no pointer-events of its own, so
 *  a held Ctrl, Cmd or Space takes the pointer through it to pan and zoom. */
function AreaPickOverlay() {
  const { rect } = useDevelopOverlay();
  const tool = useCanvasToolStore((s) => s.held?.tool ?? null);
  // A cursor theme replacing the pick cursor draws the surface again.
  useCursorStore((s) => s.cursors.pick);
  // The drag is read from the ref, so a press and release closer together
  // than a render still pair up; the state draws the box.
  const dragRef = useRef<Drag | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const releaseSelection = useRef<(() => void) | null>(null);
  const track = (next: Drag | null) => {
    dragRef.current = next;
    setDrag(next);
    if (next) releaseSelection.current ??= holdTextSelection();
    else {
      releaseSelection.current?.();
      releaseSelection.current = null;
    }
  };
  useEffect(() => () => releaseSelection.current?.(), []);
  if (!rect || rect.w <= 0 || rect.h <= 0) return null;

  const local = (e: ReactPointerEvent<HTMLDivElement>) =>
    frameLocalPoint(e.currentTarget.getBoundingClientRect(), e.clientX, e.clientY);
  const uvAt = (p: { x: number; y: number }): FrameUv => ({ x: clamp01(p.x / rect.w), y: clamp01(p.y / rect.h) });

  const onPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || !tool) return;
    const p = local(e);
    const to = uvAt(p);
    track(null);
    const moved = Math.hypot(p.x - drag.x, p.y - drag.y) >= CLICK_PX;
    finishAreaPick(
      tool,
      moved
        ? {
            x0: Math.min(drag.from.x, to.x),
            y0: Math.min(drag.from.y, to.y),
            x1: Math.max(drag.from.x, to.x),
            y1: Math.max(drag.from.y, to.y),
          }
        : drag.from,
    );
  };

  return (
    <div
      data-area-pick=""
      className="absolute"
      style={{ left: rect.x, top: rect.y, width: rect.w, height: rect.h, cursor: resolveCursorCss("pick") }}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.currentTarget.setPointerCapture?.(e.pointerId);
        const p = local(e);
        const at = uvAt(p);
        track({ from: at, to: at, x: p.x, y: p.y });
      }}
      onPointerMove={(e) => {
        if (dragRef.current) track({ ...dragRef.current, to: uvAt(local(e)) });
      }}
      onPointerUp={onPointerUp}
      onPointerCancel={() => track(null)}
    >
      {drag && (
        <div
          className="pointer-events-none absolute border border-accent"
          style={{
            left: Math.min(drag.from.x, drag.to.x) * rect.w,
            top: Math.min(drag.from.y, drag.to.y) * rect.h,
            width: Math.abs(drag.to.x - drag.from.x) * rect.w,
            height: Math.abs(drag.to.y - drag.from.y) * rect.h,
          }}
        />
      )}
    </div>
  );
}
