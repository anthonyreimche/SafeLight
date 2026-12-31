// A minimal MP4 writer: one silent H.264 track, the index before the pictures.

const u8 = (...v) => Buffer.from(v);
const u16 = (...v) => {
  const b = Buffer.alloc(v.length * 2);
  v.forEach((n, i) => b.writeUInt16BE(n, i * 2));
  return b;
};
const u32 = (...v) => {
  const b = Buffer.alloc(v.length * 4);
  v.forEach((n, i) => b.writeUInt32BE(n >>> 0, i * 4));
  return b;
};
const text = (s) => Buffer.from(s, "latin1");
const zeros = (n) => Buffer.alloc(n);

function box(type, ...parts) {
  const body = Buffer.concat(parts);
  return Buffer.concat([u32(body.length + 8), text(type), body]);
}

const full = (type, flags, ...parts) => box(type, u32(flags), ...parts);

const MATRIX = u32(0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000);
const BT709 = box("colr", text("nclx"), u16(1, 1, 1), u8(0));

function runs(samples) {
  const out = [];
  for (const { ticks } of samples) {
    const last = out.at(-1);
    if (last?.[1] === ticks) last[0]++;
    else out.push([1, ticks]);
  }
  return out;
}

function sampleEntry(width, height, avcC) {
  return box(
    "avc1",
    zeros(6),
    u16(1),
    zeros(16),
    u16(width, height),
    u32(0x480000, 0x480000, 0),
    u16(1),
    zeros(32),
    u16(24, 0xffff),
    box("avcC", avcC),
    BT709,
  );
}

function movie({ width, height, fps, avcC, samples }, dataAt) {
  const duration = samples.reduce((n, s) => n + s.ticks, 0);
  const lengths = runs(samples);
  const keys = samples.flatMap((s, i) => (s.key ? [i + 1] : []));
  const stbl = box(
    "stbl",
    full("stsd", 0, u32(1), sampleEntry(width, height, avcC)),
    full("stts", 0, u32(lengths.length, ...lengths.flat())),
    full("stss", 0, u32(keys.length, ...keys)),
    full("stsc", 0, u32(1, 1, samples.length, 1)),
    full("stsz", 0, u32(0, samples.length, ...samples.map((s) => s.data.length))),
    full("stco", 0, u32(1, dataAt)),
  );
  const minf = box("minf", full("vmhd", 1, zeros(8)), box("dinf", full("dref", 0, u32(1), full("url ", 1))), stbl);
  const mdia = box(
    "mdia",
    full("mdhd", 0, u32(0, 0, fps, duration), u16(0x55c4, 0)),
    full("hdlr", 0, u32(0), text("vide"), zeros(12), text("Video\0")),
    minf,
  );
  const tkhd = full("tkhd", 3, u32(0, 0, 1, 0, duration), zeros(8), u16(0, 0, 0, 0), MATRIX, u32(width * 65536, height * 65536));
  const mvhd = full("mvhd", 0, u32(0, 0, fps, duration, 0x10000), u16(0x100, 0), zeros(8), MATRIX, zeros(24), u32(2));
  return box("moov", mvhd, box("trak", tkhd, mdia));
}

/**
 * @param {{ width: number, height: number, fps: number, avcC: Uint8Array,
 *   samples: { data: Uint8Array, ticks: number, key: boolean }[] }} track
 */
export function muxMp4(track) {
  const ftyp = box("ftyp", text("isom"), u32(0x200), text("isomiso2avc1mp41"));
  const dataAt = ftyp.length + movie(track, 0).length + 8;
  return Buffer.concat([ftyp, movie(track, dataAt), box("mdat", ...track.samples.map((s) => s.data))]);
}
