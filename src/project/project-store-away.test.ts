// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Opening a project whose folder isn't there on the catalogue this computer keeps,
// and opening it again once the folder is back. ProjectStorage.open and the watch on
// the folder (folder-return.ts) are stubs; project-store.ts is real.

import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CatalogPhoto } from "@/catalog/types";
import { photo } from "@/catalog/stored-edit.fixtures";

const h = vi.hoisted(() => ({
  open: vi.fn(),
  kept: null as string | null,
  there: true,
  /** Where the folder is now, when its drive came back under another letter. */
  at: null as string | null,
  choice: vi.fn(),
  bindKept: vi.fn(),
  refuseKept: vi.fn(),
  removeRecent: vi.fn(),
  /** The watches on a folder's return: where it looks, and what to call. */
  watches: [] as { look: () => Promise<string | null>; back: (path: string) => void; stopped: boolean }[],
  catalog: { photos: [] as CatalogPhoto[], selectedIds: new Set<string>(), activePhotoId: null as string | null },
}));

vi.mock("./native-fs", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./native-fs")>()),
  isNativeFS: () => true,
  nativeFs: () => ({ exists: async (path: string) => h.there || path === h.at, externalCatalogDir: async () => null }),
  nativeDirectoryHandle: (path: string) => ({ name: path.split("/").pop(), path }),
  nativePathOf: (handle: { path?: string } | null) => handle?.path ?? null,
}));
vi.mock("./kept-here", () => ({ keepHere: vi.fn(), keptWorkingDir: async () => h.kept }));
vi.mock("./kept-match", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./kept-match")>()),
  whereKeptFolderIs: async (_fs: unknown, path: string) => h.at ?? (h.there ? path : null),
  bindKept: h.bindKept,
  refuseKept: h.refuseKept,
}));
vi.mock("./folder-return", () => ({
  watchFolderReturn: (look: () => Promise<string | null>, back: (path: string) => void) => {
    const watch = { look, back, stopped: false };
    h.watches.push(watch);
    return () => void (watch.stopped = true);
  },
}));
vi.mock("@/git/hooks", () => ({
  historyHooks: { opened: () => {}, leaving: () => {}, beforeBatch: async () => {} },
  setHistoryHooks: () => {},
}));
vi.mock("@/state/detach", () => ({ detachedModule: () => null }));
vi.mock("@/raw/raw-decoder", () => ({ warmRawDecoder: async () => {} }));
vi.mock("@/modules/library/import-photos", () => ({
  preDecodeRawsForCache: async () => {},
  readMissingCaptureTimes: async () => {},
  settleFileReadings: async () => {},
  readPendingMetadata: async () => {},
  repairMissingPreviews: async () => {},
  isSupportedName: () => true,
}));
vi.mock("./project-storage", () => ({
  ProjectStorage: { open: h.open },
  onSaveStatus: () => () => {},
  onLockLost: () => () => {},
  flushLeftCopies: () => {},
}));
vi.mock("./recent", () => ({
  addRecentProject: async () => {},
  getLastProject: async () => null,
  lastRecentProject: async () => null,
  whenRecentSource: () => Promise.resolve(null),
  recentHandle: () => null,
  removeRecentProject: h.removeRecent,
  listRecentProjects: async () => [],
}));
vi.mock("@/raw/raw-cache", () => ({ setRawCacheDir: () => {} }));
vi.mock("@/state/thumbnail-loader", () => ({
  adoptThumbnails: () => {},
  requestThumbnail: () => {},
  setThumbnailLoader: () => 1,
  thumbnailGen: () => 1,
}));
vi.mock("@/state/settings-store", () => ({ getSettings: () => ({ externalCatalogDir: "", language: "en" }), useSettings: () => "en" }));
vi.mock("@/ui/components/ConfirmDialog", () => ({ choiceDialog: h.choice, alertDialog: vi.fn() }));
vi.mock("@/state/catalog-store", () => {
  const show = (photos: CatalogPhoto[]) =>
    Object.assign(h.catalog, { photos, selectedIds: new Set(), activePhotoId: null });
  return {
    useCatalogStore: {
      getState: () => ({
        ...h.catalog,
        replaceCatalog: show,
        finalizeCatalog: show,
        reconcileCatalog: (photos: CatalogPhoto[]) => Object.assign(h.catalog, { photos }),
        appendPhotos: () => {},
        mergeRebuiltPhoto: () => {},
        select: () => {},
        setActivePhoto: (id: string | null) => Object.assign(h.catalog, { activePhotoId: id }),
      }),
      setState: (change: Partial<typeof h.catalog>) => Object.assign(h.catalog, change),
    },
    setLastProjectOpener: () => {},
    photoById: () => undefined,
  };
});
vi.mock("@/modules/library/photo-navigation", () => ({ visibleList: () => [] }));
vi.mock("@/state/ui-store", () => ({
  useUIStore: {
    subscribe: () => () => {},
    getState: () => ({ setActiveFolder: () => {}, filter: {}, sortField: "name", sortDirection: "asc", activeFolder: null }),
  },
}));

const storage = {
  readPreview: async () => null,
  forgetPreviews: () => {},
  heldPhoto: (): CatalogPhoto | undefined => undefined,
  mayForgetPreview: () => true,
  flush: async () => {},
  close: () => {},
};
type OnSkeletons = (s: typeof storage, rawCacheDir: object, skeletons: CatalogPhoto[]) => void;

const inDay = (id: string): CatalogPhoto => ({ ...photo(id), folder: "day 1" });

// Loaded ahead of the tests, so the first doesn't time what reading it in takes.
await import("./project-store");

beforeEach(() => {
  h.there = true;
  h.kept = null;
  h.at = null;
  for (const mock of [h.choice, h.bindKept, h.refuseKept, h.removeRecent]) mock.mockReset();
  h.watches = [];
  h.catalog = { photos: [], selectedIds: new Set(), activePhotoId: null };
  h.open.mockReset();
  h.open.mockImplementation(async (_root: unknown, _deps: unknown, _onPhoto: unknown, paint: OnSkeletons) => {
    const photos = [inDay("a"), inDay("b")].map((p) => (h.there ? p : { ...p, missing: true as const }));
    paint(storage, {}, photos);
    return {
      storage, rawCacheDir: {}, tree: { name: "shoot", path: "", children: [], count: 0 },
      unreadable: [], skipped: {}, photos, newPhotos: [],
      storageLocation: "this-computer", externalPath: "/data/shoot/.safelight", promotedFromExternal: null,
      folderAway: !h.there, recovered: null, moved: [], missing: [],
    };
  });
  vi.resetModules();
  vi.stubGlobal("window", { addEventListener: () => {}, requestIdleCallback: () => {} });
  vi.stubGlobal("requestAnimationFrame", () => 0);
});

const shoot = Object.assign(Object.create(null), { name: "shoot", path: "/drive/shoot" }) as FileSystemDirectoryHandle;
const other = Object.assign(Object.create(null), { name: "other", path: "/disk/other" }) as FileSystemDirectoryHandle;
const store = async () => (await import("./project-store")).useProjectStore;

describe("a project whose folder isn't there", () => {
  it("opens when this computer keeps its catalogue, saying the folder is away", async () => {
    const useProjectStore = await store();
    h.there = false;
    h.kept = "/data/shoot/.safelight";

    await useProjectStore.getState().openProject(shoot);

    const { root, folderAway, openError, storageNotice, tree } = useProjectStore.getState();
    expect(root).toBe(shoot);
    expect(folderAway).toBe(true);
    expect(openError).toBeNull();
    expect(storageNotice).toMatch(/“shoot” isn't connected/);
    expect(tree?.children).toMatchObject([{ name: "day 1", count: 2, gone: true }]);
  });

  it("leaves the open project as it was when no catalogue is kept", async () => {
    const useProjectStore = await store();
    await useProjectStore.getState().openProject(other);
    h.there = false;

    await useProjectStore.getState().openProject(shoot);

    expect(h.open).toHaveBeenCalledTimes(1);
    expect(useProjectStore.getState()).toMatchObject({ root: other, folderAway: false });
    expect(useProjectStore.getState().openError).toMatch(/isn't available/);
  });

  it("opens the project again once the folder is back, with the same photos selected and open", async () => {
    const useProjectStore = await store();
    h.there = false;
    h.kept = "/data/shoot/.safelight";
    await useProjectStore.getState().openProject(shoot);
    expect(h.watches).toMatchObject([{ stopped: false }]);
    expect(await h.watches[0].look()).toBeNull();
    Object.assign(h.catalog, { selectedIds: new Set(["b"]), activePhotoId: "b" });

    h.there = true;
    h.watches[0].back("/drive/shoot");
    await vi.waitFor(() => expect(useProjectStore.getState().folderAway).toBe(false));
    await vi.waitFor(() => expect(useProjectStore.getState().opening).toBe(false));

    expect(h.open).toHaveBeenCalledTimes(2);
    expect(h.catalog.activePhotoId).toBe("b");
    expect([...h.catalog.selectedIds]).toEqual(["b"]);
    expect(useProjectStore.getState().storageNotice).toBeNull();
    expect(h.watches).toHaveLength(1);
  });

  it("opens the project where its drive is now, once it is back under another letter", async () => {
    const useProjectStore = await store();
    h.there = false;
    h.kept = "/data/shoot/.safelight";
    await useProjectStore.getState().openProject(shoot);

    h.at = "/drive-2/shoot";
    expect(await h.watches[0].look()).toBe("/drive-2/shoot");
    h.watches[0].back("/drive-2/shoot");
    await vi.waitFor(() => expect(h.open).toHaveBeenCalledTimes(2));

    expect(h.open.mock.lastCall?.[0]).toMatchObject({ path: "/drive-2/shoot" });
  });

  it("opens the folder where its drive is now, asked for at its old letter", async () => {
    const useProjectStore = await store();
    h.there = false;
    h.at = "/drive-2/shoot";

    await useProjectStore.getState().openProject(shoot);

    expect(h.open).toHaveBeenCalledTimes(1);
    expect(h.open.mock.lastCall?.[0]).toMatchObject({ path: "/drive-2/shoot" });
    expect(useProjectStore.getState().openError).toBeNull();
  });

  it("stops watching for a folder whose project is left", async () => {
    const useProjectStore = await store();
    h.there = false;
    h.kept = "/data/shoot/.safelight";
    await useProjectStore.getState().openProject(shoot);

    useProjectStore.getState().closeProject();

    expect(h.watches).toMatchObject([{ stopped: true }]);
    expect(useProjectStore.getState().folderAway).toBe(false);
  });

  it("doesn't watch a folder that is there", async () => {
    const useProjectStore = await store();
    h.kept = "/data/shoot/.safelight";
    await useProjectStore.getState().openProject(shoot);
    expect(h.watches).toEqual([]);
  });
});

describe("a folder that may be a copy of the one a catalogue is kept for", () => {
  const kept = {
    dir: "/data/shoot/.safelight",
    path: "/old/shoot",
    record: { identity: null, refused: [], splitAt: 0, seenAt: 0 },
  };
  const unsureOnce = async () => {
    const { KeptFolderUnsureError } = await import("./kept-match");
    h.open.mockRejectedValueOnce(new KeptFolderUnsureError({ kept, here: null }));
  };

  it("asks, and opens it on the kept catalogue when it is that folder", async () => {
    const useProjectStore = await store();
    await unsureOnce();
    h.choice.mockResolvedValue("same");

    await useProjectStore.getState().openProject(shoot);

    expect(h.choice.mock.lastCall?.[0].message).toContain("/old/shoot");
    expect(h.bindKept).toHaveBeenCalledWith(expect.anything(), kept, "/drive/shoot", null);
    expect(h.open).toHaveBeenCalledTimes(2);
    expect(h.removeRecent).toHaveBeenCalledWith("/old/shoot");
    expect(useProjectStore.getState().root).toBe(shoot);
  });

  it("leaves the kept catalogue alone when it is another", async () => {
    const useProjectStore = await store();
    await unsureOnce();
    h.choice.mockResolvedValue("other");

    await useProjectStore.getState().openProject(shoot);

    expect(h.refuseKept).toHaveBeenCalledWith(expect.anything(), kept, "/drive/shoot", null);
    expect(h.bindKept).not.toHaveBeenCalled();
    expect(h.removeRecent).not.toHaveBeenCalled();
    expect(h.open).toHaveBeenCalledTimes(2);
  });

  it("opens nothing, and says no error, when the question is dismissed", async () => {
    const useProjectStore = await store();
    await unsureOnce();
    h.choice.mockResolvedValue(null);

    await useProjectStore.getState().openProject(shoot);

    expect(h.open).toHaveBeenCalledTimes(1);
    expect(h.bindKept).not.toHaveBeenCalled();
    expect(h.refuseKept).not.toHaveBeenCalled();
    expect(useProjectStore.getState()).toMatchObject({ root: null, openError: null });
  });
});
