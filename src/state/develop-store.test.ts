// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The edit store's history contract: what loadEdit restores from a stored
// stack, what commitEdit snapshots, and how undo/redo step through it. The
// renderer broadcast and the grid-thumbnail regen are edge side effects, so
// they're stubbed and observed; catalogue persistence runs against an in-memory
// CatalogStorage, and the extension hook against a real registry entry.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./broadcast", () => ({
  broadcast: vi.fn(),
  onBroadcast: () => () => {},
  WINDOW_ID: "test-window",
}));
vi.mock("./edited-thumbnail", () => ({ regenerateEditedThumbnail: vi.fn() }));
// The live view's last render request, on the faked clock; the real bridge's
// whenRenderQuiet reads the same way.
const bridge = vi.hoisted(() => ({
  lastRequestedAt: Number.NEGATIVE_INFINITY,
  whenRenderQuiet(ms: number, signal?: AbortSignal): Promise<void> {
    return new Promise<void>((resolve) => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const check = () => {
        const wait = bridge.lastRequestedAt + ms - Date.now();
        if (wait <= 0) resolve();
        else timer = setTimeout(check, wait);
      };
      signal?.addEventListener("abort", () => {
        clearTimeout(timer);
        resolve();
      });
      check();
    });
  },
}));
vi.mock("@/rendering/render-bridge", () => ({ getRenderBridge: () => bridge }));
// Reading a RAW's pending metadata needs libraw; here it finds 7150 K, once `metadata.read` is through.
const metadata = vi.hoisted(() => ({ read: Promise.resolve(), asked: [] as string[] }));
vi.mock("@/modules/library/import-passes", () => ({
  settlePendingMetadata: async (ids: string[]) => {
    metadata.asked.push(...ids);
    await metadata.read;
    const { useCatalogStore: store } = await import("./catalog-store");
    store.setState((s) => ({
      photos: s.photos.map((p) =>
        ids.includes(p.id) && p.metadataPending ? { ...p, metadataPending: undefined, exif: { ...p.exif, colorTemperature: 7150 } } : p,
      ),
    }));
  },
}));

import { closeOpenPhoto, flushPendingThumbnails, useDevelopStore } from "./develop-store";
import { broadcast } from "./broadcast";
import { setLiveViewSource } from "@/rendering/render-bridge/live-status";
import { regenerateEditedThumbnail } from "./edited-thumbnail";
import { useCatalogStore } from "./catalog-store";
import { undoTakesMetadata } from "./metadata-undo";
import { editFingerprint } from "@/catalog/edit-fingerprint";
import { catalogStorage, setCatalogStorage } from "@/catalog/storage";
import { writeInTurn, writePending } from "@/catalog/edit-writes";
import { installMemoryStorage, photo, type MemoryEdits } from "@/catalog/stored-edit.fixtures";
import { registerCatalogHooks, registerThumbnailFinisher, unregisterExtension, useRegistry } from "@/extensions/registry";
import { noteExtensionsStarting } from "@/extensions/startup";
import { wantedPreviewEdit } from "./framed-preview";
import {
  registerStageParams,
  unregisterStageParams,
} from "@/extensions/param-registry";
import {
  CURRENT_PROCESS_VERSION,
  DEFAULT_DEVELOP_PARAMS,
  DEFAULT_MASK_PANELS,
  LEGACY_PROCESS_VERSION,
  NEUTRAL_TEMPERATURE_K,
  defaultMaskAdjustments,
  freshParams,
  normalizeParams,
} from "@/catalog/types";
import type {
  BrushDab,
  DevelopParams,
  EditSnapshot,
  EditState,
  Mask,
} from "@/catalog/types";
import type { CatalogHooksContribution } from "@/extensions/types";
import { noteDiscreteChange, recentDiscreteChange } from "@/ui/motion";
import { recentEditOf, resetRecentEdits, showRecentEditsOf } from "@/project/recent-edits";

type EditCommitCtx = Parameters<
  NonNullable<CatalogHooksContribution["onEditCommit"]>
>[0];

const PHOTO_ID = "photo-1";

const snapshot =(label: string, params: Partial<DevelopParams>): EditSnapshot => ({
  timestamp: 1_700_000_000_000,
  label,
  params: normalizeParams(params),
  paramBag: {},
});

// A snapshot written by an older build: the on-disk shape is looser than
// today's DevelopParams, which is exactly what normalizeParams exists for.
const legacySnapshot = (
  label: string,
  params: Partial<DevelopParams>,
  paramBag?: Record<string, unknown>,
): EditSnapshot => ({
  timestamp: 1_700_000_000_000,
  label,
  params: params as DevelopParams,
  paramBag,
});

const editState = (stack: EditSnapshot[], currentIndex: number): EditState => ({
  photoId: PHOTO_ID,
  stack,
  currentIndex,
});

const s = () => useDevelopStore.getState();
const params = () => s().params;
const labels = () => s().history.map((h) => h.label);

// zustand keeps the actions in state, so the pristine object doubles as the
// reset baseline (nothing mutates it in place).
const INITIAL = useDevelopStore.getState();

let storage: MemoryEdits;

beforeEach(() => {
  useDevelopStore.setState(INITIAL, true);
  useCatalogStore.setState({ photos: [photo(PHOTO_ID)] });
  storage = installMemoryStorage();
  vi.mocked(broadcast).mockClear();
  vi.mocked(regenerateEditedThumbnail).mockClear();
});

afterEach(() => {
  setCatalogStorage(null);
  useRegistry.setState({ catalogHooks: {} });
});

// A Library batch walks its photos through loadEdit and commitEdit: begun as an
// import ended, it stored 6500 K on every RAW whose metadata was still to be read (#511).
describe("loadEdit of a RAW whose white balance its import left for later", () => {
  beforeEach(() => {
    metadata.asked = [];
    metadata.read = Promise.resolve();
    useCatalogStore.setState({ photos: [{ ...photo(PHOTO_ID), metadataPending: true, exif: {} }, photo("other")] });
  });
  afterEach(() => {
    setLiveViewSource(null);
    useCatalogStore.setState({ photos: [] });
  });

  it("reads it first with no Develop view open", async () => {
    await s().loadEdit(PHOTO_ID);
    expect(s()).toMatchObject({ photoId: PHOTO_ID, asShotTemperature: 7150, params: { temperature: 7150 } });
    expect(s().history[0].params.temperature).toBe(7150);
  });

  it("gives way to a photo opened meanwhile", async () => {
    let read = (): void => {};
    metadata.read = new Promise((resolve) => (read = resolve));
    const first = s().loadEdit(PHOTO_ID);
    await s().loadEdit("other", 5000);
    read();
    await first;
    expect(s()).toMatchObject({ photoId: "other", asShotTemperature: 5000 });
  });

  it("doesn't hold up a photo Develop opens, which learns it from its decode", async () => {
    setLiveViewSource({ photoId: () => PHOTO_ID, processVersion: () => CURRENT_PROCESS_VERSION, finalSource: () => false });
    await s().loadEdit(PHOTO_ID);
    expect(metadata.asked).toEqual([]);
    expect(s().photoId).toBe(PHOTO_ID);
  });
});

describe("loadEdit", () => {
  it("seeds an untouched photo with one Original snapshot at the as-shot WB", async () => {
    await s().loadEdit(PHOTO_ID, 5200);
    expect(labels()).toEqual(["Original"]);
    expect(s().historyIndex).toBe(0);
    expect(s().asShotTemperature).toBe(5200);
    expect(params().temperature).toBe(5200);
    expect(s().canUndo()).toBe(false);
    expect(s().canRedo()).toBe(false);
  });

  it("defaults the as-shot WB to neutral when the caller omits it", async () => {
    // Documented contract, not an oversight: a caller with no EXIF temperature
    // (batch operations) gets a neutral 6500 K baseline rather than a guess.
    await s().loadEdit(PHOTO_ID);
    expect(s().asShotTemperature).toBe(NEUTRAL_TEMPERATURE_K);
    expect(params().temperature).toBe(NEUTRAL_TEMPERATURE_K);
  });

  it("carries the as-shot WB into the thumbnail regen on commit", async () => {
    await s().loadEdit(PHOTO_ID, 3200);
    s().setParam("exposure", 1);
    await s().commitEdit("Exposure");
    flushPendingThumbnails();
    expect(vi.mocked(regenerateEditedThumbnail).mock.calls[0][2]).toBe(3200);
  });

  it("restores a stored stack at its stored cursor", async () => {
    installMemoryStorage(
      editState(
        [
          snapshot("Original", { temperature: 5000 }),
          snapshot("Exposure", { temperature: 5000, exposure: 1.5 }),
          snapshot("Contrast", { temperature: 5000, exposure: 1.5, contrast: 20 }),
        ],
        1,
      ),
    );
    await s().loadEdit(PHOTO_ID, 5000);
    expect(s().historyIndex).toBe(1);
    expect(params().exposure).toBe(1.5);
    expect(params().contrast).toBe(0);
    expect(s().canUndo()).toBe(true);
    expect(s().canRedo()).toBe(true);
  });

  it("prepends an Original to a legacy stack and keeps the stored step current", async () => {
    installMemoryStorage(editState([snapshot("Exposure", { exposure: 1.5 })], 0));
    await s().loadEdit(PHOTO_ID, 4800);
    expect(labels()).toEqual(["Original", "Exposure"]);
    expect(s().historyIndex).toBe(1);
    expect(params().exposure).toBe(1.5);
    // The seeded Original is the photo's as-shot look, so undo reaches it.
    expect(s().history[0].params.temperature).toBe(4800);
    expect(s().canUndo()).toBe(true);
  });

  it("clamps a stored cursor that falls outside its stack", async () => {
    const stack = [snapshot("Original", {}), snapshot("Exposure", { exposure: 2 })];
    installMemoryStorage(editState(stack, 7));
    await s().loadEdit(PHOTO_ID);
    expect(s().historyIndex).toBe(1);
    expect(params().exposure).toBe(2);

    installMemoryStorage(editState(stack, -3));
    await s().loadEdit(PHOTO_ID);
    expect(s().historyIndex).toBe(0);
    expect(params().exposure).toBe(0);
  });

  it("opens on the newest snapshot when the stored cursor is NaN", async () => {
    const stack = [snapshot("Original", {}), snapshot("Exposure", { exposure: 2 })];
    installMemoryStorage(editState(stack, NaN));
    await s().loadEdit(PHOTO_ID);
    expect(s().historyIndex).toBe(1);
    expect(params().exposure).toBe(2);
  });

  it("opens on the newest snapshot after the seeded Original when the cursor is NaN", async () => {
    const stack = [
      snapshot("Exposure", { exposure: 1.5 }),
      snapshot("Contrast", { exposure: 1.5, contrast: 20 }),
    ];
    installMemoryStorage(editState(stack, NaN));
    await s().loadEdit(PHOTO_ID);
    expect(labels()).toEqual(["Original", "Exposure", "Contrast"]);
    expect(s().historyIndex).toBe(2);
    expect(params().contrast).toBe(20);
  });

  it("clears the previous photo's preview", async () => {
    await s().loadEdit(PHOTO_ID, 5000);
    s().setParam("masks", [brushMask()]);
    s().setPreviewParams({ exposure: 3 }, { "ext.stage.amount": 1 });

    await s().loadEdit("photo-2", 5000);
    expect(s().previewParams).toBeNull();
    expect(s().previewParamBag).toBeNull();
    expect(params().masks).toEqual([]);
  });

  it("commits the outgoing photo's uncommitted change to that photo before switching", async () => {
    await s().loadEdit(PHOTO_ID, 5000);
    s().setParam("exposure", 1);

    await s().loadEdit("photo-2", 5000);

    const outgoing = storage.written.filter((e) => e.photoId === PHOTO_ID).at(-1);
    expect(outgoing?.stack.at(-1)?.params.exposure).toBe(1);
    expect(storage.written.some((e) => e.photoId === "photo-2")).toBe(false);
    expect(s().photoId).toBe("photo-2");
    expect(params().exposure).toBe(0);
    expect(labels()).toEqual(["Original"]);
  });

  it("writes nothing for the outgoing photo when its change was committed", async () => {
    await s().loadEdit(PHOTO_ID, 5000);
    s().setParam("exposure", 1);
    await s().commitEdit("Exposure");
    const written = storage.written.length;

    await s().loadEdit("photo-2", 5000);

    expect(storage.written.length).toBe(written);
  });
});

describe("reloadEdit", () => {
  const theirs = editState([snapshot("Original", {}), snapshot("Contrast", { contrast: 40 })], 1);

  it("takes on the stored edit at once when nothing is uncommitted", async () => {
    await s().loadEdit(PHOTO_ID, 5000);
    storage = installMemoryStorage(theirs);

    await s().reloadEdit();

    expect(labels()).toEqual(["Original", "Contrast"]);
    expect(params().contrast).toBe(40);
  });

  it("keeps a change in progress, committing it on top of the stored edit", async () => {
    await s().loadEdit(PHOTO_ID, 5000);
    s().setParam("exposure", 1);
    storage = installMemoryStorage(theirs);

    await s().reloadEdit();
    expect(params().exposure).toBe(1);
    expect(labels()).toEqual(["Original", "Contrast"]);

    await s().commitEdit("Exposure");
    expect(labels()).toEqual(["Original", "Contrast", "Exposure"]);
    expect(params().exposure).toBe(1);
    expect(storage.written.at(-1)?.stack.map((h) => h.label)).toEqual([
      "Original",
      "Contrast",
      "Exposure",
    ]);
  });
});

// A catalogue whose reads of chosen photos are held back or fail, to open photos
// faster, slower or not at all.
describe("opening photos whose reads misbehave", () => {
  const reads = new Map<string, () => Promise<EditState | undefined>>();
  let writes: EditState[];

  const deferred = (id: string) => {
    let release!: (state?: EditState) => void;
    const held = new Promise<EditState | undefined>((resolve) => (release = resolve));
    reads.set(id, () => held);
    return release;
  };

  beforeEach(async () => {
    reads.clear();
    useCatalogStore.setState({ photos: [photo("A"), photo("B"), photo("C")] });
    await s().loadEdit("A", 5000);
    writes = [];
    const base = catalogStorage();
    setCatalogStorage({
      ...base,
      getEditState: (id) => {
        const held = reads.get(id);
        reads.delete(id);
        return held ? held() : base.getEditState(id);
      },
      putEditState: async (state) => {
        writes.push(state);
      },
    });
  });

  it("keeps the photo opened last when an earlier one answers after it", async () => {
    const releaseB = deferred("B");
    const opening = [s().loadEdit("B", 5000), s().loadEdit("C", 5000)];
    await opening[1];
    releaseB({
      photoId: "B",
      stack: [snapshot("Original", {}), snapshot("Contrast", { contrast: 40 })],
      currentIndex: 1,
    });
    await opening[0];

    expect(s().photoId).toBe("C");
    expect(labels()).toEqual(["Original"]);
    expect(params().contrast).toBe(0);

    s().setParam("exposure", 1);
    await s().commitEdit("Exposure");
    expect(writes.map((w) => w.photoId)).toEqual(["C"]);
  });

  it("commits the change left on the photo being left, whichever read answers first", async () => {
    s().setParam("exposure", 2);
    const releaseB = deferred("B");
    const opening = [s().loadEdit("B", 5000), s().loadEdit("C", 5000)];
    await opening[1];
    releaseB(undefined);
    await opening[0];

    expect(writes.map((w) => w.photoId)).toEqual(["A"]);
    expect(s().photoId).toBe("C");
  });

  it("opens a photo whose read fails as one that can't be edited", async () => {
    reads.set("C", () => Promise.reject(new Error("ENOSPC: no space left on device, open 'D:/x'")));
    s().setParam("exposure", 2);

    await s().loadEdit("C", 5000);

    expect(s().photoId).toBe("C");
    expect(s().editError).toBe("the disk is full");
    expect(writes.map((w) => w.photoId)).toEqual(["A"]);
    expect(params().exposure).toBe(0);

    writes = [];
    s().setParam("exposure", 1);
    await s().commitEdit("Exposure");
    s().undo();
    s().redo();
    expect(writes).toEqual([]);
    expect(s().history).toEqual([]);
  });

  it("opens the photo normally once its read works again", async () => {
    reads.set("C", () => Promise.reject(new Error("disk gone")));
    await s().loadEdit("C", 5000);
    reads.delete("C");

    await s().reloadEdit();

    expect(s().editError).toBeNull();
    expect(labels()).toEqual(["Original"]);
    s().setParam("exposure", 1);
    await s().commitEdit("Exposure");
    expect(writes.map((w) => w.photoId)).toEqual(["C"]);
  });

  it("clears the failure by opening another photo", async () => {
    reads.set("C", () => Promise.reject(new Error("disk gone")));
    await s().loadEdit("C", 5000);

    await s().loadEdit("B", 5000);

    expect(s().editError).toBeNull();
    expect(s().photoId).toBe("B");
  });

  it("ignores a failed read of a photo that was opened past", async () => {
    let failB!: (reason: Error) => void;
    const lateB = new Promise<EditState | undefined>((_, reject) => (failB = reject));
    reads.set("B", () => lateB);
    const opening = s().loadEdit("B", 5000);
    await s().loadEdit("C", 5000);
    failB(new Error("late"));
    await opening;

    expect(s().photoId).toBe("C");
    expect(s().editError).toBeNull();
  });

  it("drops a renewal of the history that a newer open has passed", async () => {
    s().setParam("exposure", 2);
    const slow = deferred("A");
    const renewing = s().reloadEdit();
    await s().loadEdit("A", 5000);
    slow({ photoId: "A", stack: [snapshot("Original", {}), snapshot("Stale", {})], currentIndex: 1 });
    await renewing;

    expect(labels()).not.toContain("Stale");
  });

  it("finishes opening a photo when the one being left is renewed meanwhile", async () => {
    const releaseB = deferred("B");
    const opening = s().loadEdit("B", 5000);
    await s().reloadEdit();
    releaseB({
      photoId: "B",
      stack: [snapshot("Original", {}), snapshot("Contrast", { contrast: 40 })],
      currentIndex: 1,
    });
    await opening;

    expect(s().photoId).toBe("B");
    expect(params().contrast).toBe(40);
  });
});

describe("a write that lands after another catalogue was installed", () => {
  it("is dropped by a commit, not made into the new catalogue", async () => {
    await s().loadEdit(PHOTO_ID, 5000);
    s().setParam("exposure", 1);

    const committing = s().commitEdit("Exposure");
    const afterSwap = installMemoryStorage();
    await committing;

    expect(afterSwap.written).toEqual([]);
    expect(storage.written).toEqual([]);
  });

  it("is dropped by an undo queued behind a write", async () => {
    await s().loadEdit(PHOTO_ID, 5000);
    s().setParam("exposure", 1);
    await s().commitEdit("Exposure");
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    void writeInTurn(PHOTO_ID, () => gate);

    s().undo();
    const afterSwap = installMemoryStorage();
    release();
    await vi.waitFor(() => expect(writePending(PHOTO_ID)).toBe(false));

    expect(afterSwap.written).toEqual([]);
  });
});

describe("undo when the catalogue holds fewer steps than this window", () => {
  it("shows what the catalogue holds instead of a step that was not saved", async () => {
    await s().loadEdit(PHOTO_ID, 5000);
    s().setParam("exposure", 1);
    await s().commitEdit("Exposure");
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    void writeInTurn(PHOTO_ID, () => gate);
    storage = installMemoryStorage(editState([snapshot("Original", {})], 0));

    s().undo();
    release();
    await vi.waitFor(() => expect(labels()).toEqual(["Original"]));

    expect(s().historyIndex).toBe(0);
    expect(storage.written).toEqual([]);
  });
});

// Another window writes the open photo's edit straight to the shared catalogue, and
// this window's history hasn't heard of it yet: every write here builds on what
// the catalogue holds, not on the stack held in memory.
describe("writes over another window's steps", () => {
  const storedLabels = () => storage.written.at(-1)?.stack.map((h) => h.label);

  /** This window committed Exposure; the other window then added two steps. */
  async function twoRemoteSteps(): Promise<void> {
    await s().loadEdit(PHOTO_ID, 5000);
    s().setParam("exposure", 1);
    await s().commitEdit("Exposure");
    const [original, exposure] = s().history;
    await catalogStorage().putEditState(
      editState(
        [
          original,
          exposure,
          snapshot("Shadows", { exposure: 1, shadows: 10 }),
          snapshot("Whites", { exposure: 1, shadows: 10, whites: 5 }),
        ],
        3,
      ),
    );
  }

  it("keeps both remote steps under the change committed on leaving the photo", async () => {
    await twoRemoteSteps();
    s().setParam("contrast", 30);

    await s().loadEdit("photo-2", 5000);

    expect(storedLabels()).toEqual(["Original", "Exposure", "Shadows", "Whites", "Edit"]);
    expect(storage.written.at(-1)?.stack.at(-1)?.params.contrast).toBe(30);
  });

  it("keeps the remote steps through an undo made mid-gesture", async () => {
    await twoRemoteSteps();
    s().setParam("contrast", 30);
    await s().reloadEdit();

    s().undo();

    expect(storedLabels()).toEqual(["Original", "Exposure", "Shadows", "Whites"]);
    expect(storage.written.at(-1)?.currentIndex).toBe(2);
    expect(s().historyIndex).toBe(2);
    expect(params().shadows).toBe(10);
  });

  it("keeps the remote steps through an undo queued behind a commit", async () => {
    await twoRemoteSteps();

    s().setParam("contrast", 30);
    const committing = s().commitEdit("Contrast");
    s().undo();
    await committing;
    await vi.waitFor(() => expect(storage.written.at(-1)?.currentIndex).toBe(3));

    expect(storedLabels()).toEqual(["Original", "Exposure", "Shadows", "Whites", "Contrast"]);
    expect(labels()).toEqual(["Original", "Exposure", "Shadows", "Whites", "Contrast"]);
    expect(s().historyIndex).toBe(3);
    expect(params().whites).toBe(5);
  });

  it("lands two quick commits in order, on top of the remote steps", async () => {
    await twoRemoteSteps();

    s().setParam("contrast", 30);
    const first = s().commitEdit("Contrast");
    s().setParam("saturation", 20);
    const second = s().commitEdit("Saturation");
    await Promise.all([first, second]);

    const stack = ["Original", "Exposure", "Shadows", "Whites", "Contrast", "Saturation"];
    expect(storedLabels()).toEqual(stack);
    expect(labels()).toEqual(stack);
    expect(s().historyIndex).toBe(5);
  });

  it("keeps the remote steps when the open photo reloads mid-gesture", async () => {
    await twoRemoteSteps();
    s().setParam("contrast", 30);

    await s().reloadEdit();
    expect(params().contrast).toBe(30);
    expect(labels()).toEqual(["Original", "Exposure", "Shadows", "Whites"]);
    const first = s().commitEdit("Contrast");
    s().setParam("saturation", 20);
    const second = s().commitEdit("Saturation");
    await Promise.all([first, second]);

    expect(storedLabels()).toEqual([
      "Original",
      "Exposure",
      "Shadows",
      "Whites",
      "Contrast",
      "Saturation",
    ]);
  });
});

const brushMask = (): Mask => ({
  id: "m1",
  name: "Brush",
  visible: true,
  invert: false,
  opacity: 100,
  adj: defaultMaskAdjustments(),
  panels: [...DEFAULT_MASK_PANELS],
  components: [
    {
      id: "c1",
      kind: "brush",
      mode: "add",
      invert: false,
      brush: { dabs: [], feather: 0.5 },
    },
  ],
});

const dab = (x: number): BrushDab => ({
  x,
  y: 0.5,
  radius: 0.05,
  erase: false,
  feather: 0.5,
});

describe("live edits", () => {
  beforeEach(async () => {
    await s().loadEdit(PHOTO_ID, 5000);
    vi.mocked(broadcast).mockClear();
  });

  // Every tick used to post the whole params object (brush dabs included) to
  // other windows, and the only reader re-loads the saved edit. Only commits,
  // undo/redo and stored edits announce.
  it("applies a slider tick without announcing it or writing history", () => {
    s().setParam("exposure", 1.5);
    expect(params().exposure).toBe(1.5);
    expect(s().history).toHaveLength(1);
    expect(broadcast).not.toHaveBeenCalled();
  });

  it("stays silent through a whole slider drag", () => {
    for (let i = 1; i <= 10; i++) s().setParam("exposure", i / 10);
    expect(params().exposure).toBe(1);
    expect(broadcast).not.toHaveBeenCalled();
  });

  it("stays silent for extension parameters", () => {
    s().setDynParam("ext.stage.amount", 40);
    s().setDynParams({ "ext.stage.amount": 41, "ext.stage.size": 3 });
    expect(s().paramBag).toEqual({ "ext.stage.amount": 41, "ext.stage.size": 3 });
    expect(broadcast).not.toHaveBeenCalled();
  });

  it("stays silent through ten brush dabs", () => {
    s().setParam("masks", [brushMask()]);
    for (let i = 1; i <= 10; i++) {
      const [m] = params().masks;
      const [c] = m.components;
      const brush = { ...c.brush!, dabs: [...c.brush!.dabs, dab(i / 20)] };
      s().setParam("masks", [{ ...m, components: [{ ...c, brush }] }]);
    }
    expect(params().masks[0].components[0].brush?.dabs).toHaveLength(10);
    expect(broadcast).not.toHaveBeenCalled();
  });

  it("stays silent for every mask edit", () => {
    s().setParam("masks", [brushMask()]);
    s().updateMask("m1", { visible: false });
    s().updateMaskAdj("m1", { exposure: 0.5 });
    s().updateMaskBag("m1", { "ext.stage.amount": 5 });
    s().seedMaskPanelValues("m1", ["hsl"]);
    s().clearMaskPanelValues("m1", ["hsl"]);
    expect(params().masks[0]).toMatchObject({ visible: false, bag: { "ext.stage.amount": 5 } });
    expect(params().retouch).toEqual([]);
    expect(broadcast).not.toHaveBeenCalled();
  });

  it("coalesces a whole gesture into a single history entry", async () => {
    for (const v of [0.1, 0.4, 0.9, 1.2, 1.5]) s().setParam("exposure", v);
    await s().commitEdit("Exposure");
    expect(labels()).toEqual(["Original", "Exposure"]);
    expect(s().history[1].params.exposure).toBe(1.5);
  });

  it("applies nested tone-curve edits without announcing them", () => {
    s().setToneCurve("red", [
      { x: 0, y: 0 },
      { x: 1, y: 0.8 },
    ]);
    expect(params().toneCurve.red).toHaveLength(2);
    expect(broadcast).not.toHaveBeenCalled();
    expect(s().history).toHaveLength(1);
  });

  it("announces a whole gesture once, when it commits", async () => {
    for (let i = 1; i <= 10; i++) s().setParam("exposure", i / 10);
    expect(broadcast).not.toHaveBeenCalled();
    await s().commitEdit("Exposure");
    expect(broadcast).toHaveBeenCalledTimes(1);
    expect(broadcast).toHaveBeenCalledWith({
      type: "edit-update",
      payload: { photoId: PHOTO_ID },
    });
  });

  it("announces an undo once", async () => {
    s().setParam("exposure", 1);
    await s().commitEdit("Exposure");
    vi.mocked(broadcast).mockClear();

    s().undo();
    expect(params().exposure).toBe(0);
    expect(broadcast).toHaveBeenCalledTimes(1);
    expect(broadcast).toHaveBeenCalledWith({
      type: "edit-update",
      payload: { photoId: PHOTO_ID },
    });
  });

  it("announces a redo once", async () => {
    s().setParam("exposure", 1);
    await s().commitEdit("Exposure");
    s().undo();
    vi.mocked(broadcast).mockClear();

    s().redo();
    expect(params().exposure).toBe(1);
    expect(broadcast).toHaveBeenCalledTimes(1);
  });
});

describe("commitEdit", () => {
  beforeEach(async () => {
    await s().loadEdit(PHOTO_ID, 5000);
    vi.mocked(broadcast).mockClear();
    vi.mocked(regenerateEditedThumbnail).mockClear();
  });

  it("appends a snapshot, advances the cursor, and persists the stack", async () => {
    s().setParam("exposure", 1);
    await s().commitEdit("Exposure");
    expect(s().historyIndex).toBe(1);
    expect(storage.written).toHaveLength(1);
    expect(storage.written[0].currentIndex).toBe(1);
    expect(storage.written[0].stack).toHaveLength(2);
    expect(storage.written[0].photoId).toBe(PHOTO_ID);
  });

  it("hands the committed look to the thumbnail regen and announces it", async () => {
    s().setParam("exposure", 1);
    s().setDynParam("ext.stage.amount", 40);
    await s().commitEdit("Exposure");
    flushPendingThumbnails();
    expect(regenerateEditedThumbnail).toHaveBeenCalledWith(
      PHOTO_ID,
      params(),
      5000,
      { "ext.stage.amount": 40 },
      undefined,
    );
    expect(vi.mocked(broadcast).mock.lastCall?.[0]).toEqual({
      type: "edit-update",
      payload: { photoId: PHOTO_ID },
    });
  });

  it("notes the photo among the recent edits of its project", async () => {
    resetRecentEdits();
    showRecentEditsOf({ key: "D:/Photos/Trip", name: "Trip", path: "D:/Photos/Trip" });
    s().setParam("exposure", 1);
    await s().commitEdit("Exposure");
    expect(recentEditOf(PHOTO_ID)?.photo.id).toBe(PHOTO_ID);
    resetRecentEdits();
  });

  it("emits the committed stack to catalogue extensions", async () => {
    const onEditCommit = vi.fn(async (_ctx: EditCommitCtx) => {});
    registerCatalogHooks("test-ext", { id: "test.hooks", onEditCommit });
    s().setParam("exposure", 1);
    await s().commitEdit("Exposure");
    expect(onEditCommit).toHaveBeenCalledTimes(1);
    const ctx = onEditCommit.mock.calls[0][0];
    expect(ctx.photo.id).toBe(PHOTO_ID);
    expect(ctx.editState.currentIndex).toBe(1);
    expect(ctx.editState.stack[1].params.exposure).toBe(1);
  });

  it("hands a project being left its photo and catalogue for the thumbnail refresh", async () => {
    s().setParam("exposure", 1);
    const left = useCatalogStore.getState().photos[0];
    const edited = params();
    const leftStorage = catalogStorage();
    await closeOpenPhoto(leftStorage);
    expect(regenerateEditedThumbnail).toHaveBeenCalledWith(PHOTO_ID, edited, 5000, {}, {
      photo: left,
      storage: leftStorage,
    });
  });

  it("ends the close only once the left photo's thumbnail is refreshed, so the save covers it", async () => {
    let finish = (): void => {};
    vi.mocked(regenerateEditedThumbnail).mockReturnValueOnce(new Promise<void>((r) => (finish = r)));
    s().setParam("exposure", 1);
    let closed = false;
    void closeOpenPhoto(catalogStorage())?.then(() => (closed = true));
    await new Promise((r) => setTimeout(r, 0));
    expect(regenerateEditedThumbnail).toHaveBeenCalled();
    expect(closed).toBe(false);

    finish();
    await new Promise((r) => setTimeout(r, 0));
    expect(closed).toBe(true);
  });

  describe("grid thumbnail refresh", () => {
    beforeEach(() => {
      bridge.lastRequestedAt = Number.NEGATIVE_INFINITY;
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    });
    afterEach(() => {
      flushPendingThumbnails();
      vi.useRealTimers();
    });

    async function commitExposure(value: number) {
      s().setParam("exposure", value);
      await s().commitEdit("Exposure");
    }

    it("waits for the edits to go quiet: five commits 200 ms apart render once", async () => {
      for (let i = 1; i <= 5; i++) {
        await commitExposure(i);
        await vi.advanceTimersByTimeAsync(200);
      }
      expect(regenerateEditedThumbnail).not.toHaveBeenCalled();

      await vi.advanceTimersByTimeAsync(99);
      expect(regenerateEditedThumbnail).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);

      expect(regenerateEditedThumbnail).toHaveBeenCalledTimes(1);
      expect(vi.mocked(regenerateEditedThumbnail).mock.calls[0][1].exposure).toBe(5);
    });

    it("renders 300 ms after a commit when the live view makes no more renders", async () => {
      await commitExposure(2);
      await vi.advanceTimersByTimeAsync(299);
      expect(regenerateEditedThumbnail).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      expect(regenerateEditedThumbnail).toHaveBeenCalledTimes(1);
    });

    it("waits while renders keep arriving, then renders 300 ms after the last", async () => {
      await commitExposure(2);
      for (let i = 0; i < 10; i++) {
        bridge.lastRequestedAt = Date.now();
        await vi.advanceTimersByTimeAsync(100);
      }
      expect(regenerateEditedThumbnail).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(199);
      expect(regenerateEditedThumbnail).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      expect(regenerateEditedThumbnail).toHaveBeenCalledTimes(1);
    });

    it("renders at the cap however long the live view keeps rendering", async () => {
      await commitExposure(2);
      for (let t = 0; t < 2900; t += 100) {
        bridge.lastRequestedAt = Date.now();
        await vi.advanceTimersByTimeAsync(100);
      }
      expect(regenerateEditedThumbnail).not.toHaveBeenCalled();
      bridge.lastRequestedAt = Date.now();
      await vi.advanceTimersByTimeAsync(100);
      expect(regenerateEditedThumbnail).toHaveBeenCalledTimes(1);
      for (let t = 0; t < 1000; t += 100) {
        bridge.lastRequestedAt = Date.now();
        await vi.advanceTimersByTimeAsync(100);
      }
      expect(regenerateEditedThumbnail).toHaveBeenCalledTimes(1);
    });

    it("stops polling the live view once the cap has drawn the thumbnail", async () => {
      await commitExposure(2);
      for (let t = 0; t < 3000; t += 100) {
        bridge.lastRequestedAt = Date.now();
        await vi.advanceTimersByTimeAsync(100);
      }
      expect(regenerateEditedThumbnail).toHaveBeenCalledTimes(1);
      expect(vi.getTimerCount()).toBe(0);
    });

    it("renders the look another writer stored while the wait ran", async () => {
      await commitExposure(2);
      installMemoryStorage(
        editState(
          [snapshot("Original", { temperature: 5000 }), snapshot("Other", { temperature: 5000, exposure: 7 })],
          1,
        ),
      );
      await s().reloadEdit();
      expect(regenerateEditedThumbnail).not.toHaveBeenCalled();

      await vi.advanceTimersByTimeAsync(3000);
      expect(regenerateEditedThumbnail).toHaveBeenCalledTimes(1);
      expect(vi.mocked(regenerateEditedThumbnail).mock.calls[0][1].exposure).toBe(7);
    });

    it("renders the undone look last when an undo lands while the commit's hooks run", async () => {
      let release = (): void => {};
      const slow = new Promise<void>((r) => (release = r));
      registerCatalogHooks("test-ext", { id: "test.hooks", onEditCommit: () => slow });
      s().setParam("exposure", 2);
      const committing = s().commitEdit("Exposure");
      await vi.advanceTimersByTimeAsync(0);
      s().undo();

      release();
      await committing;
      await vi.advanceTimersByTimeAsync(3000);
      expect(regenerateEditedThumbnail).toHaveBeenCalledTimes(1);
      expect(vi.mocked(regenerateEditedThumbnail).mock.calls[0][1].exposure).toBe(0);
    });

    it("renders the photo left at once when another is opened", async () => {
      useCatalogStore.setState({ photos: [photo(PHOTO_ID), photo("photo-2")] });
      await commitExposure(2);
      expect(regenerateEditedThumbnail).not.toHaveBeenCalled();

      await s().loadEdit("photo-2", 5000);

      expect(regenerateEditedThumbnail).toHaveBeenCalledTimes(1);
      const [id, rendered] = vi.mocked(regenerateEditedThumbnail).mock.calls[0];
      expect(id).toBe(PHOTO_ID);
      expect(rendered.exposure).toBe(2);
    });

    it("renders a change committed as the photo is left once, at once", async () => {
      useCatalogStore.setState({ photos: [photo(PHOTO_ID), photo("photo-2")] });
      s().setParam("exposure", 3);
      await s().loadEdit("photo-2", 5000);
      expect(regenerateEditedThumbnail).toHaveBeenCalledTimes(1);
      expect(vi.mocked(regenerateEditedThumbnail).mock.calls[0][1].exposure).toBe(3);

      await vi.advanceTimersByTimeAsync(2000);
      expect(regenerateEditedThumbnail).toHaveBeenCalledTimes(1);
    });

    it("flushes the wait as the project closes, into the catalogue being left", async () => {
      await commitExposure(2);
      const left = useCatalogStore.getState().photos[0];
      const leftStorage = catalogStorage();

      await closeOpenPhoto(leftStorage);

      expect(regenerateEditedThumbnail).toHaveBeenCalledTimes(1);
      expect(vi.mocked(regenerateEditedThumbnail).mock.calls[0][4]).toEqual({
        photo: left,
        storage: leftStorage,
      });
      await vi.advanceTimersByTimeAsync(2000);
      expect(regenerateEditedThumbnail).toHaveBeenCalledTimes(1);
    });

    it("flushes on request, as Develop is left", async () => {
      await commitExposure(2);
      flushPendingThumbnails();
      expect(regenerateEditedThumbnail).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(2000);
      expect(regenerateEditedThumbnail).toHaveBeenCalledTimes(1);
    });

    it("waits for the view to go quiet after an undo, in place of the older wait", async () => {
      await commitExposure(2);
      s().undo();
      await vi.advanceTimersByTimeAsync(299);
      expect(regenerateEditedThumbnail).not.toHaveBeenCalled();

      await vi.advanceTimersByTimeAsync(1);
      expect(regenerateEditedThumbnail).toHaveBeenCalledTimes(1);
      expect(vi.mocked(regenerateEditedThumbnail).mock.calls[0][1].exposure).toBe(0);
      await vi.advanceTimersByTimeAsync(3000);
      expect(regenerateEditedThumbnail).toHaveBeenCalledTimes(1);
    });

    it("renders once for undo steps taken 100 ms apart, with the look they end on", async () => {
      for (let i = 1; i <= 3; i++) await commitExposure(i);
      await vi.advanceTimersByTimeAsync(3000);
      vi.mocked(regenerateEditedThumbnail).mockClear();

      for (let i = 0; i < 3; i++) {
        s().undo();
        await vi.advanceTimersByTimeAsync(100);
      }
      await vi.advanceTimersByTimeAsync(3000);

      expect(regenerateEditedThumbnail).toHaveBeenCalledTimes(1);
      expect(vi.mocked(regenerateEditedThumbnail).mock.calls[0][1].exposure).toBe(0);
    });

    // SafeLight #297: a photo pasted onto in the Library kept its old preview when
    // opened in Develop and left again unchanged.
    describe("a photo opened on an edit its stored preview doesn't show", () => {
      const PASTED = "photo-2";
      const pasted = (): EditState => ({
        photoId: PASTED,
        currentIndex: 1,
        stack: [snapshot("Original", { temperature: 5000 }), snapshot("Paste Settings", { temperature: 5000, exposure: 7 })],
      });

      beforeEach(() => {
        useCatalogStore.setState({ photos: [photo(PHOTO_ID), photo(PASTED)] });
        installMemoryStorage(pasted());
      });

      it("draws its preview from that edit once the view goes quiet", async () => {
        await s().loadEdit(PASTED, 5000);
        expect(regenerateEditedThumbnail).not.toHaveBeenCalled();

        await vi.advanceTimersByTimeAsync(300);

        expect(regenerateEditedThumbnail).toHaveBeenCalledTimes(1);
        const [id, rendered] = vi.mocked(regenerateEditedThumbnail).mock.calls[0];
        expect(id).toBe(PASTED);
        expect(rendered.exposure).toBe(7);
      });

      it("draws it at once when the photo is left unchanged", async () => {
        await s().loadEdit(PASTED, 5000);
        await s().loadEdit(PHOTO_ID, 5000);

        expect(regenerateEditedThumbnail).toHaveBeenCalledTimes(1);
        expect(vi.mocked(regenerateEditedThumbnail).mock.calls[0][0]).toBe(PASTED);
      });

      it("leaves a stored preview that shows the edit opened", async () => {
        await s().loadEdit(PASTED, 5000);
        const shown = editFingerprint(s().params, s().paramBag);
        await s().loadEdit(PHOTO_ID, 5000);
        useCatalogStore.setState({ photos: [photo(PHOTO_ID), { ...photo(PASTED), previewEdit: shown }] });
        vi.mocked(regenerateEditedThumbnail).mockClear();

        await s().loadEdit(PASTED, 5000);
        await vi.advanceTimersByTimeAsync(3000);

        expect(regenerateEditedThumbnail).not.toHaveBeenCalled();
      });

      // At launch the finisher named in the preview isn't there yet to want it.
      it("leaves, at launch, one finished by an extension still to start", async () => {
        const finisher = { id: "acme.look", describe: () => "framed", finish: async () => undefined };
        const held = photo(PASTED);
        await s().loadEdit(PASTED, 5000);
        registerThumbnailFinisher("acme", finisher);
        const shown = wantedPreviewEdit(PASTED, s().params, s().paramBag);
        unregisterExtension("acme");
        await s().loadEdit(PHOTO_ID, 5000);
        useCatalogStore.setState({ photos: [photo(PHOTO_ID), { ...held, previewEdit: shown }] });
        vi.mocked(regenerateEditedThumbnail).mockClear();
        let started = (): void => {};
        noteExtensionsStarting(new Promise<void>((resolve) => (started = resolve)));

        await s().loadEdit(PASTED, 5000);
        await vi.advanceTimersByTimeAsync(3000);
        registerThumbnailFinisher("acme", finisher);
        started();
        await vi.advanceTimersByTimeAsync(3000);

        expect(regenerateEditedThumbnail).not.toHaveBeenCalled();
        unregisterExtension("acme");
        noteExtensionsStarting(null);
      });
    });

    it("renders an undone look at once as its photo is left", async () => {
      useCatalogStore.setState({ photos: [photo(PHOTO_ID), photo("photo-2")] });
      await commitExposure(2);
      s().undo();

      await s().loadEdit("photo-2", 5000);

      expect(regenerateEditedThumbnail).toHaveBeenCalledTimes(1);
      expect(vi.mocked(regenerateEditedThumbnail).mock.calls[0][1].exposure).toBe(0);
    });
  });

  it("is a no-op with no photo loaded", async () => {
    useDevelopStore.setState({ photoId: null });
    await s().commitEdit("Exposure");
    expect(s().history).toHaveLength(1);
    expect(storage.written).toHaveLength(0);
    expect(regenerateEditedThumbnail).not.toHaveBeenCalled();
  });

  it("snapshots the look, so later edits never rewrite history", async () => {
    s().setParam("exposure", 1);
    s().setDynParam("ext.stage.amount", 40);
    await s().commitEdit("Exposure");

    s().setParam("exposure", 3);
    s().setDynParam("ext.stage.amount", 80);
    s().setParam("hsl", { ...params().hsl, luminance: { ...params().hsl.luminance, red: 50 } });
    s().setParam("masks", [brushMask()]);

    const committed = s().history[1];
    expect(committed.params.exposure).toBe(1);
    expect(committed.params.hsl.luminance.red).toBe(0);
    expect(committed.params.masks).toEqual([]);
    expect(committed.paramBag).toEqual({ "ext.stage.amount": 40 });
  });

  it("drops the redo tail when committing after an undo", async () => {
    s().setParam("exposure", 1);
    await s().commitEdit("Exposure");
    s().setParam("contrast", 20);
    await s().commitEdit("Contrast");
    s().undo();
    s().setParam("saturation", 10);
    await s().commitEdit("Saturation");

    expect(labels()).toEqual(["Original", "Exposure", "Saturation"]);
    expect(s().historyIndex).toBe(2);
    expect(s().canRedo()).toBe(false);
  });
});

describe("undo / redo", () => {
  beforeEach(async () => {
    await s().loadEdit(PHOTO_ID, 5000);
  });

  async function commit(label: string, exposure: number): Promise<void> {
    s().setParam("exposure", exposure);
    await s().commitEdit(label);
  }

  it("steps back and forward through the whole stack", async () => {
    await commit("A", 1);
    await commit("B", 2);
    await commit("C", 3);

    s().undo();
    expect(params().exposure).toBe(2);
    s().undo();
    expect(params().exposure).toBe(1);
    s().undo();
    expect(params().exposure).toBe(0);
    expect(s().historyIndex).toBe(0);

    s().redo();
    s().redo();
    expect(params().exposure).toBe(2);
    expect(s().historyIndex).toBe(2);
  });

  it("stops at the Original snapshot and at the newest entry", async () => {
    await commit("A", 1);
    s().undo();
    expect(s().canUndo()).toBe(false);
    s().undo();
    expect(s().historyIndex).toBe(0);
    expect(params().exposure).toBe(0);

    s().redo();
    expect(s().canRedo()).toBe(false);
    s().redo();
    expect(s().historyIndex).toBe(1);
  });

  it("restores the extension param bag alongside the params", async () => {
    s().setDynParam("ext.stage.amount", 40);
    await s().commitEdit("A");
    s().setDynParams({ "ext.stage.amount": 80, "ext.stage.radius": 2 });
    await s().commitEdit("B");

    s().undo();
    expect(s().paramBag).toEqual({ "ext.stage.amount": 40 });
    s().undo();
    expect(s().paramBag).toEqual({});
    s().redo();
    s().redo();
    expect(s().paramBag).toEqual({
      "ext.stage.amount": 80,
      "ext.stage.radius": 2,
    });
  });

  it("persists the moved cursor and refreshes the grid thumbnail", async () => {
    await commit("A", 1);
    storage.written.length = 0;
    vi.mocked(regenerateEditedThumbnail).mockClear();

    s().undo();
    expect(storage.written).toHaveLength(1);
    expect(storage.written[0].currentIndex).toBe(0);
    expect(storage.written[0].stack).toHaveLength(2); // the redo tail survives
    flushPendingThumbnails();
    expect(regenerateEditedThumbnail).toHaveBeenCalledWith(PHOTO_ID, params(), 5000, {}, undefined);
  });

  describe("what the renderer is handed", () => {
    const withMasks = (...masks: Mask[]) => {
      useDevelopStore.setState({ params: { ...params(), masks } });
    };

    it("keeps the live masks and every other field a step doesn't change", async () => {
      withMasks(brushMask());
      s().setDynParam("ext.stage.amount", 40);
      await commit("A", 1);
      await commit("B", 2);
      const before = { params: params(), paramBag: s().paramBag };

      s().undo();

      expect(params().exposure).toBe(1);
      expect(params().masks).toBe(before.params.masks);
      for (const key of Object.keys(before.params) as (keyof DevelopParams)[]) {
        if (key !== "exposure") expect(params()[key], key).toBe(before.params[key]);
      }
      expect(s().paramBag).toEqual(before.paramBag);
    });

    it("keeps the masks a step leaves alone when another one changed", async () => {
      const other = { ...brushMask(), id: "m2", name: "Other" };
      withMasks(brushMask(), other);
      await commit("A", 1);
      useDevelopStore.setState({
        params: { ...params(), masks: params().masks.map((m) => (m.id === "m2" ? { ...m, opacity: 40 } : m)) },
      });
      await s().commitEdit("B");
      const live = params().masks;
      const [first] = live;

      s().undo();

      expect(params().masks).not.toBe(live);
      expect(params().masks[0]).toBe(first);
      expect(params().masks[1].opacity).toBe(100);
    });

    it("keeps a bag value the step doesn't change", async () => {
      s().setDynParams({ "ext.stage.amount": 40, "ext.stage.tint": [1, 2, 3] });
      await s().commitEdit("A");
      const tint = s().paramBag["ext.stage.tint"];
      s().setDynParam("ext.stage.amount", 80);
      await s().commitEdit("B");

      s().undo();

      expect(s().paramBag["ext.stage.amount"]).toBe(40);
      expect(s().paramBag["ext.stage.tint"]).toBe(tint);
    });
  });

  it("fills today's defaults when stepping into an older build's snapshot", async () => {
    registerStageParams("teststage", "Test Stage", "test-ext", [
      { key: "amount", glslType: "float", default: 25 },
    ]);
    installMemoryStorage(
      editState(
        [
          snapshot("Original", { temperature: 5000 }),
          legacySnapshot("Exposure", { exposure: 1.5 }, {
            "teststage.amount": "not-a-float",
          }),
          snapshot("Contrast", { temperature: 5000, contrast: 20 }),
        ],
        2,
      ),
    );
    await s().loadEdit(PHOTO_ID, 5000);
    s().undo();

    expect(params().exposure).toBe(1.5);
    expect(params().grain).toEqual(DEFAULT_DEVELOP_PARAMS.grain);
    expect(params().crop).toEqual(DEFAULT_DEVELOP_PARAMS.crop);
    expect(params().toneCurve).toEqual(DEFAULT_DEVELOP_PARAMS.toneCurve);
    expect(params().masks).toEqual([]);
    // A bag value whose type no longer matches its descriptor is dropped, the
    // same as it would be on load.
    expect(s().paramBag).toEqual({});
    unregisterStageParams("teststage");
  });

  it("does nothing with no history at all", () => {
    useDevelopStore.setState({ history: [], historyIndex: -1 });
    s().undo();
    s().redo();
    expect(s().historyIndex).toBe(-1);
    expect(s().canUndo()).toBe(false);
    expect(s().canRedo()).toBe(false);
  });
});

describe("resetParams", () => {
  beforeEach(async () => {
    await s().loadEdit(PHOTO_ID, 3200);
  });

  it("resets only the listed keys, as one undoable entry", async () => {
    s().setParam("exposure", 2);
    s().setParam("contrast", 30);
    await s().resetParams(["exposure"], "Reset Basic");

    expect(params().exposure).toBe(0);
    expect(params().contrast).toBe(30);
    expect(labels()).toEqual(["Original", "Reset Basic"]);
  });

  it("restores the as-shot WB rather than the neutral default", async () => {
    s().setParam("temperature", 8000);
    await s().resetParams(["temperature"], "Reset WB");
    expect(params().temperature).toBe(3200);
  });

  it("clones nested defaults instead of aliasing the shared default object", async () => {
    await s().resetParams(["crop"], "Reset Crop");
    expect(params().crop).toEqual(DEFAULT_DEVELOP_PARAMS.crop);
    expect(params().crop).not.toBe(DEFAULT_DEVELOP_PARAMS.crop);
  });

  it("commits nothing when given no keys", async () => {
    await s().resetParams([], "Reset Nothing");
    expect(s().history).toHaveLength(1);
    expect(storage.written).toHaveLength(0);
  });
});

describe("reset", () => {
  it("returns to the as-shot look, clears the bag, and commits it", async () => {
    await s().loadEdit(PHOTO_ID, 3200);
    s().setParam("exposure", 2);
    s().setDynParam("ext.stage.amount", 40);
    await s().commitEdit("Exposure");

    await s().reset();
    expect(params()).toEqual(freshParams(3200));
    expect(s().paramBag).toEqual({});
    expect(labels()).toEqual(["Original", "Exposure", "Reset"]);
    expect(s().history.at(-1)?.detail).toBe("All settings");
    expect(s().canUndo()).toBe(true);
  });
});

describe("applyPreset", () => {
  beforeEach(async () => {
    await s().loadEdit(PHOTO_ID, 5000);
  });

  it("merges the preset's bag over the live one and commits one entry", async () => {
    s().setDynParams({ "a.stage.k": 1, "b.stage.k": 2 });
    await s().applyPreset(normalizeParams({ exposure: 1.5, temperature: 5000 }), {
      "b.stage.k": 9,
      "c.stage.k": 3,
    });

    expect(params().exposure).toBe(1.5);
    expect(s().paramBag).toEqual({
      "a.stage.k": 1,
      "b.stage.k": 9,
      "c.stage.k": 3,
    });
    expect(labels()).toEqual(["Original", "Preset"]);
  });

  it("keeps the live bag when the preset contributes none", async () => {
    s().setDynParam("a.stage.k", 1);
    await s().applyPreset(normalizeParams({ exposure: 1 }));
    expect(s().paramBag).toEqual({ "a.stage.k": 1 });
  });

  it("clears an active hover preview", async () => {
    s().setPreviewParams(normalizeParams({ exposure: 3 }), { "a.stage.k": 7 });
    await s().applyPreset(normalizeParams({ exposure: 1 }));
    expect(s().previewParams).toBeNull();
    expect(s().previewParamBag).toBeNull();
  });
});

describe("setPreviewParams", () => {
  beforeEach(async () => {
    await s().loadEdit(PHOTO_ID, 5000);
    vi.mocked(broadcast).mockClear();
  });

  it("overrides the render without touching history or the renderer broadcast", () => {
    s().setPreviewParams(normalizeParams({ exposure: 3 }));
    expect(s().previewParams?.exposure).toBe(3);
    expect(params().exposure).toBe(0);
    expect(s().history).toHaveLength(1);
    expect(broadcast).not.toHaveBeenCalled();
  });

  it("previews a partial bag layered over the live one, and clears both together", () => {
    s().setDynParam("a.stage.k", 1);
    s().setPreviewParams(normalizeParams({ exposure: 3 }), { "b.stage.k": 2 });
    expect(s().previewParamBag).toEqual({ "a.stage.k": 1, "b.stage.k": 2 });

    s().setPreviewParams(null);
    expect(s().previewParams).toBeNull();
    expect(s().previewParamBag).toBeNull();
    expect(s().paramBag).toEqual({ "a.stage.k": 1 });
  });

  it("leaves the bag alone when previewing params only", () => {
    s().setDynParam("a.stage.k", 1);
    s().setPreviewParams(normalizeParams({ exposure: 3 }));
    expect(s().previewParamBag).toBeNull();
  });

  it("replaces the bag wholesale with { exact: true }, keeping only the computed values", () => {
    s().setDynParam("a.stage.k", 1);
    s().setDynParam("c.stage.k", 2);
    s().setPreviewParams(normalizeParams({ exposure: 3 }), { "b.stage.k": 2 }, { exact: true });
    expect(s().previewParams?.exposure).toBe(3);
    expect(s().previewParamBag).toEqual({ "b.stage.k": 2 });
    expect(s().paramBag).toEqual({ "a.stage.k": 1, "c.stage.k": 2 });
  });

  it("previews an empty bag exactly when { exact: true } carries none", () => {
    s().setDynParam("a.stage.k", 1);
    s().setPreviewParams(normalizeParams({ exposure: 3 }), undefined, { exact: true });
    expect(s().previewParamBag).toEqual({});
  });

  it("clears both with null even when exact", () => {
    s().setPreviewParams(normalizeParams({ exposure: 3 }), { "b.stage.k": 2 }, { exact: true });
    s().setPreviewParams(null, null, { exact: true });
    expect(s().previewParams).toBeNull();
    expect(s().previewParamBag).toBeNull();
  });

  it("is cleared by a history move, undo and a commit", async () => {
    s().setParam("exposure", 1);
    await s().commitEdit("Exposure");
    s().setPreviewParams(normalizeParams({ exposure: 3 }), {}, { exact: true });
    s().goToHistory(0);
    expect(s().previewParams).toBeNull();
    expect(s().previewParamBag).toBeNull();

    s().setPreviewParams(normalizeParams({ exposure: 3 }));
    s().redo();
    expect(s().previewParams).toBeNull();

    s().setParam("exposure", 2);
    s().setPreviewParams(normalizeParams({ exposure: 3 }));
    await s().commitEdit("Exposure");
    expect(s().previewParams).toBeNull();
    expect(s().previewParamBag).toBeNull();
  });

  it("is cleared by an undo with nowhere to go", () => {
    s().setPreviewParams(normalizeParams({ exposure: 3 }), {}, { exact: true });
    s().undo();
    expect(s().previewParams).toBeNull();
    expect(s().previewParamBag).toBeNull();
  });

  it("keeps a step's own process version when exact, as stepping to it does", () => {
    s().setPreviewParams(normalizeParams({ exposure: 3, processVersion: LEGACY_PROCESS_VERSION }), {}, { exact: true });
    expect(s().previewParams?.processVersion).toBe(LEGACY_PROCESS_VERSION);
    s().setPreviewParams(normalizeParams({ exposure: 3, processVersion: LEGACY_PROCESS_VERSION }));
    expect(s().previewParams?.processVersion).toBe(s().params.processVersion);
  });
});

describe("process versions", () => {
  const loadLegacy = async () => {
    storage = installMemoryStorage(editState([legacySnapshot("Exposure", { exposure: 1 })], 0));
    await s().loadEdit(PHOTO_ID, 5200);
  };

  it("starts the store on the current version, before any photo loads", () => {
    expect(INITIAL.params.processVersion).toBe(CURRENT_PROCESS_VERSION);
  });

  it("gives a photo with no stored edit the current version, Original included", async () => {
    await s().loadEdit(PHOTO_ID, 5200);
    expect(params().processVersion).toBe(CURRENT_PROCESS_VERSION);
    expect(s().history[0].params.processVersion).toBe(CURRENT_PROCESS_VERSION);
  });

  it("opens an edit saved before process versions at version 1, its prepended Original too", async () => {
    await loadLegacy();
    expect(params().processVersion).toBe(LEGACY_PROCESS_VERSION);
    expect(s().history[0].label).toBe("Original");
    expect(s().history[0].params.processVersion).toBe(LEGACY_PROCESS_VERSION);
  });

  it("gives a version 2 edit that has no Original a version 2 Original", async () => {
    storage = installMemoryStorage(
      editState([snapshot("Exposure", { exposure: 1, processVersion: 2 })], 0),
    );
    await s().loadEdit(PHOTO_ID, 5200);
    expect(labels()).toEqual(["Original", "Exposure"]);
    expect(s().history[0].params.processVersion).toBe(2);
    expect(s().history[0].params.temperature).toBe(5200);
  });

  it("keeps version 2 for an edit made after undoing to that prepended Original", async () => {
    storage = installMemoryStorage(
      editState([snapshot("Exposure", { exposure: 1, processVersion: 2 })], 0),
    );
    await s().loadEdit(PHOTO_ID, 5200);
    s().undo();
    expect(params().processVersion).toBe(2);

    s().setParam("contrast", 20);
    await s().commitEdit("Contrast");
    const top = storage.written.at(-1)!.stack.at(-1)!;
    expect(top.params.processVersion).toBe(2);
  });

  it("keeps version 1 through edits and commits", async () => {
    await loadLegacy();
    s().setParam("contrast", 20);
    await s().commitEdit("Contrast");
    const top = storage.written.at(-1)!.stack.at(-1)!;
    expect(top.params.processVersion).toBe(LEGACY_PROCESS_VERSION);
  });

  it("keeps a stored version 2 through loading and committing", async () => {
    storage = installMemoryStorage(
      editState(
        [
          snapshot("Original", { processVersion: 2 }),
          snapshot("Exposure", { exposure: 1, processVersion: 2 }),
        ],
        1,
      ),
    );
    await s().loadEdit(PHOTO_ID, 5200);
    expect(params().processVersion).toBe(2);

    s().setParam("contrast", 20);
    await s().commitEdit("Contrast");
    const top = storage.written.at(-1)!.stack.at(-1)!;
    expect(top.params.processVersion).toBe(2);
  });

  it("starts a reset photo over at the current version", async () => {
    await loadLegacy();
    await s().reset();
    expect(params().processVersion).toBe(CURRENT_PROCESS_VERSION);
  });

  it("never lets a preset change the version", async () => {
    await loadLegacy();
    await s().applyPreset({ ...freshParams(), exposure: 1.5 });
    expect(params().exposure).toBe(1.5);
    expect(params().processVersion).toBe(LEGACY_PROCESS_VERSION);
  });

  it("previews a partial at the open photo's version", async () => {
    await s().loadEdit(PHOTO_ID, 5200);
    s().setPreviewParams({ exposure: 1 });
    expect(s().previewParams?.exposure).toBe(1);
    expect(s().previewParams?.processVersion).toBe(CURRENT_PROCESS_VERSION);
  });

  it("never lets a preview change the version", async () => {
    await loadLegacy();
    s().setPreviewParams({ exposure: 1, processVersion: CURRENT_PROCESS_VERSION });
    expect(s().previewParams?.exposure).toBe(1);
    expect(s().previewParams?.processVersion).toBe(LEGACY_PROCESS_VERSION);
  });

  it("leaves the version alone when a panel reset lists it", async () => {
    await loadLegacy();
    await s().resetParams(["processVersion", "exposure"], "Reset Basic");
    expect(params().exposure).toBe(0);
    expect(params().processVersion).toBe(LEGACY_PROCESS_VERSION);
  });

  describe("updateProcessing", () => {
    const BAG = { "ext.stage.amount": 40 };

    // An edit saved before process versions existed, with a look and a bag to keep.
    const openLegacy = async () => {
      storage = installMemoryStorage(
        editState([legacySnapshot("Exposure", { exposure: 1, contrast: 20 }, BAG)], 0),
      );
      await s().loadEdit(PHOTO_ID, 5200);
      vi.mocked(broadcast).mockClear();
      vi.mocked(regenerateEditedThumbnail).mockClear();
    };
    const lastWritten = () => storage.written[storage.written.length - 1];

    it("moves a version 1 photo to the current version and keeps every other setting", async () => {
      await openLegacy();
      const before = params();
      expect(before.processVersion).toBe(LEGACY_PROCESS_VERSION);

      await s().updateProcessing();

      expect(params()).toEqual({ ...before, processVersion: CURRENT_PROCESS_VERSION });
      expect(s().paramBag).toEqual(BAG);
    });

    it("is one history step, labelled and persisted", async () => {
      await openLegacy();
      await s().updateProcessing();

      expect(labels()).toEqual(["Original", "Exposure", "Update processing"]);
      expect(s().historyIndex).toBe(2);
      expect(storage.written).toHaveLength(1);
      expect(lastWritten().currentIndex).toBe(2);
      const stored = lastWritten().stack[2];
      expect(stored.label).toBe("Update processing");
      expect(stored.params).toEqual(params());
      expect(stored.paramBag).toEqual(BAG);
    });

    it("undoes back to version 1 and redoes forward again", async () => {
      await openLegacy();
      await s().updateProcessing();

      s().undo();
      expect(params().processVersion).toBe(LEGACY_PROCESS_VERSION);
      expect(params().exposure).toBe(1);
      expect(lastWritten().currentIndex).toBe(1);

      s().redo();
      expect(params().processVersion).toBe(CURRENT_PROCESS_VERSION);
      expect(params().exposure).toBe(1);
    });

    it("announces the new version and refreshes the grid thumbnail like any commit", async () => {
      await openLegacy();
      await s().updateProcessing();
      flushPendingThumbnails();

      expect(regenerateEditedThumbnail).toHaveBeenCalledWith(PHOTO_ID, params(), 5200, BAG, undefined);
      expect(vi.mocked(broadcast).mock.lastCall?.[0]).toEqual({
        type: "edit-update",
        payload: { photoId: PHOTO_ID },
      });
    });

    it("adds no step to a photo that is already current", async () => {
      await s().loadEdit(PHOTO_ID, 5200);
      await s().updateProcessing();

      expect(labels()).toEqual(["Original"]);
      expect(storage.written).toHaveLength(0);
      expect(regenerateEditedThumbnail).not.toHaveBeenCalled();
    });

    it("does nothing with no photo open", async () => {
      await openLegacy();
      useDevelopStore.setState({ photoId: null });
      await s().updateProcessing();

      expect(params().processVersion).toBe(LEGACY_PROCESS_VERSION);
      expect(labels()).toEqual(["Original", "Exposure"]);
      expect(storage.written).toHaveLength(0);
    });
  });
});

describe("sourceSize", () => {
  const INITIAL = { width: 0, height: 0, fullWidth: 0, fullHeight: 0, native: false };

  beforeEach(() => {
    useDevelopStore.setState({ sourceSize: INITIAL });
  });

  it("keeps the decoded size and whether the source is native, and notifies when only that flips", () => {
    const seen: boolean[] = [];
    const off = useDevelopStore.subscribe((s, prev) => {
      if (s.sourceSize !== prev.sourceSize) seen.push(s.sourceSize.native);
    });
    const set = useDevelopStore.getState().setSourceSize;
    set(4096, 2731, { width: 6000, height: 4000, native: false });
    set(4096, 2731, { width: 6000, height: 4000, native: false });
    set(4096, 2731, { width: 6000, height: 4000, native: true });
    off();
    expect(seen).toEqual([false, true]);
    expect(useDevelopStore.getState().sourceSize).toEqual({ width: 4096, height: 2731, fullWidth: 6000, fullHeight: 4000, native: true });
  });

  it("takes the held size as the decoded size, not native, without the third argument", () => {
    useDevelopStore.getState().setSourceSize(10, 20);
    expect(useDevelopStore.getState().sourceSize).toEqual({ width: 10, height: 20, fullWidth: 10, fullHeight: 20, native: false });
  });
});

// A jump to a known end state (undo, redo, a step picked in History, a preset, a
// reset, the processing update) bumps `discreteEdits` in the same notification as
// the look it lands on, so the view can tell it from a live write and ease into it.
describe("discrete edits", () => {
  beforeEach(async () => {
    storage = installMemoryStorage(
      editState(
        [
          legacySnapshot("Original", { exposure: 0 }),
          legacySnapshot("Exposure", { exposure: 1 }),
          legacySnapshot("Contrast", { exposure: 1, contrast: 20 }),
        ],
        2,
      ),
    );
    await s().loadEdit(PHOTO_ID, 5000);
  });

  /** Each notification that moved the params: whether the counter moved with them. */
  function watch(): { bumpedWithParams: boolean[]; bumpedAlone: number } {
    const seen = { bumpedWithParams: [] as boolean[], bumpedAlone: 0 };
    const stop = useDevelopStore.subscribe((next, prev) => {
      const bumped = next.discreteEdits !== prev.discreteEdits;
      const moved = next.params !== prev.params || next.paramBag !== prev.paramBag;
      if (moved) seen.bumpedWithParams.push(bumped);
      else if (bumped) seen.bumpedAlone++;
    });
    afterEachStops.push(stop);
    return seen;
  }
  const afterEachStops: (() => void)[] = [];
  afterEach(() => {
    for (const stop of afterEachStops.splice(0)) stop();
  });

  it.each<[string, () => unknown]>([
    ["undo", () => s().undo()],
    ["redo", () => {
      s().undo();
      return s().redo();
    }],
    ["goToHistory", () => s().goToHistory(0)],
    ["restoreEdit", () => s().restoreEdit({ params: normalizeParams({ exposure: 2 }) }, "Snapshot: A")],
    ["applyPreset", () => s().applyPreset(normalizeParams({ exposure: 2 }))],
    ["resetParams", () => s().resetParams(["exposure"], "Reset Exposure")],
    ["reset", () => s().reset()],
  ])("%s bumps the counter with the params, in one notification", async (_name, act) => {
    const seen = watch();
    await act();
    expect(seen.bumpedWithParams.length).toBeGreaterThan(0);
    expect(seen.bumpedWithParams.every(Boolean)).toBe(true);
    expect(seen.bumpedAlone).toBe(0);
  });

  it("updateProcessing bumps the counter with the params, in one notification", async () => {
    expect(params().processVersion).toBe(LEGACY_PROCESS_VERSION);
    const seen = watch();
    await s().updateProcessing();
    expect(seen.bumpedWithParams).toEqual([true]);
    expect(seen.bumpedAlone).toBe(0);
  });

  it.each<[string, () => unknown]>([
    ["undo", () => s().undo()],
    ["applyPreset", () => s().applyPreset(normalizeParams({ exposure: 2 }))],
    ["resetParams", () => s().resetParams(["exposure"], "Reset Exposure")],
    ["reset", () => s().reset()],
    ["updateProcessing", () => s().updateProcessing()],
  ])("%s notes a discrete change for controls that ease to it", async (_name, act) => {
    noteDiscreteChange(performance.now() - 10_000);
    expect(recentDiscreteChange()).toBe(false);
    await act();
    expect(recentDiscreteChange()).toBe(true);
  });

  it("leaves the counter for live writes: params, the bag, masks and the hover preview", () => {
    const before = s().discreteEdits;
    s().setParam("exposure", 0.5);
    s().setDynParam("ext.stage.amount", 10);
    s().setDynParams({ "ext.stage.other": 1 });
    s().setToneCurve("rgb", [{ x: 0, y: 0 }, { x: 1, y: 1 }]);
    s().setPreviewParams(normalizeParams({ exposure: 3 }));
    s().setPreviewParams(null);
    s().setParam("masks", [brushMask()]);
    const [mask] = params().masks;
    s().updateMaskAdj(mask.id, { exposure: 1 });
    s().updateMaskBag(mask.id, { "ext.stage.amount": 5 });
    expect(s().discreteEdits).toBe(before);
  });
});

describe("a develop change outranks an earlier metadata step for Ctrl+Z", () => {
  // Develop's history keeps priority over the catalogue's metadata undo: once a
  // commit, an undo or a redo lands after a rating, Ctrl+Z in Develop moves the
  // develop history (metadata-undo.ts).
  beforeEach(async () => {
    await s().loadEdit(PHOTO_ID, 5000);
    await useCatalogStore.getState().setRating(PHOTO_ID, 3);
  });

  it("gives the rating to Ctrl+Z until a develop change is made", async () => {
    expect(undoTakesMetadata(true)).toBe(true);
    s().setParam("exposure", 1);
    await s().commitEdit("Exposure");
    expect(undoTakesMetadata(s().canUndo())).toBe(false);
  });

  it("counts a develop undo and redo as develop changes", async () => {
    s().setParam("exposure", 1);
    await s().commitEdit("Exposure");
    await useCatalogStore.getState().setRating(PHOTO_ID, 4);
    expect(undoTakesMetadata(s().canUndo())).toBe(true);

    s().goToHistory(0);
    expect(undoTakesMetadata(true)).toBe(false);
  });
});
