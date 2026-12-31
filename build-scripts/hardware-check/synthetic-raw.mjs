// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The photos a hardware check opens: Bayer RAW files (uncompressed 16-bit DNG)
// drawn from a seed, so every computer decodes the same bytes and nothing has
// to be downloaded. They hold gradients, hard edges, fine lines and noise, which
// demosaicing and noise reduction work on as they do on a photograph.

const SHORT = 3;
const LONG = 4;
const RATIONAL = 5;
const SRATIONAL = 10;
const BYTE = 1;
const ASCII = 2;
const SIZES = { [BYTE]: 1, [ASCII]: 1, [SHORT]: 2, [LONG]: 4, [RATIONAL]: 8, [SRATIONAL]: 8 };

const BLACK = 512;
const WHITE = 16383;
const DENOMINATOR = 10000;

/** The files of the standard set, by the frame sizes of common cameras. */
export const STANDARD_SET = [
  { name: "check-24mp-a.dng", width: 6000, height: 4000, seed: 1 },
  { name: "check-24mp-b.dng", width: 6000, height: 4000, seed: 2 },
  { name: "check-24mp-c.dng", width: 6000, height: 4000, seed: 3 },
  { name: "check-45mp.dng", width: 8256, height: 5504, seed: 4 },
];

function tag(id, type, values) {
  const list = typeof values === "string" ? [...Buffer.from(`${values}\0`, "latin1")] : [].concat(values);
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

/** The bytes ahead of the samples: the TIFF header, one IFD and its values. */
function header(width, height) {
  const tags = (offset) =>
    [
      tag(254, LONG, 0),
      tag(256, LONG, width),
      tag(257, LONG, height),
      tag(258, SHORT, 16),
      tag(259, SHORT, 1),
      tag(262, SHORT, 32803),
      tag(271, ASCII, "Safelight"),
      tag(272, ASCII, "Hardware check"),
      tag(273, LONG, offset),
      tag(274, SHORT, 1),
      tag(277, SHORT, 1),
      tag(278, LONG, height),
      tag(279, LONG, width * height * 2),
      tag(284, SHORT, 1),
      tag(33421, SHORT, [2, 2]),
      tag(33422, BYTE, [0, 1, 1, 2]),
      tag(50706, BYTE, [1, 4, 0, 0]),
      tag(50707, BYTE, [1, 1, 0, 0]),
      tag(50708, ASCII, "Safelight Hardware check"),
      tag(50714, SHORT, BLACK),
      tag(50717, SHORT, WHITE),
      // XYZ (D65) to linear sRGB, so the camera's colours are sRGB's.
      tag(50721, SRATIONAL, [3.2405, -1.5371, -0.4985, -0.9693, 1.876, 0.0416, 0.0556, -0.204, 1.0572]),
      tag(50728, RATIONAL, [0.5, 1, 0.65]),
      tag(50778, SHORT, 21),
    ].sort((a, b) => a.id - b.id);

  const lay = (offset) => {
    const list = tags(offset);
    const ifd = Buffer.alloc(2 + list.length * 12 + 4);
    const extra = [];
    let at = 8 + ifd.length;
    ifd.writeUInt16LE(list.length, 0);
    list.forEach((t, i) => {
      const e = 2 + i * 12;
      ifd.writeUInt16LE(t.id, e);
      ifd.writeUInt16LE(t.type, e + 2);
      ifd.writeUInt32LE(t.count, e + 4);
      if (t.data.length <= 4) return void t.data.copy(ifd, e + 8);
      ifd.writeUInt32LE(at, e + 8);
      const padded = Buffer.concat([t.data, Buffer.alloc(t.data.length % 2)]);
      extra.push(padded);
      at += padded.length;
    });
    const start = Buffer.from([0x49, 0x49, 42, 0, 8, 0, 0, 0]);
    return Buffer.concat([start, ifd, ...extra]);
  };
  const size = Math.ceil(lay(0).length / 16) * 16;
  return Buffer.concat([lay(size)], size);
}

/** A Bayer DNG of `width` × `height` samples, the same bytes for the same seed. */
export function syntheticRaw({ width, height, seed }) {
  const head = header(width, height);
  const file = Buffer.alloc(head.length + width * height * 2);
  head.copy(file);
  const out = new Uint16Array(file.buffer, file.byteOffset + head.length, width * height);
  let state = (seed * 0x9e3779b1) >>> 0 || 1;
  const neutral = [0.5, 1, 1, 0.65];
  const block = Math.max(8, Math.round(width / 24));
  for (let y = 0; y < height; y++) {
    const v = y / height;
    for (let x = 0; x < width; x++) {
      const u = x / width;
      const cell = (Math.floor(x / block) * 7 + Math.floor(y / block) * 13 + seed * 5) % 11;
      const line = (x + y * 2 + seed) % 37 < 2 ? 0.35 : 1;
      const channel = (y & 1) * 2 + (x & 1);
      const hue = channel === 0 ? u : channel === 3 ? 1 - u : v;
      const light = (0.02 + 0.6 * (cell / 10) * (0.35 + 0.65 * hue)) * line * neutral[channel];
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
