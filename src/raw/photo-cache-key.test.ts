// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The RAW cache key of a catalogue photo. A photo in a folder keeps the key it
// always had (existing caches stay valid); a library source's photo is known by
// its source key, so it never takes the decode of another photo that had its
// path and size, and keeps its own through an album move or a rename.

import { afterEach, describe, expect, it, onTestFinished } from "vitest";
import { startFakeLibRaw, stopFakeLibRaw } from "./fake-libraw.test-support";
import { decoderChain, dropImageDecoders, isExtensionEntry, registerImageDecoder, rememberAccepts } from "@/catalog/image-decoders";
import { useSettings } from "@/state/settings-store";
import { isEarlierDecode, photoCacheKey, photoDecodeKeys, photoMarkerKey, rawDecoders, rawSignature } from "./photo-cache-key";

const local = { relPath: "2026/DSCF2946.RAF", fileSize: 31_457_280, rotation: 90 };

describe("photoCacheKey", () => {
  it("keeps a folder photo's key byte for byte", () => {
    expect(photoCacheKey(local)).toBe("v6:2026/DSCF2946.RAF:31457280:90");
    expect(photoCacheKey({ relPath: "a.NEF", fileSize: 7, rotation: 0 })).toBe("v6:a.NEF:7:0");
  });

  it("names a source photo by its source key, not its path", () => {
    const removed = { relPath: "Trip/IMG_1.NEF", fileSize: 4, rotation: 0, sourceKey: "asset-a" };
    const taker = { ...removed, sourceKey: "asset-b" };
    expect(photoCacheKey(taker)).not.toBe(photoCacheKey(removed));
  });

  it("keeps a source photo's key when it moves album or is renamed", () => {
    const before = { relPath: "Trip/IMG_1.NEF", fileSize: 4, rotation: 0, sourceKey: "asset-a" };
    expect(photoCacheKey({ ...before, relPath: "Best/Harbour.NEF" })).toBe(photoCacheKey(before));
  });

  it("still turns with the photo and misses for an original of another size", () => {
    const photo = { relPath: "Trip/IMG_1.NEF", fileSize: 4, rotation: 0, sourceKey: "asset-a" };
    expect(photoCacheKey({ ...photo, rotation: 90 })).not.toBe(photoCacheKey(photo));
    expect(photoCacheKey({ ...photo, fileSize: 5 })).not.toBe(photoCacheKey(photo));
  });

  it("misses once the file was read again with other contents, at the same size too", () => {
    const saved = { ...local, fileRevision: "aa.1" };
    expect(photoCacheKey(saved)).not.toBe(photoCacheKey(local));
    expect(photoMarkerKey(saved)).not.toBe(photoMarkerKey(local));
    expect(photoCacheKey({ ...local, fileRevision: "bb.2" })).not.toBe(photoCacheKey(saved));
  });

  it("never matches a folder photo's key, whatever its path", () => {
    const source = { relPath: "x", fileSize: 4, rotation: 0, sourceKey: "k" };
    expect(photoCacheKey(source)).not.toBe(photoCacheKey({ relPath: "source/k", fileSize: 4, rotation: 0 }));
    expect(photoCacheKey(source).startsWith("v6:")).toBe(true);
  });
});

describe("the keys of a RAW read as an earlier version read it", () => {
  it("are its own, so neither reading serves the other's decode or marker", () => {
    startFakeLibRaw(async () => null, { version: "0.22.1+5", readsAs: ["0.22.1+4"] });
    onTestFinished(stopFakeLibRaw);
    const older = { ...local, decodedAs: "libraw@0.22.1+4" };
    // As every version kept them while core held the decoder.
    expect(photoCacheKey(older)).toBe("v6:2026/DSCF2946.RAF:31457280:90");
    expect(photoCacheKey(local)).toBe("v6:2026/DSCF2946.RAF:31457280:90:libraw@0.22.1+5");
    expect(photoMarkerKey(older)).not.toBe(photoMarkerKey(local));
    for (const key of [photoCacheKey(older), photoCacheKey(local), photoMarkerKey(older), photoMarkerKey(local)]) {
      expect(photoDecodeKeys(older).entries).toContain(key);
    }
  });
});

describe("photoCacheKey with an extension's RAW decoder", () => {
  const nef = { relPath: "a.NEF", fileSize: 7, rotation: 0 };

  function register(): void {
    registerImageDecoder("ext.raw", {
      id: "fast",
      label: "Fast",
      version: "1.2.0",
      extensions: [".nef"],
      decode: async () => null,
    });
  }

  afterEach(() => {
    dropImageDecoders("ext.raw");
    useSettings.setState({ decoderOrder: {} });
  });

  it("keeps the key while libraw leads", () => {
    register();

    expect(rawSignature(nef)).toBe("");
    expect(photoCacheKey(nef)).toBe("v6:a.NEF:7:0");
  });

  it("adds the decoders that lead to libraw once the extension's comes first", () => {
    register();
    useSettings.setState({ decoderOrder: { nef: ["ext.raw/fast", "libraw"] } });

    expect(rawSignature(nef)).toBe("ext.raw/fast@1.2.0>libraw");
    expect(photoCacheKey(nef)).toBe("v6:a.NEF:7:0:ext.raw/fast@1.2.0>libraw");
  });

  it("leaves the key the markers are kept under as it was", () => {
    register();
    useSettings.setState({ decoderOrder: { nef: ["ext.raw/fast", "libraw"] } });

    expect(photoMarkerKey(nef)).toBe("v6:a.NEF:7:0");
    expect(photoMarkerKey({ ...nef, sourceKey: "k" })).toBe(photoCacheKey({ ...nef, sourceKey: "k" }).replace(":ext.raw/fast@1.2.0>libraw", ""));
  });

  it("names every cache entry and decoder a reimport must drop", () => {
    register();
    expect(photoDecodeKeys(nef)).toEqual({ entries: ["v6:a.NEF:7:0"], decoders: ["libraw-0.22.1+4", "ext.raw/fast@1.2.0"] });

    useSettings.setState({ decoderOrder: { nef: ["ext.raw/fast", "libraw"] } });
    expect(photoDecodeKeys(nef)).toEqual({
      entries: ["v6:a.NEF:7:0:ext.raw/fast@1.2.0>libraw", "v6:a.NEF:7:0"],
      decoders: ["ext.raw/fast@1.2.0", "libraw-0.22.1+4"],
    });
  });

  it("reads the chain of the photo's own format", () => {
    register();
    useSettings.setState({ decoderOrder: { nef: ["ext.raw/fast", "libraw"] } });

    expect(photoCacheKey({ ...nef, relPath: "a.CR3" })).toBe("v6:a.CR3:7:0");
  });
});

describe("isEarlierDecode", () => {
  const now = { relPath: "a/b.NEF", fileSize: 8, rotation: 90, fileRevision: "c7028d94d949fde5.mybb2eqc" };

  it.each([
    ["as it was imported", photoCacheKey({ ...now, fileRevision: undefined })],
    ["of another size", photoCacheKey({ ...now, fileSize: 7 })],
    ["saved again since", photoCacheKey({ ...now, fileRevision: "size.7", rotation: 0 })],
    ["read by another decoder", `${photoCacheKey({ ...now, fileSize: 7 })}:ext.raw/fast@1.2.0>libraw`],
  ])("knows a decode of the photo's file %s", (_when, key) => {
    expect(isEarlierDecode(key, now)).toBe(true);
  });

  it("isn't fooled by the file as it is, another turn or decoder of it, or another photo", () => {
    expect(isEarlierDecode(photoCacheKey(now), now)).toBe(false);
    expect(isEarlierDecode(photoCacheKey({ ...now, rotation: 0 }), now)).toBe(false);
    expect(isEarlierDecode(`${photoCacheKey(now)}:ext.raw/fast@1.2.0>libraw`, now)).toBe(false);
    expect(isEarlierDecode(photoCacheKey({ ...now, relPath: "a/b.NEF.NEF", fileSize: 7 }), now)).toBe(false);
    expect(isEarlierDecode(photoCacheKey({ ...now, relPath: "a/b.NEF@2.NEF", fileSize: 7 }), now)).toBe(false);
  });

  it("goes by the key of a library source's photo, not its path", () => {
    const listed = { ...now, sourceKey: "k1" };
    expect(isEarlierDecode(photoCacheKey({ ...listed, relPath: "moved.NEF", fileSize: 7 }), listed)).toBe(true);
    expect(isEarlierDecode(photoCacheKey({ ...now, fileSize: 7 }), listed)).toBe(false);
  });
});

// A decoder that checks files first (`accepts`) and declined the photo's leaves
// its keys as libraw alone keys them.
describe("photo keys once a leading decoder has answered for the photo", () => {
  const dng = { relPath: "pano.DNG", fileSize: 9, rotation: 0 };

  function registerPicky(): void {
    registerImageDecoder("ext.shift", {
      id: "merge",
      label: "Merge",
      version: "1.0.0",
      extensions: [".dng"],
      accepts: () => false,
      decode: async () => null,
    });
    useSettings.setState({ decoderOrder: { dng: ["ext.shift/merge", "libraw"] } });
  }

  const picky = () => {
    const entry = decoderChain("dng").find(isExtensionEntry);
    if (!entry) throw new Error("not registered");
    return entry;
  };

  afterEach(() => {
    dropImageDecoders("ext.shift");
    useSettings.setState({ decoderOrder: {} });
  });

  it("keys a photo it hasn't answered for yet under the decoder, as before", () => {
    registerPicky();
    expect(photoCacheKey(dng)).toBe("v6:pano.DNG:9:0:ext.shift/merge@1.0.0>libraw");
  });

  it("keys a photo it declined byte for byte as libraw alone does", () => {
    registerPicky();
    rememberAccepts(picky(), dng.relPath, dng.fileSize, false);

    expect(rawSignature(dng)).toBe("");
    expect(photoCacheKey(dng)).toBe("v6:pano.DNG:9:0");
    expect(rawDecoders(dng).map((entry) => entry.id)).toEqual(["libraw"]);
  });

  it("keys a photo it accepted under the decoder", () => {
    registerPicky();
    const shifted = { ...dng, relPath: "shift.DNG" };
    rememberAccepts(picky(), shifted.relPath, shifted.fileSize, true);
    expect(photoCacheKey(shifted)).toBe("v6:shift.DNG:9:0:ext.shift/merge@1.0.0>libraw");
  });

  it("still names the decoder among those whose verdicts a reimport drops", () => {
    registerPicky();
    rememberAccepts(picky(), dng.relPath, dng.fileSize, false);
    expect(photoDecodeKeys(dng).decoders).toContain("ext.shift/merge@1.0.0");
  });
});
