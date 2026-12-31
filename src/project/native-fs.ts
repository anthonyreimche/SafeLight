// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Native (Electron) file access.
//
// Path-backed objects that implement the slice of the File System Access API
// the app actually uses (see scan.ts, project-storage.ts, fs.ts, raw-cache.ts,
// load-image.ts), backed by an IPC fs bridge in the Electron main process.
//
// Why: FSA directory handles persist in IndexedDB but their permission resets
// to "prompt" on every cold start, so the browser build needs a click to
// reconnect the originals. Absolute paths don't expire — so in Electron we keep
// the path, rebuild a handle from it on launch, and read immediately with no
// gesture. All the handle-consuming code runs unchanged because these adapters
// quack like the real handles.
//
// Native handles intentionally omit queryPermission/requestPermission, so
// verifyPermission() treats them as readable (its "no permission API → assume
// readable" branch) — exactly what we want for a path we already trust.

import type { NativeFsBridge } from "@/extensions/types";
import photoTypes from "../../electron/photo-types.json";
import { messageException } from "@/i18n/message-error";
import { privilegedFs } from "@/native/privileged";
import { filePartsOf, type FileParts } from "@/raw/file-parts";
import { freeBuffer, LARGE_BUFFER_BYTES } from "@/raw/free-buffer";
import { isSourceFile, readSourceFileSlice } from "./library-sources";
import { fileToRead, isNotFound, OPEN_TO_READ } from "./fs";

type Bridge = NativeFsBridge;

/** The native fs bridge, or null in the plain-browser build. Privileged and
 *  claimed at boot (src/native/privileged.ts) — not reachable via the page
 *  global, so extension code can't read/write arbitrary absolute paths. */
export function nativeFs(): Bridge | null {
  return privilegedFs();
}

export function isNativeFS(): boolean {
  return !!nativeFs();
}

// Join with forward slashes; Node accepts them on Windows too, and mixing with
// a backslash drive prefix (D:\Photos) is fine.
function join(dir: string, name: string): string {
  return `${dir.replace(/[/\\]+$/, "")}/${name}`;
}

function basename(p: string): string {
  return p.replace(/[/\\]+$/, "").split(/[/\\]/).pop() || p;
}

// A directory-handle entry name must be a single path segment — the real File
// System Access API rejects names containing a slash. Enforcing it here also
// confines anyone holding a native handle (e.g. an extension that pulled the
// project folder's directoryHandle out of the catalogue store) to that folder:
// "..", "a/b" and absolute paths can't walk out to arbitrary files on disk.
function entryName(name: string): string {
  if (!name || name === "." || name === ".." || /[/\\]/.test(name))
    throw new TypeError(`Invalid file name: ${JSON.stringify(name)}`);
  return name;
}

const notFound = (name: string) => messageException("reason.nameNotFound", { name }, "NotFoundError");

/** `name` under `dir`, refused with the NotFoundError the browser's handles give
 *  when nothing of that name is there. A folder of that name passes for a file,
 *  and the other way round: the bridge's probe doesn't tell them apart. */
async function present(fs: Bridge, dir: string, name: string): Promise<string> {
  const child = join(dir, entryName(name));
  if (!(await fs.exists(child))) throw notFound(name);
  return child;
}

// Brand: lets the recent-projects store recognize a native handle and pull its
// absolute path back out.
const PATH = Symbol("safelight.nativePath");
/** The size the folder listing gave a native file handle. */
const SIZE = Symbol("safelight.nativeSize");
/** When the file was last written, as that listing gave it. */
const MODIFIED = Symbol("safelight.nativeModified");

interface Pathed {
  [PATH]: string;
  [SIZE]?: number;
  [MODIFIED]?: number;
}

/** Absolute path behind a native handle, or null if it isn't one. */
export function nativePathOf(handle: unknown): string | null {
  return (handle as Partial<Pathed> | null)?.[PATH] ?? null;
}

/** The size in bytes the listing gave a native file handle's file, or undefined
 *  (a browser handle, or a handle not reached through a listing). */
export function nativeSizeOf(handle: unknown): number | undefined {
  return (handle as Partial<Pathed> | null)?.[SIZE];
}

/** When the listing said a native file handle's file was last written (ms since the
 *  epoch), or undefined, as nativeSizeOf. */
export function nativeModifiedOf(handle: unknown): number | undefined {
  return (handle as Partial<Pathed> | null)?.[MODIFIED];
}

const MIME_BY_EXTENSION: Record<string, string> = {
  ...photoTypes.standard,
  ".gif": "image/gif",
  ".bmp": "image/bmp",
};

function mimeFromName(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot === -1 ? "" : (MIME_BY_EXTENSION[name.slice(dot).toLowerCase()] ?? "");
}

async function readNativeFile(fs: Bridge, p: string): Promise<File> {
  const { data, mtimeMs } = await fs.read(p);
  // fs.read returns a non-shared Uint8Array; cast past TS's generic
  // ArrayBufferLike (which can't prove it isn't a SharedArrayBuffer).
  const file = new File([data as BlobPart], basename(p), {
    type: mimeFromName(basename(p)),
    lastModified: mtimeMs,
  });
  // The File took a copy.
  if (data.byteLength >= LARGE_BUFFER_BYTES) freeBuffer(data.buffer);
  return file;
}

function makeFileHandle(
  fs: Bridge,
  p: string,
  listed: { size?: number; mtimeMs?: number } = {},
): FileSystemFileHandle {
  const handle = {
    [PATH]: p,
    [SIZE]: listed.size,
    [MODIFIED]: listed.mtimeMs,
    kind: "file" as const,
    name: basename(p),
    getFile: () => readNativeFile(fs, p),
    async createWritable() {
      // Accumulate parts (Blob | string | ArrayBuffer | typed array all work as
      // Blob parts), flush once on close. Our writers do a single write+close.
      const parts: BlobPart[] = [];
      const writable = {
        async write(chunk: BlobPart) {
          parts.push(chunk);
        },
        async truncate(_size: number) {},
        async seek(_pos: number) {},
        async abort() {},
        async close() {
          // Text goes to the bridge with no await first: the catalogue flush on
          // window close runs in beforeunload, and the send must leave before
          // the page unloads.
          if (parts.every((part): part is string => typeof part === "string")) {
            await fs.write(p, new TextEncoder().encode(parts.join("")));
            return;
          }
          const buf = new Uint8Array(await new Blob(parts).arrayBuffer());
          await fs.write(p, buf);
        },
      };
      return writable as unknown as FileSystemWritableFileStream;
    },
  };
  return handle as unknown as FileSystemFileHandle;
}

/** `root` is the folder the handle tree was opened at, named to each listing so
 *  the bridge leaves out folder links back into it. */
function makeDirHandle(fs: Bridge, p: string, root = p): FileSystemDirectoryHandle {
  const handle = {
    [PATH]: p,
    kind: "directory" as const,
    name: basename(p),
    // With create, the file is written only as its writable closes.
    async getFileHandle(name: string, opts?: { create?: boolean }) {
      if (opts?.create) return makeFileHandle(fs, join(p, entryName(name)));
      return makeFileHandle(fs, await present(fs, p, name));
    },
    async getDirectoryHandle(name: string, opts?: { create?: boolean }) {
      if (!opts?.create) return makeDirHandle(fs, await present(fs, p, name), root);
      const child = join(p, entryName(name));
      await fs.mkdir(child);
      return makeDirHandle(fs, child, root);
    },
    // A read finds a missing file itself (ENOENT), so asking first would cost a
    // second trip over the bridge per read.
    [OPEN_TO_READ]: (name: string) => makeFileHandle(fs, join(p, entryName(name))),
    async removeEntry(name: string, _opts?: { recursive?: boolean }) {
      await fs.remove(join(p, entryName(name)));
    },
    async *values() {
      for (const e of await fs.list(p, root, true)) {
        yield e.kind === "directory"
          ? makeDirHandle(fs, join(p, e.name), root)
          : makeFileHandle(fs, join(p, e.name), e);
      }
    },
    // Used by raw-cache clearRawCache() via a structural cast.
    async *keys() {
      for (const e of await fs.list(p)) yield e.name;
    },
  };
  return handle as unknown as FileSystemDirectoryHandle;
}

// A memory card's handles (nativeCardHandle) are branded apart from PATH: they
// reach extensions without a picker, so nativePathOf (api.project.pathOf) and
// core's path-based folder code never see their path, and they only read.
const CARD_PATH = Symbol("safelight.cardPath");

function cardPathOf(handle: unknown): string | null {
  return (handle as { [CARD_PATH]?: string } | null)?.[CARD_PATH] ?? null;
}

function readOnly(name: string): never {
  throw new TypeError(`A memory card is read-only: can't create ${JSON.stringify(name)}`);
}

/** `name` under the card folder `dir`: what isn't there can't be made. */
async function cardPresent(fs: Bridge, dir: string, name: string, opts?: { create?: boolean }): Promise<string> {
  const child = join(dir, entryName(name));
  if (await fs.exists(child)) return child;
  if (opts?.create) readOnly(name);
  throw notFound(name);
}

function makeCardFileHandle(fs: Bridge, p: string): FileSystemFileHandle {
  const handle = {
    [CARD_PATH]: p,
    kind: "file" as const,
    name: basename(p),
    getFile: () => readNativeFile(fs, p),
  };
  return handle as unknown as FileSystemFileHandle;
}

function makeCardDirHandle(fs: Bridge, p: string, root: string): FileSystemDirectoryHandle {
  const handle = {
    [CARD_PATH]: p,
    kind: "directory" as const,
    name: basename(p),
    async getFileHandle(name: string, opts?: { create?: boolean }) {
      return makeCardFileHandle(fs, await cardPresent(fs, p, name, opts));
    },
    async getDirectoryHandle(name: string, opts?: { create?: boolean }) {
      return makeCardDirHandle(fs, await cardPresent(fs, p, name, opts), root);
    },
    async *values() {
      for (const e of await fs.list(p, root, true)) {
        yield e.kind === "directory"
          ? makeCardDirHandle(fs, join(p, e.name), root)
          : makeCardFileHandle(fs, join(p, e.name));
      }
    },
    async *keys() {
      for (const e of await fs.list(p)) yield e.name;
    },
  };
  return handle as unknown as FileSystemDirectoryHandle;
}

/** A read-only handle for the memory card mounted at `path`: it lists and reads
 *  the card, and has no way to write, make or remove anything on it. */
export function nativeCardHandle(path: string): FileSystemDirectoryHandle {
  const fs = nativeFs();
  if (!fs) throw new Error("native fs bridge unavailable");
  return makeCardDirHandle(fs, path, path);
}

/** Part of a file, with what getFile() would say of the whole file. */
export interface FileSlice {
  data: Uint8Array<ArrayBuffer>;
  size: number;
  lastModified: number;
  type: string;
}

/** Bytes [start, end) of a file, clipped to its end, reading no more of it than
 *  that: a range read over the desktop bridge, where getFile() would carry the
 *  whole file across, or a slice of the disk-backed File in the browser build. */
export async function readFileSlice(
  handle: FileSystemFileHandle,
  start: number,
  end: number,
): Promise<FileSlice> {
  // A library source's file is read whole only when it is opened; a slice of one
  // whose original isn't kept yet holds no bytes (library-sources.ts).
  if (isSourceFile(handle)) return readSourceFileSlice(handle, start, end);
  const path = nativePathOf(handle) ?? cardPathOf(handle);
  const fs = nativeFs();
  if (path !== null && fs) {
    const { data, size, mtimeMs } = await fs.read(path, { start, end });
    return {
      data: new Uint8Array(data),
      size,
      lastModified: mtimeMs,
      type: mimeFromName(handle.name),
    };
  }
  const file = await handle.getFile();
  return {
    data: new Uint8Array(await file.slice(start, end).arrayBuffer()),
    size: file.size,
    lastModified: file.lastModified,
    type: file.type,
  };
}

/** The file's parts for a reader of metadata, read as it asks for them. `head` is
 *  its first bytes, read already. */
export const partsOf = (handle: FileSystemFileHandle, head: FileSlice): FileParts =>
  filePartsOf(head, async (start, end) => (await readFileSlice(handle, start, end)).data);

/** The size in bytes and the modification time (ms since the epoch) of folder
 *  `dir`'s file `name` now, or null when it isn't there: ask again to learn that
 *  another program saved it. On the desktop none of the file is read, however
 *  large. Rejects while another program keeps the file to itself, as some do on
 *  Windows until they have written it. Needs Safelight 3.3.1. */
export async function fileInfo(
  dir: FileSystemDirectoryHandle,
  name: string,
): Promise<{ size: number; modified: number } | null> {
  try {
    const { size, lastModified } = await readFileSlice(await fileToRead(dir, name), 0, 0);
    return { size, modified: lastModified };
  } catch (error) {
    if (isNotFound(error)) return null;
    throw error;
  }
}

/** Build a native directory handle for an absolute path. */
export function nativeDirectoryHandle(path: string): FileSystemDirectoryHandle {
  const fs = nativeFs();
  if (!fs) throw new Error("native fs bridge unavailable");
  return makeDirHandle(fs, path);
}

/** Handles on the file `name` in the folder `segments` lead to from the native
 *  folder `root`, and on that folder, built from the path without asking the
 *  disk: a catalogue's record of a file that has gone still gets them, and a
 *  read through them rejects when it is tried. Each segment and the name must
 *  be one plain entry name. */
export function nativeHandlesFor(
  root: string,
  segments: readonly string[],
  name: string,
): { directoryHandle: FileSystemDirectoryHandle; fileHandle: FileSystemFileHandle } {
  const fs = nativeFs();
  if (!fs) throw new Error("native fs bridge unavailable");
  let dir = root;
  for (const segment of segments) dir = join(dir, entryName(segment));
  return {
    directoryHandle: makeDirHandle(fs, dir, root),
    fileHandle: makeFileHandle(fs, join(dir, entryName(name))),
  };
}

/** Open the native folder picker; returns the chosen absolute path or null. */
export async function pickNativeDirectory(): Promise<string | null> {
  const fs = nativeFs();
  if (!fs) return null;
  return fs.pickDirectory();
}

/** Ask the person for a folder to write into: the native picker on the
 *  desktop, whose handle carries the absolute path, else the File System
 *  Access picker, which remembers its last folder per `id`. Null when they
 *  cancel. */
export async function pickDirectoryHandle(id: string): Promise<FileSystemDirectoryHandle | null> {
  if (isNativeFS()) {
    const path = await pickNativeDirectory();
    return path ? nativeDirectoryHandle(path) : null;
  }
  try {
    return await window.showDirectoryPicker({ mode: "readwrite", id });
  } catch {
    return null;
  }
}

/** Reveal an absolute path in the OS file manager (open a directory, or select
 *  a file in its parent folder). Returns false in the plain-browser build. */
export async function revealNativePath(path: string): Promise<boolean> {
  const fs = nativeFs();
  if (!fs) return false;
  return fs.reveal(path);
}
