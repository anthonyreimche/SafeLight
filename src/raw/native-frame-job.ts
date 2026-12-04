// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// What the native frame worker (native-frame-worker.ts) does with each message:
// hold the open photo's native luminance, let go of it, and cut detail gains from
// it. Kept apart from the worker so it runs, and is tested, without one.

import {
  baseLuma,
  cutDetailGain,
  cutWindow,
  type DetailGain,
  type FrameRect,
  type NativeFrame,
  type NativeLuma,
  type WindowCut,
  type WindowCutRequest,
} from "./native-frame";

/** The cut a renderer wants: `rect` of the frame held for `key`, at most `outW` x
 *  `outH`, against a `baseW` x `baseH` base (cutDetailGain). */
export interface NativeCutWant {
  key: string;
  rect: FrameRect;
  outW: number;
  outH: number;
  baseW: number;
  baseH: number;
}

type HoldRequest = { op: "hold"; key: string; frame: NativeFrame };
type DropRequest = { op: "drop"; key?: string };
type CutRequest = { op: "cut"; id: number; want: NativeCutWant };
type WindowRequest = { op: "window"; id: number; want: WindowCutRequest };

export type NativeFrameRequest = HoldRequest | DropRequest | CutRequest | WindowRequest;

/** The answer to cut `id`: null when no frame is held for its key, the cut is
 *  empty, or it failed. */
export interface NativeFrameReply {
  id: number;
  gain: DetailGain | null;
}

/** The answer to window `id`: null when no frame with RGB is held for its key,
 *  the window is empty, or the cut failed. */
export interface NativeWindowReply {
  id: number;
  window: WindowCut | null;
}

type Cut = typeof cutDetailGain;
type Base = typeof baseLuma;
type Window = typeof cutWindow;

export class NativeFrameHolder {
  private held: { key: string; frame: NativeFrame } | null = null;
  // The held frame's luminance at the base size its cuts are asked against:
  // every cut divides by it, and pans ask for cut after cut of one base.
  private base: { width: number; height: number; luma: Float32Array | null } | null = null;
  private readonly cut: Cut;
  private readonly baseOf: Base;

  private readonly window: Window;

  constructor(cut: Cut = cutDetailGain, baseOf: Base = baseLuma, window: Window = cutWindow) {
    this.cut = cut;
    this.baseOf = baseOf;
    this.window = window;
  }

  private baseFor(frame: NativeLuma, width: number, height: number): Float32Array | undefined {
    if (this.base?.width !== width || this.base.height !== height) {
      this.base = { width, height, luma: this.baseOf(frame, width, height) };
    }
    return this.base.luma ?? undefined;
  }

  /** The reply to `req` and the buffers that go with it; null for a request that
   *  is answered with nothing. */
  handle(req: WindowRequest): { reply: NativeWindowReply; transfer: Transferable[] };
  handle(req: CutRequest): { reply: NativeFrameReply; transfer: Transferable[] };
  handle(req: HoldRequest | DropRequest): null;
  handle(req: NativeFrameRequest): { reply: NativeFrameReply | NativeWindowReply; transfer: Transferable[] } | null;
  handle(req: NativeFrameRequest): { reply: NativeFrameReply | NativeWindowReply; transfer: Transferable[] } | null {
    if (req.op === "window") {
      const held = this.held;
      let window: WindowCut | null = null;
      if (held && held.key === req.want.key) {
        try {
          window = this.window(held.frame, req.want);
        } catch (err) {
          console.error("[native-frame] window cut failed:", err);
        }
      }
      return { reply: { id: req.id, window }, transfer: window ? window.levels.map((level) => level.buffer) : [] };
    }
    if (req.op === "hold") {
      this.held = { key: req.key, frame: req.frame };
      this.base = null;
      return null;
    }
    if (req.op === "drop") {
      if (req.key === undefined || req.key === this.held?.key) {
        this.held = null;
        this.base = null;
      }
      return null;
    }
    const { id, want } = req;
    const held = this.held;
    let gain: DetailGain | null = null;
    if (held && held.key === want.key) {
      try {
        const base = this.baseFor(held.frame, want.baseW, want.baseH);
        gain = this.cut(held.frame, want.rect, want.outW, want.outH, want.baseW, want.baseH, base);
      } catch (err) {
        console.error("[native-frame] detail cut failed:", err);
      }
    }
    return { reply: { id, gain }, transfer: gain ? [gain.data.buffer] : [] };
  }
}
