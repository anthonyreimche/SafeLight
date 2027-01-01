// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// An extension that covers files the open project's scan left out (installed or
// turned on since) has the project opened again, on what it shows. Everything
// the open flow touches is a leaf stub.

import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ open: vi.fn(), active: null as string | null }));

vi.mock("@/state/detach", () => ({ detachedModule: () => null }));
vi.mock("@/raw/decode-pool", () => ({ warmDecodePool: async () => {} }));
vi.mock("@/modules/library/import-photos", () => ({
  repairMissingPreviews: async () => {},
  preDecodeRawsForCache: async () => {},
  readMissingCaptureTimes: async () => {},
  settleFileReadings: async () => {},
  readPendingMetadata: async () => {},
}));
vi.mock("@/modules/library/changed-files", () => ({
  changesWhileClosed: () => ({ resaved: [], touched: [], restamped: [] }),
  refreshChangedFiles: async () => {},
}));
vi.mock("./project-storage", () => ({
  ProjectStorage: { open: h.open },
  onSaveStatus: () => () => {},
  onLockLost: () => () => {},
  flushLeftCopies: () => {},
}));
vi.mock("./recent", () => ({ addRecentProject: async () => {}, getLastProject: async () => null, recentHandle: () => null }));
vi.mock("@/catalog/storage", () => ({ catalogStorage: () => ({ flush: async () => {} }), setCatalogStorage: () => {} }));
vi.mock("@/raw/raw-cache", () => ({ setRawCacheDir: () => {} }));
vi.mock("@/state/thumbnail-loader", () => ({ requestThumbnail: () => {}, setThumbnailLoader: () => 1, thumbnailGen: () => 1 }));
vi.mock("@/state/settings-store", () => ({ getSettings: () => ({}) }));
vi.mock("@/state/catalog-store", () => ({
  photoById: () => undefined,
  setLastProjectOpener: () => {},
  useCatalogStore: {
    getState: () => ({
      photos: [{ id: "p1" }],
      selectedIds: new Set(),
      activePhotoId: h.active,
      setActivePhoto: (id: string) => void (h.active = id),
      replaceCatalog: () => void (h.active = null),
      finalizeCatalog: () => {},
      reconcileCatalog: () => {},
      appendPhotos: () => {},
    }),
    setState: () => {},
  },
}));
vi.mock("@/modules/library/photo-navigation", () => ({ visibleList: () => [] }));
vi.mock("@/state/ui-store", () => ({
  useUIStore: {
    subscribe: () => () => {},
    getState: () => ({ setActiveFolder: () => {}, filter: {}, sortField: "name", sortDirection: "asc", activeFolder: null }),
  },
}));

const root = { name: "Trip" } as FileSystemDirectoryHandle;
const storage = { readPreview: async () => null, close: () => {}, heldPhoto: () => undefined };

/** ProjectStorage.open for a folder whose scan leaves `skipped` out. */
const opens =
  (skipped: Record<string, number>, walked: Promise<void> = Promise.resolve()) =>
  async (_root: unknown, _deps: unknown, _onPhoto: unknown, onRead: (...args: unknown[]) => void) => {
    onRead(storage, {}, []);
    await walked;
    return { storage, rawCacheDir: {}, tree: null, unreadable: [], skipped, photos: [], storageLocation: "in-folder" };
  };
const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

let store: typeof import("./project-store").useProjectStore;
let types: typeof import("@/catalog/file-types");
const register = (ext: string) =>
  types.registerFileType("ext", { id: `type${ext}`, label: "Video", extensions: [ext], still: async () => null });

beforeEach(async () => {
  vi.resetModules();
  h.active = null;
  h.open.mockReset();
  h.open.mockImplementation(opens({}));
  h.open.mockImplementationOnce(opens({ ".mov": 2, ".txt": 1 }));
  vi.stubGlobal("window", { addEventListener: () => {}, requestIdleCallback: (run: () => void) => run() });
  vi.stubGlobal("requestAnimationFrame", () => 0);
  ({ useProjectStore: store } = await import("./project-store"));
  types = await import("@/catalog/file-types");
});

describe("a file type registered with a project open", () => {
  it("opens the project again to take its files in, once, on the photo shown", async () => {
    await store.getState().openProject(root);
    h.active = "p1";
    register(".mov");
    register(".mts");
    await vi.waitFor(() => expect(h.open).toHaveBeenCalledTimes(2));
    await vi.waitFor(() => expect(store.getState().opening).toBe(false));
    await settle();
    expect(h.open).toHaveBeenCalledTimes(2);
    expect(store.getState().root).toBe(root);
    expect(h.active).toBe("p1");
  });

  it("waits for an open under way", async () => {
    let finish = () => {};
    h.open.mockReset();
    h.open.mockImplementationOnce(opens({ ".mov": 1 }, new Promise((resolve) => (finish = resolve))));
    h.open.mockImplementation(opens({}));
    const opening = store.getState().openProject(root);
    register(".mov");
    await settle();
    expect(h.open).toHaveBeenCalledTimes(1);
    finish();
    await opening;
    await vi.waitFor(() => expect(h.open).toHaveBeenCalledTimes(2));
  });

  it("leaves a project alone that holds none of its files", async () => {
    await store.getState().openProject(root);
    register(".mkv");
    await settle();
    expect(h.open).toHaveBeenCalledTimes(1);
  });
});
