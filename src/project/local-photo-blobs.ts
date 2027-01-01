// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Per-photo data an extension keeps on this computer only (putLocalPhotoData):
// one file each under .safelight/local-blobs/, a folder the project's history
// never reads. What an extension kept in blobs/ under the same key before, from
// where it did go into the history, is moved over.
//
// Each key ever used this way in the project has an empty file in
// .safelight/local-keys/. The history asks for these (keys) and leaves their
// data out even where it finds it: in blobs/, before it is moved or from an
// older version of the extension, and in a commit it writes back or merges. So
// it holds with the extension turned off, and once all its data is deleted.

import { isNotFound, listNames, mapLimit, safeName, writeBlob } from "./fs";
import { dataFileName, dataFileRest, PhotoBlobs } from "./photo-blobs";

const KEYS = "local-keys";
const MOVED_AT_ONCE = 8;

export interface LocalPhotoBlobsDeps {
  /** Whether this copy of the catalogue may write (not a read-only open). */
  mayWrite(): boolean;
  /** Whether this window moves data over from blobs/: one does, so two never
   *  move and write one photo's at once. */
  mayMove(): boolean;
}

export class LocalPhotoBlobs {
  private readonly sl: FileSystemDirectoryHandle;
  private readonly shared: PhotoBlobs;
  private readonly deps: LocalPhotoBlobsDeps;
  private readonly files: PhotoBlobs;
  private readonly used = new Set<string>();
  /** Each key's file in local-keys/, once asked for. */
  private readonly marked = new Map<string, Promise<void>>();
  /** The keys whose data in blobs/ has all been moved. */
  private readonly moved = new Set<string>();
  /** Each data file's newest read, write or move, by its name: they take turns,
   *  so a read never falls between a move's two steps. */
  private readonly turns = new Map<string, Promise<unknown>>();

  constructor(sl: FileSystemDirectoryHandle, shared: PhotoBlobs, deps: LocalPhotoBlobsDeps) {
    this.sl = sl;
    this.shared = shared;
    this.deps = deps;
    this.files = new PhotoBlobs(sl, "local-blobs");
  }

  get(photoId: string, key: string): Promise<Uint8Array | null> {
    this.use(key).catch(() => {});
    const name = dataFileName(photoId, key);
    return this.inTurn(name, async () => (await this.files.getNamed(name)) ?? (this.moved.has(key) ? null : this.shared.getNamed(name)));
  }

  /** The key is marked before anything is stored under it. */
  put(photoId: string, key: string, data: Uint8Array | null): Promise<void> {
    const marking = this.use(key);
    const name = dataFileName(photoId, key);
    return this.inTurn(name, async () => {
      await marking;
      await this.files.putNamed(name, data);
      await this.shared.putNamed(name, null);
    });
  }

  /** The keys whose data stays on this computer, as their files name them.
   *  Rejects when it can't tell: a history then takes nothing in. */
  async keys(): Promise<ReadonlySet<string>> {
    const keys = new Set([...this.used].map(safeName));
    try {
      for await (const name of listNames(await this.sl.getDirectoryHandle(KEYS))) keys.add(name);
    } catch (error) {
      if (!isNotFound(error)) throw error;
    }
    return keys;
  }

  async deletePhotoBlobs(ids: readonly string[]): Promise<void> {
    await Promise.allSettled([...this.turns.values()]);
    await this.files.deletePhotoBlobs(ids);
  }

  /** Counts `key`'s data as kept here from now on, and moves it over; resolves
   *  once its file is written. */
  use(key: string): Promise<void> {
    this.used.add(key);
    if (!this.deps.mayWrite()) return Promise.resolve();
    let marking = this.marked.get(key);
    if (!marking) {
      marking = this.sl
        .getDirectoryHandle(KEYS, { create: true })
        .then((dir) => writeBlob(dir, safeName(key), new Blob([])));
      this.marked.set(key, marking);
      marking.then(
        () => void this.moveOver(key),
        () => this.marked.delete(key),
      );
    }
    return marking;
  }

  /** Move `key`'s data out of blobs/. A file that can't be moved now stays
   *  there, where it is still read, for the next time the project is open. */
  private async moveOver(key: string): Promise<void> {
    if (!this.deps.mayMove()) return;
    const rest = `.${dataFileRest(key)}`;
    try {
      const names = (await this.shared.listNames()).filter((name) => name.slice(name.indexOf(".")) === rest);
      const left = await mapLimit(names, MOVED_AT_ONCE, (name) => this.inTurn(name, () => this.moveFile(name)).catch(() => false));
      if (left.every(Boolean)) this.moved.add(key);
    } catch (error) {
      console.warn(`[extensions] photo data "${key}" wasn't all moved out of the shared data:`, error);
    }
  }

  private async moveFile(name: string): Promise<boolean> {
    if (!this.deps.mayMove()) return false;
    if ((await this.files.getNamed(name)) === null) {
      const data = await this.shared.getNamed(name);
      if (data === null) return false;
      await this.files.putNamed(name, data);
    }
    await this.shared.putNamed(name, null);
    return true;
  }

  private inTurn<T>(name: string, run: () => Promise<T>): Promise<T> {
    const turn = (this.turns.get(name) ?? Promise.resolve()).then(run, run);
    this.turns.set(name, turn);
    const done = () => {
      if (this.turns.get(name) === turn) this.turns.delete(name);
    };
    turn.then(done, done);
    return turn;
  }
}
