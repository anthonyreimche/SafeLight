// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A catalogue kept on this computer follows its folder when the drive comes back
// under another letter, never opens for another folder unasked, and moves back into
// the folder without losing either side's work: the real storage, working dirs and
// desktop fs bridge on temp folders. A temp folder stands for a drive; moving the
// project folder to another is a letter change, copying it a second drive.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FolderIdentity, NativeFsBridge } from "@/extensions/api/native-bridge";
import { storedPhoto, type EditState } from "@/catalog/types";
import { photo, snapshot } from "@/catalog/stored-edit.fixtures";
import { createFsBridge } from "../../electron/fs-bridge.cjs";

const h = vi.hoisted(() => ({ fs: null as NativeFsBridge | null }));

vi.mock("@/native/privileged", () => ({ privilegedFs: () => h.fs }));
vi.mock("@/state/settings-store", () => ({
  getSettings: () => ({ persistPreviews: true, thumbMaxEdge: 768, catalogLocation: "in-folder", externalCatalogDir: "" }),
}));

import { ProjectStorage, type ProjectStorageDeps } from "./project-storage";
import { nativeDirectoryHandle } from "./native-fs";
import { keepHere, keptWorkingDir } from "./kept-here";
import { bindKept, KeptFolderUnsureError, matchKept, refusedCatalogs, refuseKept, whereKeptFolderIs } from "./kept-match";
import { MOVE_JOURNAL } from "./before-merge";
import { moveBack, planMoveBack } from "./move-back";
import { resolveWorkingDir } from "./working-dir";

const deps: ProjectStorageDeps = {
  isSupportedName: (name) => /\.nef$/i.test(name),
  importPhoto: async () => null,
  buildPreviewBlob: async () => null,
  persistPreviews: () => true,
  emitPhotoImport: async () => null,
};

let temp: string;
let bridge: NativeFsBridge;
/** Folders (by path) said to be on another drive than the rest. */
let volumes: Record<string, string | null>;
/** Called before each write, which waits for it, to fail or interfere with it. */
let onWrite: (file: string) => void | Promise<void>;

const at = (...parts: string[]) => path.join(temp, ...parts);
const text = (...parts: string[]) => fs.readFileSync(at(...parts), "utf8");
const catalogIn = (sl: string) => JSON.parse(fs.readFileSync(path.join(sl, "catalog.json"), "utf8"));

beforeEach(() => {
  temp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "safelight-kept-")));
  volumes = {};
  onWrite = () => {};
  const writer = {
    write: async (file: string, data: Uint8Array) => {
      await onWrite(path.resolve(file));
      await fs.promises.mkdir(path.dirname(file), { recursive: true });
      await fs.promises.writeFile(file, data);
    },
  };
  const real = {
    ...createFsBridge({ userData: at("userData"), writer }),
    pickDirectory: async () => null,
    reveal: async () => false,
  } as NativeFsBridge;
  const identify = async (dir: string): Promise<FolderIdentity | null> => {
    const found = await real.folderIdentity!(dir);
    if (!found) return null;
    const drive = Object.keys(volumes).find((root) => path.resolve(dir).startsWith(root));
    return { ...found, volume: drive ? volumes[drive] : "disk", path: path.basename(dir) };
  };
  bridge = {
    ...real,
    folderIdentity: identify,
    findFolder: async (wanted) => {
      for (const drive of fs.readdirSync(temp)) {
        const dir = at(drive, wanted.path);
        const here = await identify(dir);
        if (here && here.volume === wanted.volume && here.file === wanted.file) return dir;
      }
      return null;
    },
  };
  h.fs = bridge;
  makeProject("D");
});

afterEach(() => fs.rmSync(temp, { recursive: true, force: true }));

const editOf = (photoId: string, exposure: number): EditState => ({
  photoId,
  stack: [snapshot("Original", {}), snapshot("Exposure", { exposure })],
  currentIndex: 1,
});

/** <drive>/shoot with photos a, b and c, and its own catalogue holding them. */
function makeProject(drive: string): void {
  fs.mkdirSync(at(drive, "shoot", ".safelight", "blobs"), { recursive: true });
  const photos = ["a", "b", "c"].map((id, i) => {
    fs.writeFileSync(at(drive, "shoot", `${id}.NEF`), id.repeat(100 + i));
    return { ...storedPhoto(photo(id)), fileSize: 100 + i };
  });
  fs.writeFileSync(
    at(drive, "shoot", ".safelight", "catalog.json"),
    JSON.stringify({ version: 1, id: "cat-1", photos, edits: [editOf("a", 0.1)] }),
  );
  fs.writeFileSync(at(drive, "shoot", ".safelight", "blobs", "a.mask.bin"), "mask at split");
}

const shoot = (drive: string) => at(drive, "shoot");
const slOf = (drive: string) => at(drive, "shoot", ".safelight");

/** Open the project at `root` as the app does, change it, and leave it saved. */
async function session(root: string, work: (storage: ProjectStorage) => Promise<void> = async () => {}) {
  const opened = await ProjectStorage.open(nativeDirectoryHandle(root), deps);
  await work(opened.storage);
  await opened.storage.flush();
  opened.storage.close();
  await opened.storage.released();
  return opened;
}

const rate = (id: string, rating: number) => async (storage: ProjectStorage) => {
  const held = storage.heldPhoto(id)!;
  await storage.putPhotos([{ ...held, rating }]);
};

/** Keep D:\shoot here, and open it once so its drive and photos are on record. */
async function keep(): Promise<string> {
  const dir = await keepHere(bridge, shoot("D"), null, null);
  await session(shoot("D"));
  return dir;
}

const returnAs = (from: string, to: string) => {
  fs.mkdirSync(at(to), { recursive: true });
  fs.renameSync(shoot(from), shoot(to));
};
const copyTo = (from: string, to: string) => {
  fs.cpSync(shoot(from), shoot(to), { recursive: true });
  volumes[at(to)] = "other-disk";
};

describe("a kept project whose drive has another letter", () => {
  it("opens on the kept catalogue, and is known by the new letter from then on", async () => {
    const dir = await keep();
    await session(shoot("D"), rate("a", 5));
    returnAs("D", "E");

    const opened = await session(shoot("E"));

    expect(opened).toMatchObject({ storageLocation: "this-computer", externalPath: dir, movedFrom: shoot("D"), folderAway: false });
    expect(opened.photos.find((p) => p.id === "a")).toMatchObject({ rating: 5 });
    expect((await session(shoot("E"))).movedFrom).toBeNull();
    expect((await bridge.listExternalCatalogs!()).map((c) => c.sourcePath)).toEqual([shoot("E")]);
  });

  it("goes back to its old letter as easily", async () => {
    const dir = await keep();
    returnAs("D", "E");
    await session(shoot("E"));
    returnAs("E", "D");

    expect(await session(shoot("D"))).toMatchObject({ externalPath: dir, movedFrom: shoot("E") });
  });

  it("is found under the letter its drive came back with", async () => {
    await keep();
    expect(await whereKeptFolderIs(bridge, shoot("D"), null)).toBe(shoot("D"));
    returnAs("D", "E");
    expect(await whereKeptFolderIs(bridge, shoot("D"), null)).toBe(shoot("E"));
    fs.renameSync(at("E"), at("unplugged"));
    fs.rmSync(at("unplugged"), { recursive: true });
    expect(await whereKeptFolderIs(bridge, shoot("D"), null)).toBeNull();
  });

  it("still opens at its old path while the drive is away", async () => {
    const dir = await keep();
    fs.rmSync(at("D"), { recursive: true });
    expect(await session(shoot("D"))).toMatchObject({ externalPath: dir, folderAway: true });
  });

  it("is opened as before when it was kept before folders were recorded", async () => {
    const dir = await keep();
    fs.rmSync(path.join(dir, ".kept-folder.json"));
    expect(await session(shoot("D"))).toMatchObject({ externalPath: dir, movedFrom: null });
    returnAs("D", "E");
    expect(await session(shoot("E"))).toMatchObject({ externalPath: dir });
  });

  it("asks when its drive gives no id to know it by", async () => {
    await keep();
    volumes[at("E")] = null;
    returnAs("D", "E");
    await expect(session(shoot("E"))).rejects.toThrow(KeptFolderUnsureError);
  });
});

describe("a copy of the folder on a second drive", () => {
  it("opens on its own catalogue while the original is in place", async () => {
    await keep();
    copyTo("D", "E");
    expect(await session(shoot("E"))).toMatchObject({ storageLocation: "in-folder" });
    expect(await matchKept(bridge, shoot("E"), null)).toBeNull();
  });

  it("opens on its own catalogue while the original's drive is there under another letter", async () => {
    await keep();
    copyTo("D", "E");
    returnAs("D", "F");
    expect(await session(shoot("E"))).toMatchObject({ storageLocation: "in-folder" });
    returnAs("E", "D");
    volumes = { [at("D")]: "other-disk" };
    expect(await session(shoot("D"))).toMatchObject({ storageLocation: "in-folder" });
  });

  it("opens on its own catalogue at the original's old path on the same drive", async () => {
    await keep();
    returnAs("D", "F");
    fs.cpSync(shoot("F"), shoot("D"), { recursive: true });
    expect(await session(shoot("D"))).toMatchObject({ storageLocation: "in-folder" });
  });

  it("asks when the original is away, and writes nothing", async () => {
    const dir = await keep();
    copyTo("D", "E");
    fs.renameSync(at("D"), at("away"));
    fs.rmSync(at("away"), { recursive: true });
    const before = text("E", "shoot", ".safelight", "catalog.json");

    const error = await session(shoot("E")).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(KeptFolderUnsureError);
    expect((error as KeptFolderUnsureError).kept).toMatchObject({ dir, path: shoot("D") });
    expect(text("E", "shoot", ".safelight", "catalog.json")).toBe(before);
  });

  it("asks when it took the original's letter", async () => {
    await keep();
    copyTo("D", "E");
    fs.rmSync(at("D"), { recursive: true });
    returnAs("E", "D");
    volumes = { [at("D")]: "other-disk" };
    await expect(session(shoot("D"))).rejects.toThrow(KeptFolderUnsureError);
  });

  it("isn't asked about again once it was said to be another folder", async () => {
    const dir = await keep();
    copyTo("D", "E");
    fs.rmSync(at("D"), { recursive: true });
    const { kept, here } = (await matchKept(bridge, shoot("E"), null))!;

    await refuseKept(bridge, kept, shoot("E"), here);

    expect(await session(shoot("E"))).toMatchObject({ storageLocation: "in-folder" });
    expect(await keptWorkingDir(bridge, shoot("D"), null)).toBe(dir);
  });

  it("opens on the kept catalogue once it was said to be the folder", async () => {
    const dir = await keep();
    copyTo("D", "E");
    fs.rmSync(at("D"), { recursive: true });
    const { kept, here } = (await matchKept(bridge, shoot("E"), null))!;

    await bindKept(bridge, kept, shoot("E"), here);

    expect(await session(shoot("E"))).toMatchObject({ storageLocation: "this-computer", externalPath: dir });
  });

  it("opens on the kept catalogue once the answer that it was another is taken back, its own left as it is", async () => {
    const dir = await keep();
    copyTo("D", "E");
    fs.rmSync(at("D"), { recursive: true });
    const asked = (await matchKept(bridge, shoot("E"), null))!;
    expect(await refusedCatalogs(bridge, shoot("E"), null)).toEqual([]);
    await refuseKept(bridge, asked.kept, shoot("E"), asked.here);
    await session(shoot("E"), rate("b", 4));
    const own = text("E", "shoot", ".safelight", "catalog.json");

    const [{ kept, here, original }] = await refusedCatalogs(bridge, shoot("E"), null);
    expect({ path: kept.path, original }).toEqual({ path: shoot("D"), original: null });
    await bindKept(bridge, kept, shoot("E"), here);

    expect(await session(shoot("E"))).toMatchObject({ storageLocation: "this-computer", externalPath: dir });
    expect(text("E", "shoot", ".safelight", "catalog.json")).toBe(own);
    expect(await refusedCatalogs(bridge, shoot("E"), null)).toEqual([]);
  });

  it("stays another folder while the original is in the computer", async () => {
    await keep();
    copyTo("D", "E");
    fs.renameSync(at("D"), path.join(os.tmpdir(), path.basename(temp) + "-away"));
    const { kept, here } = (await matchKept(bridge, shoot("E"), null))!;
    await refuseKept(bridge, kept, shoot("E"), here);
    fs.renameSync(path.join(os.tmpdir(), path.basename(temp) + "-away"), at("F"));

    expect(await refusedCatalogs(bridge, shoot("E"), null)).toMatchObject([{ original: shoot("F") }]);
  });
});

it("never opens another folder of the same name on the kept catalogue", async () => {
  await keep();
  fs.rmSync(at("D"), { recursive: true });
  volumes[at("E")] = "other-disk";
  fs.mkdirSync(at("E", "shoot"), { recursive: true });
  fs.writeFileSync(at("E", "shoot", "wedding.NEF"), "another day");

  expect(await matchKept(bridge, shoot("E"), null)).toBeNull();
  expect((await resolveWorkingDir(nativeDirectoryHandle(shoot("E")))).location).toBe("in-folder");
});

it("gives a second folder at the kept one's old path a catalogue of its own", async () => {
  const dir = await keep();
  returnAs("D", "E");
  await session(shoot("E"));
  fs.mkdirSync(shoot("D"), { recursive: true });
  fs.writeFileSync(at("D", "shoot", "wedding.NEF"), "another day");

  const opened = await session(shoot("D"));

  expect(opened.externalPath).not.toBe(dir);
  expect(opened.storageLocation).toBe("in-folder");
});

describe("moving the catalogue back into the folder", () => {
  const plan = (dir: string, drive = "D") => planMoveBack(bridge, shoot(drive), dir);
  const move = async (dir: string, prefer: "here" | "folder" = "here", drive = "D") =>
    moveBack(bridge, shoot(drive), dir, { expected: (await plan(dir, drive)).folderBytes, prefer });
  const ratingIn = (sl: string, id: string) =>
    catalogIn(sl).photos.find((p: { id: string }) => p.id === id)?.rating;
  /** Another computer, which keeps nothing here, works on the folder's own catalogue. */
  const elsewhere = async (work: (storage: ProjectStorage) => Promise<void>, drive = "D") => {
    const kept = bridge.keptCatalogs;
    bridge.keptCatalogs = async () => [];
    try {
      await session(shoot(drive), work);
    } finally {
      bridge.keptCatalogs = kept;
    }
  };
  const blob = (name: string, data: string) => (storage: ProjectStorage) =>
    storage.putPhotoBlob("a", name, new TextEncoder().encode(data));

  it("takes the edits made here, with their masks, and the project opens in the folder again", async () => {
    const dir = await keep();
    await session(shoot("D"), async (storage) => {
      await rate("b", 4)(storage);
      await storage.putEditStates([editOf("a", 0.8)]);
      await blob("mask", "mask from here")(storage);
    });
    const before = text("D", "shoot", ".safelight", "catalog.json");
    expect((await plan(dir)).merge).toMatchObject({ here: { edited: 2 }, folder: { edited: 0 }, clashes: [] });

    const { keptAs } = await move(dir);

    expect(ratingIn(slOf("D"), "b")).toBe(4);
    expect(text("D", "shoot", ".safelight", "blobs", "a.mask.bin")).toBe("mask from here");
    expect(text("D", "shoot", ".safelight", keptAs!)).toBe(before);
    const kept = fs.readdirSync(slOf("D")).find((name) => name.startsWith("before-merge-"))!;
    expect(text("D", "shoot", ".safelight", kept, "blobs", "a.mask.bin")).toBe("mask at split");
    expect(ratingIn(dir, "b")).toBe(4);
    const opened = await session(shoot("D"));
    expect(opened).toMatchObject({ storageLocation: "in-folder", recovered: null });
    expect((await opened.storage.getEditState("a"))?.stack.at(-1)?.params.exposure).toBe(0.8);
    expect(fs.existsSync(path.join(slOf("D"), MOVE_JOURNAL))).toBe(false);
  });

  it("takes the data that stays out of the history along, both ways", async () => {
    const faces = (data: string) => (storage: ProjectStorage) => storage.putLocalPhotoBlob("a", "people.faces", new TextEncoder().encode(data));
    await session(shoot("D"), faces("faces before"));
    const dir = await keep();
    await session(shoot("D"), async (storage) => {
      expect(new TextDecoder().decode((await storage.getLocalPhotoBlob("a", "people.faces"))!)).toBe("faces before");
      await faces("faces from here")(storage);
    });
    fs.rmSync(path.join(slOf("D"), "local-keys"), { recursive: true });

    await move(dir);

    expect(text("D", "shoot", ".safelight", "local-blobs", "a.people.faces.bin")).toBe("faces from here");
    expect(fs.readdirSync(path.join(slOf("D"), "local-keys"))).toEqual(["people.faces"]);
  });

  it("works after the drive changed letter", async () => {
    const dir = await keep();
    await session(shoot("D"), rate("b", 4));
    returnAs("D", "E");
    await session(shoot("E"));

    await move(dir, "here", "E");

    expect(ratingIn(slOf("E"), "b")).toBe(4);
    expect(await session(shoot("E"))).toMatchObject({ storageLocation: "in-folder" });
  });

  it("keeps what another computer did on the drive since", async () => {
    const dir = await keep();
    await session(shoot("D"), rate("b", 4));
    await elsewhere(rate("c", 2));

    expect((await plan(dir)).merge).toMatchObject({ here: { edited: 1 }, folder: { edited: 1 }, clashes: [] });
    await move(dir);

    expect([ratingIn(slOf("D"), "b"), ratingIn(slOf("D"), "c")]).toEqual([4, 2]);
  });

  it.each([["here", 4, "mask from here"], ["folder", 2, "mask from there"]] as const)(
    "gives a photo changed in both the %s side's change and masks",
    async (prefer, rating, mask) => {
      const dir = await keep();
      const work = (value: number, exposure: number, data: string) => async (storage: ProjectStorage) => {
        await rate("a", value)(storage);
        await storage.putEditStates([editOf("a", exposure)]);
        await blob("mask", data)(storage);
      };
      await session(shoot("D"), work(4, 0.8, "mask from here"));
      await elsewhere(work(2, -0.5, "mask from there"));
      expect((await plan(dir)).merge.clashes).toEqual(["a.NEF"]);

      await move(dir, prefer);

      expect(ratingIn(slOf("D"), "a")).toBe(rating);
      expect(text("D", "shoot", ".safelight", "blobs", "a.mask.bin")).toBe(mask);
    },
  );

  it("fills a folder whose catalogue is gone", async () => {
    const dir = await keep();
    await session(shoot("D"), rate("b", 4));
    fs.rmSync(slOf("D"), { recursive: true });

    expect(await move(dir)).toEqual({ keptAs: null });

    expect(ratingIn(slOf("D"), "b")).toBe(4);
    expect(catalogIn(slOf("D")).photos).toHaveLength(3);
  });

  it("replaces a damaged one, keeping it aside", async () => {
    const dir = await keep();
    await session(shoot("D"), rate("b", 4));
    fs.writeFileSync(at("D", "shoot", ".safelight", "catalog.json"), "{ cut sho");

    expect((await plan(dir)).folderDamaged).toBe(true);
    const { keptAs } = await move(dir);

    expect(ratingIn(slOf("D"), "b")).toBe(4);
    expect(text("D", "shoot", ".safelight", keptAs!)).toBe("{ cut sho");
  });

  it("refuses when the folder's catalogue changed after the person was shown it", async () => {
    const dir = await keep();
    const { folderBytes } = await plan(dir);
    await elsewhere(rate("c", 2));

    await expect(moveBack(bridge, shoot("D"), dir, { expected: folderBytes, prefer: "here" })).rejects.toMatchObject({ reason: "changed" });

    expect(await session(shoot("D"))).toMatchObject({ storageLocation: "this-computer" });
  });

  it("refuses while Safelight on another computer has the folder's catalogue open", async () => {
    const dir = await keep();
    const now = Date.now();
    fs.writeFileSync(
      path.join(slOf("D"), "writer.lock"),
      JSON.stringify({ app: "safelight", pid: 1, host: "studio", since: now, refreshedAt: now, token: "x" }),
    );

    await expect(move(dir)).rejects.toMatchObject({ reason: "held", heldBy: { host: "studio" } });
    expect(await session(shoot("D"))).toMatchObject({ storageLocation: "this-computer" });
  });

  describe("cut short", () => {
    const work = async (dir: string) => {
      await session(shoot("D"), async (storage) => {
        await rate("b", 4)(storage);
        await storage.putEditStates([editOf("a", 0.8)]);
        await blob("mask", "mask from here")(storage);
        await blob("mask-2", "new mask")(storage);
      });
      const before = text("D", "shoot", ".safelight", "catalog.json");
      return { dir, before };
    };
    const asBefore = (before: string) => {
      expect(text("D", "shoot", ".safelight", "catalog.json")).toBe(before);
      expect(text("D", "shoot", ".safelight", "blobs", "a.mask.bin")).toBe("mask at split");
      expect(fs.existsSync(at("D", "shoot", ".safelight", "blobs", "a.mask-2.bin"))).toBe(false);
      expect(fs.existsSync(path.join(slOf("D"), MOVE_JOURNAL))).toBe(false);
    };

    it.each(["catalog.json", "a.mask.bin", MOVE_JOURNAL])("puts the folder back when the disk fills up writing %s", async (name) => {
      const { dir, before } = await work(await keep());
      const target = path.join(slOf("D"), name === "a.mask.bin" ? path.join("blobs", name) : name);
      let left = 1;
      onWrite = (file) => {
        if (file === target && left-- > 0) throw new Error("ENOSPC: no space left on device, write");
      };

      await expect(move(dir)).rejects.toThrow("ENOSPC");

      asBefore(before);
      expect(await session(shoot("D"))).toMatchObject({ storageLocation: "this-computer", externalPath: dir });
      await move(dir);
      expect(ratingIn(slOf("D"), "b")).toBe(4);
    });

    it("is undone on the next open of the folder, on any computer, when the drive was pulled out", async () => {
      const { dir, before } = await work(await keep());
      onWrite = (file) => {
        if (file !== path.join(slOf("D"), "catalog.json")) return;
        fs.renameSync(at("D"), at("pulled"));
        throw new Error("ENOENT: no such file or directory, open");
      };
      await expect(move(dir)).rejects.toThrow();
      onWrite = () => {};
      expect(fs.existsSync(at("pulled", "shoot", ".safelight", MOVE_JOURNAL))).toBe(true);
      expect(await session(shoot("D"))).toMatchObject({ storageLocation: "this-computer", folderAway: true });
      fs.rmSync(at("D"), { recursive: true, force: true });
      fs.renameSync(at("pulled"), at("D"));

      await elsewhere(async () => {});

      expect(ratingIn(slOf("D"), "b")).toBe(0);
      expect(JSON.parse(before).photos).toHaveLength(catalogIn(slOf("D")).photos.length);
      asBefore(text("D", "shoot", ".safelight", "catalog.json"));
      await move(dir);
      expect(ratingIn(slOf("D"), "b")).toBe(4);
    });

    it("isn't undone by an open while the move is under way", async () => {
      const { dir } = await work(await keep());
      let opened: unknown = null;
      // The move waits in the middle of its writes until the other open has answered:
      // left to race it, the move can be done, and its lock given back, first.
      onWrite = async (file) => {
        if (opened || file !== path.join(slOf("D"), "blobs", "a.mask.bin")) return;
        const lockFile = path.join(slOf("D"), "writer.lock");
        const held = JSON.parse(fs.readFileSync(lockFile, "utf8"));
        fs.writeFileSync(lockFile, JSON.stringify({ ...held, host: "studio" }));
        opened = "opening";
        opened = await elsewhere(async () => {}).catch((e: unknown) => e);
      };

      await move(dir);

      expect(opened).toMatchObject({ holder: "other-computer" });
      expect(text("D", "shoot", ".safelight", "blobs", "a.mask.bin")).toBe("mask from here");
      expect(ratingIn(slOf("D"), "b")).toBe(4);
    });

    it("gives up when the folder's catalogue is opened anyway elsewhere", async () => {
      const { dir } = await work(await keep());
      onWrite = (file) => {
        if (file !== path.join(slOf("D"), "blobs", "a.mask.bin")) return;
        const lockFile = path.join(slOf("D"), "writer.lock");
        fs.writeFileSync(lockFile, JSON.stringify({ ...JSON.parse(fs.readFileSync(lockFile, "utf8")), token: "theirs" }));
      };

      await expect(move(dir)).rejects.toMatchObject({ reason: "changed" });

      expect(ratingIn(slOf("D"), "b")).toBe(0);
      fs.rmSync(path.join(slOf("D"), "writer.lock"));
      expect(await session(shoot("D"))).toMatchObject({ storageLocation: "this-computer" });
    });

    it("leaves this computer's catalogue in use when what was written doesn't read back", async () => {
      const { dir, before } = await work(await keep());
      const read = bridge.read;
      bridge.read = async (file, range) => {
        const got = await read(file, range);
        const catalog = path.join(slOf("D"), "catalog.json");
        if (path.resolve(file) !== catalog || Buffer.from(got.data).equals(Buffer.from(before))) return got;
        return { ...got, data: got.data.slice(0, 10) };
      };

      await expect(move(dir)).rejects.toThrow(/read back/);
      bridge.read = read;

      asBefore(before);
      expect(await session(shoot("D"))).toMatchObject({ storageLocation: "this-computer" });
    });

    it("never touches a folder that took the drive's place meanwhile", async () => {
      const { dir } = await work(await keep());
      onWrite = (file) => {
        if (!file.endsWith("a.mask.bin") || file.includes("before-merge")) return;
        onWrite = () => {};
        fs.renameSync(at("D"), at("pulled"));
        fs.mkdirSync(shoot("D"), { recursive: true });
      };

      await expect(move(dir)).rejects.toMatchObject({ reason: "gone" });

      expect(fs.existsSync(path.join(slOf("D"), "catalog.json"))).toBe(false);
      expect(await keptWorkingDir(bridge, at("pulled", "shoot"), null)).toBe(dir);
    });
  });

  it("starts from the folder again when it is kept here a second time", async () => {
    const dir = await keep();
    await session(shoot("D"), rate("b", 4));
    await move(dir);
    await session(shoot("D"), rate("b", 1));

    const second = await keepHere(bridge, shoot("D"), null, null);

    expect(second).not.toBe(dir);
    expect(ratingIn(second, "b")).toBe(1);
    expect(ratingIn(dir, "b")).toBe(4);
  });

  describe("the project history", () => {
    const git = (sl: string, files: Record<string, string>) => {
      for (const [rel, data] of Object.entries(files)) {
        fs.mkdirSync(path.dirname(path.join(sl, "git", rel)), { recursive: true });
        fs.writeFileSync(path.join(sl, "git", rel), data);
      }
    };
    const [first, mine, theirs] = ["1", "2", "3"].map((digit) => digit.repeat(40));
    const refIn = (sl: string, ref: string) => fs.readFileSync(path.join(sl, "git", ref), "utf8").trim();
    const start = async () => {
      git(slOf("D"), { HEAD: "ref: refs/heads/main\n", "refs/heads/main": `${first}\n`, "objects/11/a": "first" });
      const dir = await keep();
      git(dir, { "refs/heads/main": `${mine}\n`, "objects/22/b": "mine" });
      return dir;
    };

    it("moves a branch only this computer committed to", async () => {
      await move(await start());
      expect(refIn(slOf("D"), "refs/heads/main")).toBe(mine);
      expect(refIn(slOf("D"), "objects/22/b")).toBe("mine");
    });

    it("keeps both ends of a branch both committed to", async () => {
      const dir = await start();
      git(slOf("D"), { "refs/heads/main": `${theirs}\n`, "objects/33/c": "theirs" });

      await move(dir);

      expect(refIn(slOf("D"), "refs/heads/main")).toBe(theirs);
      const added = fs.readdirSync(path.join(slOf("D"), "git", "refs", "heads")).find((name) => name !== "main")!;
      expect(added).toMatch(/^main-from-this-computer-\d{4}-\d\d-\d\d$/);
      expect(refIn(slOf("D"), `refs/heads/${added}`)).toBe(mine);
      expect(refIn(slOf("D"), "objects/22/b")).toBe("mine");
    });
  });
});
