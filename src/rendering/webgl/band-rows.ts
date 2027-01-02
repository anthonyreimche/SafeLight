// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// How many rows of a frame can be drawn at a time without it showing. A band is
// the whole frame's quad moved down by the rows below it, and a GPU may then round
// a pixel's place in the frame (vUv) otherwise than in the whole: enough to move a
// half-float result by a step here and there. Which heights it does that at is the
// GPU's own, so each is tried on the GPU, for a frame of the same size, and one is
// taken only when every pixel's place comes out the same to the last bit.

import { VERTEX_SHADER } from "./shaders";
import { SCRATCH_UNIT, drainErrors, releaseTarget, setSampling, type ColourTarget } from "./gl-resources";

const COMMON_ROWS: readonly number[] = [256, 512, 1024, 2048];
// Shares of a frame's height, whose places in it are exact binary fractions.
const SHARES: readonly number[] = [16, 8, 4, 2];
/** The band heights worth trying for an `h`-row frame, smallest first. Even, as the
 *  GPU shades pixels in pairs of rows, which pick the mip levels a stage reads. */
export function bandHeights(h: number): number[] {
  const shares = SHARES.map((n) => h / n).filter((rows) => rows % 2 === 0 && rows >= COMMON_ROWS[0]);
  return [...new Set([...COMMON_ROWS, ...shares])].filter((rows) => rows < h).sort((a, b) => a - b);
}

// The last bits of a pixel's place, where a rounding shows.
const PLACE_GLSL = `#version 300 es
precision highp float;
precision highp int;
precision highp usampler2D;
in vec2 vUv;
uint place() {
  uvec2 bits = floatBitsToUint(vUv);
  return (bits.x & 15u) << 4 | (bits.y & 15u);
}
`;

const WHOLE_SHADER = `${PLACE_GLSL}out uint placed;
void main() {
  placed = place();
}
`;

const BAND_SHADER = `${PLACE_GLSL}uniform usampler2D uWhole;
uniform int uFrom;
out uint moved;
void main() {
  moved = place() == texelFetch(uWhole, ivec2(gl_FragCoord.xy) + ivec2(0, uFrom), 0).r ? 0u : 1u;
}
`;

// One texel for each row of a band: whether any pixel of it moved.
const ROW_SHADER = `#version 300 es
precision highp float;
precision highp int;
precision highp usampler2D;
uniform usampler2D uMoved;
uniform int uWidth;
out vec4 fragColor;
void main() {
  uint moved = 0u;
  for (int x = 0; x < uWidth; x++) moved |= texelFetch(uMoved, ivec2(x, int(gl_FragCoord.y)), 0).r;
  fragColor = vec4(moved == 0u ? 0.0 : 1.0);
}
`;

interface Programs {
  whole: WebGLProgram;
  band: WebGLProgram;
  row: WebGLProgram;
}

// The rows found for each size. One GPU draws every context of a window, and each
// export has a context of its own, so the trial is made once for them all.
const foundHere = new Map<string, number>();

export class BandRows {
  private readonly gl: WebGL2RenderingContext;
  private readonly createProgram: (vertex: string, fragment: string) => WebGLProgram;
  private readonly found: Map<string, number>;
  private programs: Programs | null = null;

  /** `createProgram` must pin aPos to the location the caller's quad feeds. */
  constructor(
    gl: WebGL2RenderingContext,
    createProgram: (vertex: string, fragment: string) => WebGLProgram,
    found = foundHere,
  ) {
    this.gl = gl;
    this.createProgram = createProgram;
    this.found = found;
  }

  /** The fewest rows a w×h frame can be drawn in at a time with every pixel the same,
   *  `h` when no smaller number does. `drawn` is how many bands each draw takes in, its
   *  own first among them. Leaves the framebuffer, the program and the viewport to the
   *  caller. */
  rowsFor(w: number, h: number, drawn = 1): number {
    const key = `${w}x${h}x${drawn}`;
    let rows = this.found.get(key);
    if (rows === undefined) {
      rows = this.find(w, h, drawn);
      // A lost context answers nothing of the GPU.
      if (!this.gl.isContextLost()) this.found.set(key, rows);
    }
    return rows;
  }

  private find(w: number, h: number, drawn: number): number {
    const heights = bandHeights(h);
    if (heights.length === 0) return h;
    const gl = this.gl;
    this.programs ??= {
      whole: this.createProgram(VERTEX_SHADER, WHOLE_SHADER),
      band: this.createProgram(VERTEX_SHADER, BAND_SHADER),
      row: this.createProgram(VERTEX_SHADER, ROW_SHADER),
    };
    drainErrors(gl);
    const whole = this.target(gl.R8UI, w, h);
    try {
      if (!whole.complete) return h;
      gl.useProgram(this.programs.whole);
      gl.bindFramebuffer(gl.FRAMEBUFFER, whole.fbo);
      gl.viewport(0, 0, w, h);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
      return heights.find((rows) => this.same(whole, w, h, rows, drawn)) ?? h;
    } finally {
      releaseTarget(gl, whole);
      // What the trial ran into, memory included, is no fault of the frame's.
      while (gl.getError() !== gl.NO_ERROR && !gl.isContextLost());
    }
  }

  // Without pixels of its own, so it takes any format.
  private target(format: number, w: number, h: number): ColourTarget {
    const gl = this.gl;
    const [tex, fbo] = [gl.createTexture(), gl.createFramebuffer()];
    gl.activeTexture(gl.TEXTURE0 + SCRATCH_UNIT);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, format, w, h);
    setSampling(gl, gl.TEXTURE_2D, gl.NEAREST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    const complete = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE && gl.getError() === gl.NO_ERROR;
    return { tex, fbo, complete };
  }

  private same(whole: ColourTarget, w: number, h: number, rows: number, drawn: number): boolean {
    const { gl, programs } = this;
    if (!programs) return false;
    const most = Math.min(h, rows * drawn);
    const moved = this.target(gl.R8UI, w, most);
    const byRow = this.target(gl.RGBA8, 1, most);
    try {
      if (!moved.complete || !byRow.complete) return false;
      const read = new Uint8Array(most * 4);
      for (let from = 0; from < h; from += rows) {
        const held = Math.min(most, h - from);
        gl.activeTexture(gl.TEXTURE0 + SCRATCH_UNIT);
        gl.bindTexture(gl.TEXTURE_2D, whole.tex);
        gl.useProgram(programs.band);
        gl.uniform1i(gl.getUniformLocation(programs.band, "uWhole"), SCRATCH_UNIT);
        gl.uniform1i(gl.getUniformLocation(programs.band, "uFrom"), from);
        gl.bindFramebuffer(gl.FRAMEBUFFER, moved.fbo);
        gl.viewport(0, -from, w, h);
        gl.drawArrays(gl.TRIANGLES, 0, 6);

        gl.bindTexture(gl.TEXTURE_2D, moved.tex);
        gl.useProgram(programs.row);
        gl.uniform1i(gl.getUniformLocation(programs.row, "uMoved"), SCRATCH_UNIT);
        gl.uniform1i(gl.getUniformLocation(programs.row, "uWidth"), w);
        gl.bindFramebuffer(gl.FRAMEBUFFER, byRow.fbo);
        gl.viewport(0, 0, 1, held);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
        gl.readPixels(0, 0, 1, held, gl.RGBA, gl.UNSIGNED_BYTE, read);
        if (read.subarray(0, held * 4).some((v) => v !== 0)) return false;
      }
      return gl.getError() === gl.NO_ERROR;
    } finally {
      releaseTarget(gl, byRow);
      releaseTarget(gl, moved);
    }
  }

  dispose(): void {
    for (const program of Object.values(this.programs ?? {})) this.gl.deleteProgram(program);
    this.programs = null;
  }
}
