// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Passes several extensions shared as copies, as api.develop.passes hands
// them out. Their GLSL is operation for operation what Glow and Local Contrast
// shipped (pass-helpers.fixtures.ts), so an extension that moves onto a helper
// draws every photo exactly as before: pass-helpers.webgl.test.ts holds them
// to it. Names are free to change; operations and their order are not.
//
// The bilateral grid is darktable's (src/common/bilateral.c, release-5.6.1;
// GPL-3.0-or-later; Copyright (C) 2016-2026 darktable developers), as Local
// Contrast lays it out in one four-channel pass.

import type { PassDrawCount, StagePass, UniformDeclaration } from "@/extensions/types";

/** A GLSL float literal that always carries a decimal point. */
export function glslFloat(v: number): string {
  const s = v.toPrecision(10);
  if (/e/i.test(s)) {
    const [mantissa, exponent] = s.split(/e/i);
    return `${mantissa.includes(".") ? mantissa : `${mantissa}.0`}e${Number(exponent)}`;
  }
  return s.includes(".") ? s : `${s}.0`;
}

/** The most draws a pass takes. */
const MAX_PASS_DRAWS = 1024;

function finite(name: string, v: number): number {
  if (!Number.isFinite(v)) throw new RangeError(`${name} must be a finite number, not ${v}`);
  return v;
}

/** The grid's z bins come from 100 / sigmaRange, which only a positive one
 *  gives. */
function positive(name: string, v: number): number {
  if (!(finite(name, v) > 0)) throw new RangeError(`${name} must be positive, not ${v}`);
  return v;
}

function code(name: string, v: string): string {
  if (v.trim() === "") throw new TypeError(`${name} is empty`);
  return v;
}

/** A number as a float literal, or a GLSL float expression as given. */
function floatExpression(name: string, v: number | string): string {
  return typeof v === "number" ? glslFloat(finite(name, v)) : code(name, v);
}

function passOf(
  glsl: string,
  helpers: string,
  o: { iterations: number | PassDrawCount; uniforms?: UniformDeclaration[]; keep?: boolean },
  four?: { region: string },
): StagePass {
  return {
    glsl,
    helpers,
    ...(four ? { channels: 4 as const, region: four.region } : {}),
    iterations: o.iterations,
    ...(o.uniforms ? { uniforms: o.uniforms } : {}),
    ...(o.keep !== undefined ? { keep: o.keep } : {}),
  };
}

// ── À trous cascade ─────────────────────────────────────────────────────────

/** What `api.develop.passes.atrousCascade` builds a pass from. */
export interface AtrousCascadeOptions {
  /** The blur's standard deviation as a fraction of the frame's long edge: a
   *  number, or a GLSL float expression over the pass's uniforms and helpers,
   *  such as `"size * 0.0005"`. */
  sigma: number | string;
  /** GLSL body of `vec3 slAtrousLight(vec3 p)`: what the first draw takes
   *  from each pixel `p` it reads, such as the light above a threshold. By
   *  default the pixel as it is. */
  light?: string;
  /** Your own GLSL functions, which `sigma` and `light` may call. */
  helpers?: string;
  /** The draws: each is a 5×5 B3-spline at twice the last one's spacing. Give
   *  the count `atrousDrawCount` works out for your largest sigma. */
  iterations: number | PassDrawCount;
  /** The pass's own uniforms, as a StagePass declares them. */
  uniforms?: UniformDeclaration[];
  /** Keeps the state after the pass, as a StagePass's `keep` does. */
  keep?: boolean;
}

// radeonsi runs mediump as fp16: exp2(2.0 * float(uPassCount)) from the
// mediump int alone overflows at 8 draws, so the exponents go through highp
// float locals.
const ATROUS_GLSL = `
{
  float slAtrousEdge = max(1.0 / uTexel.x, 1.0 / uTexel.y);
  float slAtrousSpread = slAtrousSigma() * slAtrousEdge;
  float slAtrousCount = float(uPassCount);
  float slAtrousIndex = float(uPassIndex);
  float slAtrousStep = slAtrousSpread * inversesqrt((exp2(2.0 * slAtrousCount) - 1.0) / 3.0) * exp2(slAtrousIndex);
  vec3 slAtrousSum = vec3(0.0);
  for (int dy = -2; dy <= 2; dy++) {
    for (int dx = -2; dx <= 2; dx++) {
      slAtrousSum += slAtrousB3(dx) * slAtrousB3(dy) * slAtrousLevel(vUv + vec2(float(dx), float(dy)) * slAtrousStep * uTexel);
    }
  }
  c = slAtrousSum;
}
`;

/** A blur to a Gaussian of `sigma`, as a cascade of draws: each a 5×5
 *  B3-spline read at twice the last one's spacing, the spacings scaled so the
 *  draws' variances sum to sigma², whatever the draw count. Needs Safelight
 *  3.2.9. */
export function atrousCascade(o: AtrousCascadeOptions): StagePass {
  const sigma = floatExpression("sigma", o.sigma);
  const light = o.light === undefined ? "return p;" : code("light", o.light);
  const helpers = `${o.helpers ?? ""}
float slAtrousB3(int d) { d = d < 0 ? -d : d; return d == 0 ? 0.375 : (d == 1 ? 0.25 : 0.0625); }
float slAtrousSigma() { return ${sigma}; }
vec3 slAtrousLight(vec3 p) {
${light}
}
vec3 slAtrousLevel(vec2 uv) { vec3 p = readPrev(uv); return uPassIndex == 0 ? slAtrousLight(p) : p; }
`;
  return passOf(ATROUS_GLSL, helpers, o);
}

/** The long edge, in pixels, the draw count keeps the finest step at or
 *  under a texel at: the largest render Develop draws at. */
const ATROUS_EDGE = 8192;

/** The fewest draws of an à trous cascade of `sigma` (a fraction of the long
 *  edge) whose finest step is at most a texel at an 8192-pixel long edge, so
 *  the first draw skips no texel at any size up to it; at least 1, at most
 *  `max` (a whole number from 1 to 1024). Needs Safelight 3.2.9. */
export function atrousDrawCount(sigma: number, max: number): number {
  const s = finite("sigma", sigma) * ATROUS_EDGE;
  const most = finite("max", max);
  if (!Number.isInteger(most) || most < 1 || most > MAX_PASS_DRAWS) {
    throw new RangeError(`max must be a whole number from 1 to ${MAX_PASS_DRAWS}, not ${max}`);
  }
  if (s <= 0) return 1;
  const k = Math.ceil(Math.log(3 * s * s + 1) / Math.log(4));
  return Math.min(most, Math.max(1, k));
}

// ── Bilateral grid ──────────────────────────────────────────────────────────

/** What `api.develop.passes.bilateralGrid` builds a pass from. */
export interface BilateralGridOptions {
  /** GLSL body of `float slGridValue(ivec2 texel)`: the value at a texel of
   *  the stage's input that the grid sorts pixels by and smooths, on a scale
   *  of 0 to 100, such as L*. `fetchInput(texel)` reads the texel. */
  value: string;
  /** The spatial sigma in pixels of the decoded source, scaled to the pass's
   *  size and widened where the grid wouldn't fit the target: a number, or a
   *  GLSL float expression over the pass's uniforms. */
  sigmaSpatial: number | string;
  /** The range sigma in units of `value`, above 0: a number or a GLSL
   *  float expression. */
  sigmaRange: number | string;
  /** GLSL body of `vec4 slGridSlice(float d, float value, vec4 sigmas)`,
   *  the last draw's texel at each pixel. `d` is the slope of the blurred
   *  grid along the value axis at the pixel's place and `value`, trilinear;
   *  `sigmas.z * 0.04 * (100.0 / (sigmas.x * sigmas.x)) * d` is how far the
   *  edge-aware smoothed value lies from `value`. `sigmas` is the grid's
   *  (spatial sigma in pass pixels, its inverse, range sigma, its inverse),
   *  after rounding to whole cells. The target holds half floats:
   *  `slGridHalf(v)` and `slGridQuantize(v)` round as it does. */
  slice: string;
  /** Your own GLSL functions, which `value` and `slice` may call. They come
   *  after `slGridHalf` and `slGridQuantize`. */
  helpers?: string;
  /** The draws: give at least `bilateralGridDraws` for your sigmas. Extra
   *  draws run idle first. */
  iterations: number | PassDrawCount;
  /** The pass's own uniforms, as a StagePass declares them. */
  uniforms?: UniformDeclaration[];
  /** Keeps the state after the pass, as a StagePass's `keep` does. */
  keep?: boolean;
}

/** DT_COMMON_BILATERAL_MAX_RES_S / _R. */
const MAX_RES_S = 3000;
const MAX_RES_R = 50;
/** Input or x-splat texels a draw of a splat reads per pixel. */
const SPLAT_TAPS = 24;
/** The memory clamp's step and its most steps. */
const WIDEN = 1.25;
const MAX_WIDEN_STEPS = 16;
/** Texels at the start of the target that hold the grid's float32 constants. */
const CONSTANT_TEXELS = 4;
const STEP = { idle: 0, plan: 1, splatX: 2, splatY: 3, blurX: 4, blurY: 5, slice: 6, zero: 7 } as const;

/** slGridQuantize: the value with 11 significant bits, which a half float
 *  holds exactly; 0 below half's normal range. slGridHalf: the half float
 *  nearest the value, so the target stores what this code chose whatever
 *  rounding its own conversion uses. */
const QUANTIZE_GLSL = `
float slGridQuantize(float v) {
  if (abs(v) < ${glslFloat(2 ** -14)}) return 0.0;
  return uintBitsToFloat((floatBitsToUint(v) + 0x1000u) & 0xFFFFE000u);
}
float slGridHalf(float v) {
  if (abs(v) < ${glslFloat(2 ** -14)}) return floor(v * ${glslFloat(2 ** 24)} + 0.5) * ${glslFloat(2 ** -24)};
  return slGridQuantize(v);
}
vec4 slGridHalf4(vec4 v) { return vec4(slGridHalf(v.x), slGridHalf(v.y), slGridHalf(v.z), slGridHalf(v.w)); }
`;

// D3D11 (ANGLE) shapes this code: no arrays and no texture(), so no draw pays
// for every branch; components are picked with one-hot vectors.
const GRID_GLSL = `
// 2^e for a normal result; ldexp is GLSL ES 3.10.
float slGridPow2(int e) { return uintBitsToFloat(uint(e + 127) << 23); }
ivec2 slGridFrame() { return ivec2(floor(1.0 / uTexel + 0.5)); }
ivec2 slGridAt(highp int n, int width) {
  highp int row = n / width;
  return ivec2(n - row * width, row);
}
vec4 slGridFetch(highp int n, int width) { return fetchPrev4(slGridAt(n, width)); }
vec4 slGridOneHot(int i) { return vec4(equal(ivec4(i), ivec4(0, 1, 2, 3))); }
// The texels [from, to) as whole rows.
ivec4 slGridRows(int width, highp int from, highp int to) {
  if (to <= from) return ivec4(0);
  return ivec4(0, from / width, width, (to - 1) / width + 1);
}
// a / b correctly rounded, for positive normal floats: a GPU's division
// needn't be, and the grid's sizes come out of these at whole numbers.
float slGridDiv(float a, float b) {
  uint ua = floatBitsToUint(a);
  uint ub = floatBitsToUint(b);
  int e = int(ua >> 23) - int(ub >> 23);
  uint ma = (ua & 0x7FFFFFu) | 0x800000u;
  uint mb = (ub & 0x7FFFFFu) | 0x800000u;
  if (ma < mb) {
    ma <<= 1;
    e -= 1;
  }
  uint quotient = 0u;
  for (int i = 0; i < 25; i++) {
    quotient <<= 1;
    if (ma >= mb) {
      ma -= mb;
      quotient |= 1u;
    }
    ma <<= 1;
  }
  uint guard = quotient & 1u;
  quotient >>= 1;
  if (guard == 1u && (ma != 0u || (quotient & 1u) == 1u)) quotient += 1u;
  if (quotient == 0x1000000u) {
    quotient >>= 1;
    e += 1;
  }
  return float(quotient) * slGridPow2(e - 23);
}
// roundf() of a non-negative value.
int slGridRound(float v) {
  float whole = floor(v);
  return int(whole) + (v - whole >= 0.5 ? 1 : 0);
}
// A float32 as three 11-bit pieces of its mantissa and its exponent, all of
// which a half float holds exactly, and back.
vec4 slGridPack(float v) {
  if (v == 0.0) return vec4(0.0);
  uint bits = floatBitsToUint(v);
  uint m = (bits & 0x7FFFFFu) | 0x800000u;
  return vec4(float(m >> 13), float((m >> 2) & 0x7FFu), float(m & 3u), float(int(bits >> 23) - 150));
}
float slGridUnpack(vec4 s) {
  return float(uint(s.x) * 8192u + uint(s.y) * 4u + uint(s.z)) * slGridPow2(int(s.w));
}
// dt_bilateral_grid_size(): sigma_s, sigma_r and their inverses.
vec4 slGridSigmas(ivec2 frame, float sigmaS, float sigmaR) {
  float s = sigmaS < 0.5 ? 0.5 : sigmaS;
  int gx = clamp(slGridRound(slGridDiv(float(frame.x), s)), 4, ${MAX_RES_S});
  int gy = clamp(slGridRound(slGridDiv(float(frame.y), s)), 4, ${MAX_RES_S});
  int gz = clamp(slGridRound(slGridDiv(100.0, sigmaR)), 4, ${MAX_RES_R});
  float grid = max(slGridDiv(float(frame.y), float(gy)), slGridDiv(float(frame.x), float(gx)));
  float range = slGridDiv(100.0, float(gz));
  return vec4(grid, slGridDiv(1.0, grid), range, slGridDiv(1.0, range));
}
ivec3 slGridSize(ivec2 frame, vec4 sigmas) {
  return ivec3(int(ceil(float(frame.x) * sigmas.y)) + 1, int(ceil(float(frame.y) * sigmas.y)) + 1, int(ceil(100.0 * sigmas.w)) + 1);
}
highp int slGridTexels(ivec2 frame, ivec3 size) {
  int quads = (size.z + 3) / 4;
  return ${CONSTANT_TEXELS} + size.x * frame.y + size.x * size.y * quads;
}
// The pass's sigmas, the spatial one scaled from the source to the pass and
// widened while the grid wouldn't fit the target (x of the result 0 when
// nothing fits).
vec4 slGridPlan(ivec2 frame) {
  float longest = float(max(frame.x, frame.y));
  float source = max(uSourceSize.x, uSourceSize.y);
  float s = max(source <= longest ? slGridSigmaSpatial() : slGridDiv(slGridSigmaSpatial(), slGridDiv(source, longest)), 0.5);
  for (int k = 0; k < ${MAX_WIDEN_STEPS}; k++) {
    vec4 sigmas = slGridSigmas(frame, s, slGridSigmaRange());
    if (slGridTexels(frame, slGridSize(frame, sigmas)) <= frame.x * frame.y) return sigmas;
    s *= ${glslFloat(WIDEN)};
  }
  return vec4(0.0);
}
vec4 slGridConstants() {
  return vec4(slGridUnpack(fetchPrev4(ivec2(0, 0))), slGridUnpack(fetchPrev4(ivec2(1, 0))), slGridUnpack(fetchPrev4(ivec2(2, 0))), slGridUnpack(fetchPrev4(ivec2(3, 0))));
}
int slGridSpan(float sigmaS) { return int(floor(2.0 * sigmaS)) + 4; }
int slGridChunks(float sigmaS) { return (slGridSpan(sigmaS) + ${SPLAT_TAPS - 1}) / ${SPLAT_TAPS}; }
int slGridSteps(ivec3 size, float sigmaS) { return ((size.z + 3) / 4) * (2 * slGridChunks(sigmaS) + 1) + 2; }
// The step draw k runs. Draw 0 plans the grid into the constant texels; the
// schedule ends at the last draw: for each quad of bins its x-splat, blurred
// along x in place, then its y-splat; the grid's blur along y, in place; the
// slice. Blurring the whole splat along x, then y, gives the same sums, as
// both are linear and act on one axis each.
void slGridStep(int k, ivec2 frame, vec4 sigmas, out int kind, out int quad, out int chunk) {
  kind = ${STEP.idle};
  quad = 0;
  chunk = 0;
  if (k == 0) {
    kind = ${STEP.plan};
    return;
  }
  ivec3 size = slGridSize(frame, sigmas);
  int steps = slGridSteps(size, sigmas.x);
  if (sigmas.x == 0.0 || uPassCount < steps + 1) {
    if (k == uPassCount - 1) kind = ${STEP.zero};
    return;
  }
  int s = k - (uPassCount - steps);
  if (s < 0) return;
  int chunks = slGridChunks(sigmas.x);
  int perQuad = 2 * chunks + 1;
  int splats = steps - 2;
  if (s < splats) {
    quad = s / perQuad;
    int j = s - quad * perQuad;
    kind = j < chunks ? ${STEP.splatX} : (j == chunks ? ${STEP.blurX} : ${STEP.splatY});
    chunk = j < chunks ? j : j - chunks - 1;
  } else {
    kind = s == splats ? ${STEP.blurY} : ${STEP.slice};
  }
}
// The texels [from, to) a step writes.
void slGridStepRange(int kind, int quad, ivec2 frame, ivec3 size, out highp int from, out highp int to) {
  highp int sx = ${CONSTANT_TEXELS};
  highp int nodes = size.x * size.y;
  highp int grid = sx + size.x * frame.y;
  from = 0;
  to = 0;
  if (kind == ${STEP.plan}) to = ${CONSTANT_TEXELS};
  if (kind == ${STEP.splatX} || kind == ${STEP.blurX}) {
    from = sx;
    to = grid;
  }
  if (kind == ${STEP.splatY}) {
    from = grid + quad * nodes;
    to = from + nodes;
  }
  if (kind == ${STEP.blurY}) {
    from = grid;
    to = grid + nodes * ((size.z + 3) / 4);
  }
}
ivec4 slGridRegion() {
  ivec2 frame = slGridFrame();
  if (uPassIndex == 0) return ivec4(0, 0, frame);
  vec4 sigmas = slGridConstants();
  int kind, quad, chunk;
  slGridStep(uPassIndex, frame, sigmas, kind, quad, chunk);
  if (kind == ${STEP.idle}) return ivec4(0);
  if (kind == ${STEP.slice} || kind == ${STEP.zero}) return ivec4(0, 0, frame);
  ivec3 size = slGridSize(frame, sigmas);
  highp int from, to, before, after;
  slGridStepRange(kind, quad, frame, size, from, to);
  int prevKind, prevQuad, prevChunk;
  slGridStep(uPassIndex - 1, frame, sigmas, prevKind, prevQuad, prevChunk);
  slGridStepRange(prevKind, prevQuad, frame, size, before, after);
  if (after > before) {
    from = min(from, before);
    to = max(to, after);
  }
  return slGridRows(frame.x, from, to);
}
// A coordinate's tent weight to a node, the coordinate clamped to the grid
// and its whole part to size - 2 (image_to_grid()).
float slGridTent(float coord, float inv, int size, int node) {
  float x = clamp(coord * inv, 0.0, float(size - 1));
  int xi = min(int(x), size - 2);
  float xf = x - float(xi);
  return xi == node ? 1.0 - xf : (xi + 1 == node ? xf : 0.0);
}
int slGridFirst(int node, float sigmaS) { return max(int(floor(float(node - 1) * sigmaS)) - 1, 0); }
// One chunk of a node's x-splat in one row: four z bins.
vec4 slGridSplatX(ivec2 frame, vec4 sigmas, ivec3 size, highp int rel, int quad, int chunk) {
  int gx = int(rel - (rel / size.x) * size.x);
  int y = int(rel / size.x);
  int first = slGridFirst(gx, sigmas.x) + chunk * ${SPLAT_TAPS};
  int span = slGridSpan(sigmas.x) - chunk * ${SPLAT_TAPS};
  vec4 sum = vec4(0.0);
  for (int t = 0; t < ${SPLAT_TAPS}; t++) {
    int x = first + t;
    if (t < span && x < frame.x) {
      float w = slGridTent(float(x), sigmas.y, size.x, gx);
      float z = clamp(slGridValue(ivec2(x, y)) * sigmas.w, 0.0, float(size.z - 1));
      int zi = min(int(z), size.z - 2);
      float zf = z - float(zi);
      sum += w * ((1.0 - zf) * slGridOneHot(zi - 4 * quad) + zf * slGridOneHot(zi + 1 - 4 * quad));
    }
  }
  return sum;
}
// One chunk of a node's y-splat of the x-splats.
vec4 slGridSplatY(ivec2 frame, vec4 sigmas, ivec3 size, highp int rel, int chunk) {
  int gx = int(rel - (rel / size.x) * size.x);
  int gy = int(rel / size.x);
  int first = slGridFirst(gy, sigmas.x) + chunk * ${SPLAT_TAPS};
  int span = slGridSpan(sigmas.x) - chunk * ${SPLAT_TAPS};
  vec4 sum = vec4(0.0);
  for (int t = 0; t < ${SPLAT_TAPS}; t++) {
    int y = first + t;
    if (t < span && y < frame.y) {
      sum += slGridTent(float(y), sigmas.y, size.y, gy) * slGridFetch(${CONSTANT_TEXELS} + y * size.x + gx, frame.x);
    }
  }
  return sum;
}
float slGridBlurWeight(int d) { return d == 0 ? 0.375 : (d == 1 || d == -1 ? 0.25 : 0.0625); }
// blur_line(): (1 4 6 4 1) / 16 along x (axis 0: a row of the x-splat) or y
// (a column of a quad of the grid), zero beyond the grid, read from the draw
// before and written in place.
vec4 slGridBlur(ivec2 frame, ivec3 size, highp int from, highp int rel, int axis) {
  highp int nodes = size.x * size.y;
  highp int inQuad = rel - (rel / nodes) * nodes;
  int along = axis == 0 ? int(rel - (rel / size.x) * size.x) : int(inQuad / size.x);
  int count = axis == 0 ? size.x : size.y;
  highp int stride = axis == 0 ? 1 : size.x;
  vec4 sum = vec4(0.0);
  for (int d = -2; d <= 2; d++) {
    if (along + d >= 0 && along + d < count) sum += slGridBlurWeight(d) * slGridFetch(from + rel + d * stride, frame.x);
  }
  return sum;
}
// A grid node's six bins from zi - 2 on, as two vectors (x, y, z of the
// second unused past bin zi + 3), zero outside the grid.
void slGridBins6(ivec2 frame, highp int grid, ivec3 size, int gx, int gy, int zi, out vec4 low, out vec2 high) {
  int quads = (size.z + 3) / 4;
  int q0 = (zi + 2) / 4 - 1;
  int o = zi - 2 - 4 * q0;
  highp int node = gy * size.x + gx;
  highp int nodes = size.x * size.y;
  vec4 v0 = q0 >= 0 ? slGridFetch(grid + q0 * nodes + node, frame.x) : vec4(0.0);
  vec4 v1 = q0 + 1 < quads ? slGridFetch(grid + (q0 + 1) * nodes + node, frame.x) : vec4(0.0);
  vec4 v2 = q0 + 2 < quads ? slGridFetch(grid + (q0 + 2) * nodes + node, frame.x) : vec4(0.0);
  vec4 b = vec4(0.0);
  vec2 c2 = vec2(0.0);
  for (int d = 0; d < 6; d++) {
    int i = o + d;
    float v = dot(v0, slGridOneHot(i)) + dot(v1, slGridOneHot(i - 4)) + dot(v2, slGridOneHot(i - 8));
    if (d < 4) b += v * slGridOneHot(d);
    else c2 += v * slGridOneHot(d - 4).xy;
  }
  low = b;
  high = c2;
}
// dt_bilateral_slice(): the z derivative of the blurred grid, trilinear.
vec4 slGridSliceAt(ivec2 frame, vec4 sigmas, ivec3 size, ivec2 q) {
  highp int grid = ${CONSTANT_TEXELS} + size.x * frame.y;
  float L = slGridValue(q);
  float xs = clamp(float(q.x) * sigmas.y, 0.0, float(size.x - 1));
  float ys = clamp(float(q.y) * sigmas.y, 0.0, float(size.y - 1));
  float zs = clamp(L * sigmas.w, 0.0, float(size.z - 1));
  int xi = min(int(xs), size.x - 2);
  int yi = min(int(ys), size.y - 2);
  int zi = min(int(zs), size.z - 2);
  float xf = xs - float(xi);
  float yf = ys - float(yi);
  float zf = zs - float(zi);
  float sum = 0.0;
  for (int j = 0; j < 2; j++) {
    for (int i = 0; i < 2; i++) {
      vec4 low;
      vec2 high;
      slGridBins6(frame, grid, size, xi + i, yi + j, zi, low, high);
      float d0 = 0.25 * (low.w - low.y) + 0.125 * (high.x - low.x);
      float d1 = 0.25 * (high.x - low.z) + 0.125 * (high.y - low.y);
      float w = (i == 1 ? xf : 1.0 - xf) * (j == 1 ? yf : 1.0 - yf);
      sum += w * ((1.0 - zf) * d0 + zf * d1);
    }
  }
  return slGridSlice(sum, L, sigmas);
}
`;

const GRID_PASS_GLSL = `
ivec2 slFrame = slGridFrame();
ivec2 slTexel = ivec2(gl_FragCoord.xy);
if (uPassIndex == 0) {
  if (slTexel.y == 0 && slTexel.x < ${CONSTANT_TEXELS}) c = slGridPack(dot(slGridPlan(slFrame), slGridOneHot(slTexel.x)));
} else {
  vec4 slSigmas = slGridConstants();
  int slKind, slQuad, slChunk;
  slGridStep(uPassIndex, slFrame, slSigmas, slKind, slQuad, slChunk);
  ivec3 slSize = slGridSize(slFrame, slSigmas);
  if (slKind == ${STEP.zero}) {
    c = vec4(0.0, 0.0, 0.0, 1.0);
  } else if (slKind == ${STEP.slice}) {
    c = slGridSliceAt(slFrame, slSigmas, slSize, slTexel);
  } else if (slKind != ${STEP.idle}) {
    highp int slFrom, slTo;
    slGridStepRange(slKind, slQuad, slFrame, slSize, slFrom, slTo);
    highp int slN = slTexel.y * slFrame.x + slTexel.x;
    if (slN >= slFrom && slN < slTo) {
      highp int slRel = slN - slFrom;
      if (slKind == ${STEP.splatX}) {
        c = slGridHalf4((slChunk == 0 ? vec4(0.0) : c) + slGridSplatX(slFrame, slSigmas, slSize, slRel, slQuad, slChunk));
      } else if (slKind == ${STEP.splatY}) {
        c = slGridHalf4((slChunk == 0 ? vec4(0.0) : c) + slGridSplatY(slFrame, slSigmas, slSize, slRel, slChunk));
      } else if (slKind == ${STEP.blurX}) {
        c = slGridHalf4(slGridBlur(slFrame, slSize, slFrom, slRel, 0));
      } else {
        c = slGridHalf4(slGridBlur(slFrame, slSize, slFrom, slRel, 1));
      }
    }
  }
}
`;

/** An edge-aware smoothing of `value` through a bilateral grid, in one
 *  four-channel pass: the first draw plans the grid, the draws after it
 *  splat and blur it in the target, and the last slices it at each pixel.
 *  Needs Safelight 3.2.9. */
export function bilateralGrid(o: BilateralGridOptions): StagePass {
  const sigmaSpatial = floatExpression("sigmaSpatial", o.sigmaSpatial);
  const sigmaRange = floatExpression("sigmaRange", typeof o.sigmaRange === "number" ? positive("sigmaRange", o.sigmaRange) : o.sigmaRange);
  const value = code("value", o.value);
  const slice = code("slice", o.slice);
  // The host's programs leave ints mediump, 16 bits on some GPUs, and the
  // pass's indices and float bit casts need 32. The host's uniforms come
  // first, so they keep the precision the pass's two programs agree on.
  const helpers = `
precision highp int;
${QUANTIZE_GLSL}${o.helpers ?? ""}
float slGridSigmaSpatial() { return ${sigmaSpatial}; }
float slGridSigmaRange() { return ${sigmaRange}; }
float slGridValue(ivec2 texel) {
${value}
}
vec4 slGridSlice(float d, float value, vec4 sigmas) {
${slice}
}
${GRID_GLSL}`;
  return passOf(GRID_PASS_GLSL, helpers, o, { region: "return slGridRegion();" });
}

const f32 = Math.fround;

/** The z bins' quads, which depend only on the range sigma
 *  (dt_bilateral_grid_size() in float32, L_range 100). */
function gridQuads(sigmaRange: number): number {
  const gz = Math.min(Math.max(Math.floor(f32(100 / f32(sigmaRange)) + 0.5), 4), MAX_RES_R);
  const invR = f32(1 / f32(100 / gz));
  return Math.ceil((Math.ceil(f32(100 * invR)) + 1) / 4);
}

/** The draws a `bilateralGrid` pass needs at these sigmas for any frame of
 *  64 px and up, at most 1024. Needs Safelight 3.2.9. */
export function bilateralGridDraws(sigmaSpatial: number, sigmaRange: number): number {
  const bound = Math.max(1.25 * finite("sigmaSpatial", sigmaSpatial), 24);
  const quads = gridQuads(positive("sigmaRange", sigmaRange));
  const chunks = Math.ceil((Math.floor(2 * bound) + 4) / SPLAT_TAPS);
  return Math.min(1 + quads * (2 * chunks + 1) + 2, MAX_PASS_DRAWS);
}
