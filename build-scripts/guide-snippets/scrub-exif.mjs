// Blanks what a TIFF-based RAW says about its owner, so it can't turn up in a
// video: names, serial numbers and the location. The file keeps its length and
// layout, and everything else in it.

const PRIVATE = new Set([
  0x013b, // Artist
  0x8298, // Copyright
  0xa430, // CameraOwnerName
  0xa431, // BodySerialNumber
  0xa435, // LensSerialNumber
  0xc62f, // CameraSerialNumber (DNG)
]);
const XMP = 0x02bc;
const EXIF_IFD = 0x8769;
const GPS_IFD = 0x8825;
const TYPE_SIZE = [0, 1, 1, 2, 4, 8, 1, 1, 2, 4, 8, 4, 8];

/** @param {Buffer} file changed in place */
export function scrubExif(file) {
  const order = file.toString("latin1", 0, 2);
  if (order !== "II" && order !== "MM") return;
  const big = order === "MM";
  const u16 = (p) => (big ? file.readUInt16BE(p) : file.readUInt16LE(p));
  const u32 = (p) => (big ? file.readUInt32BE(p) : file.readUInt32LE(p));

  const scrubIfd = (at) => {
    if (at === 0 || at + 2 > file.length) return;
    const count = u16(at);
    for (let i = 0; i < count; i++) {
      const entry = at + 2 + i * 12;
      if (entry + 12 > file.length) return;
      const tag = u16(entry);
      const bytes = (TYPE_SIZE[u16(entry + 2)] ?? 0) * u32(entry + 4);
      const value = bytes > 4 ? u32(entry + 8) : entry + 8;
      if (PRIVATE.has(tag) || tag === XMP) file.fill(0, value, value + bytes);
      else if (tag === EXIF_IFD) scrubIfd(u32(entry + 8));
      else if (tag === GPS_IFD) file.fill(0, u32(entry + 8), u32(entry + 8) + 2);
    }
  };
  scrubIfd(u32(4));
}
