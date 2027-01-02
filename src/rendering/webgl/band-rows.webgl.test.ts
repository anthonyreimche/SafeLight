// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A GPU that rounds a pixel's place otherwise when its quad is moved down is made
// here by moving the quad a little further at some heights: the trial has to see it,
// and the export drawn in bands has to be the whole frame all the same.

import { describe, expect, it } from "vitest";
import type { ProcessingStageContribution } from "@/extensions/types";
import { BandRows, bandHeights } from "./band-rows";
import { createProgram } from "./program-cache";
import type { WebGLRendererOpts } from "./renderer";
import { OPEN_PROBE, differing, drainGlErrors, floatImage, glHarness, identityParams, trackGlObjects, withRenderer } from "./webgl.test-support";

const W = 24;
const H = 1400;

/** Runs `fn` on a GPU that moves a quad drawn `from` rows down when `moves(from)`. */
function roundingOtherwise<T>(moves: (from: number) => boolean, fn: () => T): T {
  const { gl } = glHarness();
  const { viewport } = gl;
  gl.viewport = (x, y, w, h) => viewport.call(gl, y < 0 && moves(-y) ? x - 1 : x, y, w, h);
  try {
    return fn();
  } finally {
    gl.viewport = viewport;
  }
}

/** The rows taken for a W×H frame, asked while a renderer's quad is bound. */
const taken = (drawn?: number): number =>
  withRenderer(undefined, () => {
    const { gl } = glHarness();
    const bands = new BandRows(gl, (vs, fs) => createProgram(gl, vs, fs, "a band trial"), new Map());
    try {
      return bands.rowsFor(W, H, drawn);
    } finally {
      bands.dispose();
    }
  });

describe("bandHeights", () => {
  it("tries even heights, a frame's own shares among them, smallest first", () => {
    expect(bandHeights(5504)).toEqual([256, 344, 512, 688, 1024, 1376, 2048, 2752]);
    expect(bandHeights(4001)).toEqual([256, 512, 1024, 2048]);
    expect(bandHeights(256)).toEqual([]);
  });
});

describe("the rows a frame is drawn in at a time", () => {
  it("are the fewest at which every pixel keeps its place", () => {
    expect(taken()).toBe(256);
    expect(roundingOtherwise((from) => from % 512 !== 0, () => taken())).toBe(512);
    expect(roundingOtherwise((from) => from % 1024 !== 0, () => taken(3))).toBe(1024);
  });

  it("are all of them when none keeps it", () => {
    expect(roundingOtherwise(() => true, () => taken())).toBe(H);
  });

  it("are tried once for each size, whichever context asks, and leave nothing behind", () => {
    const { gl } = glHarness();
    withRenderer(undefined, () => {
      drainGlErrors(gl);
      const tally = trackGlObjects(gl);
      const draws: number[] = [];
      const { drawArrays } = gl;
      gl.drawArrays = (...args) => {
        draws.push(1);
        drawArrays.apply(gl, args);
      };
      const found = new Map<string, number>();
      const made = () => new BandRows(gl, (vs, fs) => createProgram(gl, vs, fs, "a band trial"), found);
      const bands = made();
      try {
        bands.rowsFor(W, H);
        const once = draws.length;
        expect(once).toBeGreaterThan(0);
        expect(made().rowsFor(W, H)).toBe(256);
        expect(draws).toHaveLength(once);
        bands.dispose();
        expect([tally.live.texture, tally.live.framebuffer, tally.live.program]).toEqual([0, 0, 0]);
        expect(gl.getError()).toBe(gl.NO_ERROR);
      } finally {
        gl.drawArrays = drawArrays;
        tally.restore();
      }
    });
  });
});

describe("an export's frame on a GPU that rounds otherwise", () => {
  const slope: ProcessingStageContribution = {
    id: "test.slope",
    name: "Slope",
    phase: "effects",
    uniforms: [],
    glsl: "c = vec3(vUv, fract(vUv.y * 977.0));",
  };

  it("is the whole frame, code for code", () => {
    const codes = (opts: Partial<WebGLRendererOpts>, sharpen?: { amount: number; radius: number }) =>
      withRenderer({ stages: [slope], pipeline: OPEN_PROBE, processVersionCap: 3, ...opts }, (r) => {
        r.setImage(floatImage(W, H, () => [0.2, 0.3, 0.4]));
        r.setParams(identityParams({ processVersion: 3 }));
        const tops: number[] = [];
        r.exportRows(({ top }) => tops.push(top), { sharpen });
        return { data: r.exportPixels({ sharpen })!.data, bands: tops.length };
      });
    for (const sharpen of [undefined, { amount: 100, radius: 2 }]) {
      const whole = codes({}, sharpen);
      const banded = roundingOtherwise((from) => from % 512 !== 0, () => codes({ drawsOnce: true }, sharpen));
      expect(whole.bands).toBe(1);
      expect(banded.bands).toBe(Math.ceil(H / 512));
      expect(differing(banded.data, whole.data)).toBe(0);
    }
  });
});
