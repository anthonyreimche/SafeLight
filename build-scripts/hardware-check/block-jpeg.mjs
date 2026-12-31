// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A baseline JPEG of flat 8 × 8 blocks: enough for the camera preview a RAW
// carries, without a codec to install. Each block is its DC coefficient alone.

const BLOCK = 8;
// The JPEG standard's table for luminance DC: how many codes of each length.
const DC_LENGTHS = [0, 1, 5, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0];
const DC_SYMBOLS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
// End of block is the only AC symbol ever written, as the one-bit code 0.
const AC_LENGTHS = [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];

function codesOf(lengths) {
  const codes = [];
  let code = 0;
  lengths.forEach((count, i) => {
    for (let k = 0; k < count; k++) codes.push({ code: code++, bits: i + 1 });
    code <<= 1;
  });
  return codes;
}

const segment = (marker, bytes) => {
  const head = Buffer.from([0xff, marker, 0, 0]);
  head.writeUInt16BE(bytes.length + 2, 2);
  return Buffer.concat([head, Buffer.from(bytes)]);
};

/** `colourAt(column, row)` gives a block's sRGB colour, each channel 0 to 255. */
export function blockJpeg(columns, rows, colourAt) {
  const dc = codesOf(DC_LENGTHS);
  const out = [];
  let held = 0;
  let heldBits = 0;
  const write = (value, bits) => {
    for (let i = bits - 1; i >= 0; i--) {
      held = (held << 1) | ((value >> i) & 1);
      if (++heldBits < 8) continue;
      out.push(held);
      if (held === 0xff) out.push(0);
      held = 0;
      heldBits = 0;
    }
  };
  const last = [0, 0, 0];
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const [r, g, b] = colourAt(column, row);
      const components = [
        0.299 * r + 0.587 * g + 0.114 * b - 128,
        -0.1687 * r - 0.3313 * g + 0.5 * b,
        0.5 * r - 0.4187 * g - 0.0813 * b,
      ];
      components.forEach((value, i) => {
        const level = Math.round(value);
        const change = level - last[i];
        last[i] = level;
        const size = change === 0 ? 0 : 32 - Math.clz32(Math.abs(change));
        write(dc[size].code, dc[size].bits);
        if (size) write(change > 0 ? change : change + (1 << size) - 1, size);
        write(0, 1);
      });
    }
  }
  if (heldBits) write((1 << (8 - heldBits)) - 1, 8 - heldBits);

  const width = columns * BLOCK;
  const height = rows * BLOCK;
  return Buffer.concat([
    Buffer.from([0xff, 0xd8]),
    // Every coefficient is divided by 8, which leaves a flat block's own level.
    segment(0xdb, [0, ...Array(64).fill(8)]),
    segment(0xc0, [8, height >> 8, height & 255, width >> 8, width & 255, 3, 1, 0x11, 0, 2, 0x11, 0, 3, 0x11, 0]),
    segment(0xc4, [0x00, ...DC_LENGTHS, ...DC_SYMBOLS]),
    segment(0xc4, [0x10, ...AC_LENGTHS, 0]),
    segment(0xda, [3, 1, 0, 2, 0, 3, 0, 0, 63, 0]),
    Buffer.from(out),
    Buffer.from([0xff, 0xd9]),
  ]);
}
