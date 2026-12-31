// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BroadcastMessage } from "./broadcast";
import type { CatalogPhoto, EditState } from "@/catalog/types";
import type { CatalogStorage } from "@/catalog/storage";

const h = vi.hoisted(() => ({
  broadcasts: [] as BroadcastMessage[],
  openLast: vi.fn(async (): Promise<void> => {}),
  reconnectLast: vi.fn(async (): Promise<boolean> => true),
  metadata: [] as {
    photos: CatalogPhoto[];
    getEditState: (id: string) => Promise<EditState | null>;
  }[],
  removals: [] as { id: string; fileName: string }[],
  /** While set, every removal hook waits for it; `removing` counts those waiting. */
  removeGate: null as Promise<void> | null,
  removing: 0,
  peakRemoving: 0,
  /** While set, the awaited step it names waits for it: extension hooks told of
   *  a metadata change, a preview being turned, or a storage write. */
  metadataGate: null as Promise<void> | null,
  rotateGate: null as Promise<void> | null,
  storageGate: null as Promise<void> | null,
  /** Previews being turned right now, and the most turned at once. */
  turning: 0,
  peakTurning: 0,
}));

// Cross-window fan-out is a side effect here; capture the messages instead so the
// sync contract (echo guards, origin stamps) stays assertable without a channel.
vi.mock("./broadcast", () => ({
  broadcast: (message: BroadcastMessage) => void h.broadcasts.push(message),
  onBroadcast: () => () => {},
  WINDOW_ID: "test-window",
}));

vi.mock("@/extensions/registry", () => ({
  emitMetadataChange: async (ctx: (typeof h.metadata)[number]) => {
    h.metadata.push(ctx);
    if (h.metadataGate) await h.metadataGate;
  },
  emitPhotoRemove: async (ctx: { photo: CatalogPhoto; fileName: string }) => {
    h.removals.push({ id: ctx.photo.id, fileName: ctx.fileName });
    h.peakRemoving = Math.max(h.peakRemoving, ++h.removing);
    try {
      if (h.removeGate) await h.removeGate;
    } finally {
      h.removing--;
    }
  },
}));

// Rotation bakes pixels through an OffscreenCanvas; a tagged blob stands in so the
// store's blob/URL swap stays observable. normalizeRotation is pure — keep it real.
vi.mock("@/catalog/orient", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/catalog/orient")>()),
  rotateBlob: async (blob: Blob, deg: number) => {
    h.peakTurning = Math.max(h.peakTurning, ++h.turning);
    try {
      if (h.rotateGate) await h.rotateGate;
      return new Blob([`${await blob.text()}+${deg}`]);
    } finally {
      h.turning--;
    }
  },
}));

import { catalogStorage, setCatalogStorage } from "@/catalog/storage";
import { installMemoryStorage } from "@/catalog/stored-edit.fixtures";
import { storedPhoto } from "@/catalog/types";
import { stackOf } from "@/catalog/stacks";
import {
  fieldChanges,
  photoById,
  setLastProjectOpener,
  structureVersion,
  useCatalogStore,
} from "./catalog-store";

setLastProjectOpener({ openLast: () => h.openLast(), reconnectLast: () => h.reconnectLast() });

function memoryCatalogStorage() {
  const rows = new Map<string, CatalogPhoto>();
  const edits = new Map<string, EditState>();
  const storage: CatalogStorage = {
    putPhoto: async (p) => void rows.set(p.id, p),
    putPhotos: async (list) => {
      for (const p of list) rows.set(p.id, p);
      if (h.storageGate) await h.storageGate;
    },
    deletePhotos: async (ids) => void ids.forEach((id) => rows.delete(id)),
    getEditState: async (id) => edits.get(id),
    putEditState: async (e) => void edits.set(e.photoId, e),
    putEditStates: async (list) => {
      for (const e of list) edits.set(e.photoId, e);
    },
  };
  return { storage, rows, edits };
}

const dirHandle = { name: "trip" } as unknown as FileSystemDirectoryHandle;
const fileHandle = (name: string) => ({ name }) as unknown as FileSystemFileHandle;

function photo(id: string, over: Partial<CatalogPhoto> = {}): CatalogPhoto {
  return {
    id,
    filename: `${id}.NEF`,
    relPath: `trip/${id}.NEF`,
    folder: "trip",
    directoryHandle: dirHandle,
    fileHandle: fileHandle(`${id}.NEF`),
    thumbnailBlob: null,
    thumbnailUrl: null,
    width: 6000,
    height: 4000,
    fileSize: 25_000_000,
    mimeType: "image/x-nikon-nef",
    rating: 0,
    colorLabel: "none",
    flag: "none",
    rotation: 0,
    keywords: [],
    dateCreated: 1_700_000_000,
    dateImported: 1_700_000_100,
    exif: {},
    ...over,
  };
}

type PreviewedPhoto = CatalogPhoto & { thumbnailBlob: Blob; thumbnailUrl: string };

/** A photo carrying a live preview, as the grid loader leaves it. */
function previewed(id: string, over: Partial<CatalogPhoto> = {}): PreviewedPhoto {
  const thumbnailBlob = new Blob([id]);
  return {
    ...photo(id, over),
    thumbnailBlob,
    thumbnailUrl: URL.createObjectURL(thumbnailBlob),
  };
}

let urlSeq = 0;
const liveUrls = new Set<string>();
let store: ReturnType<typeof memoryCatalogStorage>;

const state = () => useCatalogStore.getState();
const ids = () => state().photos.map((p) => p.id);
const selected = () => [...state().selectedIds];

beforeEach(() => {
  urlSeq = 0;
  liveUrls.clear();
  vi.spyOn(URL, "createObjectURL").mockImplementation(() => {
    const url = `blob:test/${urlSeq++}`;
    liveUrls.add(url);
    return url;
  });
  vi.spyOn(URL, "revokeObjectURL").mockImplementation((url: string) => void liveUrls.delete(url));

  h.broadcasts.length = 0;
  h.metadata.length = 0;
  h.removals.length = 0;
  h.removeGate = null;
  h.removing = 0;
  h.peakRemoving = 0;
  h.metadataGate = null;
  h.rotateGate = null;
  h.storageGate = null;
  h.turning = 0;
  h.peakTurning = 0;
  h.openLast.mockReset();
  h.reconnectLast.mockReset();

  store = memoryCatalogStorage();
  setCatalogStorage(store.storage);
  useCatalogStore.setState({
    photos: [],
    selectedIds: new Set(),
    activePhotoId: null,
    loading: false,
    fileAccessNonce: 0,
    needsReconnect: false,
    reconnecting: false,
  });
});

afterEach(() => {
  setCatalogStorage(null);
  vi.restoreAllMocks();
});

describe("opening a project", () => {
  it("replaceCatalog swaps the list and revokes the previews it drops", () => {
    const old = previewed("old");
    useCatalogStore.setState({
      photos: [old],
      selectedIds: new Set(["old"]),
      activePhotoId: "old",
      needsReconnect: true,
    });

    state().replaceCatalog([photo("a")]);

    expect(ids()).toEqual(["a"]);
    expect(selected()).toEqual([]);
    expect(state().activePhotoId).toBeNull();
    expect(state().needsReconnect).toBe(false);
    expect(liveUrls.has(old.thumbnailUrl)).toBe(false);
  });

  it("appendPhotos adds records without disturbing the selection", () => {
    useCatalogStore.setState({ photos: [photo("a")], selectedIds: new Set(["a"]), activePhotoId: "a" });

    state().appendPhotos([photo("b"), photo("c")]);

    expect(ids()).toEqual(["a", "b", "c"]);
    expect(selected()).toEqual(["a"]);
    expect(state().activePhotoId).toBe("a");
  });

  it("finalizeCatalog keeps the previews built during the progressive open", () => {
    const shown = previewed("a");
    useCatalogStore.setState({ photos: [shown] });

    state().finalizeCatalog([shown]);

    // Same object references as those already on screen — revoking would blank them.
    expect(liveUrls.has(shown.thumbnailUrl)).toBe(true);
  });

  it("finalizeCatalog leaves the photo opened while the import ran open and selected", () => {
    useCatalogStore.setState({
      photos: [photo("a"), photo("b")],
      selectedIds: new Set(["a", "b"]),
      activePhotoId: "a",
      needsReconnect: true,
    });

    state().finalizeCatalog([photo("a"), photo("b"), photo("c")]);

    expect(state().activePhotoId).toBe("a");
    expect(selected()).toEqual(["a", "b"]);
    expect(state().needsReconnect).toBe(false);
  });

  it("finalizeCatalog closes an open photo the list doesn't hold", () => {
    useCatalogStore.setState({ photos: [photo("a")], selectedIds: new Set(["a", "b"]), activePhotoId: "a" });

    state().finalizeCatalog([photo("b")]);

    expect(state().activePhotoId).toBeNull();
    expect(selected()).toEqual(["b"]);
  });

  it("reconcileCatalog carries skeleton previews onto the rescanned records", () => {
    const skeleton = previewed("a");
    useCatalogStore.setState({ photos: [skeleton] });

    state().reconcileCatalog([photo("a", { fileHandle: fileHandle("a.NEF") }), photo("b")]);

    expect(ids()).toEqual(["a", "b"]);
    expect(state().photos[0].thumbnailUrl).toBe(skeleton.thumbnailUrl);
    expect(state().photos[0].thumbnailBlob).toBe(skeleton.thumbnailBlob);
    expect(liveUrls.has(skeleton.thumbnailUrl)).toBe(true);
  });

  it("reconcileCatalog keeps the structure when it only attaches handles", () => {
    const record = { exif: {}, keywords: [] };
    useCatalogStore.setState({
      photos: [photo("a", { ...record, directoryHandle: null, fileHandle: null }), photo("b", record)],
    });
    const before = state().photos;

    state().reconcileCatalog([photo("a", record), photo("b", record)]);

    expect(structureVersion(state().photos)).toBe(structureVersion(before));
    expect(fieldChanges(state().photos, null)).toBe(fieldChanges(before, null));
  });

  it("reconcileCatalog counts a field the rescan changed, and starts anew when photos came or went", () => {
    useCatalogStore.setState({ photos: [photo("a"), photo("b")] });
    const before = state().photos;

    state().reconcileCatalog([photo("a", { rating: 3 }), photo("b")]);
    expect(structureVersion(state().photos)).toBe(structureVersion(before));
    expect(fieldChanges(state().photos, ["rating"])).toBe(1);
    expect(fieldChanges(state().photos, ["flag"])).toBe(0);

    state().reconcileCatalog([photo("b"), photo("a")]);
    expect(structureVersion(state().photos)).not.toBe(structureVersion(before));
  });

  it("reconcileCatalog forgets photos that vanished from disk", () => {
    const gone = previewed("gone");
    useCatalogStore.setState({
      photos: [photo("a"), gone],
      selectedIds: new Set(["a", "gone"]),
      activePhotoId: "gone",
    });

    state().reconcileCatalog([photo("a")]);

    expect(ids()).toEqual(["a"]);
    expect(selected()).toEqual(["a"]);
    expect(state().activePhotoId).toBeNull();
    expect(liveUrls.has(gone.thumbnailUrl)).toBe(false);
  });
});

describe("addPhotos", () => {
  it("persists the records before showing them", async () => {
    await state().addPhotos([photo("a")]);

    expect(store.rows.has("a")).toBe(true);
    expect(ids()).toEqual(["a"]);
  });

  it("inserts each record right after the given photo", async () => {
    useCatalogStore.setState({ photos: [photo("a"), photo("b")] });

    await state().addPhotos([photo("a-copy"), photo("a-copy-2")], { afterId: "a" });

    expect(ids()).toEqual(["a", "a-copy", "a-copy-2", "b"]);
  });

  it("appends when the anchor is not in the catalogue", async () => {
    useCatalogStore.setState({ photos: [photo("a")] });

    await state().addPhotos([photo("b")], { afterId: "missing" });

    expect(ids()).toEqual(["a", "b"]);
  });

  it("does nothing at all for an empty list", async () => {
    await state().addPhotos([]);

    expect(store.rows.size).toBe(0);
    expect(h.broadcasts).toEqual([]);
  });

});

describe("previews", () => {
  it("mergeThumbnails only fills in photos that have no preview yet", async () => {
    const held = previewed("held");
    useCatalogStore.setState({ photos: [photo("bare"), held] });
    const existing = held.thumbnailUrl;

    state().mergeThumbnails([
      { id: "bare", blob: new Blob(["bare"]) },
      { id: "held", blob: new Blob(["ignored"]) },
      { id: "absent", blob: new Blob(["absent"]) },
    ]);

    const [bare, kept] = state().photos;
    expect(await bare.thumbnailBlob?.text()).toBe("bare");
    expect(liveUrls.has(bare.thumbnailUrl ?? "")).toBe(true);
    // Overwriting a live preview would strand its object URL.
    expect(kept.thumbnailUrl).toBe(existing);
    expect(kept.thumbnailBlob).toBe(held.thumbnailBlob);
    // An update for a photo that isn't in the catalogue adds nothing.
    expect(ids()).toEqual(["bare", "held"]);
  });

  it("updatePhoto revokes the preview it supersedes and stamps the origin window", () => {
    const before = previewed("a");
    useCatalogStore.setState({ photos: [before] });
    const after = previewed("a", { rating: 3 });

    state().updatePhoto(after);

    expect(state().photos[0]).toBe(after);
    expect(liveUrls.has(before.thumbnailUrl)).toBe(false);
    expect(liveUrls.has(after.thumbnailUrl)).toBe(true);
    expect(h.broadcasts).toEqual([
      { type: "catalog-change", payload: { action: "update", id: "a", origin: "test-window" } },
    ]);
  });

  it("updatePhoto keeps a preview the replacement still points at", () => {
    const before = previewed("a");
    useCatalogStore.setState({ photos: [before] });

    state().updatePhoto({ ...before, rating: 5 });

    expect(liveUrls.has(before.thumbnailUrl)).toBe(true);
  });

  it("mergeRebuiltPhoto takes only what a rebuild changed onto the photo as it is now", () => {
    // Its callers stored the rebuild before an awaited preview write, and another
    // window may have turned or relabelled the photo meanwhile.
    const before = previewed("a");
    useCatalogStore.setState({ photos: [before] });
    const turned = { rotation: 90, width: 4000, height: 6000, exif: { iso: 400 } };
    state().mergeRemoteRecords([storedPhoto(photo("a", { ...turned, colorLabel: "red" }))], []);
    const rebuilt = previewed("a");

    state().mergeRebuiltPhoto("a", {
      thumbnailBlob: rebuilt.thumbnailBlob,
      thumbnailUrl: rebuilt.thumbnailUrl,
      fileSize: 1234,
    });

    expect(state().photos[0]).toMatchObject({
      ...turned,
      colorLabel: "red",
      fileSize: 1234,
      thumbnailBlob: rebuilt.thumbnailBlob,
      thumbnailUrl: rebuilt.thumbnailUrl,
    });
    expect(liveUrls.has(before.thumbnailUrl)).toBe(false);
    expect(h.broadcasts).toEqual([
      { type: "catalog-change", payload: { action: "update", id: "a", origin: "test-window" } },
    ]);
  });

  it("replaceThumbnail swaps in a reloaded preview without re-broadcasting", () => {
    const before = previewed("a");
    useCatalogStore.setState({ photos: [before] });
    const reloaded = new Blob(["reloaded"]);

    state().replaceThumbnail("a", reloaded);

    expect(state().photos[0].thumbnailBlob).toBe(reloaded);
    expect(liveUrls.has(before.thumbnailUrl)).toBe(false);
    // Reacting to another window's broadcast — echoing it back would loop.
    expect(h.broadcasts).toEqual([]);
  });
});

describe("at catalogue scale", () => {
  const N = 50_000;
  const SWAPS = 500;

  /** N photos that count every read of their ids: a pass over the whole catalogue
   *  reads N of them. */
  function countedCatalog() {
    const reads = { count: 0 };
    const photos = Array.from({ length: N }, (_, i) => {
      const p = photo(`p${i}`);
      const id = p.id;
      Object.defineProperty(p, "id", {
        enumerable: true,
        get: () => {
          reads.count++;
          return id;
        },
      });
      return p;
    });
    return { photos, reads };
  }

  it("swaps a rebuilt photo in without a pass over the catalogue", () => {
    useCatalogStore.setState({ photos: Array.from({ length: N }, (_, i) => photo(`p${i}`)) });
    state().mergeRebuiltPhoto(`p${N - 1}`, { fileSize: 1 });
    const plainStart = performance.now();
    for (let i = 0; i < SWAPS; i++) {
      state().mergeRebuiltPhoto(`p${(i * 97) % N}`, { fileSize: i + 2 });
    }
    console.info(
      `[bench] mergeRebuiltPhoto ×${SWAPS} on ${N} (plain): ` +
        `${((performance.now() - plainStart) / SWAPS).toFixed(3)} ms/call`,
    );

    const { photos, reads } = countedCatalog();
    useCatalogStore.setState({ photos });
    state().mergeRebuiltPhoto(`p${N - 1}`, { fileSize: 1 });
    let arrays = 0;
    const unsubscribe = useCatalogStore.subscribe((s, prev) => {
      if (s.photos !== prev.photos) arrays++;
    });
    reads.count = 0;
    h.broadcasts.length = 0;

    const start = performance.now();
    for (let i = 0; i < SWAPS; i++) {
      state().mergeRebuiltPhoto(`p${(i * 97) % N}`, { fileSize: i + 2 });
    }
    const ms = performance.now() - start;
    unsubscribe();
    console.info(
      `[bench] mergeRebuiltPhoto ×${SWAPS} on ${N}: ${(ms / SWAPS).toFixed(3)} ms/call, ` +
        `${reads.count} id reads, ${arrays} photos arrays, ${h.broadcasts.length} announces`,
    );

    expect(reads.count).toBeLessThan(SWAPS * 4);
    expect(state().photos[97].fileSize).toBe(3);
    expect(state().photos.length).toBe(N);
  });

  it("keeps the structure and counts the fields a swap changed", () => {
    useCatalogStore.setState({ photos: [photo("a"), photo("b")] });
    const before = state().photos;

    state().mergeRebuiltPhoto("b", { fileSize: 1 });
    state().mergeRebuiltPhoto("a", { thumbnailBlob: new Blob(["x"]), thumbnailUrl: "blob:x" });

    expect(structureVersion(state().photos)).toBe(structureVersion(before));
    expect(fieldChanges(state().photos, ["fileSize"])).toBe(1);
    expect(fieldChanges(state().photos, null)).toBe(1);
  });

  it("finds photos by id in arrays swapped from, set from outside, or kept from another", () => {
    useCatalogStore.setState({ photos: [photo("a"), photo("b")] });
    expect(photoById(state().photos, "b")?.id).toBe("b");

    state().mergeRebuiltPhoto("b", { fileSize: 9 });
    expect(photoById(state().photos, "b")?.fileSize).toBe(9);

    useCatalogStore.setState({ photos: [photo("c"), photo("a")] });
    expect(photoById(state().photos, "a")).toBe(state().photos[1]);
    expect(photoById(state().photos, "b")).toBeUndefined();

    state().mergeThumbnails([{ id: "c", blob: new Blob(["c"]) }]);
    expect(photoById(state().photos, "c")?.thumbnailBlob).not.toBeNull();
  });
});

describe("the edit a loaded preview shows", () => {
  // previewEdit names the edit of the preview this window holds. A preview built
  // from the photo's file shows it unedited, and the loader hands it on with no
  // edit; one read from disk shows the edit its record named when it was read.
  const builtFromFile = (text: string) => new Blob([text]);
  const readFromDisk = (text: string, previewEdit: string | undefined) =>
    Object.assign(new Blob([text]), { previewEdit });

  it("mergeThumbnails clears it for a preview built from the file and takes it from one read from disk", () => {
    useCatalogStore.setState({
      photos: [
        photo("built", { previewEdit: "edit-1" }),
        photo("read", { previewEdit: "edit-1" }),
        photo("plain", { previewEdit: "edit-1" }),
      ],
    });

    state().mergeThumbnails([
      { id: "built", blob: builtFromFile("built") },
      { id: "read", blob: readFromDisk("read", "edit-2") },
      { id: "plain", blob: readFromDisk("plain", undefined) },
    ]);

    const [built, read, plain] = state().photos;
    expect(built.previewEdit).toBeUndefined();
    expect(read.previewEdit).toBe("edit-2");
    expect(plain.previewEdit).toBeUndefined();
  });

  it("mergeThumbnails keeps it on a photo whose preview it leaves in place", () => {
    useCatalogStore.setState({ photos: [previewed("held", { previewEdit: "edit-1" })] });

    state().mergeThumbnails([{ id: "held", blob: builtFromFile("ignored") }]);

    expect(state().photos[0].previewEdit).toBe("edit-1");
  });

  it("replaceThumbnail clears it for a preview built from the file and takes it from one read from disk", () => {
    useCatalogStore.setState({
      photos: [previewed("built", { previewEdit: "edit-1" }), previewed("read", { previewEdit: "edit-1" })],
    });

    state().replaceThumbnail("built", builtFromFile("built"));
    state().replaceThumbnail("read", readFromDisk("read", "edit-2"));

    const [built, read] = state().photos;
    expect(built.previewEdit).toBeUndefined();
    expect(read.previewEdit).toBe("edit-2");
  });

  it("stays this window's when another window's record names another", () => {
    // The record names the preview on disk; this window keeps the preview it holds.
    useCatalogStore.setState({
      photos: [previewed("mine", { previewEdit: "edit-1" }), previewed("plain")],
    });

    state().mergeRemoteRecords(
      [
        storedPhoto(photo("mine", { rating: 3, previewEdit: "edit-2" })),
        storedPhoto(photo("plain", { rating: 4, previewEdit: "edit-2" })),
      ],
      [],
    );

    const [mine, plain] = state().photos;
    expect(mine).toMatchObject({ rating: 3, previewEdit: "edit-1" });
    expect(plain.rating).toBe(4);
    expect(plain.previewEdit).toBeUndefined();
  });

  it("stays with the preview reconcileCatalog carries over", () => {
    const skeleton = previewed("a", { previewEdit: "edit-1" });
    useCatalogStore.setState({ photos: [skeleton] });

    state().reconcileCatalog([photo("a", { previewEdit: "edit-2" })]);

    expect(state().photos[0].thumbnailBlob).toBe(skeleton.thumbnailBlob);
    expect(state().photos[0].previewEdit).toBe("edit-1");
  });

  it("goes with the preview a rebuild replaces, unless the rebuild names the one it shows", () => {
    // A reimport's preview, built from the file, may land after an edit's preview.
    useCatalogStore.setState({
      photos: [
        previewed("reimported", { previewEdit: "edit-1" }),
        previewed("edited", { previewEdit: "edit-1" }),
        previewed("details", { previewEdit: "edit-1" }),
      ],
    });
    const preview = (text: string) => {
      const thumbnailBlob = new Blob([text]);
      return { thumbnailBlob, thumbnailUrl: URL.createObjectURL(thumbnailBlob) };
    };

    state().mergeRebuiltPhoto("reimported", preview("built"));
    state().mergeRebuiltPhoto("edited", { ...preview("edited"), previewEdit: "edit-2" });
    state().mergeRebuiltPhoto("details", { fileSize: 1234 });

    const [reimported, edited, details] = state().photos;
    expect(reimported.previewEdit).toBeUndefined();
    expect(edited.previewEdit).toBe("edit-2");
    expect(details).toMatchObject({ fileSize: 1234, previewEdit: "edit-1" });
  });
});

describe("removal", () => {
  it("takes a master's virtual copies with it", async () => {
    const list = [
      photo("a"),
      photo("a-c1", { copyOf: "a" }),
      photo("a-c2", { copyOf: "a" }),
      photo("b"),
    ];
    await store.storage.putPhotos(list);
    useCatalogStore.setState({ photos: list });

    await state().removePhoto("a");

    expect(ids()).toEqual(["b"]);
    expect([...store.rows.keys()]).toEqual(["b"]);
  });

  it("removes a virtual copy on its own without touching its master", async () => {
    useCatalogStore.setState({ photos: [photo("a"), photo("a-c1", { copyOf: "a" })] });

    await state().removePhoto("a-c1");

    expect(ids()).toEqual(["a"]);
  });

  it("prunes the selection and drops the active highlight", async () => {
    useCatalogStore.setState({
      photos: [photo("a"), photo("b"), photo("c")],
      selectedIds: new Set(["a", "b"]),
      activePhotoId: "b",
    });

    await state().removePhotos(["b"]);

    expect(ids()).toEqual(["a", "c"]);
    expect(selected()).toEqual(["a"]);
    expect(state().activePhotoId).toBeNull();
  });

  it("keeps an active photo that survives the removal", async () => {
    useCatalogStore.setState({
      photos: [photo("a"), photo("b")],
      selectedIds: new Set(["a", "b"]),
      activePhotoId: "a",
    });

    await state().removePhotos(["b"]);

    expect(state().activePhotoId).toBe("a");
  });

  it("deletes the records from storage", async () => {
    useCatalogStore.setState({ photos: [photo("a"), photo("b")] });
    await store.storage.putPhotos([photo("a"), photo("b")]);

    await state().removePhotos(["a"]);

    expect([...store.rows.keys()]).toEqual(["b"]);
  });

  it("releases the previews of the photos it drops", async () => {
    const a = previewed("a");
    const b = previewed("b");
    useCatalogStore.setState({ photos: [a, b] });

    await state().removePhotos(["a"]);

    expect(liveUrls.has(a.thumbnailUrl)).toBe(false);
    expect(liveUrls.has(b.thumbnailUrl)).toBe(true);
  });

  it("tells extensions which file each removed photo owned", async () => {
    useCatalogStore.setState({
      photos: [photo("a"), photo("orphan", { directoryHandle: null, fileHandle: null })],
    });

    await state().removePhotos(["a", "orphan"]);

    // A record with no live handles has no sidecar to clean up.
    expect(h.removals).toEqual([{ id: "a", fileName: "a.NEF" }]);
  });

  it("runs at most 8 removal hooks at once and deletes the records only after all finish", async () => {
    const list = Array.from({ length: 20 }, (_, i) => photo(`p${i}`));
    await store.storage.putPhotos(list);
    useCatalogStore.setState({ photos: list });
    const hooks = gate();
    h.removeGate = hooks.promise;
    const deleting = vi.spyOn(store.storage, "deletePhotos");

    const removal = state().removePhotos(list.map((p) => p.id));
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(h.removing).toBe(8);
    expect(deleting).not.toHaveBeenCalled();

    hooks.open();
    await removal;

    expect(h.peakRemoving).toBe(8);
    expect(h.removals).toHaveLength(20);
    expect(deleting).toHaveBeenCalledTimes(1);
    expect(ids()).toEqual([]);
  });

  it("is a no-op for an empty id list", async () => {
    useCatalogStore.setState({ photos: [photo("a")] });

    await state().removePhotos([]);

    expect(ids()).toEqual(["a"]);
    expect(h.broadcasts).toEqual([]);
  });

  it("hands every id to storage in one call", async () => {
    useCatalogStore.setState({ photos: [photo("a"), photo("b"), photo("c")] });
    const deleting = vi.spyOn(store.storage, "deletePhotos");

    await state().removePhotos(["a", "b"]);

    expect(deleting.mock.calls).toEqual([[["a", "b"]]]);
  });

  it("drops the photos from the grid before storage finishes removing their files", async () => {
    useCatalogStore.setState({ photos: [photo("a"), photo("b")] });
    let cleaned = (): void => {};
    vi.spyOn(store.storage, "deletePhotos").mockImplementationOnce(
      () => new Promise<void>((resolve) => (cleaned = resolve)),
    );

    const removing = state().removePhotos(["a"]);
    await vi.waitFor(() => expect(store.storage.deletePhotos).toHaveBeenCalled());

    expect(ids()).toEqual(["b"]);
    cleaned();
    await removing;
  });

  it("removes nothing from the next project when the project changes partway", async () => {
    useCatalogStore.setState({ photos: [photo("a"), photo("b")] });
    const fromNext: string[] = [];
    vi.spyOn(store.storage, "deletePhotos").mockImplementationOnce(async () => {
      installMemoryStorage(); // the project changed while "a" was removed
      vi.spyOn(catalogStorage(), "deletePhotos").mockImplementation(
        async (gone) => void fromNext.push(...gone),
      );
    });

    await state().removePhotos(["a", "b"]);

    expect(fromNext).toEqual([]);
  });
});

describe("records another window wrote", () => {
  it("takes on their stored fields and keeps this window's handles and preview", () => {
    const local = previewed("a", { rating: 1, keywords: ["old"] });
    const untouched = photo("b");
    useCatalogStore.setState({ photos: [local, untouched] });

    state().mergeRemoteRecords(
      [storedPhoto(photo("a", { rating: 5, colorLabel: "red", keywords: ["dawn"] }))],
      [],
    );

    const [merged, other] = state().photos;
    expect(merged).toMatchObject({ rating: 5, colorLabel: "red", keywords: ["dawn"] });
    expect(merged.directoryHandle).toBe(local.directoryHandle);
    expect(merged.fileHandle).toBe(local.fileHandle);
    expect(merged.thumbnailBlob).toBe(local.thumbnailBlob);
    expect(merged.thumbnailUrl).toBe(local.thumbnailUrl);
    expect(liveUrls.has(local.thumbnailUrl)).toBe(true);
    expect(other).toBe(untouched);
  });

  it("drops the photos another window removed, with their selection and previews", () => {
    const gone = previewed("gone");
    useCatalogStore.setState({
      photos: [photo("a"), gone],
      selectedIds: new Set(["a", "gone"]),
      activePhotoId: "gone",
    });

    state().mergeRemoteRecords([], ["gone"]);

    expect(ids()).toEqual(["a"]);
    expect(selected()).toEqual(["a"]);
    expect(state().activePhotoId).toBeNull();
    expect(liveUrls.has(gone.thumbnailUrl)).toBe(false);
  });

  it("ignores photos this window doesn't have, and stores and announces nothing", () => {
    useCatalogStore.setState({ photos: [photo("a")], activePhotoId: "a" });

    state().mergeRemoteRecords([storedPhoto(photo("ghost", { rating: 5 }))], ["phantom"]);

    expect(ids()).toEqual(["a"]);
    expect(state().activePhotoId).toBe("a");
    expect(store.rows.size).toBe(0);
    expect(h.broadcasts).toEqual([]);
  });

  it("leaves the grid's structure alone for a rating, and counts only that field", () => {
    useCatalogStore.setState({ photos: [previewed("a", { keywords: ["dawn"] }), photo("b")] });
    const before = state().photos;

    state().mergeRemoteRecords([storedPhoto(photo("a", { rating: 4, keywords: ["dawn"] }))], []);

    const after = state().photos;
    expect(after).not.toBe(before);
    expect(after[0].rating).toBe(4);
    expect(after[1]).toBe(before[1]);
    expect(structureVersion(after)).toBe(structureVersion(before));
    expect(fieldChanges(after, ["rating"])).toBe(fieldChanges(before, ["rating"]) + 1);
    expect(fieldChanges(after, ["keywords", "exif"])).toBe(fieldChanges(before, ["keywords", "exif"]));
  });

  it("keeps a photo whose record says nothing new", () => {
    const local = previewed("a", { rating: 2 });
    useCatalogStore.setState({ photos: [local] });

    state().mergeRemoteRecords([storedPhoto(photo("a", { rating: 2 }))], []);

    expect(state().photos[0]).toBe(local);
  });

  it("clears a field the other window's record leaves out", () => {
    useCatalogStore.setState({ photos: [previewed("a", { decodeError: "unreadable" })] });

    state().mergeRemoteRecords([storedPhoto(photo("a"))], []);

    expect(state().photos[0]).not.toHaveProperty("decodeError");
  });
});

/** A step a test lets finish when it chooses. */
function gate(): { promise: Promise<void>; open: () => void } {
  let open = () => {};
  const promise = new Promise<void>((resolve) => (open = resolve));
  return { promise, open: () => open() };
}

describe("a change made while another window's records arrive", () => {
  // Another window's records can land while a change here is between reading
  // the photo and storing it. The change goes on top of them, not over them.

  it("keeps what arrives while extensions hear of a new rating", async () => {
    useCatalogStore.setState({ photos: [photo("a")] });
    const hooks = gate();
    h.metadataGate = hooks.promise;

    const rating = state().setRating("a", 3);
    await vi.waitFor(() => expect(h.metadata).toHaveLength(1));
    // The other window took the rating on, then added a keyword.
    state().mergeRemoteRecords([storedPhoto(photo("a", { rating: 3, keywords: ["dusk"] }))], []);
    hooks.open();
    await rating;

    expect(state().photos[0]).toMatchObject({ rating: 3, keywords: ["dusk"] });
  });

  it("turns the photo as it stands once its preview is turned", async () => {
    useCatalogStore.setState({ photos: [previewed("a")] });
    const turning = gate();
    h.rotateGate = turning.promise;

    const rotation = state().rotatePhotos(["a"], 90);
    state().mergeRemoteRecords([storedPhoto(photo("a", { rating: 4 }))], []);
    turning.open();
    await rotation;

    expect(state().photos[0]).toMatchObject({ rating: 4, rotation: 90, width: 4000 });
    expect(store.rows.get("a")).toMatchObject({ rating: 4, rotation: 90, width: 4000 });
  });

  it("keeps what arrives while extensions hear of a turn", async () => {
    useCatalogStore.setState({ photos: [previewed("a")] });
    const hooks = gate();
    h.metadataGate = hooks.promise;

    const rotation = state().rotatePhotos(["a"], 90);
    await vi.waitFor(() => expect(h.metadata).toHaveLength(1));
    state().mergeRemoteRecords(
      [storedPhoto(photo("a", { rotation: 90, width: 4000, height: 6000, rating: 4 }))],
      [],
    );
    hooks.open();
    await rotation;

    expect(state().photos[0]).toMatchObject({ rating: 4, rotation: 90, width: 4000 });
  });

  it("doesn't bring back a photo removed while its preview was being turned", async () => {
    useCatalogStore.setState({ photos: [previewed("a"), photo("b")] });
    const turning = gate();
    h.rotateGate = turning.promise;

    const rotation = state().rotatePhotos(["a"], 90);
    state().mergeRemoteRecords([], ["a"]);
    turning.open();
    await rotation;

    expect(ids()).toEqual(["b"]);
    expect(store.rows.has("a")).toBe(false);
  });

  it("names a virtual copy on top of what arrives while the name is stored", async () => {
    useCatalogStore.setState({ photos: [photo("a-c1", { copyOf: "a" })] });
    const writing = gate();
    h.storageGate = writing.promise;

    const naming = state().setCopyName("a-c1", "dusk grade");
    state().mergeRemoteRecords([storedPhoto(photo("a-c1", { copyOf: "a", rating: 5 }))], []);
    writing.open();
    await naming;

    expect(state().photos[0]).toMatchObject({ copyName: "dusk grade", rating: 5 });
  });

  it("stores and shows every field a relocated record changes", async () => {
    // Extensions write a location or a description through relocatePhotos.
    const before = photo("a");
    useCatalogStore.setState({ photos: [before] });
    const tagged = { ...before, exif: { gpsLatitude: 9, gpsLongitude: 8 }, keywords: ["harbour"] };

    await state().relocatePhotos([tagged]);

    expect(state().photos[0]).toBe(tagged);
    expect(store.rows.get("a")).toMatchObject({
      exif: { gpsLatitude: 9, gpsLongitude: 8 },
      keywords: ["harbour"],
    });
  });

  it("keeps what arrives while a move is being stored", async () => {
    useCatalogStore.setState({ photos: [photo("a")] });
    const writing = gate();
    h.storageGate = writing.promise;

    const moving = state().relocatePhotos([
      { ...photo("a"), relPath: "archive/a.NEF", folder: "archive" },
    ]);
    state().mergeRemoteRecords([storedPhoto(photo("a", { rating: 4 }))], []);
    writing.open();
    await moving;

    expect(state().photos[0]).toMatchObject({ rating: 4, folder: "archive" });
  });

  it("drops a field the relocated record leaves out even when a record arrives meanwhile", async () => {
    const named = photo("a-c1", { copyOf: "a", copyName: "dusk" });
    useCatalogStore.setState({ photos: [named] });
    const writing = gate();
    h.storageGate = writing.promise;

    const { copyName: _dropped, ...unnamed } = named;
    const storing = state().relocatePhotos([unnamed]);
    state().mergeRemoteRecords([storedPhoto({ ...named, rating: 4 })], []);
    writing.open();
    await storing;

    expect(state().photos[0].rating).toBe(4);
    expect(state().photos[0].copyName).toBeUndefined();
  });
});

describe("rating, label and flag", () => {
  beforeEach(() => {
    useCatalogStore.setState({ photos: [photo("a"), photo("b"), photo("c")] });
  });

  it("writes a single photo's rating through to storage", async () => {
    await state().setRating("b", 4);

    expect(state().photos.map((p) => p.rating)).toEqual([0, 4, 0]);
    expect(store.rows.get("b")?.rating).toBe(4);
  });

  it("sets the colour label and flag", async () => {
    await state().setColorLabel("a", "red");
    await state().setFlag("a", "reject");

    expect(state().photos[0].colorLabel).toBe("red");
    expect(state().photos[0].flag).toBe("reject");
    expect(store.rows.get("a")?.flag).toBe("reject");
  });

  it("applies a culling verdict to a whole multi-selection in one write", async () => {
    await state().applyFlag(["a", "c"], "pick");

    expect(state().photos.map((p) => p.flag)).toEqual(["pick", "none", "pick"]);
    expect(h.broadcasts).toEqual([
      { type: "catalog-change", payload: { action: "update", origin: "test-window" } },
    ]);
  });

  it("stamps this window on a rating and names no photo", async () => {
    // A metadata change leaves every preview alone: naming the photo would make
    // each window, this one included, reload it from disk or rebuild it.
    await state().setRating("b", 4);

    expect(h.broadcasts).toEqual([
      { type: "catalog-change", payload: { action: "update", origin: "test-window" } },
    ]);
  });

  it("batch-applies ratings and labels", async () => {
    await state().applyRating(["a", "b"], 5);
    await state().applyColorLabel(["a", "b"], "green");

    expect(state().photos.map((p) => p.rating)).toEqual([5, 5, 0]);
    expect(state().photos.map((p) => p.colorLabel)).toEqual(["green", "green", "none"]);
  });

  it("ignores ids that are not in the catalogue", async () => {
    await state().applyRating(["ghost"], 5);

    expect(store.rows.size).toBe(0);
    expect(h.broadcasts).toEqual([]);
  });

  it("stores both changes when a second lands while extensions hear of the first", async () => {
    const hooks = gate();
    h.metadataGate = hooks.promise;

    const rating = state().setRating("a", 3);
    await vi.waitFor(() => expect(h.metadata).toHaveLength(1));
    const flag = state().setFlag("a", "pick");
    hooks.open();
    await Promise.all([rating, flag]);

    expect(store.rows.get("a")).toMatchObject({ rating: 3, flag: "pick" });
    expect(state().photos[0]).toMatchObject({ rating: 3, flag: "pick" });
    expect(h.metadata.map((ctx) => [ctx.photos[0].rating, ctx.photos[0].flag])).toEqual([
      [3, "none"],
      [3, "pick"],
    ]);
  });

  it("stores a selection's rating and a label that follows it while extensions hear of the rating", async () => {
    const hooks = gate();
    h.metadataGate = hooks.promise;

    const rating = state().applyRating(["a", "b", "c"], 5);
    await vi.waitFor(() => expect(h.metadata).toHaveLength(1));
    const label = state().setColorLabel("b", "red");
    hooks.open();
    await Promise.all([rating, label]);

    expect(["a", "b", "c"].map((id) => store.rows.get(id)?.rating)).toEqual([5, 5, 5]);
    expect(store.rows.get("b")).toMatchObject({ rating: 5, colorLabel: "red" });
  });

  it("hands extensions the post-mutation records and a null edit state when none is stored", async () => {
    await state().setRating("a", 2);

    const [ctx] = h.metadata;
    expect(ctx.photos.map((p) => [p.id, p.rating])).toEqual([["a", 2]]);
    await expect(ctx.getEditState("a")).resolves.toBeNull();
  });
});

describe("keywords", () => {
  beforeEach(() => {
    useCatalogStore.setState({
      photos: [photo("a", { keywords: ["sky"] }), photo("b", { keywords: [] })],
    });
  });

  it("adds a keyword once, however often it is applied", async () => {
    await state().addKeyword("a", "dawn");
    await state().addKeyword("a", "dawn");

    expect(state().photos[0].keywords).toEqual(["sky", "dawn"]);
  });

  it("removes a keyword and leaves the rest in order", async () => {
    await state().addKeyword("a", "dawn");
    await state().removeKeyword("a", "sky");

    expect(state().photos[0].keywords).toEqual(["dawn"]);
  });

  it("adds only the missing keywords across a selection", async () => {
    await state().addKeywords(["a", "b"], ["sky", "sea"]);

    expect(state().photos[0].keywords).toEqual(["sky", "sea"]);
    expect(state().photos[1].keywords).toEqual(["sky", "sea"]);
    expect(store.rows.get("a")?.keywords).toEqual(["sky", "sea"]);
  });

  it("strips keywords from a selection, ignoring photos that lack them", async () => {
    await state().addKeywords(["a", "b"], ["sea"]);
    await state().removeKeywords(["a", "b"], ["sky"]);

    expect(state().photos[0].keywords).toEqual(["sea"]);
    expect(state().photos[1].keywords).toEqual(["sea"]);
  });
});

describe("rotatePhotos", () => {
  it("bakes the turn into the preview and swaps the stored dimensions", async () => {
    const a = previewed("a");
    useCatalogStore.setState({ photos: [a] });

    await state().rotatePhotos(["a"], 90);

    const rotated = state().photos[0];
    expect(rotated.rotation).toBe(90);
    expect(rotated.width).toBe(4000);
    expect(rotated.height).toBe(6000);
    expect(await rotated.thumbnailBlob!.text()).toBe("a+90");
    expect(liveUrls.has(a.thumbnailUrl)).toBe(false);
    expect(liveUrls.has(rotated.thumbnailUrl as string)).toBe(true);
    expect(store.rows.get("a")?.rotation).toBe(90);
  });

  // A turn moves no photo in the catalogue, so a grid sorted by name or date
  // keeps its order instead of filtering and sorting every photo again.
  it("keeps the catalogue's structure and counts the fields a turn changes", async () => {
    const before = [previewed("a"), photo("b")];
    useCatalogStore.setState({ photos: before });

    await state().rotatePhotos(["a"], 90);

    expect(structureVersion(state().photos)).toBe(structureVersion(before));
    expect(fieldChanges(state().photos, ["rotation"])).toBe(1);
    expect(fieldChanges(state().photos, ["width", "height"])).toBe(2);
    expect(fieldChanges(state().photos, ["rating", "filename"])).toBe(0);
  });

  it("accumulates turns and keeps the angle in 0–359", async () => {
    useCatalogStore.setState({ photos: [photo("a", { rotation: 270 })] });

    await state().rotatePhotos(["a"], 180);

    expect(state().photos[0].rotation).toBe(90);
  });

  it("normalizes a negative turn into its positive equivalent", async () => {
    useCatalogStore.setState({ photos: [photo("a")] });

    await state().rotatePhotos(["a"], -90);

    expect(state().photos[0].rotation).toBe(270);
    expect(state().photos[0].width).toBe(4000);
  });

  it("leaves 180° dimensions alone", async () => {
    useCatalogStore.setState({ photos: [photo("a")] });

    await state().rotatePhotos(["a"], 180);

    expect([state().photos[0].width, state().photos[0].height]).toEqual([6000, 4000]);
  });

  it("skips a whole turn and a nonsense angle", async () => {
    useCatalogStore.setState({ photos: [photo("a")] });

    await state().rotatePhotos(["a"], 360);
    await state().rotatePhotos(["a"], Number.NaN);

    expect(state().photos[0].rotation).toBe(0);
    expect(store.rows.size).toBe(0);
    expect(h.broadcasts).toEqual([]);
  });

  it("names each photo it turned, so other windows reload those previews", async () => {
    useCatalogStore.setState({ photos: [previewed("a"), previewed("b"), previewed("c")] });

    await state().rotatePhotos(["a", "c"], 90);

    // Written to disk before the message goes out; this window already holds the
    // turned preview and ignores its own echo (origin).
    expect(h.broadcasts).toHaveLength(2);
    expect(h.broadcasts).toEqual(
      expect.arrayContaining([
        { type: "catalog-change", payload: { action: "update", id: "a", origin: "test-window" } },
        { type: "catalog-change", payload: { action: "update", id: "c", origin: "test-window" } },
      ]),
    );
  });

  it("names only the photos still in the catalogue when their previews were turned", async () => {
    useCatalogStore.setState({ photos: [previewed("a"), photo("b")] });
    const turning = gate();
    h.rotateGate = turning.promise;

    const rotation = state().rotatePhotos(["a", "b"], 90);
    state().mergeRemoteRecords([], ["a"]);
    turning.open();
    await rotation;

    expect(h.broadcasts).toEqual([
      { type: "catalog-change", payload: { action: "update", id: "b", origin: "test-window" } },
    ]);
  });

  it("turns a big selection a few previews at a time, then shows and stores it at once", async () => {
    const turnIds = Array.from({ length: 500 }, (_, i) => `p${i}`);
    const rest = Array.from({ length: 19_500 }, (_, i) => photo(`q${i}`));
    useCatalogStore.setState({ photos: [...turnIds.map((id) => previewed(id)), ...rest] });
    const puts = vi.spyOn(store.storage, "putPhotos");
    const single = vi.spyOn(store.storage, "putPhoto");
    let updates = 0;
    const unsubscribe = useCatalogStore.subscribe(() => void updates++);

    await state().rotatePhotos(turnIds, 90);
    unsubscribe();

    expect(h.peakTurning).toBeLessThanOrEqual(4);
    // The click-time turn marker, then every preview landing at once.
    expect(updates).toBe(2);
    expect(puts.mock.calls.length + single.mock.calls.length).toBe(1);
    expect(state().photos.slice(0, 500).every((p) => p.rotation === 90)).toBe(true);
    expect(state().photos[500]).toBe(rest[0]);
    expect(turnIds.every((id) => store.rows.get(id)?.rotation === 90)).toBe(true);
  });

  it("shows the turn at once and drops it when the preview lands", async () => {
    useCatalogStore.setState({ photos: [previewed("a")], pendingRotation: {} });
    const turning = gate();
    h.rotateGate = turning.promise;

    const rotation = state().rotatePhotos(["a"], 90);
    expect(state().pendingRotation).toEqual({ a: 90 });
    turning.open();
    await rotation;

    expect(state().pendingRotation).toEqual({});
  });

  it("keeps the turn shown through a retry, until the round that lands", async () => {
    useCatalogStore.setState({ photos: [previewed("a", { previewEdit: "edit-1" })], pendingRotation: {} });
    const turning = gate();
    h.rotateGate = turning.promise;

    const rotation = state().rotatePhotos(["a"], 90);
    editLands();
    turning.open();
    await vi.waitFor(() => expect(state().photos[0].rotation).toBe(90));
    await rotation;

    expect(state().pendingRotation).toEqual({});
  });

  it("shows a turn left the short way round", async () => {
    useCatalogStore.setState({ photos: [previewed("a")], pendingRotation: {} });
    const turning = gate();
    h.rotateGate = turning.promise;

    const rotation = state().rotatePhotos(["a"], -90);
    expect(state().pendingRotation).toEqual({ a: -90 });
    turning.open();
    await rotation;

    expect(state().pendingRotation).toEqual({});
    expect(state().photos[0].rotation).toBe(270);
  });

  it("keeps a second quick turn shown after the first one lands", async () => {
    useCatalogStore.setState({ photos: [previewed("a")], pendingRotation: {} });
    const first = gate();
    h.rotateGate = first.promise;
    const one = state().rotatePhotos(["a"], 90);
    const second = gate();
    h.rotateGate = second.promise;
    const two = state().rotatePhotos(["a"], 90);
    expect(state().pendingRotation).toEqual({ a: 180 });

    first.open();
    await one;
    expect(state().pendingRotation).toEqual({ a: 90 });

    second.open();
    await two;
    expect(state().pendingRotation).toEqual({});
    expect(state().photos[0].rotation).toBe(180);
  });

  it("drops the turn when the rotation fails", async () => {
    useCatalogStore.setState({ photos: [previewed("a")], pendingRotation: {} });
    vi.spyOn(store.storage, "putPhotos").mockRejectedValueOnce(new Error("disk full"));

    await expect(state().rotatePhotos(["a"], 90)).rejects.toThrow("disk full");

    expect(state().pendingRotation).toEqual({});
  });

  it("drops the turn of a photo that left the catalogue meanwhile", async () => {
    useCatalogStore.setState({ photos: [previewed("a")], pendingRotation: {} });
    const turning = gate();
    h.rotateGate = turning.promise;

    const rotation = state().rotatePhotos(["a"], 90);
    state().mergeRemoteRecords([], ["a"]);
    turning.open();
    await rotation;

    expect(state().pendingRotation).toEqual({});
  });

  /** An edit's preview landing on "a", as edited-thumbnail stores it. */
  const editLands = () => {
    const thumbnailBlob = new Blob(["edited"]);
    const thumbnailUrl = URL.createObjectURL(thumbnailBlob);
    state().mergeRebuiltPhoto("a", { thumbnailBlob, thumbnailUrl, previewEdit: "edit-2" });
    return thumbnailBlob;
  };

  it("shows the turn before writing it, so an edit's preview rendered meanwhile is turned", async () => {
    useCatalogStore.setState({ photos: [previewed("a", { previewEdit: "edit-1" })] });
    let shownWhileWritten: CatalogPhoto | undefined;
    vi.spyOn(store.storage, "putPhotos").mockImplementation(async (list) => {
      shownWhileWritten = state().photos[0];
      for (const p of list) store.rows.set(p.id, p);
    });

    await state().rotatePhotos(["a"], 90);

    expect(shownWhileWritten).toMatchObject({
      rotation: 90,
      width: 4000,
      height: 6000,
      previewEdit: "edit-1",
    });
    expect(await shownWhileWritten?.thumbnailBlob?.text()).toBe("a+90");
  });

  it("turns an edit's preview stored mid-turn, in place of the one it began with", async () => {
    useCatalogStore.setState({ photos: [previewed("a", { previewEdit: "edit-1" })] });
    const turning = gate();
    h.rotateGate = turning.promise;

    const rotation = state().rotatePhotos(["a"], 90);
    editLands();
    turning.open();
    await rotation;

    const turned = state().photos[0];
    expect(await turned.thumbnailBlob!.text()).toBe("edited+90");
    expect(turned.previewEdit).toBe("edit-2");
    expect(await store.rows.get("a")?.thumbnailBlob?.text()).toBe("edited+90");
    expect(store.rows.get("a")?.previewEdit).toBe("edit-2");
  });

  it("keeps an edit's preview stored once its turn was written, with the edit it shows", async () => {
    useCatalogStore.setState({ photos: [previewed("a", { previewEdit: "edit-1" })] });
    const hooks = gate();
    h.metadataGate = hooks.promise;

    const rotation = state().rotatePhotos(["a"], 90);
    await vi.waitFor(() => expect(h.metadata).toHaveLength(1));
    const edited = editLands();
    hooks.open();
    await rotation;

    const now = state().photos[0];
    expect(now).toMatchObject({ rotation: 90, width: 4000, height: 6000, previewEdit: "edit-2" });
    expect(now.thumbnailBlob).toBe(edited);
    expect(liveUrls.has(now.thumbnailUrl as string)).toBe(true);
    expect(liveUrls.size).toBe(1);
  });
});

describe("relocatePhotos and setCopyName", () => {
  it("persists the new paths of photos that moved on disk", async () => {
    useCatalogStore.setState({ photos: [photo("a"), photo("b")] });
    const moved = { ...photo("a"), relPath: "archive/a.NEF", folder: "archive" };

    await state().relocatePhotos([moved]);

    expect(state().photos[0].folder).toBe("archive");
    expect(store.rows.get("a")?.relPath).toBe("archive/a.NEF");
  });

  it("trims a virtual copy's display name and clears it when blank", async () => {
    useCatalogStore.setState({ photos: [photo("a-c1", { copyOf: "a" })] });

    await state().setCopyName("a-c1", "  dusk grade  ");
    expect(state().photos[0].copyName).toBe("dusk grade");

    await state().setCopyName("a-c1", "   ");
    expect(state().photos[0].copyName).toBeUndefined();
    expect(store.rows.get("a-c1")?.copyName).toBeUndefined();
  });

  it("ignores a copy-name change for an unknown photo", async () => {
    await state().setCopyName("ghost", "x");

    expect(store.rows.size).toBe(0);
    expect(h.broadcasts).toEqual([]);
  });

  it("stamps this window on a copy name and names no photo", async () => {
    useCatalogStore.setState({ photos: [photo("a-c1", { copyOf: "a" })] });

    await state().setCopyName("a-c1", "dusk grade");

    expect(h.broadcasts).toEqual([
      { type: "catalog-change", payload: { action: "update", origin: "test-window" } },
    ]);
  });

  it("stamps this window on every other catalog-change it sends", async () => {
    useCatalogStore.setState({ photos: [photo("a"), photo("b")] });

    state().replaceCatalog([photo("a"), photo("b")]);
    await state().addPhotos([photo("c")]);
    state().finalizeCatalog([photo("a"), photo("b"), photo("c")]);
    state().reconcileCatalog([photo("a"), photo("b"), photo("c")]);
    await state().relocatePhotos([photo("a", { relPath: "archive/a.NEF", folder: "archive" })]);
    await state().removePhoto("c");

    expect(
      h.broadcasts.map((m) => (m.type === "catalog-change" ? [m.payload.action, m.payload.origin] : m.type)),
    ).toEqual([
      ["add", "test-window"],
      ["add", "test-window"],
      ["add", "test-window"],
      ["add", "test-window"],
      ["update", "test-window"],
      ["remove", "test-window"],
    ]);
  });
});

describe("selection", () => {
  beforeEach(() => {
    useCatalogStore.setState({
      photos: [photo("a"), photo("b"), photo("c"), photo("d")],
    });
  });

  it("select replaces the selection and moves the active highlight", () => {
    state().select("b");
    state().select("c");

    expect(selected()).toEqual(["c"]);
    expect(state().activePhotoId).toBe("c");
  });

  it("toggleSelect adds and removes one photo at a time", () => {
    state().toggleSelect("a");
    state().toggleSelect("c");
    expect(selected()).toEqual(["a", "c"]);
    expect(state().activePhotoId).toBe("c");

    state().toggleSelect("a");
    expect(selected()).toEqual(["c"]);
    expect(state().activePhotoId).toBe("c");
  });

  it("hands the active highlight to a still-selected photo when the active one is dropped", () => {
    state().toggleSelect("a");
    state().toggleSelect("b");

    state().toggleSelect("b");

    expect(selected()).toEqual(["a"]);
    expect(state().activePhotoId).toBe("a");
  });

  it("clears the active highlight when the last selected photo is dropped", () => {
    state().toggleSelect("a");
    state().toggleSelect("a");

    expect(selected()).toEqual([]);
    expect(state().activePhotoId).toBeNull();
  });

  it("selectRange spans the order the user sees, not catalogue order", () => {
    state().select("d");
    // The grid is sorted the other way round; the run must follow that view.
    state().selectRange("b", ["d", "c", "b", "a"]);

    expect(selected().sort()).toEqual(["b", "c", "d"]);
  });

  it("selectRange works backwards from the anchor", () => {
    state().select("c");
    state().selectRange("a");

    expect(selected().sort()).toEqual(["a", "b", "c"]);
  });

  it("selectRange leaves the anchor put, so the next shift-click spans from it again", () => {
    state().select("b");
    state().selectRange("d");

    expect(state().activePhotoId).toBe("b");
    expect(selected().sort()).toEqual(["b", "c", "d"]);
  });

  it("selectRange extends a ctrl-click selection instead of replacing it", () => {
    state().toggleSelect("a");
    state().toggleSelect("c");
    state().selectRange("d");

    expect(selected().sort()).toEqual(["a", "c", "d"]);
  });

  it("selectRange with no anchor falls back to selecting the clicked photo", () => {
    state().selectRange("c");

    expect(selected()).toEqual(["c"]);
    expect(state().activePhotoId).toBe("c");
  });

  it("selectRange does nothing when either end is outside the visible order", () => {
    state().select("a");
    state().selectRange("c", ["c", "d"]); // anchor "a" is filtered out of the view

    expect(selected()).toEqual(["a"]);
  });

  it("selectAll takes the visible ids, or the whole catalogue when given none", () => {
    state().selectAll(["b", "c"]);
    expect(selected()).toEqual(["b", "c"]);

    state().selectAll();
    expect(selected()).toEqual(["a", "b", "c", "d"]);
  });

  it("deselectAll clears the selection and the active highlight", () => {
    state().select("a");
    state().deselectAll();

    expect(selected()).toEqual([]);
    expect(state().activePhotoId).toBeNull();
  });
});

describe("setActivePhoto", () => {
  it("announces a local change to the other windows", () => {
    state().setActivePhoto("a");

    expect(state().activePhotoId).toBe("a");
    expect(h.broadcasts).toEqual([
      { type: "selection-change", payload: { activePhotoId: "a" } },
    ]);
  });

  it("never re-broadcasts a change that arrived from another window", () => {
    // Echoing it lets two windows ping-pong between interleaved ids forever.
    state().setActivePhoto("a", { broadcast: false });

    expect(state().activePhotoId).toBe("a");
    expect(h.broadcasts).toEqual([]);
  });

  it("stays quiet when the id is already active", () => {
    state().setActivePhoto("a");
    h.broadcasts.length = 0;

    state().setActivePhoto("a");

    expect(h.broadcasts).toEqual([]);
  });

  it("clears the highlight without announcing an empty selection", () => {
    state().setActivePhoto("a");
    h.broadcasts.length = 0;

    state().setActivePhoto(null);

    expect(state().activePhotoId).toBeNull();
    expect(h.broadcasts).toEqual([]);
  });
});

describe("startup and reconnect", () => {
  it("loadCatalog holds the loading flag across the reopen", async () => {
    let loadingDuringOpen = false;
    h.openLast.mockImplementation(async () => {
      loadingDuringOpen = state().loading;
    });

    await state().loadCatalog();

    expect(loadingDuringOpen).toBe(true);
    expect(state().loading).toBe(false);
  });

  it("loadCatalog clears the loading flag when the reopen fails", async () => {
    h.openLast.mockRejectedValue(new Error("folder gone"));

    await expect(state().loadCatalog()).rejects.toThrow("folder gone");
    expect(state().loading).toBe(false);
  });

  it("reconnectFiles clears the reconnect prompt and forces a bitmap reload", async () => {
    useCatalogStore.setState({ needsReconnect: true });
    h.reconnectLast.mockResolvedValue(true);

    await state().reconnectFiles();

    expect(state().needsReconnect).toBe(false);
    expect(state().fileAccessNonce).toBe(1);
    expect(state().reconnecting).toBe(false);
  });

  it("reconnectFiles keeps the prompt up when permission is refused", async () => {
    h.reconnectLast.mockResolvedValue(false);

    await state().reconnectFiles();

    expect(state().needsReconnect).toBe(true);
    expect(state().reconnecting).toBe(false);
  });

  it("reconnectFiles ignores a second click while a re-grant is in flight", async () => {
    useCatalogStore.setState({ reconnecting: true });

    await state().reconnectFiles();

    expect(state().fileAccessNonce).toBe(0);
    expect(state().reconnecting).toBe(true);
  });
});

describe("stacks", () => {
  beforeEach(() => {
    useCatalogStore.setState({ photos: [photo("a"), photo("b"), photo("c"), photo("d")] });
  });

  const stacked = () =>
    state().photos.map((p) => [p.id, p.stackId !== undefined, p.stackCover === true] as const);

  it("puts the photos in one stack, with the cover marked, and writes them through", async () => {
    await state().setStack(["a", "b", "c"], { cover: "b" });

    const [a, b, c, d] = state().photos;
    expect(a.stackId).toBeDefined();
    expect(new Set([a.stackId, b.stackId, c.stackId]).size).toBe(1);
    expect(d.stackId).toBeUndefined();
    expect(stacked().map(([, , cover]) => cover)).toEqual([false, true, false, false]);
    expect(store.rows.get("b")).toMatchObject({ stackId: a.stackId, stackCover: true });
  });

  it("stacks a long list of ids without a pass over the catalogue for each", async () => {
    const list = Array.from({ length: 2000 }, (_, i) => photo(`s${i}`));
    useCatalogStore.setState({ photos: list });
    const scans = vi.spyOn(Array.prototype, "some");

    await state().setStack(list.map((p) => p.id));

    expect(scans.mock.calls.length).toBeLessThan(10);
    expect(state().photos.every((p) => p.stackId !== undefined)).toBe(true);
  });

  it("marks the first id as the cover when none is named, and keeps one mark only", async () => {
    await state().setStack(["a", "b"], { cover: "a" });
    await state().setStack(["c", "b", "a"]);

    expect(stacked().map(([, , cover]) => cover)).toEqual([false, false, true, false]);
    expect(stackOf(state().photos, "a")?.cover).toBe("c");
  });

  it("marks the first id as the cover when the named cover isn't a member", async () => {
    await state().setStack(["b", "c"], { cover: "d" });

    expect(stackOf(state().photos, "b")?.cover).toBe("b");
  });

  it("makes no stack of fewer than two photos, or of photos that aren't here", async () => {
    await state().setStack(["a"]);
    await state().setStack(["a", "ghost"]);

    expect(stacked().every(([, inStack]) => !inStack)).toBe(true);
    expect(store.rows.size).toBe(0);
  });

  it("takes photos out of their stack with clearStack", async () => {
    await state().setStack(["a", "b", "c"], { cover: "a" });
    await state().clearStack(["a"]);

    expect(stacked()).toEqual([
      ["a", false, false],
      ["b", true, false],
      ["c", true, false],
      ["d", false, false],
    ]);
    expect(store.rows.get("a")?.stackId).toBeUndefined();
  });

  it("names no photo in its broadcast, like any other metadata", async () => {
    await state().setStack(["a", "b"]);

    expect(h.broadcasts).toEqual([
      { type: "catalog-change", payload: { action: "update", origin: "test-window" } },
    ]);
  });

  it("drops a removed photo from its stack and leaves the rest stacked", async () => {
    await state().setStack(["a", "b", "c"]);
    await state().removePhotos(["a"]);

    expect(stackOf(state().photos, "b")?.ids).toEqual(["b", "c"]);
    await state().removePhotos(["b"]);
    expect(stackOf(state().photos, "c")).toBeNull();
  });
});

describe("input profiles", () => {
  beforeEach(() => {
    useCatalogStore.setState({ photos: [photo("a"), photo("b"), photo("c")] });
  });

  it("stores a token on the photos named, and writes them through", async () => {
    await state().setInputProfile(["a", "c", "ghost"], "assign:p3");

    expect(state().photos.map((p) => p.inputProfile)).toEqual(["assign:p3", undefined, "assign:p3"]);
    expect(store.rows.get("c")).toMatchObject({ inputProfile: "assign:p3" });
    expect(store.rows.has("b")).toBe(false);
  });

  it("clears it with null", async () => {
    await state().setInputProfile(["a", "b"], "embedded");
    await state().setInputProfile(["a"], null);

    expect(state().photos[0]).not.toHaveProperty("inputProfile");
    expect(state().photos[1].inputProfile).toBe("embedded");
    expect(store.rows.get("a")?.inputProfile).toBeUndefined();
  });

  it("names no photo in its broadcast, like any other metadata", async () => {
    await state().setInputProfile(["a"], "embedded");

    expect(h.broadcasts).toEqual([
      { type: "catalog-change", payload: { action: "update", origin: "test-window" } },
    ]);
  });
});
