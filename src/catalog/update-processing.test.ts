// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Update processing for a Library selection: a photo whose stored edit is on the
// older processing gets one appended step that raises only the version, and a
// photo that is already current or was never edited is left untouched. The whole
// selection is stored in one catalogue write.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/state/broadcast", () => ({
  broadcast: vi.fn(),
  onBroadcast: () => () => {},
  WINDOW_ID: "test-window",
}));
vi.mock("@/state/edited-thumbnail", () => ({ regenerateEditedThumbnail: vi.fn(), refreshStoredThumbnails: vi.fn() }));

import { updateProcessing } from "./update-processing";
import { installMemoryStorage, legacySnapshot, photo, snapshot } from "./stored-edit.fixtures";
import { setCatalogStorage } from "./storage";
import {
  CURRENT_PROCESS_VERSION,
  LEGACY_PROCESS_VERSION,
  type CatalogPhoto,
  type EditSnapshot,
  type EditState,
} from "./types";
import { broadcast } from "@/state/broadcast";
import { refreshStoredThumbnails } from "@/state/edited-thumbnail";
import { useCatalogStore } from "@/state/catalog-store";
import { useDevelopStore } from "@/state/develop-store";
import { registerCatalogHooks, useRegistry } from "@/extensions/registry";
import type { CatalogHooksContribution } from "@/extensions/types";

type EditCommitCtx = Parameters<NonNullable<CatalogHooksContribution["onEditCommit"]>>[0];

const PHOTO = "photo-1";
const BAG = { "ext.stage.amount": 40 };

const edit = (stack: EditSnapshot[], currentIndex: number, photoId = PHOTO): EditState => ({
  photoId,
  stack,
  currentIndex,
});
const olderSnapshot = (label: string, exposure: number, bag?: Record<string, unknown>) =>
  snapshot(label, { exposure, processVersion: LEGACY_PROCESS_VERSION }, bag);
const labelsOf = (stack: EditSnapshot[]) => stack.map((s) => s.label);

// zustand keeps the actions in state, so the pristine object doubles as the
// reset baseline (nothing mutates it in place).
const INITIAL = useDevelopStore.getState();

beforeEach(() => {
  useDevelopStore.setState(INITIAL, true);
  useCatalogStore.setState({ photos: [photo(PHOTO)] });
});

afterEach(() => setCatalogStorage(null));

describe("updateProcessing", () => {
  it("appends one step that raises only the version, with the cursor on it", async () => {
    const stored = edit([olderSnapshot("Original", 0), olderSnapshot("Exposure", 1, BAG)], 1);
    const { written } = installMemoryStorage(stored);

    expect(await updateProcessing([PHOTO])).toBe(1);

    expect(written).toHaveLength(1);
    const { stack, currentIndex } = written[0];
    expect(labelsOf(stack)).toEqual(["Original", "Exposure", "Update processing"]);
    expect(currentIndex).toBe(2);
    expect(stack.slice(0, 2)).toEqual(stored.stack);
    expect(stack[2].params).toEqual({
      ...stored.stack[1].params,
      processVersion: CURRENT_PROCESS_VERSION,
    });
    expect(stack[2].paramBag).toEqual(BAG);
  });

  it("reads an edit that stores no version as the older processing", async () => {
    const { written } = installMemoryStorage(
      edit([legacySnapshot("Exposure", { exposure: 1 })], 0),
    );

    expect(await updateProcessing([PHOTO])).toBe(1);

    const top = written[0].stack[1];
    expect(top.label).toBe("Update processing");
    expect(top.params.exposure).toBe(1);
    expect(top.params.processVersion).toBe(CURRENT_PROCESS_VERSION);
  });

  it("works from the snapshot under the cursor and drops what lies past it", async () => {
    const { written } = installMemoryStorage(
      edit(
        [olderSnapshot("First", 0.25), olderSnapshot("Second", 0.5), olderSnapshot("Third", 0.75)],
        1,
      ),
    );

    await updateProcessing([PHOTO]);

    const { stack, currentIndex } = written[0];
    expect(labelsOf(stack)).toEqual(["First", "Second", "Update processing"]);
    expect(stack[2].params.exposure).toBe(0.5);
    expect(currentIndex).toBe(2);
  });

  it.each([
    { cursor: 1, on: "the current processing", outcome: "leaves it alone", changed: 0 },
    { cursor: 0, on: "the older processing", outcome: "updates it", changed: 1 },
  ])("a cursor on $on $outcome", async (row) => {
    const { written } = installMemoryStorage(
      edit([olderSnapshot("Older", 0.5), snapshot("Updated", { exposure: 0.5 })], row.cursor),
    );

    expect(await updateProcessing([PHOTO])).toBe(row.changed);
    expect(written).toHaveLength(row.changed);
  });

  it("leaves a current edit and a never-edited photo untouched", async () => {
    useCatalogStore.setState({ photos: [photo(PHOTO), photo("photo-2")] });
    const { written } = installMemoryStorage(edit([snapshot("Exposure", { exposure: 1 })], 0));

    expect(await updateProcessing([PHOTO, "photo-2"])).toBe(0);
    expect(written).toHaveLength(0);
  });

  it("counts only the photos it changed", async () => {
    useCatalogStore.setState({
      photos: ["a", "b", "c", "d"].map((id) => photo(id)),
    });
    const { written } = installMemoryStorage(
      edit([olderSnapshot("Exposure", 1)], 0, "a"),
      edit([snapshot("Exposure", { exposure: 1 })], 0, "b"),
      // "c" was never edited, and "gone" is not in the catalogue.
      edit([olderSnapshot("Exposure", 2)], 0, "d"),
    );

    expect(await updateProcessing(["a", "b", "c", "gone", "d"])).toBe(2);
    expect(written.map((s) => s.photoId)).toEqual(["a", "d"]);
  });

  it("does nothing for an empty selection", async () => {
    const { written } = installMemoryStorage(edit([olderSnapshot("Exposure", 1)], 0));

    expect(await updateProcessing([])).toBe(0);
    expect(written).toHaveLength(0);
  });

  it("reloads the photo open in Develop on the current processing", async () => {
    useCatalogStore.setState({
      photos: [{ ...photo(PHOTO), exif: { colorTemperature: 4300 } }],
    });
    installMemoryStorage(edit([olderSnapshot("Exposure", 1)], 0));
    await useDevelopStore.getState().loadEdit(PHOTO, 4300);
    expect(useDevelopStore.getState().params.processVersion).toBe(LEGACY_PROCESS_VERSION);

    await updateProcessing([PHOTO]);

    const develop = useDevelopStore.getState();
    expect(develop.params.processVersion).toBe(CURRENT_PROCESS_VERSION);
    expect(develop.params.exposure).toBe(1);
    expect(labelsOf(develop.history)).toEqual(["Original", "Exposure", "Update processing"]);
    expect(develop.historyIndex).toBe(2);
    expect(develop.asShotTemperature).toBe(4300);
  });
});

describe("updateProcessing — photos on the older reading of their file", () => {
  const scan = (id: string, fileReading?: number): CatalogPhoto => ({ ...photo(id), filename: `${id}.tif`, fileReading });
  const readings = () => useCatalogStore.getState().photos.map((p) => p.fileReading);

  beforeEach(() => {
    useCatalogStore.setState({ photos: [scan("a", 1), scan("b", 1), scan("c", 2)] });
    vi.mocked(refreshStoredThumbnails).mockClear();
  });

  it("reads them in full from now on, draws them again and counts each photo once", async () => {
    installMemoryStorage(edit([olderSnapshot("Exposure", 1)], 0, "a"), edit([snapshot("Exposure", {})], 0, "b"));

    expect(await updateProcessing(["a", "b", "c"])).toBe(2);

    expect(readings()).toEqual([2, 2, 2]);
    expect(refreshStoredThumbnails).toHaveBeenCalledWith(["a", "b"], { force: true });
  });

  it("can be taken back and made again, as one step", async () => {
    installMemoryStorage(edit([snapshot("Exposure", {})], 0, "a"), edit([snapshot("Exposure", {})], 0, "b"));
    await updateProcessing(["a", "b", "c"]);
    vi.mocked(refreshStoredThumbnails).mockClear();

    await useCatalogStore.getState().undoMetadata();
    expect(readings()).toEqual([1, 1, 2]);
    expect(refreshStoredThumbnails).toHaveBeenCalledWith(["a", "b"], { force: true });

    await useCatalogStore.getState().redoMetadata();
    expect(readings()).toEqual([2, 2, 2]);
  });

  it("updates the photo open in Develop the same way", async () => {
    installMemoryStorage(edit([olderSnapshot("Exposure", 1)], 0, "a"));
    await useDevelopStore.getState().loadEdit("a");

    await useDevelopStore.getState().updateProcessing();

    expect(readings()).toEqual([2, 1, 2]);
    expect(useDevelopStore.getState().params.processVersion).toBe(CURRENT_PROCESS_VERSION);
  });
});

describe("updateProcessing — one catalogue write for the selection", () => {
  const IDS = ["a", "b", "c", "d"];
  // "a" and "b" are on the older processing, "c" is current, and "d" was never edited.
  const seed = () =>
    installMemoryStorage(
      edit([olderSnapshot("Exposure", 1)], 0, "a"),
      edit([olderSnapshot("Exposure", 2)], 0, "b"),
      edit([snapshot("Exposure", { exposure: 3 })], 0, "c"),
    );

  beforeEach(() => {
    useCatalogStore.setState({ photos: IDS.map((id) => photo(id)) });
    vi.mocked(broadcast).mockClear();
  });

  afterEach(() => useRegistry.setState({ catalogHooks: {} }));

  it("stores the changed photos with one putEditStates call and no putEditState call", async () => {
    const { batches, singles } = seed();

    expect(await updateProcessing([...IDS, "gone"])).toBe(2);

    expect(batches).toHaveLength(1);
    expect(batches[0].map((state) => state.photoId)).toEqual(["a", "b"]);
    expect(singles).toHaveLength(0);
  });

  it("queues a new grid preview for each changed photo", async () => {
    seed();
    vi.mocked(refreshStoredThumbnails).mockClear();

    await updateProcessing(IDS);

    expect(refreshStoredThumbnails).toHaveBeenCalledWith(["a", "b"]);
  });

  it("runs the edit hooks and the broadcast once per changed photo", async () => {
    seed();
    const onEditCommit = vi.fn(async (_ctx: EditCommitCtx) => {});
    registerCatalogHooks("test-ext", { id: "test.hooks", onEditCommit });

    await updateProcessing(IDS);

    expect(onEditCommit.mock.calls.map(([ctx]) => ctx.photo.id)).toEqual(["a", "b"]);
    expect(broadcast).toHaveBeenCalledTimes(2);
    for (const photoId of ["a", "b"])
      expect(broadcast).toHaveBeenCalledWith({
        type: "edit-update",
        payload: { photoId },
      });
  });

  it("reloads the photo open in Develop once", async () => {
    seed();
    await useDevelopStore.getState().loadEdit("b");
    const loadEdit = vi.fn(useDevelopStore.getState().loadEdit);
    useDevelopStore.setState({ loadEdit });

    await updateProcessing(IDS);

    expect(loadEdit).toHaveBeenCalledTimes(1);
    expect(loadEdit.mock.calls[0][0]).toBe("b");
    expect(useDevelopStore.getState().params.processVersion).toBe(CURRENT_PROCESS_VERSION);
  });

  it("writes nothing when no photo changes", async () => {
    const { batches, singles } = installMemoryStorage(
      edit([snapshot("Exposure", { exposure: 3 })], 0, "c"),
    );

    expect(await updateProcessing(["c", "d"])).toBe(0);

    expect(batches).toHaveLength(0);
    expect(singles).toHaveLength(0);
  });
});
