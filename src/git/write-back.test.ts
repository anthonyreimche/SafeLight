// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Putting photos back from the project's history as ordinary changes: the
// record fields of every photo in one catalogue write and one Library undo
// step, edits through Paste Settings' path as one history step each, stored
// together, the edit exactly as the history holds it, and photos the
// catalogue doesn't show left out.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { installMemoryStorage, photo, snapshot } from "@/catalog/stored-edit.fixtures";
import { registerComputedParams, unregisterStageParams } from "@/extensions/param-registry";
import { editedAt } from "@/catalog/edit-times";
import { catalogStorage, setCatalogStorage } from "@/catalog/storage";
import type { CatalogPhoto } from "@/catalog/types";
import { useCatalogStore } from "@/state/catalog-store";
import { useDevelopStore } from "@/state/develop-store";
import { takeUndoStep } from "@/state/metadata-undo";
import type { MirrorPhoto } from "./mirror-format";
import { restorePhotos } from "./write-back";

vi.mock("@/state/edited-thumbnail", () => ({ regenerateEditedThumbnail: vi.fn(), refreshStoredThumbnails: vi.fn() }));
vi.mock("@/state/broadcast", () => ({ broadcast: vi.fn(), onBroadcast: () => () => {}, WINDOW_ID: "test-window" }));

const mirror = (id: string, over: Partial<MirrorPhoto> = {}): MirrorPhoto => ({
  format: 1,
  id,
  key: `p:${id}.NEF`,
  file: { filename: `${id}.NEF`, relPath: `${id}.NEF` },
  rating: 0,
  flag: "none",
  colorLabel: "none",
  keywords: [],
  rotation: 0,
  edit: null,
  changed: {},
  ...over,
});

let putPhotos: ReturnType<typeof vi.fn<(photos: CatalogPhoto[]) => Promise<void>>>;

beforeEach(() => {
  const edits = installMemoryStorage({ photoId: "a", currentIndex: 0, stack: [snapshot("Edit", { exposure: 1 })] });
  const storage = catalogStorage();
  putPhotos = vi.fn(async (_photos: CatalogPhoto[]) => {});
  setCatalogStorage({ ...storage, putPhotos });
  void edits;
  useCatalogStore.setState({ photos: [photo("a"), photo("b"), photo("c")] as CatalogPhoto[] });
  while (takeUndoStep()) {
    /* empty the undo stack */
  }
});

afterEach(() => setCatalogStorage(null));

describe("restoring photos", () => {
  it("writes every photo's record fields at once, as one undo step", async () => {
    const { restored } = await restorePhotos(
      [mirror("a", { rating: 3, keywords: ["fog"], stack: { id: "s", cover: true } }), mirror("b", { flag: "pick", copyName: "copy 2" })],
      "Restore from abc1234",
    );
    expect(restored.sort()).toEqual(["a", "b"]);
    expect(putPhotos).toHaveBeenCalledTimes(1);
    const photos = useCatalogStore.getState().photos;
    expect(photos.find((p) => p.id === "a")).toMatchObject({ rating: 3, keywords: ["fog"], stackId: "s", stackCover: true });
    expect(photos.find((p) => p.id === "b")).toMatchObject({ flag: "pick", copyName: "copy 2" });
    const step = takeUndoStep();
    expect(step).toMatchObject({ kind: "group", label: "Restore from abc1234" });
    expect(takeUndoStep()).toBeNull();
  });

  it("stores the edits as they were held, one step each, in one write", async () => {
    const storage = catalogStorage();
    const putEditStates = vi.spyOn(storage, "putEditStates");
    await restorePhotos(
      [
        mirror("a", { edit: { params: { exposure: 0.25, contrast: 10 }, paramBag: { "nr.amount": 5 } } }),
        mirror("b", { edit: { params: { exposure: -1 }, paramBag: {} } }),
      ],
      "Restore from abc1234",
    );
    expect(putEditStates).toHaveBeenCalledTimes(1);
    const a = await storage.getEditState("a");
    expect(a!.stack.at(-1)).toMatchObject({ label: "Restore from abc1234", params: { exposure: 0.25, contrast: 10 }, paramBag: { "nr.amount": 5 } });
    expect(a!.stack).toHaveLength(2);
    const b = await storage.getEditState("b");
    expect(b!.stack.map((s) => s.label)).toEqual(["Original", "Restore from abc1234"]);
  });

  it("takes a photo the history holds unedited back to its Original, every step kept for redo", async () => {
    const storage = catalogStorage();
    await storage.putEditStates([{ photoId: "b", currentIndex: 1, stack: [snapshot("Original", {}), snapshot("Edit", { exposure: 1 })] }]);
    await restorePhotos([mirror("b", { edit: null })], "Restore");
    const b = await storage.getEditState("b");
    expect(b!.currentIndex).toBe(0);
    expect(b!.stack).toHaveLength(2);
    expect(editedAt("b")).toBeUndefined();
  });

  it("keeps the values extensions work out for the photo, putting the commit's own settings", async () => {
    registerComputedParams("capture-sharpening", "ext.cs", ["autoRadius"]);
    try {
      const storage = catalogStorage();
      await storage.putEditStates([{ photoId: "b", currentIndex: 1, stack: [snapshot("Original", {}), snapshot("Edit", { exposure: 1 }, { "capture-sharpening.autoRadius": 1.5 })] }]);
      await restorePhotos([mirror("b", { edit: { params: { exposure: 0.25 }, paramBag: { "capture-sharpening.amount": 40 } } })], "Restore");
      expect((await storage.getEditState("b"))!.stack.at(-1)!.paramBag).toEqual({ "capture-sharpening.autoRadius": 1.5, "capture-sharpening.amount": 40 });
    } finally {
      unregisterStageParams("capture-sharpening");
    }
  });

  it("writes nothing for a photo that already holds it, and leaves out photos it doesn't show", async () => {
    const storage = catalogStorage();
    const putEditStates = vi.spyOn(storage, "putEditStates");
    const { restored, notInCatalogue } = await restorePhotos([mirror("c"), mirror("gone", { rating: 5 })], "Restore");
    expect(restored).toEqual([]);
    expect(notInCatalogue).toEqual(["gone"]);
    expect(putPhotos).not.toHaveBeenCalled();
    expect(putEditStates).not.toHaveBeenCalled();
  });
});

describe("restoring an edit from another machine", () => {
  it("stores params as they are when each holds its kind of value, and mends them when not", async () => {
    await restorePhotos([mirror("a", { edit: { params: { exposure: 0.5, contrast: 3 }, paramBag: {} } })], "Restore");
    expect((await catalogStorage().getEditState("a"))!.stack.at(-1)!.params).toEqual({ exposure: 0.5, contrast: 3 });
    await restorePhotos([mirror("b", { edit: { params: { exposure: "loud", contrast: 3 }, paramBag: {} } })], "Restore");
    const stored = (await catalogStorage().getEditState("b"))!.stack.at(-1)!.params;
    expect(typeof stored.exposure).toBe("number");
    expect(stored.contrast).toBe(3);
  });
});

describe("taking a restore back", () => {
  it("is one Library undo step, its edits included, and never an older change", async () => {
    await useCatalogStore.getState().applyFlag(["c"], "pick");
    const storage = catalogStorage();
    const before = (await storage.getEditState("a"))!;
    await restorePhotos([mirror("a", { edit: { params: { exposure: 0.25 }, paramBag: {} } })], "Restore from abc1234");
    expect((await storage.getEditState("a"))!.stack.at(-1)!.params).toEqual({ exposure: 0.25 });

    expect(await useCatalogStore.getState().undoMetadata()).toBe(true);
    await vi.waitFor(async () => expect((await storage.getEditState("a"))!.currentIndex).toBe(before.currentIndex));
    expect(useCatalogStore.getState().photos.find((p) => p.id === "c")!.flag).toBe("pick");

    expect(await useCatalogStore.getState().redoMetadata()).toBe(true);
    await vi.waitFor(async () => expect((await storage.getEditState("a"))!.stack[(await storage.getEditState("a"))!.currentIndex].params).toEqual({ exposure: 0.25 }));
  });

  it("takes a photo sent back to its Original forward again", async () => {
    const storage = catalogStorage();
    await storage.putEditStates([{ photoId: "b", currentIndex: 1, stack: [snapshot("Original", {}), snapshot("Edit", { exposure: 1 })] }]);
    await restorePhotos([mirror("b", { edit: null })], "Restore");
    expect((await storage.getEditState("b"))!.currentIndex).toBe(0);
    await useCatalogStore.getState().undoMetadata();
    await vi.waitFor(async () => expect((await storage.getEditState("b"))!.currentIndex).toBe(1));
  });
});

describe("the photo open in Develop", () => {
  it("shows the restore's step as its current one", async () => {
    const storage = catalogStorage();
    await storage.putEditStates([{ photoId: "b", currentIndex: 1, stack: [snapshot("Original", {}), snapshot("Exposure", { exposure: 0.3 })] }]);
    await useDevelopStore.getState().loadEdit("b");
    expect(useDevelopStore.getState().historyIndex).toBe(1);
    await restorePhotos([mirror("b", { edit: { params: { exposure: 0 }, paramBag: {} } })], "Restore from abc1234");
    const develop = useDevelopStore.getState();
    expect(develop.history[develop.historyIndex].label).toBe("Restore from abc1234");
    expect(develop.params.exposure).toBe(0);
  });

  it("shows the Original as current when the restore sends it back there", async () => {
    const storage = catalogStorage();
    await storage.putEditStates([{ photoId: "b", currentIndex: 1, stack: [snapshot("Original", {}), snapshot("Exposure", { exposure: 0.3 })] }]);
    await useDevelopStore.getState().loadEdit("b");
    await restorePhotos([mirror("b", { edit: null })], "Restore");
    expect(useDevelopStore.getState().historyIndex).toBe(0);
    expect(useDevelopStore.getState().params.exposure).toBe(0);
  });

  it("follows the undo of the restore", async () => {
    const storage = catalogStorage();
    await storage.putEditStates([{ photoId: "b", currentIndex: 1, stack: [snapshot("Original", {}), snapshot("Exposure", { exposure: 0.3 })] }]);
    await useDevelopStore.getState().loadEdit("b");
    await restorePhotos([mirror("b", { edit: { params: { exposure: 0 }, paramBag: {} } })], "Restore");
    await useCatalogStore.getState().undoMetadata();
    await vi.waitFor(() => expect(useDevelopStore.getState().historyIndex).toBe(1));
    expect(useDevelopStore.getState().params.exposure).toBe(0.3);
  });
});
