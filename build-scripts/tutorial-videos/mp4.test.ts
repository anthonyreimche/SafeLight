import { describe, expect, it } from "vitest";
import { muxMp4 } from "./mp4.mjs";

interface Box {
  type: string;
  body: Buffer;
  at: number;
}

function boxes(buffer: Buffer, base = 0): Box[] {
  const out: Box[] = [];
  for (let p = 0; p < buffer.length; ) {
    const size = buffer.readUInt32BE(p);
    out.push({ type: buffer.toString("latin1", p + 4, p + 8), body: buffer.subarray(p + 8, p + size), at: base + p });
    p += size;
  }
  return out;
}

function find(buffer: Buffer, ...path: string[]): Buffer {
  let body = buffer;
  for (const type of path) {
    const box = boxes(body).find((b) => b.type === type);
    if (!box) throw new Error(`no ${type} box`);
    body = box.body;
  }
  return body;
}

const samples = [
  { data: Buffer.from([1, 2, 3]), ticks: 2, key: true },
  { data: Buffer.from([4, 5]), ticks: 2, key: false },
  { data: Buffer.from([6]), ticks: 5, key: true },
];
const file = muxMp4({ width: 640, height: 360, fps: 30, avcC: Buffer.from([1, 100, 0, 40]), samples });
const table = (type: string) => find(file, "moov", "trak", "mdia", "minf", "stbl", type);

describe("muxMp4", () => {
  it("puts the index before the pictures, so a page can start playing at once", () => {
    expect(boxes(file).map((b) => b.type)).toEqual(["ftyp", "moov", "mdat"]);
  });

  it("points at the first byte of the pictures", () => {
    const offset = table("stco").readUInt32BE(8);
    expect([...file.subarray(offset, offset + 6)]).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it("lists sizes, run lengths and key pictures", () => {
    const stsz = table("stsz");
    expect([stsz.readUInt32BE(8), stsz.readUInt32BE(12), stsz.readUInt32BE(16), stsz.readUInt32BE(20)]).toEqual([3, 3, 2, 1]);
    const stts = table("stts");
    expect([4, 8, 12, 16, 20].map((p) => stts.readUInt32BE(p))).toEqual([2, 2, 2, 1, 5]);
    const stss = table("stss");
    expect([4, 8, 12].map((p) => stss.readUInt32BE(p))).toEqual([2, 1, 3]);
  });

  it("states the length in ticks of the frame rate", () => {
    const mdhd = find(file, "moov", "trak", "mdia", "mdhd");
    expect([mdhd.readUInt32BE(12), mdhd.readUInt32BE(16)]).toEqual([30, 9]);
  });
});
