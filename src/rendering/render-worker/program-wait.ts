// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The live view doesn't wait for a program the driver is still building (a
// stage woken from dormancy needs a new one, which takes seconds on Direct3D
// 11): its frame is drawn without the new stages (WebGLRenderer.programPending),
// and once the build is done the worker draws a frame no render asked for,
// which the bridge shows like any other.

import { postLiveFrame, type WorkerContext } from "./context";
import { UNASKED_FRAME_SEQ } from "./detail";

/** How often the worker asks the driver whether the build is done. */
export const PROGRAM_WAIT_MS = 30;

/** After a live frame is posted: when it went without a program still
 *  building, looks again every PROGRAM_WAIT_MS and posts a frame once it is
 *  built. A capture or a redraw kept on the canvas may build it or draw with it
 *  in between, so the frame is posted whatever the renderer says of its last
 *  draw: what the window shows is the frame that went without. */
export function armProgramWait(ctx: WorkerContext): void {
  cancelProgramWait(ctx);
  if (ctx.state.renderer?.programPending) waitForProgram(ctx);
}

function waitForProgram(ctx: WorkerContext): void {
  const { state } = ctx;
  state.programWait = setTimeout(() => {
    state.programWait = null;
    const { renderer, canvas } = state;
    if (!renderer || !canvas || state.awaitingSource) return;
    if (!renderer.programBuilt()) {
      waitForProgram(ctx);
      return;
    }
    postLiveFrame(ctx, renderer, canvas, { seq: UNASKED_FRAME_SEQ });
    armProgramWait(ctx);
  }, PROGRAM_WAIT_MS);
}

/** Drops the next look: a render the bridge asked for draws the view now. */
export function cancelProgramWait({ state }: WorkerContext): void {
  if (state.programWait !== null) clearTimeout(state.programWait);
  state.programWait = null;
}

/** After each message: a live frame that went without a program the
 *  message's work has built since (a capture waits for the same one) is
 *  followed by its frame at once, ahead of the next message. */
export function showBuiltProgram(ctx: WorkerContext): void {
  const { state } = ctx;
  const { renderer, canvas } = state;
  if (state.programWait === null || !renderer || !canvas || state.awaitingSource) return;
  if (!renderer.programBuilt()) return;
  cancelProgramWait(ctx);
  postLiveFrame(ctx, renderer, canvas, { seq: UNASKED_FRAME_SEQ });
  armProgramWait(ctx);
}

/** Ahead of a message whose work builds programs while it holds the thread
 *  (a capture, a thumbnail): the program the live frame went without is
 *  finished first and its frame posted, so the view shows the change before
 *  that work rather than after it. */
export function showProgramFirst(ctx: WorkerContext): void {
  const { state } = ctx;
  const { renderer, canvas } = state;
  if (state.programWait === null || !renderer || !canvas || state.awaitingSource) return;
  renderer.finishAwaitedPrograms();
  cancelProgramWait(ctx);
  postLiveFrame(ctx, renderer, canvas, { seq: UNASKED_FRAME_SEQ });
  armProgramWait(ctx);
}
