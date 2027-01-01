// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Once a project is open, the main window repairs missing previews, reads the
// RAW metadata its imports left pending, then fills the RAW cache, all in the
// background. Each belongs to that project: they get its
// signal, which stops them as soon as the next project starts opening or this
// one closes. A popped-out window shares the main window's project and runs
// neither. Everything the open flow touches is a leaf stub; only the wiring in
// project-store.ts is real.

import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  detached: null as string | null,
  /** The signal each repair pass was handed, in order. */
  repairs: [] as (AbortSignal | undefined)[],
  /** The signal each Cache all pre-decode was handed, in order. */
  preDecodes: [] as (AbortSignal | undefined)[],
  /** The signal each capture-time pass was handed, in order. */
  captureReads: [] as (AbortSignal | undefined)[],
  /** Holds each capture-time pass until it settles. */
  captureDone: (): Promise<void> => Promise.resolve(),
  /** The signal each pending-metadata pass was handed, in order. */
  metadataReads: [] as (AbortSignal | undefined)[],
  /** Holds each pending-metadata pass until it settles. */
  metadataDone: (): Promise<void> => Promise.resolve(),
  /** The signal each read of changed files was handed, in order. */
  refreshes: [] as (AbortSignal | undefined)[],
  /** Holds each read of changed files until it settles. */
  refreshDone: (): Promise<void> => Promise.resolve(),
  /** The ids each other pass but the last two was given, by pass. */
  given: {} as Record<string, string[]>,
  readings: [] as (AbortSignal | undefined)[],
  /** What the file reading pass reports for each photo it settles. */
  fileReading: null as null | { id: string; change: Record<string, unknown> },
  /** What the pending-metadata pass reports for each photo it reads. */
  metadataRead: null as null | { id: string; change: Record<string, unknown> },
  /** Changes merged into the catalogue store, as [id, change]. */
  merged: [] as [string, unknown][],
  open: vi.fn(),
  /** Remembering the folder for the welcome grid, one of an open's last steps. */
  remembered: (): Promise<void> => Promise.resolve(),
}));

vi.mock("@/state/detach", () => ({ detachedModule: () => h.detached }));
vi.mock("@/raw/raw-decoder", () => ({ warmRawDecoder: async () => {} }));
vi.mock("@/modules/library/import-photos", () => ({
  repairMissingPreviews: async (photos: { id: string }[], _onRepaired: unknown, signal?: AbortSignal) => {
    h.given.repair = photos.map((p) => p.id);
    h.repairs.push(signal);
  },
  preDecodeRawsForCache: async (_photos: unknown, opts?: { signal?: AbortSignal }) => {
    h.preDecodes.push(opts?.signal);
  },
  readMissingCaptureTimes: async (photos: { id: string }[], _onRead: unknown, signal?: AbortSignal) => {
    h.given.dated = photos.map((p) => p.id);
    h.captureReads.push(signal);
    await h.captureDone();
  },
  settleFileReadings: async (
    photos: { id: string }[],
    onSettled: (photo: { id: string }, change: Record<string, unknown>) => void,
    signal?: AbortSignal,
  ) => {
    h.given.settle = photos.map((p) => p.id);
    h.readings.push(signal);
    if (h.fileReading) onSettled({ id: h.fileReading.id }, h.fileReading.change);
  },
  readPendingMetadata: async (
    _photos: unknown,
    onRead?: (photo: { id: string }, change: Record<string, unknown>) => void,
    signal?: AbortSignal,
  ) => {
    h.metadataReads.push(signal);
    if (h.metadataRead) onRead?.({ id: h.metadataRead.id }, h.metadataRead.change);
    await h.metadataDone();
  },
}));
vi.mock("@/modules/library/changed-files", () => ({
  changesWhileClosed: (photos: { id: string }[]) => ({
    resaved: photos.filter((p) => p.id === "resaved"),
    touched: [],
    restamped: [],
  }),
  refreshChangedFiles: async (_changes: unknown, signal?: AbortSignal) => {
    h.refreshes.push(signal);
    await h.refreshDone();
  },
}));
vi.mock("./project-storage", () => ({
  ProjectStorage: { open: h.open },
  onSaveStatus: () => () => {},
  onLockLost: () => () => {},
  flushLeftCopies: () => {},
}));
vi.mock("./recent", () => ({
  addRecentProject: () => h.remembered(),
  getLastProject: async () => null,
  recentHandle: () => null,
}));
vi.mock("@/catalog/storage", () => ({
  catalogStorage: () => ({ flush: async () => {} }),
  setCatalogStorage: () => {},
}));
vi.mock("@/raw/raw-cache", () => ({ setRawCacheDir: () => {} }));
vi.mock("@/state/thumbnail-loader", () => ({
  requestThumbnail: () => {},
  setThumbnailLoader: () => 1,
  thumbnailGen: () => 1,
}));
vi.mock("@/state/settings-store", () => ({ getSettings: () => ({}) }));
vi.mock("@/state/catalog-store", () => ({
  photoById: () => undefined,
  setLastProjectOpener: () => {},
  useCatalogStore: {
    getState: () => ({
      replaceCatalog: () => {},
      finalizeCatalog: () => {},
      reconcileCatalog: () => {},
      appendPhotos: () => {},
      mergeRebuiltPhoto: (id: string, change: unknown) => h.merged.push([id, change]),
    }),
  },
}));
vi.mock("@/modules/library/photo-navigation", () => ({ visibleList: () => [] }));
vi.mock("@/state/ui-store", () => ({
  useUIStore: {
    subscribe: () => () => {},
    getState: () => ({
      setActiveFolder: () => {},
      filter: {},
      sortField: "name",
      sortDirection: "asc",
      activeFolder: null,
    }),
  },
}));

const folder = (name: string) => ({ name }) as FileSystemDirectoryHandle;

// Loaded ahead of the tests, so the first doesn't time what reading it in takes.
await import("./project-store");

let useProjectStore: typeof import("./project-store").useProjectStore;
let projectPassSignal: typeof import("./project-store").projectPassSignal;

const openProject = (name: string) => useProjectStore.getState().openProject(folder(name));

/** What ProjectStorage.open resolves to: a project saved before. */
function opened() {
  return {
    storage: { readPreview: async () => null, close: () => {} },
    rawCacheDir: {},
    tree: null,
    unreadable: [],
    skipped: {},
    photos: [],
    storageLocation: "in-folder",
  };
}

// Lets the open flow run until it is waiting on something the test controls.
const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

beforeEach(async () => {
  vi.resetModules();
  h.detached = null;
  h.repairs = [];
  h.preDecodes = [];
  h.metadataReads = [];
  h.captureReads = [];
  h.captureDone = () => Promise.resolve();
  h.refreshes = [];
  h.refreshDone = () => Promise.resolve();
  h.given = {};
  h.metadataDone = () => Promise.resolve();
  h.metadataRead = null;
  h.readings = [];
  h.fileReading = null;
  h.merged = [];
  h.remembered = () => Promise.resolve();
  h.open.mockReset();
  h.open.mockImplementation(async () => opened());
  vi.stubGlobal("window", {
    addEventListener: () => {},
    requestIdleCallback: (run: () => void) => run(),
  });
  vi.stubGlobal("requestAnimationFrame", () => 0);
  ({ useProjectStore, projectPassSignal } = await import("./project-store"));
});

describe("the background passes of an open project", () => {
  it("run in the main window, each with the project's signal", async () => {
    await openProject("A");
    await settle();

    expect(h.repairs).toHaveLength(1);
    expect(h.captureReads).toEqual(h.repairs);
    expect(h.readings).toEqual(h.repairs);
    expect(h.metadataReads).toEqual(h.repairs);
    expect(h.preDecodes).toEqual(h.repairs);
    expect(h.repairs[0]?.aborted).toBe(false);
  });

  it("fill the RAW cache only once the pending metadata is read", async () => {
    let finish: () => void = () => {};
    h.metadataDone = () => new Promise<void>((resolve) => (finish = resolve));

    await openProject("A");
    await settle();
    expect(h.metadataReads).toHaveLength(1);
    expect(h.preDecodes).toEqual([]);

    finish();
    await settle();
    expect(h.preDecodes).toEqual(h.metadataReads);
  });

  it("read the pending metadata only once the missing capture times are stored", async () => {
    let finish: () => void = () => {};
    h.captureDone = () => new Promise<void>((resolve) => (finish = resolve));

    await openProject("A");
    await settle();
    expect(h.captureReads).toHaveLength(1);
    expect(h.metadataReads).toEqual([]);

    finish();
    await settle();
    expect(h.metadataReads).toEqual(h.captureReads);
  });

  it("leave a file saved again while the project was closed to the read of changed files (#496)", async () => {
    h.open.mockImplementation(async () => ({
      ...opened(),
      storage: { ...opened().storage, heldPhoto: () => undefined },
      photos: [{ id: "a" }, { id: "resaved" }],
    }));
    let done = () => {};
    h.refreshDone = () => new Promise<void>((resolve) => (done = resolve));

    await openProject("A");
    await settle();
    expect(h.refreshes).toEqual([projectPassSignal()]);
    expect(h.given).toEqual({ repair: ["a"], dated: ["a"], settle: ["a"] });
    expect(h.metadataReads).toHaveLength(0);

    done();
    await settle();
    expect(h.metadataReads).toHaveLength(1);
    expect(h.preDecodes).toHaveLength(1);
  });

  it("show the metadata they read on the photos in the catalogue", async () => {
    h.metadataRead = { id: "p1", change: { width: 6240, height: 4160, metadataPending: undefined } };

    await openProject("A");
    await settle();

    expect(h.merged).toEqual([["p1", { width: 6240, height: 4160, metadataPending: undefined }]]);
  });

  it("show the reading they settle for a TIFF from an earlier version", async () => {
    h.fileReading = { id: "scan", change: { fileReading: 2 } };

    await openProject("A");
    await settle();

    expect(h.merged).toEqual([["scan", { fileReading: 2 }]]);
  });

  it("fill no RAW cache for a project left while its metadata was read", async () => {
    let finish: () => void = () => {};
    h.metadataDone = () => new Promise<void>((resolve) => (finish = resolve));
    await openProject("A");
    await settle();

    useProjectStore.getState().closeProject();
    finish();
    await settle();

    expect(h.preDecodes).toEqual([]);
  });

  it.each(["library", "develop"])("don't run in a popped-out %s window", async (module) => {
    h.detached = module;

    await openProject("A");
    await settle();

    expect(h.repairs).toEqual([]);
    expect(h.captureReads).toEqual([]);
    expect(h.readings).toEqual([]);
    expect(h.metadataReads).toEqual([]);
    expect(h.preDecodes).toEqual([]);
  });

  it("stop as soon as the next project starts opening", async () => {
    await openProject("A");
    await settle();
    const passesOfA = h.repairs[0];
    let stoppedWhileBOpened: boolean | undefined;
    h.open.mockImplementationOnce(async () => {
      stoppedWhileBOpened = passesOfA?.aborted;
      return opened();
    });

    await openProject("B");
    await settle();

    expect(stoppedWhileBOpened).toBe(true);
    expect(h.repairs[1]?.aborted).toBe(false);
  });

  it("stop when the project closes", async () => {
    await openProject("A");
    await settle();

    useProjectStore.getState().closeProject();

    expect(h.repairs[0]?.aborted).toBe(true);
  });

  it("start stopped when the project closed during the last steps of its open", async () => {
    let remember: () => void = () => {};
    h.remembered = () => new Promise<void>((resolve) => (remember = resolve));
    const opening = openProject("A");
    await settle();

    useProjectStore.getState().closeProject();
    remember();
    await opening;
    await settle();

    expect(h.repairs.every((signal) => signal?.aborted)).toBe(true);
  });

  it("are joined by the passes the user starts, through projectPassSignal", async () => {
    expect(projectPassSignal()).toBeUndefined();

    await openProject("A");
    await settle();
    const ofA = projectPassSignal();
    expect(ofA).toBe(h.repairs[0]);

    await openProject("B");
    await settle();
    expect(ofA?.aborted).toBe(true);
    const ofB = projectPassSignal();
    expect(ofB).toBe(h.repairs[1]);

    useProjectStore.getState().closeProject();
    expect(ofB?.aborted).toBe(true);
    expect(projectPassSignal()).toBeUndefined();
  });

  it("leave no signal live after an open that fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    await openProject("A");
    await settle();
    let duringB: AbortSignal | undefined;
    h.open.mockImplementationOnce(async () => {
      duringB = projectPassSignal();
      throw new Error("the catalogue can't be read");
    });

    await openProject("B");

    expect(duringB?.aborted).toBe(true);
    expect(projectPassSignal()).toBeUndefined();
  });
});
