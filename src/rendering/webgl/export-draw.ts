// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The target a version 3 16-bit export is drawn into, and its read-back. The
// RGBA16F target captureFloatFrame draws into keeps 11 bits, so a 16-bit export
// made from it holds at most 1,024 codes in each octave below white. An export
// tries a true 16-bit target first and steps down to what the context renders.
//
// Output sharpening for version 3 runs here too, on the signed colour the
// output stage receives rather than on the 8-bit result, so what the unsharp
// mask pushes past the gamut is mapped by the output stage instead of clipped.

import { OUTPUT_MAP_GLSL } from "../output-map";
import { STAGE_SPACE_GLSL } from "../stage-space";
import { LINEAR_TO_SRGB_GLSL, VERTEX_SHADER } from "./shaders";
import { SCRATCH_UNIT, allocateChecked, ranOutOfMemory, releaseTarget } from "./gl-resources";

/** Where an export frame lands: RGBA16 (EXT_texture_norm16, read as 16-bit
 *  codes), RGBA32F, or RGBA16F, the target versions 1 and 2 export through. */
export type ExportTarget = "norm16" | "float32" | "float16";

export const EXPORT_TARGETS: readonly ExportTarget[] = ["norm16", "float32", "float16"];

/** Output sharpening in CSS blur() terms: an unsharp mask of `amount` percent
 *  over a Gaussian of σ = `radius` px. */
export interface Sharpen {
  amount: number;
  radius: number;
}

export interface ExportPixelsOptions {
  /** Tried in order; default EXPORT_TARGETS. */
  targets?: readonly ExportTarget[];
  /** Applied to the signed colour ahead of the output stage. */
  sharpen?: Sharpen;
}

/** Some whole rows of a frame, `y0` up from its bottom row as GL counts them. */
export interface Band {
  y0: number;
  rows: number;
}

/** A band's codes as they are handed over: RGBA, top-down, `rows` rows from row
 *  `top` of the `width` × `height` frame. The array is used again for the next band. */
export interface CodeRows {
  data: Uint16Array;
  top: number;
  rows: number;
  width: number;
  height: number;
}

/** Takes a frame's bands as they are read back. A frame whose target fails partway
 *  is handed over again from its first band. */
export type TakeRows = (rows: CodeRows) => void;

/** Where a frame's codes go: to what takes each band, or into one array of the whole
 *  frame. That is made once the first band is drawn and not before: clearing one of
 *  hundreds of megabytes takes as long as a pass, which the GPU runs meanwhile. */
export type CodesInto = TakeRows | { whole: () => Uint16Array };

/** An `h`-row frame's bands, from its bottom row up. */
export function* bandsOf(h: number, bandRows: number): Generator<Band> {
  for (let y0 = 0; y0 < h; y0 += bandRows) yield { y0, rows: Math.min(bandRows, h - y0) };
}

export interface ExportPixels {
  /** RGBA, top-down, in the target's encoding as codes 0..65535. */
  data: Uint16Array;
  width: number;
  height: number;
  target: ExportTarget;
}

/** An output-encoded sample as a 16-bit code: clipped to [0, 1], rounded to nearest. */
export function quantise16(v: number): number {
  // Not Math.round: this runs per sample of a full-size frame and the add-and-truncate
  // form is several times faster with identical results for every float32 (NaN gives 0).
  return v <= 0 ? 0 : v >= 1 ? 65535 : (v * 65535 + 0.5) | 0;
}

// RGBA16_EXT where the context renders EXT_texture_norm16's RGBA16 and reads it
// back as 16-bit codes, else 0, by context. The renderer's own norm16 probe
// (readCaps, gl-resources.ts) asks another question (whether the retouch copy
// can mipmap), and only with High bit depth on.
const norm16Formats = new WeakMap<WebGL2RenderingContext, number>();

/** The norm16 export format for this context, or 0 without one. Probed on first use. */
export function exportNorm16Format(gl: WebGL2RenderingContext): number {
  let format = norm16Formats.get(gl);
  if (format === undefined) {
    format = probeNorm16(gl);
    norm16Formats.set(gl, format);
  }
  return format;
}

function probeNorm16(gl: WebGL2RenderingContext): number {
  const ext: EXT_texture_norm16 | null = gl.getExtension("EXT_texture_norm16");
  if (!ext) return 0;
  const { target, ok } = allocateChecked(gl, ext.RGBA16_EXT, gl.UNSIGNED_SHORT, 1, 1);
  try {
    if (!ok) return 0;
    // A normalized target is only guaranteed to read as RGBA/UNSIGNED_BYTE;
    // the 16-bit read is the implementation's to offer.
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo);
    const reads16 =
      gl.getParameter(gl.IMPLEMENTATION_COLOR_READ_FORMAT) === gl.RGBA &&
      gl.getParameter(gl.IMPLEMENTATION_COLOR_READ_TYPE) === gl.UNSIGNED_SHORT;
    return reads16 ? ext.RGBA16_EXT : 0;
  } finally {
    releaseTarget(gl, target);
  }
}

interface TargetFormat {
  internalFormat: number;
  type: number;
  /** The readPixels type. */
  read: number;
}

/** The formats behind an ExportTarget; null for norm16 where the context has none. */
export function targetFormat(gl: WebGL2RenderingContext, target: ExportTarget): TargetFormat | null {
  switch (target) {
    case "norm16": {
      const internalFormat = exportNorm16Format(gl);
      return internalFormat ? { internalFormat, type: gl.UNSIGNED_SHORT, read: gl.UNSIGNED_SHORT } : null;
    }
    case "float32":
      return { internalFormat: gl.RGBA32F, type: gl.FLOAT, read: gl.FLOAT };
    case "float16":
      return { internalFormat: gl.RGBA16F, type: gl.HALF_FLOAT, read: gl.FLOAT };
  }
}

// Rows of a float target read back at a time, so the float copy stays a band
// rather than a second whole frame at twice the codes' size.
const BAND_ROWS = 64;

// A row of floats as codes. On its own, so that it is compiled for this alone: it
// runs for every sample of a full-size frame.
function quantiseRow(floats: Float32Array, codes: Uint16Array): void {
  const samples = floats.length;
  for (let i = 0; i < samples; i++) codes[i] = quantise16(floats[i]);
}

// The bottom w×h of the bound target as 16-bit codes, top-down: readPixels hands
// the rows back bottom-up. A float target is quantized with quantise16. `codes`
// holds exactly that many.
function readCodes(gl: WebGL2RenderingContext, read: number, w: number, h: number, codes: Uint16Array): void {
  const stride = w * 4;
  if (read === gl.UNSIGNED_SHORT) {
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_SHORT, codes);
    const row = new Uint16Array(stride);
    for (let top = 0, bottom = h - 1; top < bottom; top++, bottom--) {
      const upper = codes.subarray(top * stride, (top + 1) * stride);
      const lower = codes.subarray(bottom * stride, (bottom + 1) * stride);
      row.set(upper);
      upper.set(lower);
      lower.set(row);
    }
    return;
  }
  const band = new Float32Array(Math.min(BAND_ROWS, h) * stride);
  for (let y = 0; y < h; y += BAND_ROWS) {
    const rows = Math.min(BAND_ROWS, h - y);
    gl.readPixels(0, y, w, rows, gl.RGBA, gl.FLOAT, band);
    for (let r = 0; r < rows; r++) {
      const to = (h - 1 - y - r) * stride;
      quantiseRow(band.subarray(r * stride, (r + 1) * stride), codes.subarray(to, to + stride));
    }
  }
}

/** A frame's size, and the rows it is drawn in at a time (band-rows.ts), so that no
 *  target and no copy is the size of the whole: each would hold 360 MB or more of a
 *  45 MP photo. */
export interface BandedFrame {
  w: number;
  h: number;
  bandRows: number;
}

/** A frame drawn by `drawBands` into the first of `targets` the context can
 *  allocate and render, each band read back into `codes`. `drawBands` is
 *  given the framebuffer, which holds one band from its bottom row, which target it
 *  is, and what to call once each band is drawn. It returns false when it can't draw
 *  into the target, or when that call does, which steps down to the next. Returns
 *  the target drawn into, or null when none of them can be drawn or read back. */
export function drawExport(
  gl: WebGL2RenderingContext,
  { w, h, bandRows }: BandedFrame,
  targets: readonly ExportTarget[],
  drawBands: (fbo: WebGLFramebuffer, target: ExportTarget, drawn: (band: Band) => boolean) => boolean,
  codes: CodesInto,
): ExportTarget | null {
  const most = Math.min(bandRows, h);
  const stride = w * 4;
  let held: Uint16Array | null = null;
  for (const target of targets) {
    const format = targetFormat(gl, target);
    if (!format) continue;
    const allocated = allocateChecked(gl, format.internalFormat, format.type, w, most);
    // Every target reads back into the same array, so one that can't be read for
    // want of memory can't be from any.
    let unreadable = false;
    try {
      const finished =
        allocated.ok &&
        drawBands(allocated.target.fbo, target, ({ y0, rows }) => {
          gl.bindFramebuffer(gl.FRAMEBUFFER, allocated.target.fbo);
          const top = h - y0 - rows;
          let data: Uint16Array;
          try {
            data =
              typeof codes === "function"
                ? (held ??= new Uint16Array(most * stride)).subarray(0, rows * stride)
                : codes.whole().subarray(top * stride, (top + rows) * stride);
            readCodes(gl, format.read, w, rows, data);
          } catch (err) {
            if (!(err instanceof RangeError)) throw err;
            unreadable = true;
            return false;
          }
          // Some drivers report the memory only at the first draw into a target,
          // and what that draw left is undefined.
          if (ranOutOfMemory(gl)) return false;
          if (typeof codes === "function") codes({ data, top, rows, width: w, height: h });
          return true;
        });
      if (finished) return target;
      if (unreadable) return null;
    } finally {
      releaseTarget(gl, allocated.target);
    }
  }
  return null;
}

/** drawExport's frame as one array; null too when it is too large for one. */
export function wholeExport(
  { w, h }: BandedFrame,
  draw: (codes: CodesInto) => ExportTarget | null,
): ExportPixels | null {
  let data: Uint16Array | null = null;
  const target = draw({ whole: () => (data ??= new Uint16Array(w * h * 4)) });
  return target && data && { data, width: w, height: h, target };
}

// The top of the Export panel's radius slider. The slider also takes a larger
// typed radius, which version 3 holds to σ = 3. That Gaussian reaches
// ceil(3σ) = 9 px each side, and the passes always loop that far, a smaller
// radius's taps past its reach at zero, so no loop bound depends on data.
const MAX_RADIUS = 3;
const MAX_REACH = Math.ceil(3 * MAX_RADIUS);

/** The rows drawn past a band of `bandRows` on either side, which its blur reaches
 *  into: whole bands, so that a draw begins at a row a band does. */
const marginOf = (bandRows: number): number => Math.ceil(MAX_REACH / bandRows) * bandRows;

// σ = `radius` px, capped at MAX_RADIUS: the centre tap, then one per pixel out
// to ceil(3σ), normalized, then zeros to MAX_REACH. CSS blur() takes its radius
// as σ the same way. A radius of 0 or less blurs nothing.
function gaussianTaps(radius: number): Float32Array {
  const taps = new Float32Array(MAX_REACH + 1);
  const sigma = Math.min(radius, MAX_RADIUS);
  if (!(sigma > 0)) {
    taps[0] = 1;
    return taps;
  }
  const reach = Math.ceil(3 * sigma);
  let sum = 0;
  for (let i = 0; i <= reach; i++) {
    taps[i] = Math.exp(-(i * i) / (2 * sigma * sigma));
    sum += i === 0 ? taps[i] : 2 * taps[i];
  }
  for (let i = 0; i <= reach; i++) taps[i] /= sum;
  return taps;
}

// The uniforms OUTPUT_MAP_GLSL reads, with their types. The renderer binds them
// on the output pass as on the develop program, and an export binds no proof.
const OUTPUT_UNIFORMS: Readonly<Record<string, string>> = {
  uOutSpace: "int",
  uOutMatrix: "mat3",
  uOutToLms: "mat3",
  uLmsToOut: "mat3",
  uProof: "bool",
  uProofFits: "bool",
  uProofMatrix: "mat3",
  uProofToLms: "mat3",
  uLmsToProof: "mat3",
  uProofToOut: "mat3",
};

// The Gaussian along `dir` through texel `p`. texelFetch ignores wrap modes, so
// the border texel stands in past the edge as CLAMP_TO_EDGE would have it. `uLast`
// is the last texel drawn, as a band's rows may not fill the texture.
const GAUSSIAN_GLSL = `uniform float uTaps[${MAX_REACH + 1}];
uniform ivec2 uLast;
vec3 slGaussian(sampler2D src, ivec2 p, ivec2 dir) {
  vec3 sum = uTaps[0] * texelFetch(src, p, 0).rgb;
  for (int i = 1; i <= ${MAX_REACH}; i++) {
    sum += uTaps[i] * (texelFetch(src, clamp(p - dir * i, ivec2(0), uLast), 0).rgb +
                       texelFetch(src, clamp(p + dir * i, ivec2(0), uLast), 0).rgb);
  }
  return sum;
}
`;

// These passes and downsample.ts's read float textures texel for texel, and a
// sampler is lowp unless declared otherwise.
export const PASS_PRELUDE = `#version 300 es
precision highp float;
precision highp sampler2D;
out vec4 fragColor;
`;

const HORIZONTAL_SHADER = `${PASS_PRELUDE}uniform sampler2D uSrc;
${GAUSSIAN_GLSL}void main() {
  fragColor = vec4(slGaussian(uSrc, ivec2(gl_FragCoord.xy), ivec2(1, 0)), 1.0);
}
`;

// The vertical pass reads the horizontal one's result here, in the pass that
// needs it, so the blur takes one float texture of the frame's size, not two.
const OUTPUT_SHADER = `${PASS_PRELUDE}uniform sampler2D uC;
uniform sampler2D uHorizontal;
uniform float uAmount;
uniform int uRowsDown;
${Object.entries(OUTPUT_UNIFORMS).map(([name, type]) => `uniform ${type} ${name};`).join("\n")}
${STAGE_SPACE_GLSL}${LINEAR_TO_SRGB_GLSL}
${OUTPUT_MAP_GLSL}${GAUSSIAN_GLSL}void main() {
  ivec2 p = ivec2(gl_FragCoord.xy) + ivec2(0, uRowsDown);
  vec3 c = texelFetch(uC, p, 0).rgb;
  fragColor = vec4(slOutput(c + uAmount * (c - slGaussian(uHorizontal, p, ivec2(0, 1)))), 1.0);
}
`;

type UniformLocations = Record<string, WebGLUniformLocation | null>;

/** The sharpening passes' programs and their uniforms by name, the output
 *  pass's OUTPUT_UNIFORMS among them. */
export interface SharpenPrograms {
  horizontal: WebGLProgram;
  output: WebGLProgram;
  horizontalUniforms: UniformLocations;
  outputUniforms: UniformLocations;
}

/** Two full-frame passes' programs from their fragment sources, built with
 *  `createProgram`, which must pin aPos to the location the caller's quad
 *  feeds. The first is freed when the second fails to build. */
export function createProgramPair(
  gl: WebGL2RenderingContext,
  createProgram: (vertex: string, fragment: string) => WebGLProgram,
  first: string,
  second: string,
): [WebGLProgram, WebGLProgram] {
  const built = createProgram(VERTEX_SHADER, first);
  try {
    return [built, createProgram(VERTEX_SHADER, second)];
  } catch (err) {
    gl.deleteProgram(built);
    throw err;
  }
}

/** Builds the passes with `createProgram`, as createProgramPair does. */
export function createSharpenPrograms(
  gl: WebGL2RenderingContext,
  createProgram: (vertex: string, fragment: string) => WebGLProgram,
): SharpenPrograms {
  const [horizontal, output] = createProgramPair(gl, createProgram, HORIZONTAL_SHADER, OUTPUT_SHADER);
  const locate = (program: WebGLProgram, names: readonly string[]): UniformLocations =>
    Object.fromEntries(names.map((name) => [name, gl.getUniformLocation(program, name)]));
  return {
    horizontal,
    output,
    horizontalUniforms: locate(horizontal, ["uSrc", "uTaps", "uLast"]),
    outputUniforms: locate(output, ["uC", "uHorizontal", "uAmount", "uTaps", "uLast", "uRowsDown", ...Object.keys(OUTPUT_UNIFORMS)]),
  };
}

export function deleteSharpenPrograms(gl: WebGL2RenderingContext, programs: SharpenPrograms): void {
  gl.deleteProgram(programs.horizontal);
  gl.deleteProgram(programs.output);
}

/** An export target's framebuffer, and which target it is. */
export interface ExportFramebuffer {
  fbo: WebGLFramebuffer;
  kind: ExportTarget;
}

// The formats `c` is drawn in under `target` (null for the canvas), best
// first: full float, or half float when full float can't be had, because the
// context lacks it or runs out of memory for it. `c` never holds less than the
// target keeps, so a norm16 or float32 export fails rather than sharpen 11-bit
// `c`, and steps down to a float16 export, which says what it holds.
function preOutputFormats(target: ExportFramebuffer | null): readonly ExportTarget[] {
  return target?.kind === "norm16" || target?.kind === "float32" ? ["float32"] : ["float32", "float16"];
}

// The output pass reads two textures. One goes on the scratch unit; the other
// borrows TEXTURE6 and gives back what was there, since computeHistogram
// redraws the develop program with its units as the last frame left them.
const LENT_UNIT = 6;

/** A frame sharpened into `target` (null for the canvas), a band at a time.
 *  `drawC` draws some rows of the signed colour `c` the output stage receives into
 *  the framebuffer it is given, from its bottom row; they are blurred along x, then
 *  along y in the output pass, which adds amount × (c − blur) to `c` and applies the
 *  output stage, with `bindOutput` binding the output space on that pass. An export
 *  target holds one band, and `drawn` is told of each; the canvas holds the frame.
 *  False when no float texture as precise as `target` can hold `c`, which leaves
 *  `target` as it was, or as soon as `drawn` returns false. The current program is
 *  the output pass's afterwards. */
export function drawSharpened(
  gl: WebGL2RenderingContext,
  programs: SharpenPrograms,
  frame: BandedFrame & { sharpen: Sharpen; target: ExportFramebuffer | null },
  drawC: (fbo: WebGLFramebuffer, band: Band) => void,
  bindOutput: (uniforms: UniformLocations) => void,
  drawn: (band: Band) => boolean = () => true,
): boolean {
  const { w, h, bandRows, sharpen, target } = frame;
  const margin = marginOf(bandRows);
  const most = Math.min(h, bandRows + 2 * margin);
  const taps = gaussianTaps(sharpen.radius);
  formats: for (const name of preOutputFormats(target)) {
    const format = targetFormat(gl, name);
    if (!format) continue;
    const c = allocateChecked(gl, format.internalFormat, format.type, w, most);
    const horizontal = c.ok ? allocateChecked(gl, format.internalFormat, format.type, w, most) : null;
    try {
      if (!horizontal?.ok) continue;
      for (const band of bandsOf(h, bandRows)) {
        const from = Math.max(0, band.y0 - margin);
        const rows = Math.min(h, band.y0 + band.rows + margin) - from;
        drawC(c.target.fbo, { y0: from, rows });

        gl.useProgram(programs.horizontal);
        gl.bindFramebuffer(gl.FRAMEBUFFER, horizontal.target.fbo);
        gl.viewport(0, 0, w, rows);
        gl.activeTexture(gl.TEXTURE0 + SCRATCH_UNIT);
        gl.bindTexture(gl.TEXTURE_2D, c.target.tex);
        gl.uniform1i(programs.horizontalUniforms.uSrc, SCRATCH_UNIT);
        gl.uniform1fv(programs.horizontalUniforms.uTaps, taps);
        gl.uniform2i(programs.horizontalUniforms.uLast, w - 1, rows - 1);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
        // As for an export target, a driver can report the memory only at the
        // first draw into `c` or its blur, which leaves them undefined.
        if (ranOutOfMemory(gl)) continue formats;

        const u = programs.outputUniforms;
        const at = target ? 0 : band.y0;
        gl.useProgram(programs.output);
        gl.bindFramebuffer(gl.FRAMEBUFFER, target?.fbo ?? null);
        gl.viewport(0, at, w, band.rows);
        gl.uniform1i(u.uC, SCRATCH_UNIT);
        gl.uniform1i(u.uHorizontal, LENT_UNIT);
        gl.uniform1f(u.uAmount, sharpen.amount / 100);
        gl.uniform1fv(u.uTaps, taps);
        gl.uniform2i(u.uLast, w - 1, rows - 1);
        gl.uniform1i(u.uRowsDown, band.y0 - from - at);
        bindOutput(u);
        gl.activeTexture(gl.TEXTURE0 + LENT_UNIT);
        const lent: WebGLTexture | null = gl.getParameter(gl.TEXTURE_BINDING_2D);
        gl.bindTexture(gl.TEXTURE_2D, horizontal.target.tex);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
        gl.bindTexture(gl.TEXTURE_2D, lent);
        if (!drawn(band)) return false;
      }
      return true;
    } finally {
      if (horizontal) releaseTarget(gl, horizontal.target);
      releaseTarget(gl, c.target);
    }
  }
  return false;
}
