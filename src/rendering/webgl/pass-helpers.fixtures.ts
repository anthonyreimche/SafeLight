// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The pass GLSL two official extensions shipped before pass-helpers.ts, as
// their builds formatted it (Glow 1.x src/glsl.ts; Local Contrast's
// src/glsl.ts, from darktable's bilateral.c, GPL-3.0-or-later). The helpers
// must draw exactly what these draw, or edits made with those releases shift
// when the extensions move onto them. Frozen: never edit to make a test pass.

/** Glow's cascade pass: uniforms size and threshold. */
export const GLOW_HELPERS = `
float glowB3(int d) { d = d < 0 ? -d : d; return d == 0 ? 0.3750000000 : (d == 1 ? 0.2500000000 : 0.06250000000); }
float glowLinear(float v) { return v <= 0.04045 ? v / 12.92 : pow((v + 0.055) / 1.055, 2.4); }
vec3 glowLight(vec3 p) {
  float Y = luma(p);
  float T = glowLinear(threshold * 0.01);
  return p * (max(Y - T, 0.0) / max(Y, 0.00001525878906));
}
vec3 glowLevel(vec2 uv) { vec3 p = readPrev(uv); return uPassIndex == 0 ? glowLight(p) : p; }
`;

export const GLOW_PASS = `
{
  float longEdge = max(1.0 / uTexel.x, 1.0 / uTexel.y);
  float sigma = size * 0.0005000000000 * longEdge;
  float passCount = float(uPassCount);
  float passIndex = float(uPassIndex);
  float s = sigma * inversesqrt((exp2(2.0 * passCount) - 1.0) / 3.0) * exp2(passIndex);
  vec3 sum = vec3(0.0);
  for (int dy = -2; dy <= 2; dy++) {
    for (int dx = -2; dx <= 2; dx++) {
      sum += glowB3(dx) * glowB3(dy) * glowLevel(vUv + vec2(float(dx), float(dy)) * s * uTexel);
    }
  }
  c = sum;
}
`;

/** Local Contrast's bilateral pass: uniforms detail, coarseness and contrast. */
export const LOCAL_CONTRAST_GRID_HELPERS = `
precision highp int;

float lcQuantize(float v) {
  if (abs(v) < 0.00006103515625) return 0.0;
  return uintBitsToFloat((floatBitsToUint(v) + 0x1000u) & 0xFFFFE000u);
}
float lcHalf(float v) {
  if (abs(v) < 0.00006103515625) return floor(v * 16777216.0 + 0.5) * 5.960464478e-8;
  return lcQuantize(v);
}
vec4 lcHalf4(vec4 v) { return vec4(lcHalf(v.x), lcHalf(v.y), lcHalf(v.z), lcHalf(v.w)); }

float lcCbrt(float v) {
  float r = exp2(log2(v) / 3.0);
  return r - (r * r * r - v) / (3.0 * r * r);
}
float lcLabF(float t) {
  return t > 0.008856451679 ? lcCbrt(t) : (903.2962963 * t + 16.0) / 116.0;
}
float lcLightness(vec3 rgb) {
  return 116.0 * lcLabF(dot(vec3(0.2225045, 0.7168786, 0.0606169), rgb)) - 16.0;
}

// 2^e for a normal result; ldexp is GLSL ES 3.10.
float lcPow2(int e) { return uintBitsToFloat(uint(e + 127) << 23); }
ivec2 lcFrame() { return ivec2(floor(1.0 / uTexel + 0.5)); }
ivec2 lcAt(highp int n, int width) {
  highp int row = n / width;
  return ivec2(n - row * width, row);
}
vec4 lcFetch(highp int n, int width) { return fetchPrev4(lcAt(n, width)); }
vec4 lcOneHot(int i) { return vec4(equal(ivec4(i), ivec4(0, 1, 2, 3))); }
// The texels [from, to) as whole rows.
ivec4 lcRows(int width, highp int from, highp int to) {
  if (to <= from) return ivec4(0);
  return ivec4(0, from / width, width, (to - 1) / width + 1);
}
// The last draw hands the inline the line delta + slope (v' - v) in the
// pixel's L* / 100, v': its value at 0 as a half float in x and what that
// leaves in y, and the slope, a half float, in z. Quantizing both first makes
// the target keep them exactly.
vec4 lcResult(float delta, float slope, float v) {
  float z = lcHalf(slope);
  float at0 = delta - z * v;
  float hi = lcQuantize(at0);
  return vec4(hi, lcHalf(at0 - hi), z, 1.0);
}

// a / b correctly rounded, for positive normal floats: a GPU's division
// needn't be, and the grid's sizes come out of these at whole numbers.
float lcDiv(float a, float b) {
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
  return float(quotient) * lcPow2(e - 23);
}
// roundf() of a non-negative value.
int lcRound(float v) {
  float whole = floor(v);
  return int(whole) + (v - whole >= 0.5 ? 1 : 0);
}
// A float32 as three 11-bit pieces of its mantissa and its exponent, all of
// which a half float holds exactly, and back.
vec4 lcPack(float v) {
  if (v == 0.0) return vec4(0.0);
  uint bits = floatBitsToUint(v);
  uint m = (bits & 0x7FFFFFu) | 0x800000u;
  return vec4(float(m >> 13), float((m >> 2) & 0x7FFu), float(m & 3u), float(int(bits >> 23) - 150));
}
float lcUnpack(vec4 s) {
  return float(uint(s.x) * 8192u + uint(s.y) * 4u + uint(s.z)) * lcPow2(int(s.w));
}
// dt_bilateral_grid_size(): sigma_s, sigma_r and their inverses.
vec4 lcGridSigmas(ivec2 frame, float sigmaS, float sigmaR) {
  float s = sigmaS < 0.5 ? 0.5 : sigmaS;
  int gx = clamp(lcRound(lcDiv(float(frame.x), s)), 4, 3000);
  int gy = clamp(lcRound(lcDiv(float(frame.y), s)), 4, 3000);
  int gz = clamp(lcRound(lcDiv(100.0, sigmaR)), 4, 50);
  float grid = max(lcDiv(float(frame.y), float(gy)), lcDiv(float(frame.x), float(gx)));
  float range = lcDiv(100.0, float(gz));
  return vec4(grid, lcDiv(1.0, grid), range, lcDiv(1.0, range));
}
ivec3 lcGridSize(ivec2 frame, vec4 sigmas) {
  return ivec3(int(ceil(float(frame.x) * sigmas.y)) + 1, int(ceil(float(frame.y) * sigmas.y)) + 1, int(ceil(100.0 * sigmas.w)) + 1);
}
highp int lcGridTexels(ivec2 frame, ivec3 size) {
  int quads = (size.z + 3) / 4;
  return 4 + size.x * frame.y + size.x * size.y * quads;
}
// The pass's sigmas, widened while darktable's grid wouldn't fit the target
// (x of the result 0 when nothing fits).
vec4 lcPlan(ivec2 frame) {
  float longest = float(max(frame.x, frame.y));
  float source = max(uSourceSize.x, uSourceSize.y);
  float s = max(source <= longest ? coarseness : lcDiv(coarseness, lcDiv(source, longest)), 0.5);
  for (int k = 0; k < 16; k++) {
    vec4 sigmas = lcGridSigmas(frame, s, contrast);
    if (lcGridTexels(frame, lcGridSize(frame, sigmas)) <= frame.x * frame.y) return sigmas;
    s *= 1.25;
  }
  return vec4(0.0);
}
vec4 lcConstants() {
  return vec4(lcUnpack(fetchPrev4(ivec2(0, 0))), lcUnpack(fetchPrev4(ivec2(1, 0))), lcUnpack(fetchPrev4(ivec2(2, 0))), lcUnpack(fetchPrev4(ivec2(3, 0))));
}
int lcSpan(float sigmaS) { return int(floor(2.0 * sigmaS)) + 4; }
int lcChunks(float sigmaS) { return (lcSpan(sigmaS) + 23) / 24; }
int lcSteps(ivec3 size, float sigmaS) { return ((size.z + 3) / 4) * (2 * lcChunks(sigmaS) + 1) + 2; }
// The step draw k runs. Draw 0 plans the grid into the constant texels; the
// schedule ends at the last draw: for each quad of bins its x-splat, blurred
// along x in place, then its y-splat; the grid's blur along y, in place; the
// slice. darktable blurs the whole splat along x, then y: the same sums, as
// both are linear and act on one axis each.
void lcStep(int k, ivec2 frame, vec4 sigmas, out int kind, out int quad, out int chunk) {
  kind = 0;
  quad = 0;
  chunk = 0;
  if (k == 0) {
    kind = 1;
    return;
  }
  ivec3 size = lcGridSize(frame, sigmas);
  int steps = lcSteps(size, sigmas.x);
  if (sigmas.x == 0.0 || uPassCount < steps + 1) {
    if (k == uPassCount - 1) kind = 7;
    return;
  }
  int s = k - (uPassCount - steps);
  if (s < 0) return;
  int chunks = lcChunks(sigmas.x);
  int perQuad = 2 * chunks + 1;
  int splats = steps - 2;
  if (s < splats) {
    quad = s / perQuad;
    int j = s - quad * perQuad;
    kind = j < chunks ? 2 : (j == chunks ? 4 : 3);
    chunk = j < chunks ? j : j - chunks - 1;
  } else {
    kind = s == splats ? 5 : 6;
  }
}
// The texels [from, to) a step writes.
void lcStepRange(int kind, int quad, ivec2 frame, ivec3 size, out highp int from, out highp int to) {
  highp int sx = 4;
  highp int nodes = size.x * size.y;
  highp int grid = sx + size.x * frame.y;
  from = 0;
  to = 0;
  if (kind == 1) to = 4;
  if (kind == 2 || kind == 4) {
    from = sx;
    to = grid;
  }
  if (kind == 3) {
    from = grid + quad * nodes;
    to = from + nodes;
  }
  if (kind == 5) {
    from = grid;
    to = grid + nodes * ((size.z + 3) / 4);
  }
}
ivec4 lcRegion() {
  ivec2 frame = lcFrame();
  if (uPassIndex == 0) return ivec4(0, 0, frame);
  vec4 sigmas = lcConstants();
  int kind, quad, chunk;
  lcStep(uPassIndex, frame, sigmas, kind, quad, chunk);
  if (kind == 0) return ivec4(0);
  if (kind == 6 || kind == 7) return ivec4(0, 0, frame);
  ivec3 size = lcGridSize(frame, sigmas);
  highp int from, to, before, after;
  lcStepRange(kind, quad, frame, size, from, to);
  int prevKind, prevQuad, prevChunk;
  lcStep(uPassIndex - 1, frame, sigmas, prevKind, prevQuad, prevChunk);
  lcStepRange(prevKind, prevQuad, frame, size, before, after);
  if (after > before) {
    from = min(from, before);
    to = max(to, after);
  }
  return lcRows(frame.x, from, to);
}
// darktable's tent: a coordinate's weight to a node, the coordinate clamped
// to the grid and its whole part to size - 2 (image_to_grid()).
float lcTent(float coord, float inv, int size, int node) {
  float x = clamp(coord * inv, 0.0, float(size - 1));
  int xi = min(int(x), size - 2);
  float xf = x - float(xi);
  return xi == node ? 1.0 - xf : (xi + 1 == node ? xf : 0.0);
}
int lcFirst(int node, float sigmaS) { return max(int(floor(float(node - 1) * sigmaS)) - 1, 0); }
// One chunk of a node's x-splat in one row: four z bins.
vec4 lcSplatX(ivec2 frame, vec4 sigmas, ivec3 size, highp int rel, int quad, int chunk) {
  int gx = int(rel - (rel / size.x) * size.x);
  int y = int(rel / size.x);
  int first = lcFirst(gx, sigmas.x) + chunk * 24;
  int span = lcSpan(sigmas.x) - chunk * 24;
  vec4 sum = vec4(0.0);
  for (int t = 0; t < 24; t++) {
    int x = first + t;
    if (t < span && x < frame.x) {
      float w = lcTent(float(x), sigmas.y, size.x, gx);
      float z = clamp(lcLightness(fetchInput(ivec2(x, y))) * sigmas.w, 0.0, float(size.z - 1));
      int zi = min(int(z), size.z - 2);
      float zf = z - float(zi);
      sum += w * ((1.0 - zf) * lcOneHot(zi - 4 * quad) + zf * lcOneHot(zi + 1 - 4 * quad));
    }
  }
  return sum;
}
// One chunk of a node's y-splat of the x-splats.
vec4 lcSplatY(ivec2 frame, vec4 sigmas, ivec3 size, highp int rel, int chunk) {
  int gx = int(rel - (rel / size.x) * size.x);
  int gy = int(rel / size.x);
  int first = lcFirst(gy, sigmas.x) + chunk * 24;
  int span = lcSpan(sigmas.x) - chunk * 24;
  vec4 sum = vec4(0.0);
  for (int t = 0; t < 24; t++) {
    int y = first + t;
    if (t < span && y < frame.y) {
      sum += lcTent(float(y), sigmas.y, size.y, gy) * lcFetch(4 + y * size.x + gx, frame.x);
    }
  }
  return sum;
}
float lcBlurWeight(int d) { return d == 0 ? 0.375 : (d == 1 || d == -1 ? 0.25 : 0.0625); }
// blur_line(): (1 4 6 4 1) / 16 along x (axis 0: a row of the x-splat) or y
// (a column of a quad of the grid), zero beyond the grid, read from the draw
// before and written in place.
vec4 lcBlur(ivec2 frame, ivec3 size, highp int from, highp int rel, int axis) {
  highp int nodes = size.x * size.y;
  highp int inQuad = rel - (rel / nodes) * nodes;
  int along = axis == 0 ? int(rel - (rel / size.x) * size.x) : int(inQuad / size.x);
  int count = axis == 0 ? size.x : size.y;
  highp int stride = axis == 0 ? 1 : size.x;
  vec4 sum = vec4(0.0);
  for (int d = -2; d <= 2; d++) {
    if (along + d >= 0 && along + d < count) sum += lcBlurWeight(d) * lcFetch(from + rel + d * stride, frame.x);
  }
  return sum;
}
// A grid node's six bins from zi - 2 on, as two vectors (x, y, z of the
// second unused past bin zi + 3), zero outside the grid.
void lcBins6(ivec2 frame, highp int grid, ivec3 size, int gx, int gy, int zi, out vec4 low, out vec2 high) {
  int quads = (size.z + 3) / 4;
  int q0 = (zi + 2) / 4 - 1;
  int o = zi - 2 - 4 * q0;
  highp int node = gy * size.x + gx;
  highp int nodes = size.x * size.y;
  vec4 v0 = q0 >= 0 ? lcFetch(grid + q0 * nodes + node, frame.x) : vec4(0.0);
  vec4 v1 = q0 + 1 < quads ? lcFetch(grid + (q0 + 1) * nodes + node, frame.x) : vec4(0.0);
  vec4 v2 = q0 + 2 < quads ? lcFetch(grid + (q0 + 2) * nodes + node, frame.x) : vec4(0.0);
  vec4 b = vec4(0.0);
  vec2 c2 = vec2(0.0);
  for (int d = 0; d < 6; d++) {
    int i = o + d;
    float v = dot(v0, lcOneHot(i)) + dot(v1, lcOneHot(i - 4)) + dot(v2, lcOneHot(i - 8));
    if (d < 4) b += v * lcOneHot(d);
    else c2 += v * lcOneHot(d - 4).xy;
  }
  low = b;
  high = c2;
}
// dt_bilateral_slice(): the z derivative of the blurred grid, trilinear.
vec4 lcSlice(ivec2 frame, vec4 sigmas, ivec3 size, ivec2 q) {
  highp int grid = 4 + size.x * frame.y;
  float L = lcLightness(fetchInput(q));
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
      lcBins6(frame, grid, size, xi + i, yi + j, zi, low, high);
      float d0 = 0.25 * (low.w - low.y) + 0.125 * (high.x - low.x);
      float d1 = 0.25 * (high.x - low.z) + 0.125 * (high.y - low.y);
      float w = (i == 1 ? xf : 1.0 - xf) * (j == 1 ? yf : 1.0 - yf);
      sum += w * ((1.0 - zf) * d0 + zf * d1);
    }
  }
  float norm = -detail * sigmas.z * 0.04;
  return lcResult(norm * (100.0 / (sigmas.x * sigmas.x)) * sum * 0.01, 0.0, 0.0);
}
`;

export const LOCAL_CONTRAST_GRID_PASS = `
ivec2 frame = lcFrame();
ivec2 q = ivec2(gl_FragCoord.xy);
if (uPassIndex == 0) {
  if (q.y == 0 && q.x < 4) c = lcPack(dot(lcPlan(frame), lcOneHot(q.x)));
} else {
  vec4 sigmas = lcConstants();
  int kind, quad, chunk;
  lcStep(uPassIndex, frame, sigmas, kind, quad, chunk);
  ivec3 size = lcGridSize(frame, sigmas);
  if (kind == 7) {
    c = vec4(0.0, 0.0, 0.0, 1.0);
  } else if (kind == 6) {
    c = lcSlice(frame, sigmas, size, q);
  } else if (kind != 0) {
    highp int from, to;
    lcStepRange(kind, quad, frame, size, from, to);
    highp int n = q.y * frame.x + q.x;
    if (n >= from && n < to) {
      if (kind == 2) {
        c = lcHalf4((chunk == 0 ? vec4(0.0) : c) + lcSplatX(frame, sigmas, size, n - from, quad, chunk));
      } else if (kind == 3) {
        c = lcHalf4((chunk == 0 ? vec4(0.0) : c) + lcSplatY(frame, sigmas, size, n - from, chunk));
      } else if (kind == 4) {
        c = lcHalf4(lcBlur(frame, size, from, n - from, 0));
      } else {
        c = lcHalf4(lcBlur(frame, size, from, n - from, 1));
      }
    }
  }
}
`;

export const LOCAL_CONTRAST_GRID_REGION = `return lcRegion();`;
