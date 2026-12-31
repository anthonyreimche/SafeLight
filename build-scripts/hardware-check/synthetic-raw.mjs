// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The photos a hardware check opens: Bayer RAW files (uncompressed 16-bit DNG
// with a camera preview) drawn from a seed, so every computer decodes the same
// bytes and nothing has to be downloaded. They hold gradients, hard edges, fine
// lines and noise, which demosaicing and noise reduction work on as they do on
// a photograph.

import { blockJpeg } from "./block-jpeg.mjs";

const BYTE = 1;
const ASCII = 2;
const SHORT = 3;
const LONG = 4;
const RATIONAL = 5;
const SRATIONAL = 10;
const SIZES = { [BYTE]: 1, [ASCII]: 1, [SHORT]: 2, [LONG]: 4, [RATIONAL]: 8, [SRATIONAL]: 8 };

const BLACK = 512;
const WHITE = 16383;
const DENOMINATOR = 10000;
/** What the sensor makes of a neutral grey, as red, green and blue. */
const NEUTRAL = [0.5, 1, 0.65];
const PREVIEW_COLUMNS = 192;
/** Squares across the frame, each of its own brightness. */
const SQUARES = 24;

/** The files of the standard set, by the frame sizes of common cameras. */
export const STANDARD_SET = [
  { name: "check-24mp-a.dng", width: 6000, height: 4000, seed: 1 },
  { name: "check-24mp-b.dng", width: 6000, height: 4000, seed: 2 },
  { name: "check-24mp-c.dng", width: 6000, height: 4000, seed: 3 },
  { name: "check-45mp.dng", width: 8256, height: 5504, seed: 4 },
];

/** The scene's linear light at `u`, `v` (0 to 1) in one channel, on a square of
 *  `side` (a share of the width). */
function lightAt(u, v, side, aspect, channel, seed) {
  const level = (Math.floor(u / side) * 7 + Math.floor(v / (side * aspect)) * 13 + seed * 5) % 11;
  const hue = channel === 0 ? u : channel === 2 ? 1 - u : v;
  return 0.02 + 0.06 * level * (0.35 + 0.65 * hue);
}

function tag(id, type, values) {
  const list = typeof values === "string" ? [...Buffer.from(`${values}\0`, "latin1")] : [values].flat();
  const data = Buffer.alloc(list.length * SIZES[type]);
  list.forEach((v, i) => {
    if (type === SHORT) data.writeUInt16LE(v, i * 2);
    else if (type === LONG) data.writeUInt32LE(v, i * 4);
    else if (type === RATIONAL || type === SRATIONAL) {
      data.writeInt32LE(Math.round(v * DENOMINATOR), i * 8);
      data.writeInt32LE(DENOMINATOR, i * 8 + 4);
    } else data[i] = v;
  });
  return { id, type, count: list.length, data };
}

const even = (n) => n + (n % 2);

/** One IFD placed at `start`, its longer values right behind it. */
function directory(tags, start) {
  const list = [...tags].sort((a, b) => a.id - b.id);
  const ifd = Buffer.alloc(2 + list.length * 12 + 4);
  const parts = [ifd];
  let at = start + ifd.length;
  ifd.writeUInt16LE(list.length, 0);
  list.forEach((t, i) => {
    const entry = 2 + i * 12;
    ifd.writeUInt16LE(t.id, entry);
    ifd.writeUInt16LE(t.type, entry + 2);
    ifd.writeUInt32LE(t.count, entry + 4);
    if (t.data.length <= 4) return void t.data.copy(ifd, entry + 8);
    ifd.writeUInt32LE(at, entry + 8);
    const padded = Buffer.alloc(even(t.data.length));
    t.data.copy(padded);
    parts.push(padded);
    at += padded.length;
  });
  return Buffer.concat(parts);
}

/** Everything ahead of the samples: the TIFF header, the frame's directory, the preview's and the preview. */
function head(width, height, preview, previewSize) {
  const lay = (previewIfd, previewAt, samplesAt) => {
    const main = directory(
      [
        tag(254, LONG, 0),
        tag(256, LONG, width),
        tag(257, LONG, height),
        tag(258, SHORT, 16),
        tag(259, SHORT, 1),
        tag(262, SHORT, 32803),
        tag(271, ASCII, "Safelight"),
        tag(272, ASCII, "Hardware check"),
        tag(273, LONG, samplesAt),
        tag(274, SHORT, 1),
        tag(277, SHORT, 1),
        tag(278, LONG, height),
        tag(279, LONG, width * height * 2),
        tag(284, SHORT, 1),
        tag(330, LONG, previewIfd),
        tag(33421, SHORT, [2, 2]),
        tag(33422, BYTE, [0, 1, 1, 2]),
        tag(50706, BYTE, [1, 4, 0, 0]),
        tag(50707, BYTE, [1, 1, 0, 0]),
        tag(50708, ASCII, "Safelight Hardware check"),
        tag(50714, SHORT, BLACK),
        tag(50717, SHORT, WHITE),
        // XYZ (D65) to linear sRGB, so the camera's colours are sRGB's.
        tag(50721, SRATIONAL, [3.2405, -1.5371, -0.4985, -0.9693, 1.876, 0.0416, 0.0556, -0.204, 1.0572]),
        tag(50728, RATIONAL, NEUTRAL),
        tag(50778, SHORT, 21),
      ],
      8,
    );
    const small = directory(
      [
        tag(254, LONG, 1),
        tag(256, LONG, previewSize.width),
        tag(257, LONG, previewSize.height),
        tag(258, SHORT, [8, 8, 8]),
        tag(259, SHORT, 7),
        tag(262, SHORT, 6),
        tag(273, LONG, previewAt),
        tag(277, SHORT, 3),
        tag(278, LONG, previewSize.height),
        tag(279, LONG, preview.length),
        tag(284, SHORT, 1),
      ],
      previewIfd,
    );
    return { main, small };
  };
  // The directories' sizes don't depend on the offsets they hold.
  const { main, small } = lay(0, 0, 0);
  const previewIfd = 8 + main.length;
  const previewAt = previewIfd + small.length;
  const samplesAt = even(previewAt + preview.length);
  const placed = lay(previewIfd, previewAt, samplesAt);
  const start = Buffer.from([0x49, 0x49, 42, 0, 8, 0, 0, 0]);
  return Buffer.concat([start, placed.main, placed.small, preview], samplesAt);
}

/** A Bayer DNG of `width` × `height` samples, the same bytes for the same seed. */
export function syntheticRaw({ width, height, seed }) {
  const aspect = width / height;
  const side = 1 / SQUARES;
  const rows = Math.round(PREVIEW_COLUMNS / aspect);
  const preview = blockJpeg(PREVIEW_COLUMNS, rows, (column, row) =>
    [0, 1, 2].map((channel) =>
      Math.round(255 * Math.min(1, lightAt((column + 0.5) / PREVIEW_COLUMNS, (row + 0.5) / rows, side, aspect, channel, seed)) ** (1 / 2.2)),
    ),
  );
  const start = head(width, height, preview, { width: PREVIEW_COLUMNS * 8, height: rows * 8 });
  const file = Buffer.alloc(start.length + width * height * 2);
  start.copy(file);
  const out = new Uint16Array(file.buffer, file.byteOffset + start.length, width * height);
  let state = (seed * 0x9e3779b1) >>> 0 || 1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const channel = (y & 1) + (x & 1);
      const line = (x + y * 2 + seed) % 37 < 2 ? 0.35 : 1;
      const light = lightAt(x / width, y / height, side, aspect, channel, seed) * line * NEUTRAL[channel];
      // xorshift32: the noise has to be the same on every computer.
      state ^= state << 13;
      state ^= state >>> 17;
      state ^= state << 5;
      const noise = ((state >>> 0) / 0x1_0000_0000 - 0.5) * (40 + 900 * Math.sqrt(light));
      out[y * width + x] = Math.max(0, Math.min(WHITE, Math.round(BLACK + light * (WHITE - BLACK) + noise)));
    }
  }
  return file;
}
