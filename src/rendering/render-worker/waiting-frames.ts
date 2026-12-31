// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Frames an extension or the Library asked for whose programs the driver is
// still building (WebGLRenderer.frameBuilding). Building them at the draw held
// the worker, and every graphics context with it, for seconds on Direct3D 11.
// So such a frame waits its turn here while the live view goes on drawing, and
// is drawn, whole, once a look every PROGRAM_WAIT_MS finds its programs built.
// Each waits alone: one that is ready goes ahead of an earlier one that isn't.

import type { WebGLRenderer } from "../webgl/renderer";
import type { WorkerContext } from "./context";
import { PROGRAM_WAIT_MS } from "./program-wait";

/** What a frame is waiting for: a build of `renderer`'s to end, more of them
 *  than `ended`; or, null, the live view's own wait. */
export type FrameWait = { renderer: WebGLRenderer; ended: number } | null;

export interface WaitingFrame {
  /** Draws the frame and answers it, however that goes, or says what it waits for. */
  attempt(): "answered" | FrameWait;
  /** The live view leaves the photo this measures: answers it now. Absent for
   *  a frame that isn't of the live view. */
  leavePhoto?(): void;
}

interface Waiting {
  frame: WaitingFrame;
  wait: FrameWait;
}

export type WaitingFrames = Waiting[];

/** Draws `frame` now, or as soon as its programs are built. */
export function drawOnceBuilt(ctx: WorkerContext, frame: WaitingFrame): void {
  const wait = frame.attempt();
  if (wait === "answered") return;
  ctx.state.waitingFrames.push({ frame, wait });
  lookAgain(ctx);
}

/** What a frame `renderer` just said is building waits for. Read without finishing
 *  any build: one that ended unseen here would never end again. */
export const waitOn = (renderer: WebGLRenderer): FrameWait => ({ renderer, ended: renderer.buildsEnded });

/** As the live view leaves its photo (clearSource): the frames waiting to
 *  measure it are answered. Another source of the same photo, its decode after
 *  the camera preview, is what they are drawn from instead. */
export function leavePhoto({ state }: WorkerContext): void {
  const leaving = state.waitingFrames.filter((w) => w.frame.leavePhoto);
  state.waitingFrames = state.waitingFrames.filter((w) => !w.frame.leavePhoto);
  for (const { frame } of leaving) frame.leavePhoto?.();
}

function lookAgain(ctx: WorkerContext): void {
  const { state } = ctx;
  if (state.waitingTimer !== null || state.waitingFrames.length === 0) return;
  state.waitingTimer = setTimeout(() => {
    state.waitingTimer = null;
    const looked = state.waitingFrames;
    state.waitingFrames = [];
    const still: Waiting[] = [];
    for (const { frame, wait } of looked) {
      const next = due(ctx, wait) ? frame.attempt() : wait;
      if (next !== "answered") still.push({ frame, wait: next });
    }
    state.waitingFrames = [...still, ...state.waitingFrames];
    lookAgain(ctx);
  }, PROGRAM_WAIT_MS);
}

// A renderer that is gone ends the wait too: the attempt answers for it.
function due({ state }: WorkerContext, wait: FrameWait): boolean {
  if (!wait) return state.programWait === null;
  const { renderer, ended } = wait;
  if (renderer !== state.renderer && renderer !== state.thumbRenderer) return true;
  renderer.settlePrograms();
  return renderer.buildsEnded !== ended;
}
