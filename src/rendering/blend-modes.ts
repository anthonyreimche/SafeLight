// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The sixteen blend modes of W3C Compositing and Blending Level 1, for
// extensions that lay one colour over another (a paint layer, another photo):
// the list a panel offers (api.develop.blendModes), the CPU reference, and its
// GLSL twin slBlend, which core declares for a stage that names it
// (stage-injection.ts). A mode's number is its place in BLEND_MODES, and
// stored edits hold that number, so the order never changes.

export type Rgb = readonly [number, number, number];

export type BlendModeId =
  | "normal"
  | "multiply"
  | "screen"
  | "overlay"
  | "darken"
  | "lighten"
  | "colorDodge"
  | "colorBurn"
  | "hardLight"
  | "softLight"
  | "difference"
  | "exclusion"
  | "hue"
  | "saturation"
  | "color"
  | "luminosity";

/** A blend mode as a panel lists it. Its number is its index in
 *  api.develop.blendModes (BLEND_MODES). */
export interface BlendModeInfo {
  readonly id: BlendModeId;
  /** Its name in the interface, such as "Colour Dodge". */
  readonly label: string;
}

const info = (id: BlendModeId, label: string): BlendModeInfo => Object.freeze({ id, label });

/** Every blend mode, in the order of their numbers: Normal is 0. */
export const BLEND_MODES: readonly BlendModeInfo[] = Object.freeze([
  info("normal", "Normal"),
  info("multiply", "Multiply"),
  info("screen", "Screen"),
  info("overlay", "Overlay"),
  info("darken", "Darken"),
  info("lighten", "Lighten"),
  info("colorDodge", "Colour Dodge"),
  info("colorBurn", "Colour Burn"),
  info("hardLight", "Hard Light"),
  info("softLight", "Soft Light"),
  info("difference", "Difference"),
  info("exclusion", "Exclusion"),
  info("hue", "Hue"),
  info("saturation", "Saturation"),
  info("color", "Colour"),
  info("luminosity", "Luminosity"),
]);

/** Each mode's number, by id. */
export const MODE = Object.freeze(Object.fromEntries(BLEND_MODES.map((m, i) => [m.id, i]))) as Readonly<Record<BlendModeId, number>>;

const map3 = (a: Rgb, b: Rgb, f: (cb: number, cs: number) => number): Rgb => [
  f(a[0], b[0]),
  f(a[1], b[1]),
  f(a[2], b[2]),
];

const multiply = (cb: number, cs: number): number => cb * cs;
const screen = (cb: number, cs: number): number => cb + cs - cb * cs;
const hardLight = (cb: number, cs: number): number =>
  cs <= 0.5 ? multiply(cb, 2 * cs) : screen(cb, 2 * cs - 1);

function colorDodge(cb: number, cs: number): number {
  if (cb <= 0) return 0;
  if (cs >= 1) return 1;
  return Math.min(1, cb / (1 - cs));
}

function colorBurn(cb: number, cs: number): number {
  if (cb >= 1) return 1;
  if (cs <= 0) return 0;
  return 1 - Math.min(1, (1 - cb) / cs);
}

function softLight(cb: number, cs: number): number {
  if (cs <= 0.5) return cb - (1 - 2 * cs) * cb * (1 - cb);
  const d = cb <= 0.25 ? ((16 * cb - 12) * cb + 4) * cb : Math.sqrt(cb);
  return cb + (2 * cs - 1) * (d - cb);
}

export const blendLum = (c: Rgb): number => 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2];

export const blendSat = (c: Rgb): number => Math.max(c[0], c[1], c[2]) - Math.min(c[0], c[1], c[2]);

function clipColor(c: Rgb): Rgb {
  const l = blendLum(c);
  const n = Math.min(c[0], c[1], c[2]);
  const x = Math.max(c[0], c[1], c[2]);
  const toward = (v: Rgb, k: number): Rgb => [l + (v[0] - l) * k, l + (v[1] - l) * k, l + (v[2] - l) * k];
  let out = c;
  if (n < 0) out = toward(out, l / (l - n));
  if (x > 1) out = toward(out, (1 - l) / (x - l));
  return out;
}

function setLum(c: Rgb, l: number): Rgb {
  const d = l - blendLum(c);
  return clipColor([c[0] + d, c[1] + d, c[2] + d]);
}

/** W3C SetSat: the max channel becomes `s`, the min 0, the mid in proportion. */
function setSat(c: Rgb, s: number): Rgb {
  const mx = Math.max(c[0], c[1], c[2]);
  const mn = Math.min(c[0], c[1], c[2]);
  if (mx <= mn) return [0, 0, 0];
  const k = s / (mx - mn);
  return [(c[0] - mn) * k, (c[1] - mn) * k, (c[2] - mn) * k];
}

/** B(Cb, Cs) for `mode`, its number in BLEND_MODES; an unknown mode is
 *  Normal. Both colours are display-encoded, in [0, 1]. */
export function blend(mode: number, cb: Rgb, cs: Rgb): Rgb {
  switch (mode) {
    case MODE.multiply:
      return map3(cb, cs, multiply);
    case MODE.screen:
      return map3(cb, cs, screen);
    case MODE.overlay:
      return map3(cb, cs, (b, s) => hardLight(s, b));
    case MODE.darken:
      return map3(cb, cs, Math.min);
    case MODE.lighten:
      return map3(cb, cs, Math.max);
    case MODE.colorDodge:
      return map3(cb, cs, colorDodge);
    case MODE.colorBurn:
      return map3(cb, cs, colorBurn);
    case MODE.hardLight:
      return map3(cb, cs, hardLight);
    case MODE.softLight:
      return map3(cb, cs, softLight);
    case MODE.difference:
      return map3(cb, cs, (b, s) => Math.abs(b - s));
    case MODE.exclusion:
      return map3(cb, cs, (b, s) => b + s - 2 * b * s);
    case MODE.hue:
      return setLum(setSat(cs, blendSat(cb)), blendLum(cb));
    case MODE.saturation:
      return setLum(setSat(cb, blendSat(cs)), blendLum(cb));
    case MODE.color:
      return setLum(cs, blendLum(cb));
    case MODE.luminosity:
      return setLum(cb, blendLum(cs));
    default:
      return cs;
  }
}

/** The GLSL twin of blend, as `vec3 slBlend(int mode, vec3 cb, vec3 cs)`. */
export const SL_BLEND_GLSL = `
float slBlendLum(vec3 c) { return dot(c, vec3(0.3, 0.59, 0.11)); }
float slBlendSat(vec3 c) { return max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b)); }
vec3 slBlendClipColor(vec3 c) {
  float l = slBlendLum(c);
  float n = min(c.r, min(c.g, c.b));
  float x = max(c.r, max(c.g, c.b));
  vec3 o = c;
  if (n < 0.0) o = l + (o - l) * (l / (l - n));
  if (x > 1.0) o = l + (o - l) * ((1.0 - l) / (x - l));
  return o;
}
vec3 slBlendSetLum(vec3 c, float l) { return slBlendClipColor(c + (l - slBlendLum(c))); }
vec3 slBlendSetSat(vec3 c, float s) {
  float mx = max(c.r, max(c.g, c.b));
  float mn = min(c.r, min(c.g, c.b));
  return mx > mn ? (c - mn) * (s / (mx - mn)) : vec3(0.0);
}
float slBlendDodge(float cb, float cs) { return cb <= 0.0 ? 0.0 : (cs >= 1.0 ? 1.0 : min(1.0, cb / (1.0 - cs))); }
float slBlendBurn(float cb, float cs) { return cb >= 1.0 ? 1.0 : (cs <= 0.0 ? 0.0 : 1.0 - min(1.0, (1.0 - cb) / cs)); }
vec3 slBlendHardLight(vec3 cb, vec3 cs) {
  vec3 s2 = 2.0 * cs - 1.0;
  return mix(cb + s2 - cb * s2, cb * (2.0 * cs), vec3(lessThanEqual(cs, vec3(0.5))));
}
float slBlendSoftLight(float cb, float cs) {
  if (cs <= 0.5) return cb - (1.0 - 2.0 * cs) * cb * (1.0 - cb);
  float d = cb <= 0.25 ? ((16.0 * cb - 12.0) * cb + 4.0) * cb : sqrt(cb);
  return cb + (2.0 * cs - 1.0) * (d - cb);
}
vec3 slBlend(int mode, vec3 cb, vec3 cs) {
  if (mode == 1) return cb * cs;
  if (mode == 2) return cb + cs - cb * cs;
  if (mode == 3) return slBlendHardLight(cs, cb);
  if (mode == 4) return min(cb, cs);
  if (mode == 5) return max(cb, cs);
  if (mode == 6) return vec3(slBlendDodge(cb.r, cs.r), slBlendDodge(cb.g, cs.g), slBlendDodge(cb.b, cs.b));
  if (mode == 7) return vec3(slBlendBurn(cb.r, cs.r), slBlendBurn(cb.g, cs.g), slBlendBurn(cb.b, cs.b));
  if (mode == 8) return slBlendHardLight(cb, cs);
  if (mode == 9) return vec3(slBlendSoftLight(cb.r, cs.r), slBlendSoftLight(cb.g, cs.g), slBlendSoftLight(cb.b, cs.b));
  if (mode == 10) return abs(cb - cs);
  if (mode == 11) return cb + cs - 2.0 * cb * cs;
  if (mode == 12) return slBlendSetLum(slBlendSetSat(cs, slBlendSat(cb)), slBlendLum(cb));
  if (mode == 13) return slBlendSetLum(slBlendSetSat(cb, slBlendSat(cs)), slBlendLum(cb));
  if (mode == 14) return slBlendSetLum(cs, slBlendLum(cb));
  if (mode == 15) return slBlendSetLum(cb, slBlendLum(cs));
  return cs;
}
`;
