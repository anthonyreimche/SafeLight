// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The source as the stages that redraw it (ProcessingStageContribution
// redrawsSource) leave it: a mipmapped copy that stands in for the decoded
// source ahead of everything else, so Heal, every stage's passes, the masks
// and the zoomed-out view all read the same pixels. Kept until what it was
// drawn from changes.

import type { Caps } from "./gl-resources";
import { PatchedSource } from "./patched-source";
import type { PrepassFrame, PrepassRunner } from "./prepass-runner";
import type { PrepassStage } from "./stage-injection";
import { V3_VARIANT } from "./shaders";

export interface Redrawn {
  tex: WebGLTexture;
  /** Everything it was drawn from. */
  sig: string;
  w: number;
  h: number;
}

export class RedrawnSource {
  private readonly runner: PrepassRunner;
  private readonly copies: readonly [PatchedSource, PatchedSource];
  private held: Redrawn | null = null;
  private failed: { stageId: string; error: unknown }[] = [];
  private without: string[] = [];
  /** How many times a copy was drawn, since construction. */
  redraws = 0;

  constructor(gl: WebGL2RenderingContext, caps: Caps, runner: PrepassRunner) {
    this.runner = runner;
    const copy = () => new PatchedSource(gl, caps, () => {});
    this.copies = [copy(), copy()];
  }

  /** The stages the last redraw failed to draw, and why. */
  get failures(): readonly { stageId: string; error: unknown }[] {
    return this.failed;
  }

  /** The stages the GPU refused a copy of the last frame's source for. */
  get drawnWithout(): readonly string[] {
    return this.without;
  }

  /** The source with each of `stages` at work on `frame` drawn into it in turn,
   *  or null when none is. `frame`'s source is the decoded one. */
  redraw(stages: readonly PrepassStage[], frame: PrepassFrame): Redrawn | null {
    this.failed = [];
    this.without = [];
    const atWork = this.atWork(stages, frame);
    if (atWork.length === 0) {
      // Each copy is as large as the source, and most photos need none.
      if (this.held) for (const copy of this.copies) copy.dispose();
      this.held = null;
      return null;
    }
    const { w, h } = frame;
    const sig = [frame.srcSig, `${w}x${h}`, ...atWork.map((s) => this.runner.signatureOf(s, frame))].join("|");
    if (this.held?.sig === sig) return this.held;
    let from: PrepassFrame = frame;
    let drawn: WebGLTexture | null = null;
    let next = 0;
    this.redraws++;
    for (const stage of atWork) {
      const copy = this.copies[next];
      let ok = false;
      const baked = copy.bake(w, h, V3_VARIANT, (fbo) => {
        ok = this.runner.drawOnto(stage, from, fbo);
      });
      this.failed.push(...this.runner.failedPasses);
      if (!baked || !ok || !copy.texture) {
        if (this.runner.failedPasses.length === 0) this.without.push(stage.stageId);
        continue;
      }
      drawn = copy.texture;
      from = { ...frame, srcTex: drawn, srcW: w, srcH: h };
      next = 1 - next;
    }
    this.held = drawn && { tex: drawn, sig, w, h };
    return this.held;
  }

  /** Those of `stages` that redraw `frame`'s source. */
  atWork(stages: readonly PrepassStage[], frame: Pick<PrepassFrame, "bag" | "viewStages">): PrepassStage[] {
    const at = this.runner.stagesAtWork({ ...frame, stages, copySlots: NO_COPIES });
    return stages.filter((_, i) => at[i]);
  }

  dispose(): void {
    for (const copy of this.copies) copy.dispose();
    this.runner.dispose();
    this.held = null;
  }
}

const NO_COPIES: ReadonlyMap<string, number> = new Map();
