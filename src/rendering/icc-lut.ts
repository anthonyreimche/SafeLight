// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The lookup tables of an ICC profile: how a scanner's RGB profile, which often
// carries no matrix, and every CMYK one say what their codes look like. Each
// channel goes through a curve, all of them through a grid of colours read
// tetrahedrally (four inks as two such readings), as colour management modules
// read one, and the result through curves (and, in a version 4
// profile, a matrix) into CIELAB or XYZ under D50. The three tag types that hold
// one are lut8Type and lut16Type (ICC.1:2022 10.10, 10.11) and lutAToBType (10.12).

import { readCurve, type Tag } from "./display-profile";

type Curve = (v: number) => number;
type Curves = readonly [Curve, Curve, Curve];

export interface LutTransform {
  /** Each channel's code in [0, 1] to its place along the grid. */
  curves: Curves;
  /** RGB triples, through `curves` already, to XYZ under D50, in place. */
  toXyz: (rgb: Float64Array) => void;
}

export interface InkTransform {
  /** Each ink's share in [0, 1] to its place along the grid: C, M, Y, K. */
  curves: readonly Curve[];
  /** The four inks of each pixel, through `curves` already, to XYZ under D50. */
  toXyz: (inks: Float64Array, xyz: Float64Array) => void;
}

/** A grid of colours over the channels' cube, the last channel varying fastest. */
interface Grid {
  nodes: Float32Array;
  points: readonly number[];
}

interface Stages {
  first: readonly Curve[];
  grid: Grid | null;
  middle: Curves | null;
  /** 3×3, row-major, then the three offsets. */
  matrix: readonly number[] | null;
  last: Curves | null;
}

const RGB = 3;
const INKS = 4;
const same: Curve = (v) => v;
const SAME: Curves = [same, same, same];

const clamp01 = (v: number): number => (v > 0 ? (v < 1 ? v : 1) : 0);

const fourcc = (bytes: Uint8Array, at: number): string =>
  String.fromCharCode(bytes[at], bytes[at + 1], bytes[at + 2], bytes[at + 3]);

function levels(view: DataView, at: number, count: number, bytesEach: number): Float32Array {
  const out = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    out[i] = bytesEach === 2 ? view.getUint16(at + i * 2) / 65535 : view.getUint8(at + i) / 255;
  }
  return out;
}

const tableCurve = (table: Float32Array): Curve => (v) => {
  const p = clamp01(v) * (table.length - 1);
  const i = Math.min(table.length - 2, Math.floor(p));
  return table[i] + (table[i + 1] - table[i]) * (p - i);
};

const triple = ([a, b, c]: readonly Curve[]): Curves => [a, b, c];

/** lut8Type or lut16Type. Their matrix is for codes that are XYZ, never RGB or inks. */
function readTables(view: DataView, tag: Tag, bytesEach: number): Stages | null {
  const at = tag.offset;
  const channels = view.getUint8(at + 8);
  const points = view.getUint8(at + 10);
  const [head, before, after] = bytesEach === 2 ? [52, view.getUint16(at + 48), view.getUint16(at + 50)] : [48, 256, 256];
  const nodes = points ** channels * RGB;
  if (points < 2 || before < 2 || after < 2) return null;
  if (tag.size < head + (before * channels + nodes + after * RGB) * bytesEach) return null;
  const tables = (from: number, entries: number, count: number): Curve[] =>
    Array.from({ length: count }, (_, channel) =>
      tableCurve(levels(view, from + channel * entries * bytesEach, entries, bytesEach)),
    );
  const gridAt = at + head + before * channels * bytesEach;
  return {
    first: tables(at + head, before, channels),
    grid: { nodes: levels(view, gridAt, nodes, bytesEach), points: Array<number>(channels).fill(points) },
    middle: null,
    matrix: null,
    last: triple(tables(gridAt + nodes * bytesEach, after, RGB)),
  };
}

/** `count` curves of a lutAToBType, each padded to four bytes. */
function readCurves(bytes: Uint8Array, view: DataView, tag: Tag, offset: number, count: number): Curve[] | null {
  const curves: Curve[] = [];
  let at = tag.offset + offset;
  const end = tag.offset + tag.size;
  while (curves.length < count) {
    if (at + 12 > end) return null;
    const curve = readCurve(bytes, view, { offset: at, size: end - at });
    if (typeof curve === "string") return null;
    curves.push((v) => clamp01(curve(clamp01(v))));
    const parameters = [1, 3, 4, 5, 7][view.getUint16(at + 8)];
    const size = fourcc(bytes, at) === "curv" ? 12 + view.getUint32(at + 8) * 2 : 12 + parameters * 4;
    at += (size + 3) & ~3;
  }
  return curves;
}

function readAToB(bytes: Uint8Array, view: DataView, tag: Tag): Stages | null {
  const [lastAt, matrixAt, middleAt, gridAt, firstAt] = [12, 16, 20, 24, 28].map((o) => view.getUint32(tag.offset + o));
  const channels = view.getUint8(tag.offset + 8);
  const curvesAt = (offset: number): Curves | null => {
    const curves = offset === 0 ? null : readCurves(bytes, view, tag, offset, RGB);
    return curves && triple(curves);
  };
  const stages: Stages = { first: SAME, grid: null, middle: curvesAt(middleAt), matrix: null, last: curvesAt(lastAt) };
  if (!stages.last || (middleAt !== 0 && !stages.middle)) return null;
  if (matrixAt !== 0) {
    if (matrixAt + 48 > tag.size) return null;
    stages.matrix = Array.from({ length: 12 }, (_, i) => view.getInt32(tag.offset + matrixAt + i * 4) / 65536);
  }
  // Without a grid, what goes in is what comes out: three channels.
  if (gridAt === 0) return channels === RGB ? stages : null;
  const first = firstAt === 0 ? null : readCurves(bytes, view, tag, firstAt, channels);
  if (!first || gridAt + 20 > tag.size) return null;
  const at = tag.offset + gridAt;
  const points = [...bytes.subarray(at, at + channels)];
  const bytesEach = view.getUint8(at + 16);
  const nodes = points.reduce((product, n) => product * n, RGB);
  if (Math.min(...points) < 2 || (bytesEach !== 1 && bytesEach !== 2) || gridAt + 20 + nodes * bytesEach > tag.size) return null;
  return { ...stages, first, grid: { nodes: levels(view, at + 20, nodes, bytesEach), points } };
}

/** The colour of each RGB triple, from the four nodes of the tetrahedron it
 *  falls in, in place. Each pixel's cube of nodes starts at `from`, or at the
 *  grid's start. */
function readGrid({ nodes, points }: Grid, rgb: Float64Array, from?: Int32Array): void {
  const [last0, last1, last2] = points.map((n) => n - 1);
  const step2 = RGB;
  const step1 = points[2] * step2;
  const step0 = points[1] * step1;
  for (let i = 0; i < rgb.length; i += RGB) {
    const p0 = clamp01(rgb[i]) * last0;
    const p1 = clamp01(rgb[i + 1]) * last1;
    const p2 = clamp01(rgb[i + 2]) * last2;
    const i0 = Math.min(last0 - 1, Math.floor(p0));
    const i1 = Math.min(last1 - 1, Math.floor(p1));
    const i2 = Math.min(last2 - 1, Math.floor(p2));
    const f0 = p0 - i0;
    const f1 = p1 - i1;
    const f2 = p2 - i2;
    const near = (from ? from[i / RGB] : 0) + i0 * step0 + i1 * step1 + i2 * step2;
    const far = near + step0 + step1 + step2;
    // The way from the near corner to the far one takes the longest side first.
    let second: number;
    let third: number;
    let high: number;
    let mid: number;
    let low: number;
    if (f0 >= f1) {
      if (f1 >= f2) {
        [second, third, high, mid, low] = [near + step0, far - step2, f0, f1, f2];
      } else if (f0 >= f2) {
        [second, third, high, mid, low] = [near + step0, far - step1, f0, f2, f1];
      } else {
        [second, third, high, mid, low] = [near + step2, far - step1, f2, f0, f1];
      }
    } else if (f0 >= f2) {
      [second, third, high, mid, low] = [near + step1, far - step2, f1, f0, f2];
    } else if (f1 >= f2) {
      [second, third, high, mid, low] = [near + step1, far - step0, f1, f2, f0];
    } else {
      [second, third, high, mid, low] = [near + step2, far - step0, f2, f1, f0];
    }
    const w0 = 1 - high;
    const w1 = high - mid;
    const w2 = mid - low;
    for (let c = 0; c < RGB; c++) {
      rgb[i + c] = w0 * nodes[near + c] + w1 * nodes[second + c] + w2 * nodes[third + c] + low * nodes[far + c];
    }
  }
}

/** The colour of each pixel's four inks: between those of the two cubes of the
 *  last three inks' colours that lie either side of its first. */
function readInkGrid({ nodes, points }: Grid, inks: Float64Array, out: Float64Array): void {
  const [cyans, ...rest] = points;
  const cube = { nodes, points: rest };
  const step = rest.reduce((product, n) => product * n, RGB);
  const pixels = inks.length / INKS;
  const above = new Float64Array(out.length);
  const from = new Int32Array(pixels);
  const share = new Float64Array(pixels);
  for (let p = 0; p < pixels; p++) {
    const place = clamp01(inks[p * INKS]) * (cyans - 1);
    const node = Math.min(cyans - 2, Math.floor(place));
    from[p] = node * step;
    share[p] = place - node;
    for (let c = 0; c < RGB; c++) out[p * RGB + c] = above[p * RGB + c] = inks[p * INKS + 1 + c];
  }
  readGrid(cube, out, from);
  for (let p = 0; p < pixels; p++) from[p] += step;
  readGrid(cube, above, from);
  for (let i = 0; i < out.length; i++) out[i] += (above[i] - out[i]) * share[Math.floor(i / RGB)];
}

function through(curves: Curves, rgb: Float64Array): void {
  const [first, second, third] = curves;
  for (let i = 0; i < rgb.length; i += RGB) {
    rgb[i] = first(rgb[i]);
    rgb[i + 1] = second(rgb[i + 1]);
    rgb[i + 2] = third(rgb[i + 2]);
  }
}

function throughMatrix(m: readonly number[], rgb: Float64Array): void {
  for (let i = 0; i < rgb.length; i += RGB) {
    const r = rgb[i];
    const g = rgb[i + 1];
    const b = rgb[i + 2];
    for (let c = 0; c < RGB; c++) {
      rgb[i + c] = clamp01(m[c * RGB] * r + m[c * RGB + 1] * g + m[c * RGB + 2] * b + m[9 + c]);
    }
  }
}

const D50: readonly [number, number, number] = [0.9642, 1, 0.8249];

const labInverse = (t: number): number => (t > 6 / 29 ? t * t * t : (108 / 841) * (t - 4 / 29));

/** CIELAB (L* to 100) to XYZ under D50, a triple at a time, in place. */
export function labToXyz(lab: Float64Array): void {
  for (let i = 0; i < lab.length; i += RGB) {
    const y = (lab[i] + 16) / 116;
    lab[i] = D50[0] * labInverse(y + lab[i + 1] / 500);
    lab[i + 1] = D50[1] * labInverse(y);
    lab[i + 2] = D50[2] * labInverse(y - lab[i + 2] / 200);
  }
}

/** CIELAB as the tag's levels code it to XYZ, in place. A lut16Type keeps the
 *  coding of version 2 profiles, whose white is at 0xff00. */
function fromLab(rgb: Float64Array, version2: boolean): void {
  const lightness = version2 ? (100 * 65535) / 65280 : 100;
  const opponent = version2 ? 65535 / 256 : 255;
  for (let i = 0; i < rgb.length; i += RGB) {
    rgb[i] *= lightness;
    rgb[i + 1] = rgb[i + 1] * opponent - 128;
    rgb[i + 2] = rgb[i + 2] * opponent - 128;
  }
  labToXyz(rgb);
}

// XYZ levels are u1Fixed15 numbers: 0x8000 is 1.
const XYZ_SCALE = 65535 / 32768;

/** The stages of the lookup tables in `tag`, and what turns the colours they end
 *  in into XYZ under D50, in place; null for a tag that isn't one of `channels`
 *  to three or is damaged. */
function readStages(bytes: Uint8Array, view: DataView, tag: Tag, pcs: string, channels: number) {
  if (tag.size < 52 || (pcs !== "Lab " && pcs !== "XYZ ")) return null;
  if (bytes[tag.offset + 8] !== channels || bytes[tag.offset + 9] !== RGB) return null;
  const type = fourcc(bytes, tag.offset);
  const stages =
    type === "mft2"
      ? readTables(view, tag, 2)
      : type === "mft1"
        ? readTables(view, tag, 1)
        : type === "mAB "
          ? readAToB(bytes, view, tag)
          : null;
  if (!stages) return null;
  const { first, grid, middle, matrix, last } = stages;
  const pastGrid = (colours: Float64Array): void => {
    if (middle) through(middle, colours);
    if (matrix) throughMatrix(matrix, colours);
    if (last) through(last, colours);
    if (pcs === "Lab ") fromLab(colours, type === "mft2");
    else for (let i = 0; i < colours.length; i++) colours[i] *= XYZ_SCALE;
  };
  return { first, grid, pastGrid };
}

/** What the lookup tables in `tag` make of RGB codes, or null for a tag that
 *  isn't one of RGB to three channels or is damaged. `pcs` is the profile's
 *  connection space, as its header names it. */
export function readLutTransform(bytes: Uint8Array, view: DataView, tag: Tag, pcs: string): LutTransform | null {
  const stages = readStages(bytes, view, tag, pcs, RGB);
  if (!stages) return null;
  const { first, grid, pastGrid } = stages;
  return {
    curves: triple(first),
    toXyz: (rgb) => {
      if (grid) readGrid(grid, rgb);
      pastGrid(rgb);
    },
  };
}

/** What the lookup tables in `tag` make of CMYK inks, or null for a tag that
 *  isn't one of four channels to three or is damaged (see readLutTransform). */
export function readInkTransform(bytes: Uint8Array, view: DataView, tag: Tag, pcs: string): InkTransform | null {
  const stages = readStages(bytes, view, tag, pcs, INKS);
  if (!stages?.grid) return null;
  const { first, grid, pastGrid } = stages;
  return {
    curves: first,
    toXyz: (inks, xyz) => {
      readInkGrid(grid, inks, xyz);
      pastGrid(xyz);
    },
  };
}
