// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { create } from "zustand";
import { useCanvasToolStore } from "./canvas-tool";

// The canvas's pick-drag tool: an extension's on-image press or drag (White
// Balance's eyedropper, HSL's target tool). While one is held, a press on the
// image goes to the tool: at once to `onPress`, and, for a tool with `onDown`,
// with the colour the view shows there once the probe answers, then the drag
// (DevelopCanvas). One extension holds it at a time, and arming it lets a held
// canvas tool go, as holding one lets it go; ephemeral, never persisted.

/** A point on the canvas, in its pixels, from its top-left corner. */
export interface CanvasPoint {
  x: number;
  y: number;
}

/** A point 0 to 1 across the frame the canvas holds, from its top-left
 *  corner: the pixels captureFrame and captureFloatFrame render, so it indexes
 *  them as it is. That frame is the photo through its crop and geometry (crop
 *  mode's wider view while that is held), and only the part on screen while
 *  Develop is zoomed in so far that the photo fills the view. Needs Safelight
 *  3.2.9. */
export interface FrameUv {
  x: number;
  y: number;
}

export interface PickDragTool {
  /** A press on the image, as it happens. `uv` is the point across the frame:
   *  null while the canvas holds no frame, and undefined before Safelight
   *  3.2.9. */
  onPress?(point: CanvasPoint, uv?: FrameUv | null): void;
  /** A press on the image with the colour the view shows there, sRGB 0-1,
   *  once the probe answers. A press released before that still comes, with
   *  its onUp straight after (before Safelight 3.2.10 it was dropped, and the
   *  colour was linear). */
  onDown?(rgb: readonly [number, number, number], point: CanvasPoint, uv?: FrameUv | null): void;
  /** The drag, after an onDown: `uv` runs below 0 or past 1 where it leaves
   *  the frame. */
  onMove?(point: CanvasPoint, uv?: FrameUv | null): void;
  /** The drag ended, after an onDown. */
  onUp?(): void;
}

interface Held {
  owner: string;
  tool: PickDragTool;
}

export const usePickDragStore = create<{ held: Held | null }>(() => ({ held: null }));

/** Hand the canvas `owner`'s tool, letting a held canvas tool go, or with null
 *  take `owner`'s tool back; a tool another extension holds stays. */
export function setPickDrag(owner: string, tool: PickDragTool | null): void {
  if (tool) {
    useCanvasToolStore.setState({ held: null });
    usePickDragStore.setState({ held: { owner, tool } });
  } else if (usePickDragStore.getState().held?.owner === owner) usePickDragStore.setState({ held: null });
}

/** Let the held tool go unless `extensionId` holds it. A press in another
 *  extension's panel ends the tool, so a later press on the image, meant for
 *  that panel's work, can't change the panel that armed it. */
export function releasePickDragExcept(extensionId: string): void {
  const held = usePickDragStore.getState().held;
  if (held && held.owner !== extensionId) usePickDragStore.setState({ held: null });
}
