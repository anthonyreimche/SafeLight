// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Opaque per-photo blobs (e.g. an extension's warp displacement field), stored
// as individual files under .safelight/blobs/ so a multi-hundred-KB payload never
// enters the whole-file catalog.json rewrite.

import { listNames, readBlob, removeEntry, safeName, writeBlob } from "./fs";

/** What a file of `key`'s data is called after its photo's name. */
export const dataFileRest = (key: string): string => `${safeName(key)}.bin`;

export const dataFileName = (photoId: string, key: string): string => `${safeName(photoId)}.${dataFileRest(key)}`;

export class PhotoBlobs {
  private readonly sl: FileSystemDirectoryHandle;
  private readonly folder: string;
  /** The folder in .safelight/, once opened; created only by the first put. */
  private dir: FileSystemDirectoryHandle | null = null;

  constructor(sl: FileSystemDirectoryHandle, folder = "blobs") {
    this.sl = sl;
    this.folder = folder;
  }

  private async created(): Promise<FileSystemDirectoryHandle> {
    if (!this.dir) this.dir = await this.sl.getDirectoryHandle(this.folder, { create: true });
    return this.dir;
  }

  /** The blobs dir, or null when the project has never stored one. */
  private async existing(): Promise<FileSystemDirectoryHandle | null> {
    if (!this.dir) {
      try {
        this.dir = await this.sl.getDirectoryHandle(this.folder);
      } catch {
        return null;
      }
    }
    return this.dir;
  }

  get(photoId: string, key: string): Promise<Uint8Array | null> {
    return this.getNamed(dataFileName(photoId, key));
  }

  async getNamed(name: string): Promise<Uint8Array | null> {
    const dir = await this.existing();
    if (!dir) return null;
    const blob = await readBlob(dir, name);
    if (!blob) return null;
    try {
      return new Uint8Array(await blob.arrayBuffer());
    } catch {
      return null;
    }
  }

  async put(photoId: string, key: string, data: Uint8Array | null): Promise<void> {
    await this.putNamed(dataFileName(photoId, key), data);
  }

  /** Every blob file's name, or none when the project never stored one. */
  async listNames(): Promise<string[]> {
    const dir = await this.existing();
    if (!dir) return [];
    const names: string[] = [];
    for await (const name of listNames(dir)) if (name.endsWith(".bin")) names.push(name);
    return names;
  }

  /** Write (or, with null, remove) the blob file `name` as it is, for a restore
   *  from the project's history. The name is checked as a file name of this folder. */
  async putNamed(name: string, data: Uint8Array | null): Promise<void> {
    if (!/^[A-Za-z0-9_-][A-Za-z0-9._-]*\.bin$/.test(name)) throw new Error(`${name} is not a photo data file's name`);
    if (data == null) {
      const dir = await this.existing();
      if (dir) await removeEntry(dir, name);
      return;
    }
    const dir = await this.created();
    // Copy into a fresh ArrayBuffer-backed Blob so a view over a larger buffer
    // (or a SharedArrayBuffer) is written as exactly its `data` bytes.
    await writeBlob(dir, name, new Blob([data.slice()]));
  }

  /** Remove every blob of each photo, best effort. The dir is opened without
   *  creating it, so blobs written in an earlier session are reached too, but a
   *  project that never stored one doesn't get an empty dir. */
  async deletePhotoBlobs(ids: readonly string[]): Promise<void> {
    const dir = await this.existing();
    if (!dir) return;
    const owners = new Set(ids.map(safeName));
    // Listed once, not per photo; a name belongs to the photo whose safe name is the
    // text before one of its dots.
    const ownedBy = (name: string): boolean => {
      for (let dot = name.indexOf("."); dot >= 0; dot = name.indexOf(".", dot + 1))
        if (owners.has(name.slice(0, dot))) return true;
      return false;
    };
    try {
      for await (const name of listNames(dir))
        if (typeof name === "string" && ownedBy(name)) await removeEntry(dir, name);
    } catch {
      /* best-effort cleanup */
    }
  }
}
