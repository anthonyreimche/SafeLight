// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Keeping the open project's catalogue on this computer: the catalogue open now is
// saved and left, its working folder copied into this computer's data
// (kept-here.ts, a stub here), and the project opened again on the copy.
// ProjectStorage.open is a stub; project-store.ts is real.

import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CatalogPhoto } from "@/catalog/types";
import { photo } from "@/catalog/stored-edit.fixtures";
import type { RefusedCatalog } from "./kept-match";
import type { SavedCopy } from "./saved-catalogs";
import type { WorkingDirLocation } from "./working-dir";

const SAVED_BYTES = new Uint8Array([7]);

const h = vi.hoisted(() => ({
  open: vi.fn(),
  keepHere: vi.fn(),
  planMoveBack: vi.fn(),
  planRestore: vi.fn(),
  restoreCatalog: vi.fn(),
  refusedCatalogs: vi.fn(),
  bindKept: vi.fn(),
  refreshed: vi.fn(),
  moveBack: vi.fn(),
  dropKept: vi.fn(),
  detached: new Set<string>(),
  leaving: vi.fn(),
  choice: vi.fn(),
  alert: vi.fn(),
  confirm: vi.fn(),
  /** The storage's lock-lost listener the store registered (onLockLost). */
  lockLost: null as null | ((storage: object) => void),
  /** The catalogue store's selection and photos, as the real store keeps them. */
  catalog: { photos: [] as CatalogPhoto[], selectedIds: new Set<string>(), activePhotoId: null as string | null },
  bridge: null as null | { externalCatalogDir: () => Promise<string | null>; exists: (path: string) => Promise<boolean> },
  /** What happened, in order: flushes, copies and opens. */
  events: [] as string[],
}));

vi.mock("./native-fs", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./native-fs")>()),
  isNativeFS: () => h.bridge !== null,
  nativeFs: () => h.bridge,
  nativeDirectoryHandle: (path: string) => ({ name: path.split("/").pop(), path }),
  nativePathOf: (handle: { path?: string } | null) => handle?.path ?? null,
}));
vi.mock("./kept-here", () => ({ keepHere: h.keepHere }));
vi.mock("./move-back", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./move-back")>()),
  planMoveBack: h.planMoveBack,
  moveBack: h.moveBack,
}));
vi.mock("./restore-catalog", () => ({ planRestore: h.planRestore, restoreCatalog: h.restoreCatalog }));
vi.mock("./saved-catalogs", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./saved-catalogs")>()),
  readSavedCopy: async () => {
    h.events.push("read copy");
    return SAVED_BYTES;
  },
}));
vi.mock("./kept-match", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./kept-match")>()),
  refusedCatalogs: h.refusedCatalogs,
  bindKept: h.bindKept,
}));
vi.mock("@/state/edited-thumbnail", () => ({
  refreshStoredThumbnails: h.refreshed,
  regenerateEditedThumbnail: async () => {},
}));
vi.mock("@/raw/cache-bridge", () => ({
  workerKept: async () => ({ here: [{ key: "a", bytes: 1 }], elsewhere: { count: 0, bytes: 0 } }),
  workerDropKept: h.dropKept,
}));
vi.mock("@/git/hooks", () => ({
  historyHooks: { opened: () => {}, leaving: h.leaving, beforeBatch: async () => {} },
  setHistoryHooks: () => {},
}));
vi.mock("@/state/detach", () => ({ detachedModule: () => null }));
vi.mock("@/raw/decode-pool", () => ({ warmDecodePool: async () => {} }));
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
  onLockLost: (listener: (storage: object) => void) => {
    h.lockLost = listener;
    return () => {};
  },
  flushLeftCopies: () => {},
}));
vi.mock("./recent", () => ({
  addRecentProject: async () => {},
  getLastProject: async () => null,
  lastRecentProject: async () => null,
  whenRecentSource: () => Promise.resolve(null),
  recentHandle: () => null,
  removeRecentProject: async () => {},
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
vi.mock("@/ui/components/ConfirmDialog", () => ({ choiceDialog: h.choice, alertDialog: h.alert, confirmDialog: h.confirm }));
vi.mock("@/state/catalog-store", () => ({
  useCatalogStore: {
    getState: () => ({
      ...h.catalog,
      replaceCatalog: (photos: CatalogPhoto[]) =>
        Object.assign(h.catalog, { photos, selectedIds: new Set(), activePhotoId: null }),
      finalizeCatalog: (photos: CatalogPhoto[]) =>
        Object.assign(h.catalog, { photos, selectedIds: new Set(), activePhotoId: null }),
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
}));
vi.mock("@/modules/library/photo-navigation", () => ({ visibleList: () => [] }));
vi.mock("@/state/ui-store", () => ({
  useUIStore: {
    subscribe: () => () => {},
    getState: () => ({ detached: h.detached, setActiveFolder: () => {}, filter: {}, sortField: "name", sortDirection: "asc", activeFolder: null }),
  },
}));

function projectStorage(name: string) {
  return {
    readPreview: async () => null,
    forgetPreviews: () => {},
    heldPhoto: (_id: string): CatalogPhoto | undefined => undefined,
    mayForgetPreview: () => true,
    flush: vi.fn(async () => void h.events.push(`flush ${name}`)),
    writeCatalogTo: vi.fn(async (dir: { path?: string }) => void h.events.push(`carry ${name} to ${dir.path}`)),
    close: () => {},
    retire: vi.fn(async () => void h.events.push(`retire ${name}`)),
  };
}
type FakeStorage = ReturnType<typeof projectStorage>;
type OnSkeletons = (storage: FakeStorage, rawCacheDir: object, skeletons: CatalogPhoto[]) => void;

/** The next open lands on `location`, its storage named `name`; `painted` runs
 *  once its catalogue is painted, before the walk. */
function nextOpen(
  name: string,
  location: WorkingDirLocation,
  externalPath: string | null = null,
  painted: () => void = () => {},
): FakeStorage {
  const storage = projectStorage(name);
  h.open.mockImplementationOnce(async (_root: unknown, _deps: unknown, _onPhoto: unknown, paint: OnSkeletons) => {
    h.events.push(`open ${name}`);
    paint(storage, {}, [photo("a"), photo("b")]);
    painted();
    return {
      storage, rawCacheDir: {}, tree: null, unreadable: [], skipped: {}, photos: [photo("a"), photo("b")], newPhotos: [],
      storageLocation: location, externalPath, workingDir: externalPath ?? "/nas/shoot/.safelight", promotedFromExternal: null, recovered: null, moved: [], missing: [],
    };
  });
  return storage;
}

const shoot: FileSystemDirectoryHandle = Object.assign(Object.create(null), { name: "shoot", path: "/nas/shoot" });

// Loaded ahead of the tests, so the first doesn't time what reading it in takes.
await import("./project-store");

let useProjectStore: typeof import("./project-store").useProjectStore;
let HeldElsewhere: typeof import("./storage-options").ProjectHeldElsewhereError;
let developView: typeof import("@/modules/develop/develop-view");
const keep = () => useProjectStore.getState().keepOnThisComputer();

beforeEach(async () => {
  vi.resetModules();
  h.open.mockReset();
  h.keepHere.mockReset();
  h.keepHere.mockImplementation(async () => {
    h.events.push("copy");
    return "/data/shoot-abc/.safelight";
  });
  h.leaving.mockReset();
  for (const mock of [h.planMoveBack, h.moveBack, h.dropKept, h.planRestore, h.restoreCatalog]) mock.mockReset();
  for (const mock of [h.refusedCatalogs, h.bindKept, h.refreshed, h.confirm]) mock.mockReset();
  h.dropKept.mockResolvedValue(undefined);
  h.detached = new Set();
  h.choice.mockReset();
  h.alert.mockReset();
  h.alert.mockResolvedValue(undefined);
  h.lockLost = null;
  h.catalog = { photos: [], selectedIds: new Set(), activePhotoId: null };
  h.bridge = { externalCatalogDir: async () => null, exists: async () => true };
  h.events = [];
  vi.stubGlobal("window", { addEventListener: () => {}, requestIdleCallback: () => {} });
  vi.stubGlobal("requestAnimationFrame", () => 0);
  ({ useProjectStore } = await import("./project-store"));
  ({ ProjectHeldElsewhereError: HeldElsewhere } = await import("./storage-options"));
  developView = await import("@/modules/develop/develop-view");
});

describe("keepOnThisComputer", () => {
  it("saves the catalogue open now, copies it here, and opens the project on the copy", async () => {
    nextOpen("shared", "in-folder");
    await useProjectStore.getState().openProject(shoot);
    nextOpen("kept", "this-computer", "/data/shoot-abc/.safelight");

    expect(await keep()).toBe(true);

    expect(h.keepHere).toHaveBeenCalledWith(h.bridge, "/nas/shoot", null, null);
    const at = (event: string) => h.events.lastIndexOf(event);
    expect(at("flush shared")).toBeGreaterThan(at("open shared"));
    expect(at("copy")).toBeGreaterThan(at("flush shared"));
    expect(at("open kept")).toBeGreaterThan(at("copy"));
    expect(useProjectStore.getState().keptOnThisComputer).toBe(true);
  });

  it("closes this computer's use of the history it leaves, which other computers share, without a snapshot", async () => {
    nextOpen("shared", "in-folder");
    await useProjectStore.getState().openProject(shoot);
    nextOpen("kept", "this-computer");
    await new Promise((resolve) => setTimeout(resolve, 0));
    h.leaving.mockClear();

    await keep();
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(h.leaving).toHaveBeenCalledOnce();
    expect(h.leaving).toHaveBeenCalledWith(expect.objectContaining({ flush: expect.any(Function) }), { snapshot: false });
  });

  it("brings back the photo open in Develop and the selection as soon as the kept catalogue is painted", async () => {
    nextOpen("shared", "in-folder");
    await useProjectStore.getState().openProject(shoot);
    Object.assign(h.catalog, { selectedIds: new Set(["a", "b"]), activePhotoId: "b" });
    let atPaint: string | null = null;
    nextOpen("kept", "this-computer", null, () => (atPaint = h.catalog.activePhotoId));

    await keep();

    expect(atPaint).toBe("b");
    expect(h.catalog.activePhotoId).toBe("b");
    expect([...h.catalog.selectedIds]).toEqual(["a", "b"]);
  });

  it("brings back the photo open in Develop at its zoom and position", async () => {
    nextOpen("shared", "in-folder");
    await useProjectStore.getState().openProject(shoot);
    Object.assign(h.catalog, { selectedIds: new Set(["b"]), activePhotoId: "b" });
    const view = { photoId: "b", zoom: 2, centre: { x: 0.25, y: 0.75 } };
    const stop = developView.showDevelopView(() => view);
    nextOpen("kept", "this-computer");

    await keep();
    stop();

    expect(developView.heldDevelopView("b")).toEqual(view);
    expect(developView.heldDevelopView("a")).toBeNull();
  });

  it("holds no view when Develop shows no photo", async () => {
    nextOpen("shared", "in-folder");
    await useProjectStore.getState().openProject(shoot);
    Object.assign(h.catalog, { selectedIds: new Set(["b"]), activePhotoId: "b" });
    nextOpen("kept", "this-computer");

    await keep();

    expect(developView.heldDevelopView("b")).toBeNull();
  });

  it("brings back the photo open in Develop when the copy fails too", async () => {
    nextOpen("shared", "in-folder");
    await useProjectStore.getState().openProject(shoot);
    Object.assign(h.catalog, { selectedIds: new Set(["a"]), activePhotoId: "a" });
    h.keepHere.mockRejectedValueOnce(new Error("disk full"));
    nextOpen("shared again", "in-folder");

    await expect(keep()).rejects.toThrow("disk full");

    expect(h.catalog.activePhotoId).toBe("a");
  });

  it("keeps the separate catalogue the project is open on", async () => {
    nextOpen("spill", "external", "/data/shoot-abc/.safelight");
    await useProjectStore.getState().openProject(shoot);
    nextOpen("kept", "this-computer", "/data/shoot-abc/.safelight");

    await keep();

    expect(h.keepHere).toHaveBeenCalledWith(h.bridge, "/nas/shoot", null, "/data/shoot-abc/.safelight");
  });

  it("answers true at once for a project already kept here", async () => {
    nextOpen("kept", "this-computer", "/data/shoot-abc/.safelight");
    await useProjectStore.getState().openProject(shoot);

    expect(await keep()).toBe(true);

    expect(h.keepHere).not.toHaveBeenCalled();
    expect(h.open).toHaveBeenCalledOnce();
  });

  it("answers false with no project open", async () => {
    expect(await keep()).toBe(false);
    expect(h.keepHere).not.toHaveBeenCalled();
  });

  it("answers false in a build with no data folder to keep it in", async () => {
    h.bridge = null;
    nextOpen("shared", "in-folder");
    await useProjectStore.getState().openProject(shoot);

    expect(await keep()).toBe(false);
    expect(h.open).toHaveBeenCalledOnce();
  });

  it("opens the project again as it was and rejects when the copy fails", async () => {
    nextOpen("shared", "in-folder");
    await useProjectStore.getState().openProject(shoot);
    h.keepHere.mockRejectedValueOnce(new Error("disk full"));
    nextOpen("shared again", "in-folder");

    await expect(keep()).rejects.toThrow("disk full");

    expect(h.events).toContain("open shared again");
    expect(useProjectStore.getState().root).toBe(shoot);
    expect(useProjectStore.getState().keptOnThisComputer).toBe(false);
  });

  it("runs once for calls made while it runs", async () => {
    nextOpen("shared", "in-folder");
    await useProjectStore.getState().openProject(shoot);
    nextOpen("kept", "this-computer");

    const [first, second] = await Promise.all([keep(), keep()]);

    expect([first, second]).toEqual([true, true]);
    expect(h.keepHere).toHaveBeenCalledOnce();
  });

  it("waits for a project still opening", async () => {
    let finish: () => void = () => {};
    const walked = new Promise<void>((resolve) => (finish = resolve));
    const shared = projectStorage("shared");
    h.open.mockImplementationOnce(async (_root: unknown, _deps: unknown, _onPhoto: unknown, paint: OnSkeletons) => {
      paint(shared, {}, []);
      await walked;
      return {
        storage: shared, rawCacheDir: {}, tree: null, unreadable: [], skipped: {}, photos: [], newPhotos: [],
        storageLocation: "in-folder", externalPath: null, promotedFromExternal: null, recovered: null, moved: [], missing: [],
      };
    });
    const opening = useProjectStore.getState().openProject(shoot);
    nextOpen("kept", "this-computer");

    const kept = keep();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(h.keepHere).not.toHaveBeenCalled();
    finish();
    await opening;

    expect(await kept).toBe(true);
  });

  it("is no longer kept once the project is closed", async () => {
    nextOpen("kept", "this-computer");
    await useProjectStore.getState().openProject(shoot);

    useProjectStore.getState().closeProject();

    expect(useProjectStore.getState().keptOnThisComputer).toBe(false);
  });
});

describe("a project Safelight on another computer has open", () => {
  const heldBy = { app: "safelight" as const, pid: 4321, host: "studio-mac", since: 1, refreshedAt: 1 };
  /** The next open finds the catalogue held from `holder`. */
  const heldOpen = (holder: "other-computer" | "other-system" = "other-computer", externalPath: string | null = null) =>
    h.open.mockImplementationOnce(async () => {
      h.events.push("open held");
      throw new HeldElsewhere(heldBy, holder, externalPath);
    });
  const open = () => useProjectStore.getState().openProject(shoot);
  const asked = () => h.choice.mock.calls[0][0] as { title: string; message: string; choices: { value: string; label: string }[] };

  it("asks, naming the other computer, with a catalogue on this computer as the recommended choice", async () => {
    heldOpen();
    h.choice.mockResolvedValueOnce(null);

    await open();

    expect(asked().message).toContain("studio-mac");
    expect(asked().choices.map((c) => c.label)).toEqual(["Open anyway", "Keep a catalogue on this computer"]);
    expect(asked().message + asked().title).not.toMatch(/Collab|WSL/);
  });

  it("says another system on this computer when the host name is this computer's own", async () => {
    heldOpen("other-system");
    h.choice.mockResolvedValueOnce(null);

    await open();

    expect(asked().message).toMatch(/another system on this computer/);
    expect(asked().message).not.toMatch(/computers/);
  });

  it("keeps a catalogue on this computer and opens the project on it", async () => {
    heldOpen();
    h.choice.mockResolvedValueOnce("keep");
    nextOpen("kept", "this-computer", "/data/shoot-abc/.safelight");

    await open();

    expect(h.keepHere).toHaveBeenCalledWith(h.bridge, "/nas/shoot", null, null);
    expect(h.events.slice(0, 3)).toEqual(["open held", "copy", "open kept"]);
    expect(useProjectStore.getState()).toMatchObject({ root: shoot, keptOnThisComputer: true, openError: null, opening: false });
  });

  it("keeps the separate catalogue that was held", async () => {
    heldOpen("other-computer", "/data/shoot-abc/.safelight");
    h.choice.mockResolvedValueOnce("keep");
    nextOpen("kept", "this-computer", "/data/shoot-abc/.safelight");

    await open();

    expect(h.keepHere).toHaveBeenCalledWith(h.bridge, "/nas/shoot", null, "/data/shoot-abc/.safelight");
  });

  it("opens anyway on the folder's catalogue, taking its lock, when asked to", async () => {
    heldOpen();
    h.choice.mockResolvedValueOnce("take");
    nextOpen("shared", "in-folder");

    await open();

    expect(h.open).toHaveBeenCalledTimes(2);
    expect(h.open.mock.calls[1][6]).toMatchObject({ lock: { owner: "safelight", takeFromElsewhere: true } });
    expect(h.keepHere).not.toHaveBeenCalled();
    expect(useProjectStore.getState()).toMatchObject({ root: shoot, openError: null });
  });

  it("leaves it closed on Cancel", async () => {
    heldOpen();
    h.choice.mockResolvedValueOnce(null);

    await open();

    expect(h.open).toHaveBeenCalledOnce();
    expect(useProjectStore.getState()).toMatchObject({ root: null, openError: null, opening: false });
  });

  it("says why when the catalogue can't be kept, and doesn't ask again", async () => {
    heldOpen();
    h.choice.mockResolvedValueOnce("keep");
    h.keepHere.mockRejectedValueOnce(new Error("disk full"));

    await open();

    expect(h.open).toHaveBeenCalledOnce();
    expect(h.choice).toHaveBeenCalledOnce();
    expect(useProjectStore.getState().openError).toMatch(/disk full/);
    expect(useProjectStore.getState().root).toBeNull();
  });

  it("does nothing more once another project was opened while it asked", async () => {
    heldOpen();
    let answer: (value: string | null) => void = () => {};
    h.choice.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    const first = open();
    await vi.waitFor(() => expect(h.choice).toHaveBeenCalled());
    const other: FileSystemDirectoryHandle = Object.assign(Object.create(null), { name: "other", path: "/nas/other" });
    nextOpen("other", "in-folder");
    await useProjectStore.getState().openProject(other);

    answer("keep");
    await first;

    expect(h.keepHere).not.toHaveBeenCalled();
    expect(useProjectStore.getState().root).toBe(other);
  });
});

describe("Safelight elsewhere taking over the open project's catalogue (Open anyway there)", () => {
  const asked = () =>
    h.choice.mock.calls[0][0] as { title: string; message: string; cancelLabel?: string; choices: { value: string; label: string }[] };
  const openShared = async () => {
    const storage = nextOpen("shared", "in-folder");
    await useProjectStore.getState().openProject(shoot);
    return storage;
  };
  const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

  it("tells the person, with a catalogue on this computer recommended and closing the project the other choice", async () => {
    const shared = await openShared();
    h.choice.mockReturnValueOnce(new Promise(() => {}));

    h.lockLost!(shared);

    await vi.waitFor(() => expect(h.choice).toHaveBeenCalledOnce());
    expect(asked().message).toContain("“shoot”");
    expect(asked().message).toMatch(/no longer saved/);
    expect(asked().choices.map((c) => c.label)).toEqual(["Keep a catalogue on this computer"]);
    expect(asked().cancelLabel).toBe("Close the project");
    expect(asked().message + asked().title).not.toMatch(/Collab|WSL|lock/i);
  });

  it("keeps a catalogue on this computer that takes the changes this computer couldn't save", async () => {
    const shared = await openShared();
    h.choice.mockResolvedValueOnce("keep");
    nextOpen("kept", "this-computer", "/data/shoot-abc/.safelight");

    h.lockLost!(shared);

    await vi.waitFor(() => expect(useProjectStore.getState().keptOnThisComputer).toBe(true));
    expect(h.keepHere).toHaveBeenCalledWith(h.bridge, "/nas/shoot", null, null);
    const at = (event: string) => h.events.indexOf(event);
    expect(at("carry shared to /data/shoot-abc/.safelight")).toBeGreaterThan(at("copy"));
    expect(at("open kept")).toBeGreaterThan(at("carry shared to /data/shoot-abc/.safelight"));
  });

  it("closes the project when asked, the shared history taking no snapshot of it", async () => {
    const shared = await openShared();
    await settle();
    h.leaving.mockClear();
    h.choice.mockResolvedValueOnce(null);

    h.lockLost!(shared);

    await vi.waitFor(() => expect(useProjectStore.getState().root).toBeNull());
    await settle();
    expect(h.leaving).toHaveBeenCalledWith(expect.anything(), { snapshot: false });
    expect(shared.writeCatalogTo).not.toHaveBeenCalled();
  });

  it("carries nothing into a catalogue kept later for another reason", async () => {
    await openShared();
    nextOpen("kept", "this-computer");

    await keep();

    expect(h.events.some((e) => e.startsWith("carry"))).toBe(false);
  });

  it("says so and closes the project when it can't be kept on this computer", async () => {
    h.bridge = null;
    const shared = await openShared();

    h.lockLost!(shared);

    await vi.waitFor(() => expect(useProjectStore.getState().root).toBeNull());
    expect(h.choice).not.toHaveBeenCalled();
    expect(h.alert).toHaveBeenCalledWith(expect.objectContaining({ confirmLabel: "Close the project" }));
  });

  it("asks nothing for a catalogue the window has already left", async () => {
    const shared = await openShared();
    const other: FileSystemDirectoryHandle = Object.assign(Object.create(null), { name: "other", path: "/nas/other" });
    nextOpen("other", "in-folder");
    await useProjectStore.getState().openProject(other);

    h.lockLost!(shared);
    await settle();

    expect(h.choice).not.toHaveBeenCalled();
    expect(h.alert).not.toHaveBeenCalled();
    expect(useProjectStore.getState().root).toBe(other);
  });

  it("does nothing more once another project was opened while it asked", async () => {
    const shared = await openShared();
    let answer: (value: string | null) => void = () => {};
    h.choice.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    h.lockLost!(shared);
    await vi.waitFor(() => expect(h.choice).toHaveBeenCalled());
    const other: FileSystemDirectoryHandle = Object.assign(Object.create(null), { name: "other", path: "/nas/other" });
    nextOpen("other", "in-folder");
    await useProjectStore.getState().openProject(other);

    answer(null);
    await settle();

    expect(useProjectStore.getState().root).toBe(other);
    expect(h.keepHere).not.toHaveBeenCalled();
  });
});

describe("moveCatalogueToFolder", () => {
  const KEPT = "/data/shoot-abc/.safelight";
  const NONE = { edited: 0, added: 0, removed: 0 };
  const planOf = (change: { folder?: Partial<typeof NONE>; clashes?: string[] } = {}) => ({
    merge: { here: { ...NONE, edited: 2 }, folder: { ...NONE, ...change.folder }, clashes: change.clashes ?? [] },
    folderBytes: new Uint8Array([1]),
    folderDamaged: false,
  });
  const move = () => useProjectStore.getState().moveCatalogueToFolder();
  const openKept = async () => {
    nextOpen("kept", "this-computer", KEPT);
    await useProjectStore.getState().openProject(shoot);
  };
  const asked = (): { message: string; choices: { value: string; label: string }[] } => h.choice.mock.lastCall?.[0];

  it("saves, asks, moves it and opens the project on the folder's, saying where both were kept", async () => {
    await openKept();
    const plan = planOf();
    h.planMoveBack.mockResolvedValue(plan);
    h.choice.mockResolvedValue("here");
    h.moveBack.mockImplementation(async () => {
      h.events.push("move");
      return { keptAs: "catalog.before-merge-X.json" };
    });
    nextOpen("shared", "in-folder");

    expect(await move()).toBe(true);

    expect(asked().message).toContain("2 photos edited, rated or labelled");
    expect(asked().choices.map((c) => c.value)).toEqual(["here"]);
    expect(h.moveBack).toHaveBeenCalledWith(h.bridge, "/nas/shoot", KEPT, { expected: plan.folderBytes, prefer: "here" });
    expect(h.events.lastIndexOf("move")).toBeGreaterThan(h.events.lastIndexOf("flush kept"));
    expect(h.events.at(-1)).toMatch(/shared/);
    expect(h.dropKept).toHaveBeenCalledWith(false);
    expect(useProjectStore.getState().keptOnThisComputer).toBe(false);
    expect(useProjectStore.getState().storageNotice).toMatch(/Both catalogues.*This project's earlier catalogues/);
  });

  it("names the photos changed in both and asks whose change stays", async () => {
    await openKept();
    h.planMoveBack.mockResolvedValue(planOf({ folder: { edited: 3 }, clashes: ["a.CR3", "b.CR3"] }));
    h.choice.mockResolvedValue("folder");
    h.moveBack.mockResolvedValue({ keptAs: null });
    nextOpen("shared", "in-folder");

    await move();

    expect(asked().message).toMatch(/3 photos edited[\s\S]*2 photos were changed in both places: a\.CR3, b\.CR3/);
    expect(asked().choices.map((c) => c.value)).toEqual(["folder", "here"]);
    expect(h.moveBack.mock.lastCall?.[3]).toMatchObject({ prefer: "folder" });
  });

  it("changes nothing when they say no", async () => {
    await openKept();
    h.planMoveBack.mockResolvedValue(planOf());
    h.choice.mockResolvedValue(null);

    expect(await move()).toBe(false);

    expect(h.moveBack).not.toHaveBeenCalled();
    expect(h.open).toHaveBeenCalledOnce();
    expect(useProjectStore.getState().keptOnThisComputer).toBe(true);
  });

  it("opens the project again on this computer's catalogue, with its offline copies, when the move fails", async () => {
    await openKept();
    h.planMoveBack.mockResolvedValue(planOf());
    h.choice.mockResolvedValue("here");
    h.moveBack.mockRejectedValue(new Error("ENOSPC: no space left on device, write"));
    nextOpen("kept again", "this-computer", KEPT);

    expect(await move()).toBe(false);

    expect(h.alert.mock.lastCall?.[0].message).toMatch(/disk is full/);
    expect(h.dropKept).not.toHaveBeenCalled();
    expect(useProjectStore.getState().keptOnThisComputer).toBe(true);
  });

  it("asks for other windows on the project to be closed first", async () => {
    await openKept();
    h.detached.add("develop");

    expect(await move()).toBe(false);

    expect(h.planMoveBack).not.toHaveBeenCalled();
    expect(h.alert).toHaveBeenCalledOnce();
  });

  it("is false for a project whose catalogue is in its folder", async () => {
    nextOpen("shared", "in-folder");
    await useProjectStore.getState().openProject(shoot);

    expect(await move()).toBe(false);
    expect(h.planMoveBack).not.toHaveBeenCalled();
  });
});

describe("restoring an earlier catalogue", () => {
  const PLAN = { goBack: 2, comeBack: 1, stay: 3, skipped: 0 };
  const COPY: SavedCopy = {
    path: "/nas/shoot/.safelight/catalog.bak-2.json",
    why: "session",
    at: Date.UTC(2026, 11, 3, 12, 0),
    bytes: 1,
    hash: "",
    photos: 3,
    state: "ok",
    files: null,
    deletable: false,
  };
  let restore: typeof import("./project-store").restoreEarlierCatalogue;
  beforeEach(async () => {
    ({ restoreEarlierCatalogue: restore } = await import("./project-store"));
    h.planRestore.mockResolvedValue(PLAN);
    h.confirm.mockResolvedValue(true);
    h.restoreCatalog.mockImplementation(async () => {
      h.events.push("restore");
      return ["a"];
    });
    nextOpen("before", "in-folder");
    await useProjectStore.getState().openProject(shoot);
  });

  it("reads the copy before saving, asks, and restores once nothing more is written to the one it leaves", async () => {
    h.events.length = 0;
    nextOpen("after", "in-folder");

    expect(await restore(COPY)).toBe(true);

    const { message } = h.confirm.mock.lastCall![0];
    expect(message).toMatch(/2 photos get back their ratings[^]*1 photo removed since comes back[^]*3 photos added since stay[^]*saved first/);
    expect(h.restoreCatalog).toHaveBeenCalledWith(h.bridge, "/nas/shoot/.safelight", SAVED_BYTES, null);
    const at = (event: string) => h.events.indexOf(event);
    expect(at("read copy")).toBeLessThan(at("flush before"));
    expect(at("retire before")).toBeGreaterThan(at("flush before"));
    expect(at("restore")).toBeGreaterThan(at("retire before"));
    expect(at("open after")).toBeGreaterThan(at("restore"));
    expect(h.refreshed).toHaveBeenCalledWith(["a"]);
    expect(useProjectStore.getState().storageNotice).toMatch(/earlier catalogues/);
  });

  it("changes nothing when they say no", async () => {
    h.confirm.mockResolvedValue(false);
    expect(await restore(COPY)).toBe(false);
    expect(h.restoreCatalog).not.toHaveBeenCalled();
    expect(h.open).toHaveBeenCalledOnce();
  });

  it("says so when the copy holds what the project has now", async () => {
    h.planRestore.mockResolvedValue({ ...PLAN, goBack: 0, comeBack: 0 });
    expect(await restore(COPY)).toBe(false);
    expect(h.confirm).not.toHaveBeenCalled();
    expect(h.alert.mock.lastCall![0].title).toBe("Nothing to restore");
  });

  it("refuses while another window shows the project, or its changes can't be saved", async () => {
    h.detached.add("develop");
    expect(await restore(COPY)).toBe(false);
    expect(h.alert.mock.lastCall![0].message).toMatch(/Another Safelight window/);
    h.detached.clear();
    useProjectStore.setState({ saveError: "disk full" });
    expect(await restore(COPY)).toBe(false);
    expect(h.alert.mock.lastCall![0].message).toMatch(/aren't saved yet/);
    expect(h.confirm).not.toHaveBeenCalled();
    expect(h.open).toHaveBeenCalledOnce();
  });

  it("opens the project again as it was, saying why, when the restore fails", async () => {
    h.restoreCatalog.mockRejectedValue(new Error("ENOSPC: no space left on device, write"));
    nextOpen("as it was", "in-folder");
    expect(await restore(COPY)).toBe(false);
    expect(h.events).toContain("open as it was");
    expect(h.alert.mock.lastCall![0]).toMatchObject({ title: "The catalogue wasn't restored" });
    expect(h.alert.mock.lastCall![0].message).toMatch(/disk is full.*nothing was lost/i);
    expect(h.refreshed).not.toHaveBeenCalled();
  });

  it("restores nothing while the catalogue it left may still be written", async () => {
    vi.useFakeTimers();
    try {
      const { catalogStorage } = await import("@/catalog/storage");
      vi.mocked(catalogStorage().retire!).mockReturnValue(new Promise(() => {}));
      nextOpen("as it was", "in-folder");
      const restored = restore(COPY);
      await vi.advanceTimersByTimeAsync(16_000);
      expect(await restored).toBe(false);
      expect(h.restoreCatalog).not.toHaveBeenCalled();
      expect(h.alert.mock.lastCall![0].message).toMatch(/aren't saved yet/);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("taking back that a folder is a different one", () => {
  const KEPT = "/data/shoot-abc/.safelight";
  const refused: RefusedCatalog = {
    kept: { dir: KEPT, path: "/media/shoot", record: { identity: null, refused: [], splitAt: 0, seenAt: 0 } },
    here: null,
    original: null,
  };
  let take: typeof import("./project-store").takeKeptCatalogue;
  let answers: typeof import("./project-store").differentFolderAnswers;
  const readsCatalogue = (text: string) =>
    Object.assign(h.bridge!, { read: async () => ({ data: new TextEncoder().encode(text), mtimeMs: 0, size: 0 }) });
  beforeEach(async () => {
    ({ takeKeptCatalogue: take, differentFolderAnswers: answers } = await import("./project-store"));
    h.refusedCatalogs.mockResolvedValue([refused]);
    readsCatalogue(JSON.stringify({ version: 1, photos: [photo("a"), photo("b")], edits: [] }));
    nextOpen("own", "in-folder");
    await useProjectStore.getState().openProject(shoot);
  });

  it("says what it changes, and opens the project on the kept catalogue", async () => {
    expect(await answers()).toEqual([refused]);
    h.confirm.mockResolvedValue(true);
    nextOpen("kept", "this-computer", KEPT);

    expect(await take(refused)).toBe(true);

    expect(h.confirm.mock.lastCall![0].message).toMatch(/\/nas\/shoot[^]*\/media\/shoot[^]*2 photos[^]*aren't deleted[^]*Move it back/);
    expect(h.bindKept).toHaveBeenCalledWith(h.bridge, refused.kept, "/nas/shoot", null);
    expect(h.events.at(-1)).toMatch(/kept/);
    expect(await answers()).toEqual([]);
  });

  it("changes nothing when they say no, or the kept catalogue can't be used", async () => {
    h.confirm.mockResolvedValue(false);
    expect(await take(refused)).toBe(false);
    readsCatalogue("{ cut sho");
    expect(await take(refused)).toBe(false);
    expect(h.alert.mock.lastCall![0]).toMatchObject({ title: "The answer wasn't changed" });
    expect(h.bindKept).not.toHaveBeenCalled();
    expect(h.open).toHaveBeenCalledOnce();
  });
});
