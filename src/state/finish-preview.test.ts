// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.
// Grid previews finished by extensions: what is handed over and when, what is
// stored under which name, and what a finisher that fails, hangs or is overtaken
// leaves behind. The store, registry and edited-thumbnail run as they are; the
// worker bridge, the decoder and the picture codec are faked.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CatalogPhoto, DevelopParams, EditState } from "@/catalog/types";
import type { ThumbnailFinisherContribution, ThumbnailPicture } from "@/extensions/api/contributions";

interface Render {
  key: string;
  params: DevelopParams;
  quality?: number;
  lossless?: boolean;
}

const bridge = vi.hoisted(() => ({
  ready: Promise.resolve(),
  availability: "ready",
  quiet: Promise.resolve() as Promise<void>,
  whenRenderQuiet: () => bridge.quiet,
  renderThumbnailFromSource: vi.fn<(r: Render) => Promise<Blob | null>>(),
  renderThumbnailAsync: async () => null,
  uploadSource: () => {},
}));
vi.mock("@/rendering/render-bridge", () => ({ getRenderBridge: () => bridge, needStageVariants: () => null }));
vi.mock("@/catalog/load-image", () => ({
  loadPhotoImage: async () => null,
  photoSourceKey: (p: CatalogPhoto) => `${p.id}:${p.rotation}`,
}));
vi.mock("@/catalog/orient", async (original) => ({
  ...(await original<typeof import("@/catalog/orient")>()),
  rotateBlob: async (blob: Blob) => blob,
}));
vi.mock("@/project/project-store", () => ({ useProjectStore: { getState: () => ({}) } }));
vi.mock("@/project/recent-edits", () => ({ noteRecentPreview: async () => {}, recordRecentEdit: async () => {} }));
// A picture is one grey pixel a side; its blob is its size and value.
vi.mock("./preview-picture", async (original) => ({
  ...(await original<typeof import("./preview-picture")>()),
  readPicture: async (blob: Blob): Promise<ThumbnailPicture> => JSON.parse(await blob.text(), (k, v) => (k === "data" ? new Uint8ClampedArray(v) : v)),
  encodePicture: async ({ data, width, height }: ThumbnailPicture) => new Blob([`finished ${width}x${height} ${data[0]}`]),
}));

import { editFingerprint } from "@/catalog/edit-fingerprint";
import { setCatalogStorage, type CatalogStorage } from "@/catalog/storage";
import { photo } from "@/catalog/stored-edit.fixtures";
import { normalizeParams } from "@/catalog/types";
import { ESSENTIAL_ADJUSTMENTS } from "@/extensions/essential-params";
import { registerProcessingStage, registerThumbnailFinisher, unregisterExtension } from "@/extensions/registry";
import { useRunningPlugins } from "@/extensions/running-plugins";
import { previewShowsEdit } from "@/hooks/preview-shows-edit";
import { essentialStages } from "@/rendering/webgl/essential-stages.fixtures";
import { useCatalogStore } from "./catalog-store";
import { useDevelopStore } from "./develop-store";
import { refreshStoredThumbnails, regenerateEditedThumbnail } from "./edited-thumbnail";
import { FINISH_TIMEOUT_MS } from "./finish-preview";
import { previewIsWanted } from "./framed-preview";
import { useSettings } from "./settings-store";

const EXT = "acme";
const BAG = { "acme.look": 1 };
const ASSHOT = 5000;
const CROP_STAGE = essentialStages().find((s) => s.id === "safelight.crop.geometry")!;

const look = (exposure = 1): DevelopParams => normalizeParams({ exposure });
/** Every chain under way run to its next timer; reading a blob takes real turns. */
async function settle(): Promise<void> {
  for (let i = 0; i < 20; i++) await new Promise((resolve) => setImmediate(resolve));
}
const shown = (id: string) => useCatalogStore.getState().photos.find((p) => p.id === id);
const shownText = async (id: string) => shown(id)?.thumbnailBlob?.text();
const wants = (id: string, params = look(), paramBag: Record<string, unknown> = BAG) => {
  const p = shown(id);
  return p !== undefined && previewIsWanted(p, { params, paramBag, historyIndex: 1 });
};

/** `ms` go by. */
async function pass(ms: number): Promise<void> {
  await settle();
  await vi.advanceTimersByTimeAsync(ms);
  await settle();
}

type Finish = ThumbnailFinisherContribution["finish"];

function register(finish: Finish, over: Partial<ThumbnailFinisherContribution> = {}) {
  const calls: Parameters<Finish>[] = [];
  registerThumbnailFinisher(EXT, {
    id: "acme.look",
    describe: ({ paramBag }) => (paramBag["acme.look"] === undefined ? null : String(paramBag["acme.look"])),
    finish: (...args) => {
      calls.push(args);
      return finish(...args);
    },
    ...over,
  });
  return calls;
}

const framed: Finish = async ({ width, height }) => ({ data: new Uint8ClampedArray((width + 2) * (height + 2) * 4).fill(9), width: width + 2, height: height + 2 });
const never: Finish = () => new Promise(() => {});

let writes: (string | undefined)[];
const edits = new Map<string, EditState>();
const storage: CatalogStorage = {
  putPhoto: async (p) => void writes.push(p.previewEdit),
  putPhotos: async () => {},
  deletePhotos: async () => {},
  getEditState: async (id) => edits.get(id),
  putEditState: async () => {},
  putEditStates: async () => {},
};
const saveEdit = (id: string, params = look(), paramBag: Record<string, unknown> = BAG) =>
  edits.set(id, { photoId: id, currentIndex: 1, stack: [{ timestamp: 0, label: "Original", params: normalizeParams({}) }, { timestamp: 1, label: "Edit", params, paramBag }] });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  vi.stubGlobal("BroadcastChannel", class { postMessage() {} addEventListener() {} removeEventListener() {} });
  vi.spyOn(console, "warn").mockImplementation(() => {});
  writes = [];
  edits.clear();
  setCatalogStorage(storage);
  useRunningPlugins.setState({ ids: ESSENTIAL_ADJUSTMENTS.map((e) => e.id) });
  useCatalogStore.setState({ photos: ["a", "b", "c"].map((id) => ({ ...photo(id), thumbnailBlob: new Blob(["old"]) })) });
  useDevelopStore.setState({ photoId: null });
  bridge.quiet = Promise.resolve();
  bridge.renderThumbnailFromSource.mockReset();
  bridge.renderThumbnailFromSource.mockImplementation(async ({ lossless }) =>
    lossless ? new Blob([JSON.stringify({ data: [5, 5, 5, 255], width: 1, height: 1 })]) : new Blob(["plain"]),
  );
});

afterEach(() => {
  unregisterExtension(EXT);
  unregisterExtension("safelight.crop");
  useSettings.setState({ thumbnailCrop: "result" });
  setCatalogStorage(null);
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("a photo an extension finishes", () => {
  it("shows the finished picture, at its own size, in one step", async () => {
    const calls = register(framed);
    await regenerateEditedThumbnail("a", look(), ASSHOT, BAG);
    await settle();
    expect(await shownText("a")).toBe("finished 3x3 9");
    expect(writes).toHaveLength(1);
    expect(calls[0][0]).toMatchObject({ width: 1, height: 1 });
    expect(calls[0][1].photo.id).toBe("a");
    expect(calls[0][1].edit).toMatchObject({ params: { exposure: 1 }, paramBag: BAG });
    expect(wants("a")).toBe(true);
  });

  it("is still a preview of its edit, which Develop shows as the photo opens", async () => {
    register(framed);
    await regenerateEditedThumbnail("a", look(), ASSHOT, BAG);
    await settle();
    const stored = shown("a") as CatalogPhoto;
    expect(stored.previewEdit).not.toBe(editFingerprint(look(), BAG));
    expect(previewShowsEdit(stored, { params: look(), paramBag: BAG, historyIndex: 1 })).toBe(true);
    expect(previewShowsEdit(stored, { params: look(2), paramBag: BAG, historyIndex: 1 })).toBe(false);
  });

  it("is drawn and stored as before when the extension has no part in it", async () => {
    const calls = register(framed);
    await regenerateEditedThumbnail("a", look(), ASSHOT, {});
    expect(calls).toHaveLength(0);
    expect(bridge.renderThumbnailFromSource).toHaveBeenCalledTimes(1);
    expect(bridge.renderThumbnailFromSource.mock.calls[0][0].quality).toBe(0.8);
    expect(writes).toEqual([editFingerprint(look(), {})]);
  });

  it("is wanted again when what the extension would do changes, or it goes", async () => {
    let size = "small";
    register(framed, { describe: () => size });
    await regenerateEditedThumbnail("a", look(), ASSHOT, BAG);
    await settle();
    expect(wants("a")).toBe(true);
    size = "large";
    expect(wants("a")).toBe(false);
    size = "small";
    unregisterExtension(EXT);
    expect(wants("a")).toBe(false);
  });

  it("goes through every finisher in turn, each on what the one before made", async () => {
    register(async (p) => void p.data.fill(7));
    registerThumbnailFinisher(EXT, { id: "acme.second", describe: () => "x", finish: async ({ data, width, height }) => ({ data: data.map((v) => v + 1), width, height }) });
    await regenerateEditedThumbnail("a", look(), ASSHOT, BAG);
    await settle();
    expect(await shownText("a")).toBe("finished 1x1 8");
  });

  it("starts from the crop's result where the grid shows cropped photos whole", async () => {
    registerProcessingStage("safelight.crop", CROP_STAGE);
    useSettings.setState({ thumbnailCrop: "frame" });
    const cropped = normalizeParams({ crop: { x: 0.1, y: 0.1, width: 0.5, height: 0.5 } });
    register(framed);
    await regenerateEditedThumbnail("a", cropped, ASSHOT, BAG);
    await settle();
    const given = bridge.renderThumbnailFromSource.mock.calls.find(([r]) => r.lossless)?.[0];
    expect(given?.params.crop).toEqual(cropped.crop);
    expect(shown("a")?.previewEdit).not.toContain("|crop:");
    expect(wants("a", cropped)).toBe(true);
  });

  it("is finished before its project is left", async () => {
    register(framed);
    const put = vi.fn<(p: CatalogPhoto) => Promise<void>>(async () => {});
    const left = shown("a") as CatalogPhoto;
    useCatalogStore.setState({ photos: [] });
    await regenerateEditedThumbnail("a", look(), ASSHOT, BAG, { photo: left, storage: { ...storage, putPhoto: put } });
    expect(await put.mock.calls[0][0].thumbnailBlob?.text()).toBe("finished 3x3 9");
  });

  it("is finished anew once it is turned", async () => {
    saveEdit("a");
    const calls = register(framed);
    await regenerateEditedThumbnail("a", look(), ASSHOT, BAG);
    await settle();
    await useCatalogStore.getState().rotatePhotos(["a"], 90);
    await settle();
    await settle();
    expect(calls).toHaveLength(2);
    expect(wants("a")).toBe(true);
  });
});

describe("a finisher that fails", () => {
  const failing: [string, Finish][] = [
    ["throws", () => { throw new Error("no"); }],
    ["rejects", async () => { throw new Error("no"); }],
    ["hands back no picture", async () => ({ data: new Uint8ClampedArray(3), width: 1, height: 1 })],
    ["fails halfway through changing the picture", async (p) => { p.data.fill(0); throw new Error("no"); }],
  ];
  it.each(failing)("leaves the plain preview, by its plain name, when it %s", async (_how, finish) => {
    register(finish);
    await regenerateEditedThumbnail("a", look(), ASSHOT, BAG);
    await settle();
    expect(await shownText("a")).toBe("plain");
    expect(shown("a")?.previewEdit).toBe(editFingerprint(look(), BAG));
  });

  it("isn't asked again for the same look, and is for another or once registered again", async () => {
    saveEdit("a");
    const calls = register(async () => { throw new Error("no"); });
    await regenerateEditedThumbnail("a", look(), ASSHOT, BAG);
    await settle();
    expect(wants("a")).toBe(true);
    refreshStoredThumbnails(["a"]);
    await settle();
    expect(calls).toHaveLength(1);

    expect(wants("a", look(2))).toBe(false);
    await regenerateEditedThumbnail("a", look(2), ASSHOT, BAG);
    await settle();
    expect(calls).toHaveLength(2);

    register(framed);
    expect(wants("a", look(2))).toBe(false);
  });

  it("doesn't keep another's part out", async () => {
    register(async () => { throw new Error("no"); });
    registerThumbnailFinisher(EXT, { id: "acme.second", describe: () => "x", finish: framed });
    await regenerateEditedThumbnail("a", look(), ASSHOT, BAG);
    await settle();
    expect(await shownText("a")).toBe("finished 3x3 9");
    expect(wants("a")).toBe(true);
  });

  it("shows the plain preview while it works long, and for good once its time is up", async () => {
    const calls = register((_p, { signal }) => new Promise((_resolve, reject) => signal.addEventListener("abort", () => reject(new Error("stopped")))));
    await regenerateEditedThumbnail("a", look(), ASSHOT, BAG);
    await pass(1000);
    expect(await shownText("a")).toBe("old");
    await pass(1500);
    expect(await shownText("a")).toBe("plain");
    await pass(FINISH_TIMEOUT_MS);
    expect(calls[0][1].signal.aborted).toBe(true);
    expect(writes).toHaveLength(1);
    expect(wants("a")).toBe(true);
    await regenerateEditedThumbnail("b", look(), ASSHOT, BAG);
    await settle();
    expect(calls).toHaveLength(2);
    await pass(FINISH_TIMEOUT_MS);
  });

  it("keeps showing the earlier edit with its part while the next is finished, but not for long", async () => {
    let finish = framed;
    register((...args) => finish(...args));
    await regenerateEditedThumbnail("a", look(), ASSHOT, BAG);
    await settle();
    finish = (_p, { signal }) => new Promise((_resolve, reject) => signal.addEventListener("abort", () => reject(new Error("stopped"))));
    await regenerateEditedThumbnail("a", look(2), ASSHOT, BAG);
    await pass(5000);
    expect(await shownText("a")).toBe("finished 3x3 9");
    await pass(6000);
    expect(await shownText("a")).toBe("plain");
    await pass(FINISH_TIMEOUT_MS);
  });

  it("is asked for nothing more while it goes on after being told to stop", async () => {
    const calls = register(never);
    await regenerateEditedThumbnail("a", look(), ASSHOT, BAG);
    await pass(FINISH_TIMEOUT_MS);
    await pass(3000);
    await regenerateEditedThumbnail("b", look(), ASSHOT, BAG);
    await settle();
    expect(calls).toHaveLength(1);
    expect(await shownText("b")).toBe("plain");
    expect(wants("b")).toBe(true);
  });
});

describe("when the work runs", () => {
  /** A finisher whose photos are finished by hand, in the order they came. */
  function byHand() {
    const open: { id: string; signal: AbortSignal; done: () => void }[] = [];
    register(({ width, height, data }, { photo: p, signal }) =>
      new Promise((resolve, reject) => {
        signal.addEventListener("abort", () => reject(new Error("stopped")));
        open.push({ id: p.id, signal, done: () => resolve({ data, width, height }) });
      }));
    return open;
  }

  it("waits for Develop to be still", async () => {
    let still = (): void => {};
    bridge.quiet = new Promise((resolve) => (still = resolve));
    const calls = register(framed);
    await regenerateEditedThumbnail("a", look(), ASSHOT, BAG);
    await settle();
    expect(calls).toHaveLength(0);
    still();
    await settle();
    expect(calls).toHaveLength(1);
  });

  it("takes one photo at a time, the one open in Develop first", async () => {
    const open = byHand();
    for (const id of ["a", "b", "c"]) await regenerateEditedThumbnail(id, look(), ASSHOT, BAG);
    await settle();
    expect(open.map((o) => o.id)).toEqual(["a"]);
    useDevelopStore.setState({ photoId: "c" });
    open[0].done();
    await settle();
    expect(open.map((o) => o.id)).toEqual(["a", "c"]);
    open[1].done();
    await settle();
    expect(open.map((o) => o.id)).toEqual(["a", "c", "b"]);
    open[2].done();
    await settle();
    expect(wants("a") && wants("b") && wants("c")).toBe(true);
  });

  it("stops for a change in Develop, and starts over after", async () => {
    const open = byHand();
    await regenerateEditedThumbnail("a", look(), ASSHOT, BAG);
    await settle();
    useDevelopStore.setState({ params: look(3) });
    await settle();
    expect(open[0].signal.aborted).toBe(true);
    expect(open).toHaveLength(2);
    open[1].done();
    await settle();
    expect(wants("a")).toBe(true);
  });

  it("drops what it was doing for a newer edit of the photo", async () => {
    const open = byHand();
    await regenerateEditedThumbnail("a", look(), ASSHOT, BAG);
    await settle();
    await regenerateEditedThumbnail("a", look(2), ASSHOT, BAG);
    await settle();
    expect(open[0].signal.aborted).toBe(true);
    open[1].done();
    await settle();
    expect(writes).toHaveLength(1);
    expect(wants("a", look(2))).toBe(true);
  });

  it("doesn't draw a photo again whose preview is being finished", async () => {
    saveEdit("a");
    const open = byHand();
    await regenerateEditedThumbnail("a", look(), ASSHOT, BAG);
    await pass(2500);
    expect(await shownText("a")).toBe("plain");
    expect(wants("a")).toBe(true);
    refreshStoredThumbnails(["a"]);
    await settle();
    expect(open).toHaveLength(1);
  });

  it("writes nothing into a project opened meanwhile", async () => {
    const open = byHand();
    await regenerateEditedThumbnail("a", look(), ASSHOT, BAG);
    await settle();
    setCatalogStorage({ ...storage });
    open[0].done();
    await settle();
    expect(writes).toEqual([]);
  });
});
