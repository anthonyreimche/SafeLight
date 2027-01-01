// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Files that aren't photos but stand in the Library as one, such as video
// clips: an extension names the type (api.library.registerFileType) and gives a
// still picture for each file, which is what core imports, shows, opens in
// Develop and exports. The file itself is only ever read by the extension.
//
// A project is often open before its extensions have started, so the types of
// the last run are remembered: the scan takes their files in, and a still is
// waited for until the extension has registered its type again.

import type { FileStill, FileTypeContribution } from "@/extensions/api/library";
import { extensionsStarting, useExternalPluginsSettled } from "@/extensions/startup";
import { readFileSlice } from "@/project/native-fs";
import photoTypes from "../../electron/photo-types.json";
import { getExtension } from "@/raw/raw-preview";
import { setFileTypeNames } from "./file-type-names";

interface RegisteredFileType {
  owner: string;
  type: FileTypeContribution;
  extensions: readonly string[];
}

/** What a still's file says of the file it was made from. */
export interface FileFacts {
  size: number;
  mimeType: string;
  taken?: number;
  exif?: FileStill["exif"];
}

const REMEMBERED_KEY = "sl_file_types_v1";
const CORE_EXTENSIONS: ReadonlySet<string> = new Set([...Object.keys(photoTypes.standard), ...Object.keys(photoTypes.raw)]);
/** The pictures every load path decodes without a decoder of the person's. */
const STILL_TYPES: ReadonlySet<string> = new Set(["image/png", "image/jpeg", "image/webp", "image/avif"]);

const registered = new Map<string, RegisteredFileType>();
const listeners = new Set<() => void>();
const facts = new WeakMap<Blob, FileFacts>();
let remembered = readRemembered();

function readRemembered(): string[] {
  try {
    const kept: unknown = JSON.parse(globalThis.localStorage?.getItem(REMEMBERED_KEY) ?? "[]");
    return Array.isArray(kept) ? kept.filter((ext): ext is string => typeof ext === "string" && !CORE_EXTENSIONS.has(ext)) : [];
  } catch {
    return [];
  }
}

const covered = (): string[] => [...registered.values()].flatMap((r) => r.extensions);

/** Once every extension has started, the types are those registered: one whose
 *  extension is off or gone is no longer waited for. */
function changed(): void {
  if (useExternalPluginsSettled.getState().settled) {
    remembered = [];
    globalThis.localStorage?.setItem(REMEMBERED_KEY, JSON.stringify(covered()));
  }
  setFileTypeNames([...covered(), ...remembered]);
  for (const listener of listeners) listener();
}

setFileTypeNames(remembered);
useExternalPluginsSettled.subscribe(changed);

function typeOf(name: string): RegisteredFileType | null {
  const ext = getExtension(name);
  for (const entry of registered.values()) if (entry.extensions.includes(ext)) return entry;
  return null;
}

/** Whether `name` is a file an extension running now gives a still of. */
export const hasRunningFileType = (name: string): boolean => typeOf(name) !== null;

/** Called when a type comes or goes; returns the unsubscribe. */
export function onFileTypesChanged(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const warn = (owner: string, message: string): void => console.warn(`[extensions] ${owner}: ${message}`);

export function registerFileType(owner: string, contribution: FileTypeContribution): void {
  const c = contribution as Partial<FileTypeContribution> | null;
  if (typeof c?.id !== "string" || c.id === "" || typeof c.label !== "string" || typeof c.still !== "function") {
    warn(owner, "a file type needs an id, a label and a still function; registerFileType ignored");
    return;
  }
  const taken = new Set([...registered].flatMap(([id, r]) => (id === c.id && r.owner === owner ? [] : r.extensions)));
  if (registered.has(c.id) && registered.get(c.id)?.owner !== owner) {
    warn(owner, `file type "${c.id}" is another extension's; registerFileType ignored`);
    return;
  }
  const extensions: string[] = [];
  for (const given of Array.isArray(c.extensions) ? c.extensions : []) {
    const ext = typeof given === "string" ? given.toLowerCase() : "";
    if (!/^\.[a-z0-9]+$/.test(ext)) warn(owner, `file type "${c.id}": ${String(given)} isn't a file extension; left out`);
    else if (CORE_EXTENSIONS.has(ext)) warn(owner, `file type "${c.id}": Safelight opens ${ext} itself; left out`);
    else if (taken.has(ext)) warn(owner, `file type "${c.id}": ${ext} is another file type's; left out`);
    else extensions.push(ext);
  }
  if (extensions.length === 0) {
    warn(owner, `file type "${c.id}" covers no file extension; registerFileType ignored`);
    return;
  }
  registered.set(c.id, { owner, type: contribution, extensions });
  changed();
}

export function unregisterFileType(owner: string, id: string): void {
  if (registered.get(id)?.owner !== owner) return;
  registered.delete(id);
  changed();
}

export function dropFileTypes(owner: string): void {
  let dropped = false;
  for (const [id, entry] of registered) if (entry.owner === owner) dropped = registered.delete(id) || dropped;
  if (dropped) changed();
}

/** What `file`, from readPicture, says of the file it stands for; undefined for
 *  a photo's own file. */
export const factsOf = (file: Blob): FileFacts | undefined => facts.get(file);

/** The picture to decode for the file behind `handle`: the file itself, or, for
 *  a file type of an extension's, the still that extension gives, under the
 *  file's own name. A still the extension can't give is an empty file, which no
 *  decoder reads. Rejects when the file can't be read, or its extension isn't
 *  running. */
export async function readPicture(handle: FileSystemFileHandle, signal?: AbortSignal): Promise<File> {
  const ext = getExtension(handle.name);
  if (!typeOf(handle.name)) {
    if (!remembered.includes(ext)) return handle.getFile();
    await extensionsStarting();
  }
  const entry = typeOf(handle.name);
  if (!entry) throw new Error(`No extension that is running opens ${handle.name}.`);
  const [still, { size, lastModified }] = await Promise.all([
    entry.type.still(handle, { signal: signal ?? new AbortController().signal }),
    readFileSlice(handle, 0, 0),
  ]);
  const given = still?.image ?? null;
  const image = given && STILL_TYPES.has(given.type) ? given : null;
  if (given && !image) warn(entry.owner, `file type "${entry.type.id}" gave a still of type "${given.type}", which Safelight can't decode`);
  const file = new File(image ? [image] : [], handle.name, { type: image?.type ?? "image/png", lastModified });
  facts.set(file, {
    size,
    mimeType: still?.mimeType ?? "",
    ...(still?.taken === undefined ? {} : { taken: still.taken }),
    ...(still?.exif === undefined ? {} : { exif: still.exif }),
  });
  return file;
}
