// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// What the open flow tells the user about a catalogue it couldn't use as saved: why
// an open failed, and how a catalogue it opened was recovered. Everything the open
// flow touches is a leaf stub; the messages in project-store.ts are real.

import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  CatalogDamagedError,
  CatalogTooNewError,
  CatalogUnreadableError,
  FolderAccessDeniedError,
  FolderUnavailableError,
} from "./catalog-errors";
import type { CatalogRecovery } from "./project-storage";
import { useProjectStore } from "./project-store";
import { ReadOnlyProjectError, type WorkingDirLocation } from "./working-dir";

const h = vi.hoisted(() => ({
  language: "en",
  open: vi.fn(),
}));

vi.mock("@/state/detach", () => ({ detachedModule: () => null }));
vi.mock("@/raw/decode-pool", () => ({ warmDecodePool: async () => {} }));
vi.mock("@/modules/library/import-photos", () => ({
  preDecodeRawsForCache: async () => {},
  readMissingCaptureTimes: async () => {},
  settleFileReadings: async () => {},
  readPendingMetadata: async () => {},
  repairMissingPreviews: async () => {},
}));
vi.mock("./project-storage", () => ({
  ProjectStorage: { open: h.open },
  onSaveStatus: () => () => {},
  onLockLost: () => () => {},
}));
vi.mock("./recent", () => ({
  addRecentProject: async () => {},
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
vi.mock("@/state/settings-store", () => ({
  getSettings: () => ({ catalogLocation: "in-folder", externalCatalogDir: "", language: h.language }),
}));
vi.mock("@/state/catalog-store", () => ({
  setLastProjectOpener: () => {},
  useCatalogStore: {
    getState: () => ({
      replaceCatalog: () => {},
      finalizeCatalog: () => {},
      reconcileCatalog: () => {},
      appendPhotos: () => {},
      mergeRebuiltPhoto: () => {},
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

const shoot = { name: "Shoot" } as FileSystemDirectoryHandle;
const tree = { name: "Shoot", path: "", children: [] };

/** What ProjectStorage.open resolves to, by default for a catalogue opened as saved. */
function opened(
  over: {
    recovered?: CatalogRecovery | null;
    storageLocation?: WorkingDirLocation;
    externalPath?: string | null;
    promotedFromExternal?: string | null;
    unreadable?: string[];
    skipped?: Record<string, number>;
  } = {},
) {
  return {
    storage: { readPreview: async () => null, close: () => {} },
    rawCacheDir: {},
    tree,
    unreadable: [],
    skipped: {},
    photos: [],
    newPhotos: [],
    storageLocation: "in-folder",
    externalPath: null,
    promotedFromExternal: null,
    recovered: null,
    ...over,
  };
}

beforeEach(() => {
  h.open.mockReset();
  h.language = "en";
  vi.stubGlobal("window", { addEventListener: () => {}, requestIdleCallback: () => {} });
  vi.stubGlobal("requestAnimationFrame", () => 0);
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("an open that fails on its catalogue", () => {
  const ebusy = new Error("EBUSY: resource busy or locked, open 'D:\\Shoot\\catalog.json'");
  const eperm = new Error("EPERM: operation not permitted, open 'D:\\Shoot\\x.json'");

  it.each([
    [
      "can't be read",
      new CatalogUnreadableError(ebusy),
      "Couldn't open “Shoot”: its catalogue can't be read right now (EBUSY). A sync or " +
        "antivirus program may be using it. Nothing was changed. Try again in a moment.",
    ],
    [
      "is damaged and can't be kept",
      new CatalogDamagedError(eperm),
      "Couldn't open “Shoot”: its catalogue is damaged and Safelight couldn't keep a copy " +
        "of it (EPERM). Nothing was changed.",
    ],
    [
      "was saved by a newer version",
      new CatalogTooNewError(2),
      "“Shoot” was saved by a newer version of Safelight. Update Safelight to open it. " +
        "Nothing was changed.",
    ],
  ])("says so when the catalogue %s, offering no Preferences", async (_label, error, message) => {
    h.open.mockRejectedValue(error);

    await useProjectStore.getState().openProject(shoot);

    expect(useProjectStore.getState().openError).toBe(message);
    expect(useProjectStore.getState().openErrorReadOnly).toBe(false);
  });

  it("offers Preferences for a folder it can't write to", async () => {
    h.open.mockRejectedValue(new ReadOnlyProjectError("Shoot", true, eperm));

    await useProjectStore.getState().openProject(shoot);

    expect(useProjectStore.getState().openErrorReadOnly).toBe(true);
  });

  it("leaves no project open behind it", async () => {
    // The previous project's name would otherwise stand over an empty grid.
    h.open.mockResolvedValueOnce(opened());
    await useProjectStore.getState().openProject({ name: "Before" } as FileSystemDirectoryHandle);
    expect(useProjectStore.getState().tree).toBe(tree);

    h.open.mockRejectedValueOnce(new CatalogUnreadableError(ebusy));
    await useProjectStore.getState().openProject(shoot);

    expect(useProjectStore.getState()).toMatchObject({ root: null, tree: null });
  });
});

describe("an open that fails on its folder", () => {
  it("says a folder that isn't there may be on a drive to reconnect, without its errno", async () => {
    h.open.mockRejectedValue(
      new FolderUnavailableError(new Error("ENOENT: no such file or directory, scandir 'E:\\Shoot'")),
    );

    await useProjectStore.getState().openProject(shoot);

    expect(useProjectStore.getState().openError).toBe(
      "“Shoot” isn't available. If it's on an external drive or network share, reconnect " +
        "it and open the project again. If the folder was moved or deleted, open it from " +
        "its new location.",
    );
  });

  it("says where macOS allows Safelight into the folder, without its errno", async () => {
    h.open.mockRejectedValue(
      new FolderAccessDeniedError(new Error("EPERM: operation not permitted, scandir '/Volumes/Card'")),
    );

    await useProjectStore.getState().openProject(shoot);

    expect(useProjectStore.getState().openError).toBe(
      "macOS hasn't allowed Safelight to read “Shoot”. Allow it under System Settings ▸ " +
        "Privacy & Security ▸ Files and Folders, then open the project again.",
    );
  });

  it("words any other failure in a sentence of its own, without the bridge's prefix", async () => {
    h.open.mockRejectedValue(
      new Error("Error invoking remote method 'fs:list': Error: the share went away"),
    );

    await useProjectStore.getState().openProject(shoot);

    expect(useProjectStore.getState().openError).toBe("Couldn't open “Shoot” (the share went away).");
  });
});

describe("a catalogue the open recovered", () => {
  it.each<[string, CatalogRecovery, string]>([
    [
      "restored a damaged catalogue from",
      { from: "backup", kept: "catalog.corrupt-2026-10-06T09-15-00-000Z.json" },
      "The catalogue of “Shoot” couldn't be used, so Safelight restored it from its backup. " +
        "Changes made since that backup may be missing. The damaged file was kept next to " +
        "the catalogue as catalog.corrupt-2026-10-06T09-15-00-000Z.json.",
    ],
    [
      "restored a missing catalogue from",
      { from: "backup", kept: null },
      "The catalogue of “Shoot” couldn't be used, so Safelight restored it from its backup. " +
        "Changes made since that backup may be missing.",
    ],
    [
      "imported the folder again without",
      { from: "rescan", kept: "catalog.corrupt-2026-10-06T09-15-00-000Z.json" },
      "The catalogue of “Shoot” couldn't be used and had no usable backup, so Safelight " +
        "imported the folder again. Earlier ratings and edits could not be recovered. The " +
        "damaged file was kept next to the catalogue as " +
        "catalog.corrupt-2026-10-06T09-15-00-000Z.json.",
    ],
  ])("says it %s a backup", async (_label, recovered, notice) => {
    h.open.mockResolvedValue(opened({ recovered }));

    await useProjectStore.getState().openProject(shoot);

    expect(useProjectStore.getState().storageNotice).toBe(notice);
    expect(useProjectStore.getState().openError).toBeNull();
  });

  it("names the copy a fold of read-only edits kept, apart from the session backup", async () => {
    h.open.mockResolvedValue(opened({ promotedFromExternal: "C:\\Safelight\\catalogs\\shoot" }));

    await useProjectStore.getState().openProject(shoot);

    expect(useProjectStore.getState().storageNotice).toBe(
      "Edits you made to “Shoot” while it was read-only have been merged back into its " +
        "catalogue. The catalogue from before the merge was kept in .safelight as " +
        "catalog.before-merge- followed by the date and time, in case you need it.",
    );
  });

  it.each([
    [["locked"], "The folder “locked” couldn't be read, so it was skipped."],
    [["a", "b/c"], "2 folders couldn't be read, so they were skipped."],
  ])("says which folders it skipped (%j)", async (unreadable, notice) => {
    h.open.mockResolvedValue(opened({ unreadable }));

    await useProjectStore.getState().openProject(shoot);

    expect(useProjectStore.getState().storageNotice).toBe(
      `${notice} Photos already catalogued there are kept.`,
    );
    expect(useProjectStore.getState().openError).toBeNull();
  });

  it("says nothing of a catalogue opened as saved", async () => {
    h.open.mockResolvedValue(opened());

    await useProjectStore.getState().openProject(shoot);

    expect(useProjectStore.getState().storageNotice).toBeNull();
  });

  it.each([
    [{ ".jxl": 12 }, "12 JXL files were skipped — JXL isn't supported yet."],
    [{ ".jxl": 1 }, "1 JXL file was skipped — JXL isn't supported yet."],
    [
      { ".jxl": 3, ".gif": 2 },
      "3 JXL files were skipped — JXL isn't supported yet. 2 GIF files were skipped — GIF isn't supported yet.",
    ],
    [{ ".heic": 4, ".heif": 1 }, null],
  ])("says which unsupported image formats it skipped (%j)", async (skipped, notice) => {
    h.open.mockResolvedValue(opened({ skipped }));

    await useProjectStore.getState().openProject(shoot);

    expect(useProjectStore.getState().storageNotice).toBe(notice);
  });

  it("stays quiet about files that were never photos", async () => {
    h.open.mockResolvedValue(opened({ skipped: { ".txt": 4, ".xmp": 9, "(none)": 1 } }));

    await useProjectStore.getState().openProject(shoot);

    expect(useProjectStore.getState().storageNotice).toBeNull();
  });

  it("tells both where a redirected catalogue lives and how it was recovered", async () => {
    h.open.mockResolvedValue(
      opened({
        recovered: { from: "backup", kept: null },
        storageLocation: "external",
        externalPath: "C:\\Safelight\\catalogs\\shoot",
      }),
    );

    await useProjectStore.getState().openProject(shoot);

    const notice = useProjectStore.getState().storageNotice ?? "";
    expect(notice).toContain("restored it from its backup");
    expect(notice).toContain("C:\\Safelight\\catalogs\\shoot");
  });
});

describe("in the language in use", () => {
  it("says why an open failed, its reason too", async () => {
    h.language = "de";
    h.open.mockRejectedValue(new Error("ENOSPC: no space left on device, open 'D:\\Shoot\\catalog.json'"));

    await useProjectStore.getState().openProject(shoot);

    expect(useProjectStore.getState().openError).toBe("„Shoot“ konnte nicht geöffnet werden (der Datenträger ist voll).");
  });

  it("says what the open found, its sentences spaced as the language spaces them", async () => {
    h.language = "zh-Hans";
    h.open.mockResolvedValue(opened({ unreadable: ["locked"], skipped: { ".psd": 2 } }));

    await useProjectStore.getState().openProject(shoot);

    expect(useProjectStore.getState().storageNotice).toBe(
      "无法读取文件夹“locked”，因此已跳过。其中已编入目录的照片会保留。已跳过 2 个 PSD 文件——尚不支持 PSD。",
    );
  });
});
