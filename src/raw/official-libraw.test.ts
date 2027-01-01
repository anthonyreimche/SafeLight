// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.
// RAWs read by the LibRaw Decoder extension (official-decoders.ts), in the place
// core's own libraw held: the same place in the order, keys and markers, while its
// version is the one core last held. The decoder is faked; its samples are finished
// inline, as where there is no Worker.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DecodedImageResult, DecodeError, ImageDecodeRequest, RawImageInfo } from "@/extensions/api/library";
import { chainSignature, dropImageDecoders, missingLeadOwners, registerImageDecoder } from "@/catalog/image-decoders";
import { noteExtensionsStarting, useExternalPluginsSettled } from "@/extensions/startup";
import { useSettings } from "@/state/settings-store";
import { decoderMarkerId, librawMarkerId } from "./raw-cache";
import { decodeRawToFloat } from "./decode";
import { worthKeeping } from "./decode-result";
import { readRawInfo } from "./raw-decoder";

const OWNER = "safelight.libraw";
type Samples = Extract<DecodedImageResult, { kind: "samples" }>;

const samples = (over: Partial<Samples> = {}): Samples => ({
  kind: "samples",
  width: 2,
  height: 1,
  data: Uint16Array.of(0, 32768, 65535, 65535, 32768, 0),
  channels: 3,
  oriented: true,
  asShotMultipliers: [4, 2, 3],
  ...over,
});

let asked: { bytes: string; request: ImageDecodeRequest }[];
let answer: (request: ImageDecodeRequest) => Promise<DecodedImageResult | null>;
let info: RawImageInfo | null;

const register = (version = "0.22.1+4") =>
  registerImageDecoder(OWNER, {
    id: "libraw",
    label: "LibRaw",
    version,
    extensions: [".nef", ".raf"],
    concurrency: 3,
    runsToEnd: true,
    decode: async (_file, request) => {
      asked.push({ bytes: new TextDecoder().decode(await request.read()), request });
      return answer(request);
    },
    readInfo: async () => info,
  });

const raw = (name: string): File => new File([name], name, { lastModified: 1 });
const failing = (flags: Partial<DecodeError>) => () => Promise.reject(Object.assign(new Error("no luck"), flags));

beforeEach(() => {
  asked = [];
  info = null;
  answer = async () => samples();
  useSettings.setState({ decoderOrder: {} });
  vi.spyOn(console, "warn").mockImplementation(() => {});
  register();
});

afterEach(() => {
  dropImageDecoders(OWNER);
  dropImageDecoders("ext.raw");
  noteExtensionsStarting(null);
  useExternalPluginsSettled.setState({ settled: false });
  vi.restoreAllMocks();
});

describe("the frame of integer samples", () => {
  it("is linear RGBA, through the curve, the matrix and the gain", async () => {
    answer = async () =>
      samples({ data: Uint16Array.of(0, 0, 65535, 65535, 0, 0), matrix: [0, 0, 1, 0, 1, 0, 1, 0, 0], gain: 2 });
    const image = await decodeRawToFloat(raw("a.nef"));
    expect(image).toMatchObject({ width: 2, height: 1, oriented: true, asShotMultipliers: [2, 1, 1.5] });
    expect("data" in image && [...image.data]).toEqual([2, 0, 0, 1, 0, 0, 2, 1]);
  });

  it("undoes the curve they are encoded with", async () => {
    answer = async () => samples({ width: 1, data: Uint16Array.of(65535, 0, 11796), curve: { power: 0.45, toeSlope: 4.5 } });
    const image = await decodeRawToFloat(raw("b.nef"));
    if (!("data" in image)) throw new Error("no frame");
    expect(image.data[0]).toBeCloseTo(1, 3);
    expect(image.data[1]).toBe(0);
    expect(image.data[2]).toBeLessThan(0.05);
  });

  it("is turned upright by the decoder's turn along with the photo's own", async () => {
    answer = async () => samples({ turn: 90 });
    const image = await decodeRawToFloat(raw("c.nef"), { turn: 90 });
    if (!("data" in image)) throw new Error("no frame");
    expect(image).toMatchObject({ width: 2, height: 1, turned: 90 });
    expect(image.data[0]).toBeGreaterThan(image.data[2]);
  });

  it("is refused when it is blown out in one colour, only where the decoder asks", async () => {
    const blown = { data: Uint16Array.from({ length: 6 }, (_, i) => (i % 3 === 1 ? 65535 : 0)), gain: 3 };
    answer = async () => samples({ ...blown, checkColour: true });
    expect(await decodeRawToFloat(raw("d.nef"))).toMatchObject({ failure: "unsupported" });
    answer = async () => samples(blown);
    expect(await decodeRawToFloat(raw("e.nef"))).toHaveProperty("data");
  });

  it("stands for a larger one when that is all the decoder can make of the file", async () => {
    answer = async () => samples({ sourceWidth: 4, sourceHeight: 2 });
    expect(await decodeRawToFloat(raw("f.nef"))).toMatchObject({ failure: "unsupported" });
    answer = async () => samples({ sourceWidth: 4, sourceHeight: 2, sizeLimited: true });
    expect(await decodeRawToFloat(raw("g.nef"))).toMatchObject({ halfSize: true, sourceWidth: 4, sourceHeight: 2 });
  });

  it("isn't taken with too few samples", async () => {
    answer = async () => samples({ data: new Uint16Array(5) });
    expect(await decodeRawToFloat(raw("h.nef"))).toMatchObject({ failure: "unsupported" });
  });
});

describe("a file with a part missing", () => {
  it("is told of beside the frame, which isn't kept", async () => {
    answer = async () => ({ ...samples(), incomplete: true });
    const image = await decodeRawToFloat(raw("q.nef"));
    if (!("data" in image)) throw new Error("no frame");
    expect(image.incomplete).toBe(true);
    expect(worthKeeping(image)).toBe(false);
  });
});

describe("why a decode failed", () => {
  it.each([
    ["timedOut", { failure: "transient", timedOut: true }],
    ["outOfMemory", { failure: "transient", outOfMemory: true }],
    ["transient", { failure: "transient" }],
    ["tooLarge", { failure: "unsupported", tooLarge: true }],
  ] as const)("is told by the error's %s", async (flag, expected) => {
    answer = failing({ [flag]: true });
    expect(await decodeRawToFloat(raw(`${flag}.nef`))).toMatchObject(expected);
  });

  it("is the file's fault otherwise", async () => {
    answer = failing({});
    expect(await decodeRawToFloat(raw("i.nef"))).toMatchObject({ failure: "unsupported", reason: "LibRaw failed: no luck" });
  });
});

describe("the bytes and what is known of the photo", () => {
  it("come with the request", async () => {
    await decodeRawToFloat(raw("j.nef"), { orientation: 6, asShotMultipliers: [2, 1, 1] }, undefined, new TextEncoder().encode("held").buffer);
    expect(asked[0].bytes).toBe("held");
    expect(asked[0].request).toMatchObject({ orientation: 6, asShotMultipliers: [2, 1, 1], fullSize: true });
  });
});

describe("a decode that runs to its end", () => {
  it("is taken over by the photo opened after its caller left", async () => {
    let finish: (image: DecodedImageResult) => void = () => {};
    answer = () => new Promise((resolve) => (finish = resolve));
    const prefetch = new AbortController();
    const first = decodeRawToFloat(raw("k.nef"), { background: true, signal: prefetch.signal });
    await vi.waitFor(() => expect(asked).toHaveLength(1));
    prefetch.abort();
    const second = decodeRawToFloat(raw("k.nef"));
    finish(samples());
    expect(await second).toHaveProperty("data");
    expect(await first).toEqual({ failure: "aborted" });
    expect(asked).toHaveLength(1);
  });
});

describe("the names its decodes are kept under", () => {
  const libraw = { id: "libraw", owner: "core", label: "Built-in" } as const;

  it("are those core's libraw used, for the version core last held", () => {
    expect(chainSignature("nef")).toBe("");
    expect(librawMarkerId()).toBe("libraw-0.22.1+4");
    expect(decoderMarkerId(libraw)).toBe("libraw-0.22.1+4");
  });

  it("carry any other version, so going back finds the earlier ones again", async () => {
    register("0.22.3+1");
    expect(chainSignature("nef")).toBe("libraw@0.22.3+1");
    expect(librawMarkerId()).toBe("libraw-0.22.3+1");
    expect(await decodeRawToFloat(raw("l.nef"))).toMatchObject({ signature: "libraw@0.22.3+1" });
    register();
    expect(chainSignature("nef")).toBe("");
    expect(await decodeRawToFloat(raw("m.nef"))).not.toHaveProperty("signature");
  });

  it("follow a decoder put ahead of it", () => {
    registerImageDecoder("ext.raw", { id: "fast", label: "Fast", extensions: [".nef"], decode: async () => null });
    useSettings.setState({ decoderOrder: { nef: ["ext.raw/fast", "libraw"] } });
    expect(chainSignature("nef")).toBe("ext.raw/fast@1>libraw");
    register("0.22.3+1");
    expect(chainSignature("nef")).toBe("ext.raw/fast@1>libraw@0.22.3+1");
  });
});

describe("while the extensions start", () => {
  it("a decode waits for the decoder", async () => {
    dropImageDecoders(OWNER);
    noteExtensionsStarting(new Promise(() => {}));
    const decoded = decodeRawToFloat(raw("n.nef"));
    await Promise.resolve();
    register("0.22.3+1");
    expect(await decoded).toMatchObject({ width: 2, signature: "libraw@0.22.3+1" });
  });

  it("Develop is told which extension to wait for", () => {
    dropImageDecoders(OWNER);
    expect(missingLeadOwners("nef")).toEqual([OWNER]);
    register();
    expect(missingLeadOwners("nef")).toEqual([]);
  });
});

describe("what a RAW's headers tell", () => {
  it("is the decoder's answer, its white balance worked out from the multipliers", async () => {
    info = { width: 6000, height: 4000, asShotMultipliers: [4, 2, 3], rawExposureBias: -1 };
    const told = await readRawInfo(raw("o.nef"));
    expect(told).toMatchObject({ frame: { width: 6000, height: 4000 }, asShotMultipliers: [2, 1, 1.5], rawExposureBias: -1 });
    expect(told?.colorTemperature).toBeGreaterThan(2000);
  });

  it("is nothing when it can't tell", async () => {
    expect(await readRawInfo(raw("p.nef"))).toBeUndefined();
  });
});
