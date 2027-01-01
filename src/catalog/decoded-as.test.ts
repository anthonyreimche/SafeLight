// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Which version of LibRaw a photo is read as: the one its edits were made on while
// the one that runs can read as it, and otherwise the one that runs.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/native/privileged", () => ({ privilegedFs: () => null }));
vi.mock("@/state/broadcast", () => ({ broadcast: vi.fn(), onBroadcast: () => () => {}, WINDOW_ID: "test-window" }));
vi.mock("@/state/edited-thumbnail", () => ({ regenerateEditedThumbnail: vi.fn(), refreshStoredThumbnails: vi.fn() }));

import { useUndecoded } from "./undecoded";
import { photoCacheKey, photoDecodeKeys, rawSignature } from "@/raw/photo-cache-key";
import { decodeRawToFloat } from "@/raw/decode";
import { decodeMarkerKey, librawMarkerId } from "@/raw/raw-cache";
import { smallFrame, startFakeLibRaw, stopFakeLibRaw } from "@/raw/fake-libraw.test-support";
import { useCatalogStore } from "@/state/catalog-store";
import { refreshStoredThumbnails } from "@/state/edited-thumbnail";
import { decodedVersion, noteForEdit, readAsOf, settledNote, unreadVersion, usesOlderDecoder } from "./decoded-as";
import { photoSourceKey } from "./load-image";
import { settleDecodedAs } from "./settle-decoded-as";
import { installMemoryStorage, photo as fixture, snapshot } from "./stored-edit.fixtures";
import { setCatalogStorage } from "./storage";
import type { CatalogPhoto, EditState } from "./types";
import { updateProcessing } from "./update-processing";

const OLD = "0.22.1+4";
const NEW = "0.22.3+1";

const raw = (id: string, over: Partial<CatalogPhoto> = {}): CatalogPhoto => ({
  ...fixture(id),
  filename: `${id}.nef`,
  relPath: `${id}.nef`,
  fileSize: 9,
  ...over,
});
const edited = (photoId: string): EditState => ({
  photoId,
  stack: [snapshot("Original", {}), snapshot("Exposure", { exposure: 1 })],
  currentIndex: 1,
});
const opened = (photoId: string): EditState => ({ photoId, stack: [snapshot("Original", {})], currentIndex: 0 });

const runs = (version: string, readsAs?: readonly string[]) => {
  stopFakeLibRaw();
  const asked: (string | undefined)[] = [];
  startFakeLibRaw(
    async (request) => {
      asked.push(request.readAs);
      return smallFrame();
    },
    { version, ...(readsAs ? { readsAs } : {}) },
  );
  return asked;
};

beforeEach(() => {
  const kept = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value),
  });
  useCatalogStore.setState({ photos: [] });
});
afterEach(() => {
  stopFakeLibRaw();
  setCatalogStorage(null);
  vi.unstubAllGlobals();
});

describe("the version a photo is read as", () => {
  it("is the one that runs for a photo without edits, opened or not", () => {
    runs(NEW, [OLD]);
    installMemoryStorage(opened("b"));
    expect([raw("a"), raw("b")].map(decodedVersion)).toEqual([NEW, NEW]);
    expect(rawSignature(raw("a"))).toBe(`libraw@${NEW}`);
  });

  it("is the one core last held for a photo edited without a note, with the keys it had", () => {
    runs(NEW, [OLD]);
    installMemoryStorage(edited("a"));
    const photo = raw("a");
    expect(decodedVersion(photo)).toBe(OLD);
    expect(rawSignature(photo)).toBe("");
    expect(photoSourceKey(photo)).toBe("a:0");
    expect(usesOlderDecoder(photo)).toBe(true);
  });

  it("is the noted one, and the one that runs where that can't read as it", () => {
    const photo = raw("a", { decodedAs: `libraw@${NEW}` });
    installMemoryStorage(edited("a"));
    runs(NEW);
    expect(decodedVersion(photo)).toBe(NEW);
    expect(unreadVersion(photo)).toBeNull();
    runs(OLD);
    expect(decodedVersion(photo)).toBe(OLD);
    expect(unreadVersion(photo)).toEqual({ decoder: "libraw", version: NEW });
    expect(usesOlderDecoder(photo)).toBe(false);
  });

  it("is known before the decoder has started, from the last time it ran", () => {
    runs(NEW, [OLD]);
    stopFakeLibRaw();
    expect(decodedVersion(raw("a"))).toBe(NEW);
    expect(librawMarkerId()).toBe(`libraw-${NEW}`);
  });

  it("is nothing for a format read by no decoder extension", () => {
    expect(decodedVersion({ relPath: "a.jpg" })).toBeUndefined();
    expect(readAsOf({ relPath: "a.jpg", decodedAs: "libraw@1" })).toEqual({});
  });
});

describe("a decode", () => {
  const file = () => new File([new Uint8Array(9)], "a.nef");

  it("asks the decoder to read as the version the edits were made on, and is kept under it", async () => {
    const asked = runs(NEW, [OLD]);
    installMemoryStorage(edited("a"));
    const old = await decodeRawToFloat(file(), readAsOf(raw("a")), "a.nef");
    const current = await decodeRawToFloat(file(), readAsOf(raw("b")), "b.nef");
    expect(asked).toEqual([OLD, undefined]);
    expect("signature" in old).toBe(false);
    expect(current).toMatchObject({ signature: `libraw@${NEW}` });
  });

  it("asks for nothing more where that is the version that runs, or it can't", async () => {
    installMemoryStorage(edited("a"));
    const same = runs(OLD);
    await decodeRawToFloat(file(), readAsOf(raw("a")), "a.nef");
    expect(same).toEqual([undefined]);
    const cannot = runs(OLD);
    await decodeRawToFloat(file(), readAsOf(raw("a", { decodedAs: `libraw@${NEW}` })), "a.nef");
    expect(cannot).toEqual([undefined]);
  });

  it("is none when the earlier version can't read the file, whose photo was edited on the camera's preview", async () => {
    const asked: (string | undefined)[] = [];
    startFakeLibRaw(
      async (request) => {
        asked.push(request.readAs);
        return request.readAs ? null : smallFrame();
      },
      { version: NEW, readsAs: [OLD] },
    );
    expect(await decodeRawToFloat(file(), { readAs: OLD }, "a.nef")).toMatchObject({ failure: "unsupported" });
    expect(asked).toEqual([OLD]);
    // Nobody asked the version that runs, so nothing is said of the file.
    expect(useUndecoded.getState().photos).toEqual([]);
  });

  it("is dropped under both versions with the photo", () => {
    runs(NEW, [OLD]);
    installMemoryStorage(edited("a"));
    const { entries } = photoDecodeKeys(raw("a"));
    expect(entries).toContain(photoCacheKey(raw("a")));
    expect(entries).toContain(photoCacheKey(raw("a", { decodedAs: `libraw@${NEW}` })));
    expect(decodeMarkerKey("k", "unsupported")).toContain(`libraw-${NEW}`);
  });
});

describe("the note on a photo's first edit", () => {
  it("names the version that runs, and only once", () => {
    runs(NEW, [OLD]);
    expect(noteForEdit(raw("a"), undefined, edited("a"))).toBe(`libraw@${NEW}`);
    expect(noteForEdit(raw("a"), opened("a"), edited("a"))).toBe(`libraw@${NEW}`);
    expect(noteForEdit(raw("a"), undefined, opened("a"))).toBeUndefined();
    expect(noteForEdit(raw("a", { decodedAs: `libraw@${OLD}` }), undefined, edited("a"))).toBeUndefined();
  });

  it("is the one core last held on a photo edited before", () => {
    runs(NEW, [OLD]);
    expect(noteForEdit(raw("a"), edited("a"), edited("a"))).toBe(`libraw@${OLD}`);
  });

  it("is its original's on a virtual copy", () => {
    runs(NEW, [OLD]);
    const copy = raw("b", { copyOf: "a" });
    const of = (photo: CatalogPhoto, edit?: EditState) => noteForEdit(copy, undefined, edited("b"), { photo, edit });
    expect(of(raw("a"), edited("a"))).toBe(`libraw@${OLD}`);
    expect(of(raw("a", { decodedAs: `libraw@${NEW}` }), edited("a"))).toBe(`libraw@${NEW}`);
    expect(of(raw("a"))).toBe(`libraw@${NEW}`);
  });

  it("names no version where the decoder doesn't run, which the next open fills in", () => {
    expect(noteForEdit(raw("a"), undefined, edited("a"))).toBe("libraw");
    runs(NEW, [OLD]);
    const photo = raw("a", { decodedAs: "libraw" });
    expect(readAsOf(photo)).toEqual({});
    expect(settledNote(photo, edited("a"))).toBe(`libraw@${NEW}`);
  });
});

describe("an open of a project from before", () => {
  it("notes the version core last held on the edited photos alone", async () => {
    runs(NEW, [OLD]);
    installMemoryStorage(edited("a"), opened("b"));
    useCatalogStore.setState({ photos: [raw("a"), raw("b"), raw("c"), { ...fixture("d"), filename: "d.jpg", relPath: "d.jpg" }] });
    await settleDecodedAs();
    expect(useCatalogStore.getState().photos.map((p) => p.decodedAs)).toEqual([`libraw@${OLD}`, undefined, undefined, undefined]);
  });
});

describe("Update processing", () => {
  it("moves an edited RAW to the version that runs, draws it again, and can be taken back", async () => {
    runs(NEW, [OLD]);
    installMemoryStorage(edited("a"));
    useCatalogStore.setState({ photos: [raw("a", { decodedAs: `libraw@${OLD}` }), raw("b")] });
    const photo = () => useCatalogStore.getState().photos[0];

    await updateProcessing(["a", "b"]);
    expect(decodedVersion(photo())).toBe(NEW);
    expect(refreshStoredThumbnails).toHaveBeenCalledWith(["a"], { force: true });
    expect(usesOlderDecoder(photo())).toBe(false);

    await useCatalogStore.getState().undoMetadata();
    expect(decodedVersion(photo())).toBe(OLD);
  });
});
