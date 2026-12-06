// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The catalogue's metadata undo: ratings, flags, colour labels, keywords and turns
// made in this window come back one step at a time, a change to many photos as one
// step, and each step puts back only what it changed. Storage runs in memory; the
// broadcast, the extension hooks and the preview turn are observed stand-ins.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BroadcastMessage } from "./broadcast";
import type { CatalogPhoto, EditState } from "@/catalog/types";
import type { CatalogStorage } from "@/catalog/storage";

const h = vi.hoisted(() => ({
  broadcasts: [] as BroadcastMessage[],
  metadata: [] as CatalogPhoto[][],
  rotateGate: null as Promise<void> | null,
}));

vi.mock("./broadcast", () => ({
  broadcast: (message: BroadcastMessage) => void h.broadcasts.push(message),
  onBroadcast: () => () => {},
  WINDOW_ID: "test-window",
}));

vi.mock("@/extensions/registry", () => ({
  emitMetadataChange: async (ctx: { photos: CatalogPhoto[] }) => void h.metadata.push(ctx.photos),
  emitPhotoRemove: async () => {},
}));

vi.mock("@/catalog/orient", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/catalog/orient")>()),
  rotateBlob: async (blob: Blob, deg: number) => {
    if (h.rotateGate) await h.rotateGate;
    return new Blob([`${await blob.text()}+${deg}`]);
  },
}));

import { setCatalogStorage } from "@/catalog/storage";
import { storedPhoto } from "@/catalog/types";
import { useCatalogStore } from "./catalog-store";
import { useNotifications } from "./notification-store";
import {
  canRedoMetadata,
  canUndoMetadata,
  groupMetadataUndo,
  noteDevelopChange,
  redoTakesMetadata,
  undoTakesMetadata,
} from "./metadata-undo";

function memoryCatalogStorage() {
  const rows = new Map<string, CatalogPhoto>();
  const edits = new Map<string, EditState>();
  const storage: CatalogStorage = {
    putPhoto: async (p) => void rows.set(p.id, p),
    putPhotos: async (list) => {
      for (const p of list) rows.set(p.id, p);
    },
    deletePhotos: async (ids) => void ids.forEach((id) => rows.delete(id)),
    getEditState: async (id) => edits.get(id),
    putEditState: async (e) => void edits.set(e.photoId, e),
    putEditStates: async (list) => {
      for (const e of list) edits.set(e.photoId, e);
    },
  };
  return { storage, rows };
}

function photo(id: string, over: Partial<CatalogPhoto> = {}): CatalogPhoto {
  return {
    id,
    filename: `${id}.NEF`,
    relPath: `trip/${id}.NEF`,
    folder: "trip",
    directoryHandle: null,
    fileHandle: null,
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

function previewed(id: string, over: Partial<CatalogPhoto> = {}): CatalogPhoto {
  const thumbnailBlob = new Blob([id]);
  return { ...photo(id, over), thumbnailBlob, thumbnailUrl: URL.createObjectURL(thumbnailBlob) };
}

function gate(): { promise: Promise<void>; open: () => void } {
  let open = () => {};
  const promise = new Promise<void>((resolve) => (open = resolve));
  return { promise, open: () => open() };
}

const state = () => useCatalogStore.getState();
const byId = (id: string) => state().photos.find((p) => p.id === id)!;
const ratings = () => state().photos.map((p) => p.rating);

let store: ReturnType<typeof memoryCatalogStorage>;
let urlSeq = 0;

beforeEach(() => {
  urlSeq = 0;
  vi.spyOn(URL, "createObjectURL").mockImplementation(() => `blob:test/${urlSeq++}`);
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
  h.broadcasts.length = 0;
  h.metadata.length = 0;
  h.rotateGate = null;
  useNotifications.setState({ notices: [] });
  // Each test opens its own catalogue, so no step of an earlier test is undoable here.
  store = memoryCatalogStorage();
  setCatalogStorage(store.storage);
  useCatalogStore.setState({
    photos: [photo("a"), photo("b", { rating: 2 }), photo("c")],
    selectedIds: new Set(),
    activePhotoId: null,
  });
});

afterEach(() => {
  setCatalogStorage(null);
  vi.restoreAllMocks();
});

describe("undo and redo of ratings, flags and colour labels", () => {
  it("takes back a rating and puts it back again", async () => {
    await state().setRating("a", 4);

    expect(await state().undoMetadata()).toBe(true);
    expect(byId("a").rating).toBe(0);
    expect(store.rows.get("a")?.rating).toBe(0);

    expect(await state().redoMetadata()).toBe(true);
    expect(byId("a").rating).toBe(4);
    expect(store.rows.get("a")?.rating).toBe(4);
  });

  it("takes back a rating given to many photos as one step, each to its own rating", async () => {
    await state().applyRating(["a", "b", "c"], 5);
    expect(ratings()).toEqual([5, 5, 5]);

    await state().undoMetadata();

    expect(ratings()).toEqual([0, 2, 0]);
    expect(canUndoMetadata()).toBe(false);
    await state().redoMetadata();
    expect(ratings()).toEqual([5, 5, 5]);
  });

  it("steps back through several changes in the order they were made", async () => {
    await state().setFlag("a", "pick");
    await state().applyFlag(["a", "b"], "reject");
    await state().setColorLabel("c", "red");

    await state().undoMetadata();
    expect(byId("c").colorLabel).toBe("none");
    expect([byId("a").flag, byId("b").flag]).toEqual(["reject", "reject"]);

    await state().undoMetadata();
    expect([byId("a").flag, byId("b").flag]).toEqual(["pick", "none"]);

    await state().undoMetadata();
    expect(byId("a").flag).toBe("none");
    expect(await state().undoMetadata()).toBe(false);
  });

  it("makes no step for a write that changes nothing", async () => {
    await state().setRating("a", 3);
    await state().setRating("a", 3);
    await state().applyRating(["ghost"], 5);

    await state().undoMetadata();

    expect(byId("a").rating).toBe(0);
    expect(canUndoMetadata()).toBe(false);
  });

  it("drops what could be redone once a new change is made", async () => {
    await state().setRating("a", 3);
    await state().undoMetadata();
    expect(canRedoMetadata()).toBe(true);

    await state().setFlag("b", "pick");

    expect(canRedoMetadata()).toBe(false);
    expect(await state().redoMetadata()).toBe(false);
    expect(byId("a").rating).toBe(0);
  });

  it("writes an undo like any change: stored, heard by extensions and announced", async () => {
    await state().setRating("a", 3);
    h.broadcasts.length = 0;
    h.metadata.length = 0;

    await state().undoMetadata();

    expect(store.rows.get("a")?.rating).toBe(0);
    expect(h.metadata.map((photos) => photos.map((p) => [p.id, p.rating]))).toEqual([[["a", 0]]]);
    expect(h.broadcasts).toEqual([
      { type: "catalog-change", payload: { action: "update", origin: "test-window" } },
    ]);
  });

  it("leaves catalogue data that isn't metadata out of the history: stacks and input profiles", async () => {
    await state().setRating("a", 1);
    await state().setStack(["a", "b"]);
    await state().setInputProfile(["c"], "camera-standard");

    await state().undoMetadata();

    expect(byId("a").rating).toBe(0);
    expect(byId("a").stackId).toBeDefined();
    expect(byId("c").inputProfile).toBe("camera-standard");
  });
});

describe("keywords", () => {
  it("takes back the keywords a change put on, leaving those a photo already had", async () => {
    useCatalogStore.setState({ photos: [photo("a", { keywords: ["sky"] }), photo("b")] });
    await state().addKeywords(["a", "b"], ["sky", "sea"]);

    await state().undoMetadata();

    expect(byId("a").keywords).toEqual(["sky"]);
    expect(byId("b").keywords).toEqual([]);
    await state().redoMetadata();
    expect(byId("a").keywords).toEqual(["sky", "sea"]);
    expect(byId("b").keywords).toEqual(["sky", "sea"]);
  });

  it("puts back a keyword a change took off", async () => {
    useCatalogStore.setState({ photos: [photo("a", { keywords: ["sky", "dawn"] })] });
    await state().removeKeyword("a", "sky");

    await state().undoMetadata();
    expect(byId("a").keywords).toEqual(["dawn", "sky"]);

    await state().redoMetadata();
    expect(byId("a").keywords).toEqual(["dawn"]);
  });

  it("undoes a single keyword added in the Info field", async () => {
    await state().addKeyword("a", "dawn");
    await state().undoMetadata();
    expect(byId("a").keywords).toEqual([]);
  });
});

describe("photos that changed since the step", () => {
  it("puts back only the fields the step changed, keeping another window's later changes", async () => {
    await state().applyRating(["a", "b"], 5);
    state().mergeRemoteRecords(
      [storedPhoto({ ...byId("a"), flag: "pick", keywords: ["from-elsewhere"] })],
      [],
    );

    await state().undoMetadata();

    expect(byId("a")).toMatchObject({ rating: 0, flag: "pick", keywords: ["from-elsewhere"] });
    expect(store.rows.get("a")).toMatchObject({ rating: 0, flag: "pick", keywords: ["from-elsewhere"] });
    expect(byId("b").rating).toBe(2);
  });

  it("takes off only the keywords the step added, keeping one added elsewhere since", async () => {
    await state().addKeywords(["a"], ["sea"]);
    state().mergeRemoteRecords([storedPhoto({ ...byId("a"), keywords: ["sea", "boat"] })], []);

    await state().undoMetadata();

    expect(byId("a").keywords).toEqual(["boat"]);
  });

  it("never makes a step of another window's records", async () => {
    state().mergeRemoteRecords([storedPhoto({ ...byId("a"), rating: 4 })], []);

    expect(canUndoMetadata()).toBe(false);
    expect(await state().undoMetadata()).toBe(false);
    expect(byId("a").rating).toBe(4);
  });

  it("skips a photo removed since and undoes the rest", async () => {
    await state().applyRating(["a", "c"], 3);
    await state().removePhotos(["c"]);

    await state().undoMetadata();

    expect(state().photos.map((p) => [p.id, p.rating])).toEqual([["a", 0], ["b", 2]]);
  });

  it("forgets the steps of a project once another is open", async () => {
    await state().setRating("a", 3);
    setCatalogStorage(memoryCatalogStorage().storage);

    expect(canUndoMetadata()).toBe(false);
    expect(await state().undoMetadata()).toBe(false);
    expect(byId("a").rating).toBe(3);
  });
});

describe("turns", () => {
  it("turns a photo back, preview, size and all, and turns it again on redo", async () => {
    useCatalogStore.setState({ photos: [previewed("a")] });
    await state().rotatePhotos(["a"], 90);

    await state().undoMetadata();

    const back = byId("a");
    expect(back).toMatchObject({ rotation: 0, width: 6000, height: 4000 });
    expect(await back.thumbnailBlob!.text()).toBe("a+90+270");
    expect(store.rows.get("a")?.rotation).toBe(0);

    await state().redoMetadata();
    expect(byId("a")).toMatchObject({ rotation: 90, width: 4000, height: 6000 });
  });

  it("takes back one turn of several, keeping the others", async () => {
    useCatalogStore.setState({ photos: [previewed("a"), previewed("b")] });
    await state().rotatePhotos(["a", "b"], 90);
    await state().rotatePhotos(["a"], 90);

    await state().undoMetadata();

    expect([byId("a").rotation, byId("b").rotation]).toEqual([90, 90]);
    await state().undoMetadata();
    expect([byId("a").rotation, byId("b").rotation]).toEqual([0, 0]);
  });

  it("is undoable at once, before the turned preview has landed, and ends unturned", async () => {
    useCatalogStore.setState({ photos: [previewed("a")] });
    const turning = gate();
    h.rotateGate = turning.promise;

    const turn = state().rotatePhotos(["a"], 90);
    const undo = state().undoMetadata();
    turning.open();
    await Promise.all([turn, undo]);

    expect(byId("a")).toMatchObject({ rotation: 0, width: 6000, height: 4000 });
    expect(store.rows.get("a")?.rotation).toBe(0);
    expect(state().pendingRotation).toEqual({});
  });
});

describe("which history Ctrl+Z takes in Develop", () => {
  // Develop's own history keeps priority there: a metadata step is taken back only
  // while it is newer than this window's last develop change, or when the open
  // photo has no develop step left to take back. Redo mirrors it.

  it("takes the metadata step made after the last develop change", async () => {
    noteDevelopChange();
    await state().setRating("a", 3);

    expect(undoTakesMetadata(true)).toBe(true);
  });

  it("takes the develop step when a develop change came after the metadata step", async () => {
    await state().setRating("a", 3);
    noteDevelopChange();

    expect(undoTakesMetadata(true)).toBe(false);
  });

  it("falls back to the metadata step when the photo has no develop step to take back", async () => {
    await state().setRating("a", 3);
    noteDevelopChange();

    expect(undoTakesMetadata(false)).toBe(true);
  });

  it("takes nothing of the catalogue's when it has no step", () => {
    expect(undoTakesMetadata(false)).toBe(false);
    expect(redoTakesMetadata(false)).toBe(false);
  });

  it("redoes in the reverse order of the undos", async () => {
    noteDevelopChange(); // an exposure change
    await state().setRating("a", 3);

    expect(undoTakesMetadata(true)).toBe(true);
    await state().undoMetadata();
    expect(undoTakesMetadata(true)).toBe(false);
    noteDevelopChange(); // the exposure change undone

    expect(redoTakesMetadata(true)).toBe(false);
    noteDevelopChange(); // the exposure change redone
    // Nothing more to redo in Develop: the rating comes back.
    expect(redoTakesMetadata(false)).toBe(true);
  });

  it("redoes the metadata step undone after the last develop change first", async () => {
    noteDevelopChange();
    await state().setRating("a", 3);
    await state().undoMetadata();

    expect(redoTakesMetadata(true)).toBe(true);
  });
});

describe("a group of changes made as one step", () => {
  it("takes back several writes at once and makes them again", async () => {
    useCatalogStore.setState({ photos: [photo("a", { keywords: ["beach"] }), photo("b", { keywords: ["beach"] })] });

    await groupMetadataUndo("rename of keyword “beach”", async () => {
      await state().addKeywords(["a", "b"], ["shore"]);
      await state().removeKeywords(["a", "b"], ["beach"]);
    });

    await state().undoMetadata();
    expect([byId("a").keywords, byId("b").keywords]).toEqual([["beach"], ["beach"]]);
    expect(canUndoMetadata()).toBe(false);

    await state().redoMetadata();
    expect([byId("a").keywords, byId("b").keywords]).toEqual([["shore"], ["shore"]]);
  });

  it("joins a group started inside another to the outer one", async () => {
    await groupMetadataUndo("outer", async () => {
      await state().setRating("a", 2);
      await groupMetadataUndo("inner", () => state().setFlag("b", "pick"));
    });

    await state().undoMetadata();

    expect([byId("a").rating, byId("b").flag]).toEqual([0, "none"]);
    expect(canUndoMetadata()).toBe(false);
  });

  it("makes no step when nothing in it changes, and keeps the step before it", async () => {
    await state().setRating("a", 4);
    const hooks = { onUndo: vi.fn(), onRedo: vi.fn() };

    await groupMetadataUndo("nothing", () => state().setRating("a", 4), hooks);

    expect(canRedoMetadata()).toBe(false);
    await state().undoMetadata();
    expect(byId("a").rating).toBe(0);
    expect(hooks.onUndo).not.toHaveBeenCalled();
  });

  it("hands back what its function returns", async () => {
    await expect(groupMetadataUndo("answer", async () => 42)).resolves.toBe(42);
  });

  it("keeps the writes made before its function threw, as one step", async () => {
    await expect(
      groupMetadataUndo("half done", async () => {
        await state().applyRating(["a", "c"], 3);
        throw new Error("disk full");
      }),
    ).rejects.toThrow("disk full");

    await state().undoMetadata();
    expect(ratings()).toEqual([0, 2, 0]);
  });

  it("tells its hooks after its undo and its redo have been written", async () => {
    const seen: string[] = [];
    await groupMetadataUndo("tagged", () => state().addKeyword("a", "dune"), {
      onUndo: () => seen.push(`undo:${byId("a").keywords.join()}`),
      onRedo: () => seen.push(`redo:${byId("a").keywords.join()}`),
    });

    await state().undoMetadata();
    await state().redoMetadata();

    expect(seen).toEqual(["undo:", "redo:dune"]);
  });
});

describe("the notice an undo or redo shows", () => {
  const messages = () => useNotifications.getState().notices.map((n) => n.message);

  it("names the change and how many photos it was made to", async () => {
    await state().applyRating(["a", "b", "c"], 5);
    await state().undoMetadata();
    expect(messages()).toEqual(["Undid rating on 3 photos"]);
  });

  it("names a single keyword", async () => {
    await state().addKeyword("a", "dune");
    await state().undoMetadata();
    await state().redoMetadata();
    expect(messages()).toEqual(["Redid keyword “dune”"]);
  });

  it.each<[string, () => Promise<void>, string]>([
    ["a flag", () => state().setFlag("a", "pick"), "Undid flag"],
    ["a colour label on two photos", () => state().applyColorLabel(["a", "b"], "red"), "Undid colour label on 2 photos"],
    ["several keywords", () => state().addKeywords(["a"], ["sea", "sky"]), "Undid keywords"],
    ["a turn", () => state().rotatePhotos(["a"], 90), "Undid rotation"],
    ["a group", () => groupMetadataUndo("deletion of keyword “beach”", () => state().addKeyword("a", "x")), "Undid deletion of keyword “beach”"],
  ])("names %s", async (_name, change, message) => {
    await change();
    await state().undoMetadata();
    expect(messages()).toEqual([message]);
  });

  it("shows one notice for a run of undos, saying the last", async () => {
    await state().setRating("a", 1);
    await state().setFlag("a", "pick");
    await state().undoMetadata();
    await state().undoMetadata();
    expect(messages()).toEqual(["Undid rating"]);
  });

  it("is Safelight's own, under no extension's name", async () => {
    await state().setRating("a", 1);
    await state().undoMetadata();
    expect(useNotifications.getState().notices[0]).toMatchObject({ source: "", tone: "info" });
  });

  it("shows nothing when there is nothing to undo", async () => {
    await state().undoMetadata();
    expect(messages()).toEqual([]);
  });
});
