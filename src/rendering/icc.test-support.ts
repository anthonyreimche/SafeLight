// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// ICC profiles a test needs that buildIccProfile, which writes the export
// spaces', doesn't give.

/** A greyscale profile whose one tone curve is the power `gamma`. */
export function grayIccProfile(gamma: number): Uint8Array<ArrayBuffer> {
  const TAG_AT = 144;
  const bytes = new Uint8Array(TAG_AT + 16);
  const view = new DataView(bytes.buffer);
  const text = (at: number, value: string) => bytes.set(new TextEncoder().encode(value), at);
  view.setUint32(0, bytes.length);
  view.setUint32(8, 0x02100000);
  text(12, "mntrGRAYXYZ ");
  text(36, "acsp");
  view.setUint32(128, 1);
  text(132, "kTRC");
  view.setUint32(136, TAG_AT);
  view.setUint32(140, 14);
  text(TAG_AT, "curv");
  view.setUint32(TAG_AT + 8, 1);
  view.setUint16(TAG_AT + 12, Math.round(gamma * 256));
  return bytes;
}

export type LutTag = "mft1" | "mft2" | "mAB ";

export interface LutProfileSpec {
  tag: LutTag;
  pcs: "Lab " | "XYZ ";
  /** The profile's tags that hold the table; A2B0 alone, as scanners write. */
  signatures?: string[];
  /** A CMYK profile, whose grid has `gridPoints[0]` nodes along each ink. */
  inks?: boolean;
  /** Grid nodes along red, green and blue; only "mAB " can tell them apart. */
  gridPoints?: readonly [number, number, number];
  /** Middle curves and a matrix after the grid, which only "mAB " can hold. */
  matrix?: boolean;
  /** How far apart its primaries are, 1 for about sRGB's. */
  saturation?: number;
}

/** The scanner the lookup tables describe, as linear Rec.709-like light: a
 *  gamma of its own a channel and a crosstalk that grows with the light, which
 *  no matrix and curves can say. */
function scannerXyz([r, g, b]: readonly number[], saturation: number): [number, number, number] {
  const mixed = [
    0.86 * r + 0.1 * g + 0.04 * b * b,
    0.07 * r + 0.85 * g + 0.08 * r * b,
    0.02 * r + 0.13 * g * g + 0.85 * b,
  ];
  const grey = (mixed[0] + mixed[1] + mixed[2]) / 3;
  const lit = mixed.map((v) => grey + (v - grey) * saturation);
  // sRGB's primaries as an ICC profile states them, for its D50 white.
  return [
    0.4361 * lit[0] + 0.3851 * lit[1] + 0.1431 * lit[2],
    0.2225 * lit[0] + 0.7169 * lit[1] + 0.0606 * lit[2],
    0.0139 * lit[0] + 0.0971 * lit[1] + 0.7139 * lit[2],
  ];
}

/** What the inks leave of the light, in the scanner's linear channels. */
export const inkLight = ([c, m, y, k]: readonly number[]): number[] => [c, m, y].map((ink) => (1 - 0.95 * ink) * (1 - 0.97 * k));

const labOf = ([x, y, z]: readonly number[]): [number, number, number] => {
  const f = (t: number) => (t > (6 / 29) ** 3 ? Math.cbrt(t) : (t * 841) / 108 + 4 / 29);
  const [fx, fy, fz] = [f(x / 0.9642), f(y), f(z / 0.8249)];
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
};

const INK_GAMMAS = [1.2, 1.4, 1.1, 1.3];

/** The XYZ (D50) lutIccProfile's CMYK profile gives inks that land on its grid's nodes. */
export const inkXyz = (inks: readonly number[]): [number, number, number] =>
  scannerXyz(inkLight(inks.map((ink, i) => ink ** INK_GAMMAS[i])), 1);

/** An RGB scanner profile made of lookup tables alone, or a CMYK one, marked as version 2 so
 *  that no reader adjusts its blacks. The input curves are gammas, and the output
 *  curves undo a power the grid's nodes were given. */
export function lutIccProfile({ tag, pcs, signatures = ["A2B0"], inks = false, gridPoints = [17, 17, 17], matrix = false, saturation = 1 }: LutProfileSpec): Uint8Array<ArrayBuffer> {
  const gammas = inks ? INK_GAMMAS : [1.8, 2.2, 2];
  const channels = gammas.length;
  const power = 1.25;
  const deep = tag !== "mft1";
  const top = deep ? 65535 : 255;
  const labScale = tag === "mft2" ? 65280 / 65535 : 1;
  const encoded = (rgb: readonly number[]): number[] => {
    const xyz = scannerXyz(rgb, saturation);
    if (pcs === "XYZ ") return xyz.map((v) => (v * 32768) / 65535);
    const [l, a, b] = labOf(xyz);
    return tag === "mft2"
      ? [(l / 100) * labScale, ((a + 128) * 256) / 65535, ((b + 128) * 256) / 65535]
      : [l / 100, (a + 128) / 255, (b + 128) / 255];
  };
  const out: number[] = [];
  const u8 = (...v: number[]) => out.push(...v.map((n) => n & 255));
  const u16 = (v: number) => u8(v >> 8, v);
  const u32 = (v: number) => u8(v >>> 24, v >>> 16, v >>> 8, v);
  const text = (v: string) => u8(...[...v].map((c) => c.charCodeAt(0)));
  const level = (v: number) => {
    const code = Math.round(Math.min(1, Math.max(0, v)) * top);
    if (deep) u16(code);
    else u8(code);
  };
  // The matrix scales by 1.25 and takes 0.1 away, after a gamma of 2.
  const stored = (v: number) => (matrix ? Math.sqrt((v + 0.1) / 1.25) : v);
  const gammaCurve = (g: number) => {
    text("curv");
    u32(0);
    u32(1);
    u16(Math.round(g * 256));
    u16(0);
  };
  const inkNodes = () => {
    const along = Array.from({ length: gridPoints[0] }, (_, i) => i / (gridPoints[0] - 1));
    for (const c of along) {
      for (const m of along) {
        for (const y of along) {
          for (const k of along) for (const v of encoded(inkLight([c, m, y, k]))) level(stored(v ** (1 / power)));
        }
      }
    }
  };
  const nodes = () => {
    if (inks) return inkNodes();
    const [ofRed, ofGreen, ofBlue] = gridPoints.map((n) => Array.from({ length: n }, (_, i) => i / (n - 1)));
    for (const r of ofRed) {
      for (const g of ofGreen) {
        for (const b of ofBlue) for (const v of encoded([r, g, b])) level(stored(v ** (1 / power)));
      }
    }
  };
  const table = (entries: number, exponent: number) => {
    for (let i = 0; i < entries; i++) level((i / (entries - 1)) ** exponent);
  };

  text(tag);
  u32(0);
  u8(channels, 3);
  if (tag === "mAB ") {
    u16(0);
    const curveBytes = (n: number) => 12 + n * 2;
    const padded = (n: number) => (n + 3) & ~3;
    const bAt = 32;
    const aAt = bAt + 3 * padded(curveBytes(1024));
    const middleAt = aAt + channels * padded(curveBytes(1));
    const matrixAt = middleAt + 3 * padded(curveBytes(1));
    const clutAt = matrixAt + 48;
    for (const offset of [bAt, matrix ? matrixAt : 0, matrix ? middleAt : 0, clutAt, aAt]) u32(offset);
    for (let c = 0; c < 3; c++) {
      text("curv");
      u32(0);
      u32(1024);
      table(1024, power);
    }
    for (const g of [...gammas, 2, 2, 2]) gammaCurve(g);
    for (let i = 0; i < 12; i++) u32(Math.round((i > 8 ? -0.1 : i % 4 === 0 ? 1.25 : 0) * 65536));
    const points = inks ? gammas.map(() => gridPoints[0]) : gridPoints;
    u8(...points, ...Array<number>(16 - channels).fill(0));
    u8(2, 0, 0, 0);
    nodes();
  } else {
    u8(gridPoints[0], 0);
    for (let i = 0; i < 9; i++) u32(i % 4 === 0 ? 65536 : 0);
    if (deep) {
      u16(1024);
      u16(1024);
    }
    for (const g of gammas) table(deep ? 1024 : 256, g);
    nodes();
    for (let c = 0; c < 3; c++) table(deep ? 1024 : 256, power);
  }

  const lut = Uint8Array.from(out);
  const lutAt = 132 + signatures.length * 12;
  const bytes = new Uint8Array(lutAt + lut.length);
  const view = new DataView(bytes.buffer);
  const write = (at: number, value: string) => bytes.set(new TextEncoder().encode(value), at);
  view.setUint32(0, bytes.length);
  view.setUint32(8, 0x02400000);
  write(12, `${inks ? "prtrCMYK" : "scnrRGB "}${pcs}`);
  write(36, "acsp");
  [0.9642, 1, 0.8249].forEach((v, i) => view.setInt32(68 + i * 4, Math.round(v * 65536)));
  view.setUint32(128, signatures.length);
  signatures.forEach((signature, i) => {
    write(132 + i * 12, signature);
    view.setUint32(136 + i * 12, lutAt);
    view.setUint32(140 + i * 12, lut.length);
  });
  bytes.set(lut, lutAt);
  return bytes;
}
