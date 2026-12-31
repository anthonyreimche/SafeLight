// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A photo opened before its project's scan has found its file: Develop loads it again
// once the file is there, and leaves a photo it could read alone.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import type { CatalogPhoto } from "@/catalog/types";
import type { RenderBridge } from "@/rendering/render-bridge";
import type { DecodedImage } from "@/catalog/load-image";
import { useExternalPluginsSettled } from "@/extensions/loader";
import { useDevelopStore } from "@/state/develop-store";
import type { DevelopPicture } from "./use-develop-picture";

const h = vi.hoisted(() => ({
  /** What a load of the photo answers without its file. */
  withoutFile: null as DecodedImage | null,
  loads: [] as CatalogPhoto[],
  gate: null as Promise<void> | null,
}));

vi.mock("@/catalog/load-image", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/catalog/load-image")>()),
  loadPhotoImage: async (photo: CatalogPhoto): Promise<DecodedImage | null> => {
    h.loads.push(photo);
    if (h.gate) await h.gate;
    return photo.fileHandle ? frame() : h.withoutFile;
  },
}));

vi.mock("@/extensions/essential-params", () => ({ missingAdjustments: () => [] }));

import { useDevelopPhotoLoad, type PhotoLoadArgs } from "./use-develop-photo-load";

type LoadBridge = Pick<
  RenderBridge,
  "ready" | "availability" | "sourceGen" | "clearSource" | "setViewport" | "bindSource" | "uploadSource" | "setImage"
>;

const PHOTO: CatalogPhoto = {
  id: "p",
  filename: "a.jpg",
  relPath: "a.jpg",
  folder: "",
  directoryHandle: null,
  fileHandle: null,
  thumbnailBlob: null,
  thumbnailUrl: null,
  width: 40,
  height: 30,
  fileSize: 10,
  mimeType: "image/jpeg",
  rating: 0,
  colorLabel: "none",
  flag: "none",
  rotation: 0,
  keywords: [],
  dateCreated: 0,
  dateImported: 0,
  exif: {},
};

const frame = (): DecodedImage => ({
  kind: "float16",
  data: new Uint16Array(16),
  width: 2,
  height: 2,
  displayReferred: true,
});

const preview = (): DecodedImage => ({
  kind: "bitmap",
  bitmap: new ImageBitmap(),
  fallback: { from: "stored", offline: true, unsupported: false, timedOut: false },
});

const FILE = { kind: "file", name: PHOTO.filename } as FileSystemFileHandle;

function picture(): DevelopPicture {
  return {
    size: { width: 0, height: 0, window: null, whole: null, crop: null },
    tier: null,
    ctxRef: { current: null },
    present: vi.fn(),
    dropPending: vi.fn(),
    clearPicture: vi.fn(),
    pictureCanvas: () => null,
    isShowing: () => false,
    beginPhoto: vi.fn(),
  };
}

let args: PhotoLoadArgs;

async function settle() {
  await act(async () => {
    for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0));
  });
}

beforeEach(() => {
  h.withoutFile = null;
  h.loads = [];
  h.gate = null;
  const bridge: LoadBridge = {
    ready: Promise.resolve(),
    availability: "ready",
    sourceGen: 0,
    clearSource: vi.fn(),
    setViewport: vi.fn(),
    bindSource: vi.fn(async () => false),
    uploadSource: vi.fn(async () => true),
    setImage: vi.fn(),
  };
  args = {
    photo: PHOTO,
    fileAccessNonce: 0,
    bridgeRef: { current: bridge as RenderBridge },
    picture: picture(),
    openPhotoIdRef: { current: PHOTO.id },
    awaitingSourceRef: { current: false },
    finalGenRef: { current: null },
    sentGenRef: { current: null },
    setLoading: vi.fn(),
    setCantShow: vi.fn(),
    setSettledReason: vi.fn(),
    setSourceNotice: vi.fn(),
    drawSourceRef: { current: vi.fn() },
  };
  vi.stubGlobal("ImageBitmap", class { close() {} });
  useExternalPluginsSettled.setState({ settled: true });
  useDevelopStore.setState({ photoId: PHOTO.id });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const open = () => renderHook((photo: CatalogPhoto) => useDevelopPhotoLoad({ ...args, photo }), { initialProps: PHOTO });

describe("a photo opened before its file is found", () => {
  it.each([
    ["nothing of it could be shown", () => null],
    ["its stored preview stands in for it", preview],
  ])("loads once its file is there when %s", async (_case, withoutFile) => {
    h.withoutFile = withoutFile();
    const view = open();
    await settle();
    expect(args.finalGenRef.current).toBeNull();

    view.rerender({ ...PHOTO, fileHandle: FILE });
    await settle();

    expect(h.loads.map((p) => p.fileHandle)).toEqual([null, FILE]);
    expect(args.finalGenRef.current).not.toBeNull();
  });

  it("loads again when the file is found while the load without it still runs", async () => {
    let finish = () => {};
    h.gate = new Promise((resolve) => (finish = resolve));
    const view = open();
    await settle();
    view.rerender({ ...PHOTO, fileHandle: FILE });
    await settle();

    finish();
    await settle();

    expect(h.loads.map((p) => p.fileHandle)).toEqual([null, FILE]);
    expect(args.finalGenRef.current).not.toBeNull();
  });

  it("loads once when its file is found with other contents", async () => {
    const view = open();
    await settle();

    view.rerender({ ...PHOTO, fileHandle: FILE, fileRevision: "s2" });
    await settle();

    expect(h.loads.map((p) => p.fileHandle)).toEqual([null, FILE]);
  });

  it("isn't loaded again when its own pixels were already cached", async () => {
    h.withoutFile = frame();
    const view = open();
    await settle();

    view.rerender({ ...PHOTO, fileHandle: FILE });
    await settle();

    expect(h.loads).toHaveLength(1);
  });

  it("isn't loaded again when it had its file from the start", async () => {
    const view = renderHook((photo: CatalogPhoto) => useDevelopPhotoLoad({ ...args, photo }), {
      initialProps: { ...PHOTO, fileHandle: FILE },
    });
    await settle();

    view.rerender({ ...PHOTO, fileHandle: { ...FILE } });
    await settle();

    expect(h.loads).toHaveLength(1);
  });
});
