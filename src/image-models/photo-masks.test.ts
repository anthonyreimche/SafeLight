// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// api.imageModels.photoMask: a model's mask for a photo, made once per model
// and photo source for every extension that asks, kept with the photo, and
// asked for again when it was made from the camera preview or its model's
// file arrives.

import { describe, expect, it, vi } from "vitest";
import type { ImageModelSpec } from "@/extensions/api/image-models";
import { MAX_MASKS_PER_PHOTO, createPhotoMasks, type PhotoMaskDeps, type Owner } from "./photo-masks";
import { unpackMasks } from "./kept-masks";
import { checkedModel } from "./spec";

const SHA = "d39b897ceb16ae654c1731f3dba0cf9b368d9cae74b5a57459b455cc8bfec402";
const MODEL: ImageModelSpec = {
  url: "https://huggingface.co/m/resolve/abc/model.onnx",
  sha256: SHA,
  name: "Subject model",
  inputSize: 1024,
  mean: [0.485, 0.456, 0.406],
  std: [0.229, 0.224, 0.225],
  activation: "sigmoid",
};
const OTHER: ImageModelSpec = { ...MODEL, sha256: "a".repeat(64), name: "Sky model" };
const SUBJECT: Owner = { id: "select-subject", folder: "select-subject" };
const BACKGROUND: Owner = { id: "select-background", folder: "select-background" };

interface Photo {
  id: string;
  relPath: string;
  fileSize: number;
  rotation: number;
  copyOf?: string;
}

function harness(opts: { photos?: Photo[]; open?: string | null; final?: boolean; files?: "ready" | "missing"; kept?: Map<string, Uint8Array> } = {}) {
  const photos = opts.photos ?? [{ id: "p1", relPath: "a/1.NEF", fileSize: 10, rotation: 0 }];
  const kept = opts.kept ?? new Map<string, Uint8Array>();
  const state = { open: opts.open ?? null, final: opts.final ?? true, files: opts.files ?? "ready" };
  const sourceListeners = new Set<(photoId: string) => void>();
  const fileListeners = new Set<(sha256: string) => void>();
  let release: (() => void) | null = null;
  const gate = { held: false };
  const run = vi.fn(async (_model: ReturnType<typeof checkedModel>, load: () => Promise<ArrayBuffer>, frame: { width: number; height: number }) => {
    await load();
    if (gate.held) await new Promise<void>((r) => (release = r));
    return { width: frame.width, height: frame.height, data: new Uint8Array(frame.width * frame.height).fill(200) };
  });
  const deps: PhotoMaskDeps = {
    photo: (id) => photos.find((p) => p.id === id),
    frame: vi.fn(async (photoId: string) => ({
      rgba: new Uint8ClampedArray(4 * 8 * 4),
      width: 8,
      height: 4,
      final: photoId === state.open ? state.final : true,
    })),
    fileStatus: vi.fn(async () => state.files),
    loadFile: vi.fn(async () => new ArrayBuffer(8)),
    run,
    readKept: vi.fn(async (photoId: string) => kept.get(photoId) ?? null),
    writeKept: vi.fn((photoId: string, bytes: Uint8Array) => void kept.set(photoId, bytes)),
    refresh: vi.fn(),
    onSourceArrived: (listener) => {
      sourceListeners.add(listener);
      return () => sourceListeners.delete(listener);
    },
    onFileReady: (listener) => {
      fileListeners.add(listener);
      return () => fileListeners.delete(listener);
    },
  };
  const masks = createPhotoMasks(deps);
  return {
    masks,
    deps,
    run,
    kept,
    state,
    hold: () => (gate.held = true),
    release: () => {
      gate.held = false;
      release?.();
    },
    sourceArrived: (photoId: string) => sourceListeners.forEach((l) => l(photoId)),
    fileReady: (sha: string) => fileListeners.forEach((l) => l(sha)),
  };
}

const settle = () => new Promise((r) => setTimeout(r, 0));

describe("photoMask", () => {
  it("runs the model once when two extensions ask for the same photo at once, each getting a copy", async () => {
    const h = harness();
    h.hold();
    const a = h.masks.photoMask(SUBJECT, "p1", MODEL);
    const b = h.masks.photoMask(BACKGROUND, "p1", MODEL);
    await settle();
    h.release();
    const [ma, mb] = await Promise.all([a, b]);
    expect(h.run).toHaveBeenCalledTimes(1);
    expect(ma).toMatchObject({ width: 8, height: 4, final: true });
    expect(ma!.data).toEqual(mb!.data);
    expect(ma!.data).not.toBe(mb!.data);
  });

  it("answers from memory after that, and from the photo's kept masks in a new session", async () => {
    const h = harness();
    await h.masks.photoMask(SUBJECT, "p1", MODEL);
    await h.masks.photoMask(BACKGROUND, "p1", MODEL);
    expect(h.run).toHaveBeenCalledTimes(1);
    await vi.waitFor(() => expect(h.kept.has("p1")).toBe(true));
    const later = harness({ kept: h.kept, files: "missing" });
    const mask = await later.masks.photoMask(BACKGROUND, "p1", MODEL);
    expect(mask).toMatchObject({ width: 8, height: 4, final: true });
    expect(later.run).not.toHaveBeenCalled();
  });

  it("keeps every model's mask for the photo", async () => {
    const h = harness();
    await h.masks.photoMask(SUBJECT, "p1", MODEL);
    await vi.waitFor(() => expect(h.kept.has("p1")).toBe(true));
    await h.masks.photoMask(SUBJECT, "p1", OTHER);
    await vi.waitFor(async () => expect((await unpackMasks(h.kept.get("p1")!))?.length).toBe(2));
    const later = harness({ kept: h.kept, files: "missing" });
    await expect(later.masks.photoMask(SUBJECT, "p1", MODEL)).resolves.not.toBeNull();
    await expect(later.masks.photoMask(SUBJECT, "p1", OTHER)).resolves.not.toBeNull();
  });

  it("is shared by a virtual copy and made again for a replaced file", async () => {
    const h = harness({
      photos: [
        { id: "p1", relPath: "a/1.NEF", fileSize: 10, rotation: 0 },
        { id: "p2", relPath: "a/1.NEF", fileSize: 10, rotation: 0, copyOf: "p1" },
      ],
    });
    await h.masks.photoMask(SUBJECT, "p1", MODEL);
    await h.masks.photoMask(SUBJECT, "p2", MODEL);
    expect(h.run).toHaveBeenCalledTimes(1);
    const changed = harness({ photos: [{ id: "p1", relPath: "a/1.NEF", fileSize: 11, rotation: 0 }], kept: h.kept });
    await changed.masks.photoMask(SUBJECT, "p1", MODEL);
    expect(changed.run).toHaveBeenCalledTimes(1);
  });

  it("is null for a photo the catalogue doesn't hold", async () => {
    const h = harness();
    await expect(h.masks.photoMask(SUBJECT, "nope", MODEL)).resolves.toBeNull();
    expect(h.run).not.toHaveBeenCalled();
  });

  it("is null while the extension's copy of the model isn't downloaded, and asks again once it is", async () => {
    const h = harness({ files: "missing" });
    await expect(h.masks.photoMask(BACKGROUND, "p1", MODEL)).resolves.toBeNull();
    expect(h.deps.fileStatus).toHaveBeenCalledWith(BACKGROUND, expect.objectContaining({ sha256: SHA }));
    expect(h.run).not.toHaveBeenCalled();
    h.fileReady("b".repeat(64));
    expect(h.deps.refresh).not.toHaveBeenCalled();
    h.fileReady(SHA);
    expect(h.deps.refresh).toHaveBeenCalledWith(BACKGROUND);
    h.fileReady(SHA);
    expect(h.deps.refresh).toHaveBeenCalledTimes(1);
  });

  it("doesn't keep a mask made from the camera preview, and asks again once the photo's own source arrives", async () => {
    const h = harness({ open: "p1", final: false });
    const preview = await h.masks.photoMask(SUBJECT, "p1", MODEL);
    expect(preview).toMatchObject({ final: false });
    await settle();
    expect(h.deps.writeKept).not.toHaveBeenCalled();
    h.sourceArrived("p2");
    expect(h.deps.refresh).not.toHaveBeenCalled();
    h.state.final = true;
    h.sourceArrived("p1");
    expect(h.deps.refresh).toHaveBeenCalledWith(SUBJECT);
    const final = await h.masks.photoMask(SUBJECT, "p1", MODEL);
    expect(final).toMatchObject({ final: true });
    expect(h.run).toHaveBeenCalledTimes(2);
  });

  it("stops waiting when the asker aborts, and the run goes on for the next one", async () => {
    const h = harness();
    h.hold();
    const ac = new AbortController();
    const first = h.masks.photoMask(SUBJECT, "p1", MODEL, { signal: ac.signal });
    await settle();
    ac.abort();
    await expect(first).rejects.toMatchObject({ name: "AbortError" });
    const next = h.masks.photoMask(BACKGROUND, "p1", MODEL);
    h.release();
    await expect(next).resolves.not.toBeNull();
    expect(h.run).toHaveBeenCalledTimes(1);
  });

  it("says why when the model can't run, and tries again on the next ask", async () => {
    const h = harness();
    h.run.mockRejectedValueOnce(new Error("“Subject model” needs a graphics card Safelight can use."));
    await expect(h.masks.photoMask(SUBJECT, "p1", MODEL)).rejects.toThrow("graphics card");
    await expect(h.masks.photoMask(SUBJECT, "p1", MODEL)).resolves.not.toBeNull();
  });

  it("checks the model before anything else", async () => {
    const h = harness();
    await expect(h.masks.photoMask(SUBJECT, "p1", { ...MODEL, inputSize: 7 })).rejects.toThrow(TypeError);
  });

  it("keeps a mask per way of reading the photo, so two readings of one file don't make each other again", async () => {
    const h = harness();
    const SMALL: ImageModelSpec = { ...MODEL, inputSize: 512 };
    for (const spec of [MODEL, SMALL, MODEL, SMALL]) await h.masks.photoMask(SUBJECT, "p1", spec);
    expect(h.run).toHaveBeenCalledTimes(2);
  });

  it("holds and keeps at most a few masks a photo, the newest", async () => {
    const h = harness();
    const sizes = [128, 256, 384, 512, 640, 768];
    for (const inputSize of sizes) await h.masks.photoMask(SUBJECT, "p1", { ...MODEL, inputSize });
    await settle();
    await vi.waitFor(async () => expect((await unpackMasks(h.kept.get("p1")!))?.length).toBe(MAX_MASKS_PER_PHOTO));
    await h.masks.photoMask(SUBJECT, "p1", { ...MODEL, inputSize: 768 });
    expect(h.run).toHaveBeenCalledTimes(sizes.length);
    await h.masks.photoMask(SUBJECT, "p1", { ...MODEL, inputSize: 128 });
    expect(h.run).toHaveBeenCalledTimes(sizes.length + 1);
  });

  it("never drops another model's kept mask when a slow run finishes after its photo was let go", async () => {
    const photos = Array.from({ length: 10 }, (_, i) => ({ id: `p${i + 1}`, relPath: `a/${i + 1}.NEF`, fileSize: 10, rotation: 0 }));
    const h = harness({ photos });
    let release = () => {};
    const gate = new Promise<void>((r) => (release = r));
    h.run.mockImplementationOnce(async (_m, load, frame) => {
      await load();
      await gate;
      return { width: frame.width, height: frame.height, data: new Uint8Array(frame.width * frame.height).fill(200) };
    });
    const slow = h.masks.photoMask(SUBJECT, "p1", MODEL);
    await settle();
    for (const p of photos.slice(1)) await h.masks.photoMask(SUBJECT, p.id, MODEL);
    await h.masks.photoMask(SUBJECT, "p1", OTHER);
    await vi.waitFor(async () => expect((await unpackMasks(h.kept.get("p1")!))?.length).toBe(1));
    release();
    await slow;
    await vi.waitFor(async () => expect((await unpackMasks(h.kept.get("p1")!))?.map((m) => m.sha256).sort()).toEqual([OTHER.sha256, SHA].sort()));
  });

  it("runs again on the photo's own source when it arrives during a run on the camera preview", async () => {
    const h = harness({ open: "p1", final: false });
    h.hold();
    const asked = h.masks.photoMask(SUBJECT, "p1", MODEL);
    await settle();
    h.state.final = true;
    h.sourceArrived("p1");
    h.release();
    await expect(asked).resolves.toMatchObject({ final: true });
    expect(h.run).toHaveBeenCalledTimes(2);
    await vi.waitFor(() => expect(h.kept.has("p1")).toBe(true));
  });

  it("starts nothing for an asker whose signal was aborted already", async () => {
    const h = harness();
    h.run.mockRejectedValueOnce(new Error("late"));
    const ac = new AbortController();
    ac.abort();
    await expect(h.masks.photoMask(SUBJECT, "p1", MODEL, { signal: ac.signal })).rejects.toMatchObject({ name: "AbortError" });
    await settle();
    expect(h.deps.frame).not.toHaveBeenCalled();
    expect(h.run).not.toHaveBeenCalled();
  });
});
