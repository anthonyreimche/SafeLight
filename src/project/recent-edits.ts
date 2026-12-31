// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The photos edited lately, from every folder (#395). Safelight keeps no
// catalogue of all its folders, so this small app-wide list, newest edit first,
// is what the Library's Recent scope shows. An entry keeps the photo's record
// and preview as they were at its last edit: a photo of the open project is
// shown as its catalogue holds it, a photo of another as a stand-in, and opening
// a stand-in opens its project (project-store openRecentEdit). Kept in IndexedDB
// like the recent folders (recent.ts); windows tell each other when it changes.

import { useSyncExternalStore } from "react";
import { storedPhoto, type CatalogPhoto, type StoredPhoto } from "@/catalog/photo";
import { photoById } from "@/state/catalog-store";
import { getSettings } from "@/state/settings-store";
import { nativeFs } from "./native-fs";

/** The project an edit was made in, keyed as the recent folders key it. */
export interface RecentEditProject {
  /** Its absolute path (desktop), folder name (browser) or library source. */
  key: string;
  name: string;
  /** Its absolute path; null in the browser build and for a library source. */
  path: string | null;
}

export interface RecentEdit {
  /** The project's key and the photo's id (recentEditKey). */
  key: string;
  project: RecentEditProject;
  /** The photo's record as it stood at its last edit. */
  photo: StoredPhoto;
  /** Its grid preview, the one drawn after that edit once it is. */
  preview: Blob | null;
  editedAt: number;
}

const STAND_IN = "recent:";

export function recentEditKey(project: string, photoId: string): string {
  return `${project}\n${photoId}`;
}

function standInId(entry: RecentEdit): string {
  return STAND_IN + encodeURIComponent(entry.key);
}

/** Whether `id` is a stand-in's: a photo of a project that isn't open. */
export function isRecentStandIn(id: string): boolean {
  return id.startsWith(STAND_IN);
}

/** `list` with `entry` first in place of the photo's older entry, and no more
 *  than `limit` entries. An entry that brings no preview keeps the one it had. */
export function addRecentEdit(list: readonly RecentEdit[], entry: RecentEdit, limit: number): RecentEdit[] {
  const had = list.find((e) => e.key === entry.key);
  const next = { ...entry, preview: entry.preview ?? had?.preview ?? null };
  return [next, ...list.filter((e) => e.key !== entry.key)].slice(0, Math.max(0, limit));
}

/** What the Recent scope shows of `entries`: a photo of project `open` that
 *  `photos` holds as itself, any other as a stand-in, missing when its key is in
 *  `missing`. */
export function recentPhotosOf(
  entries: readonly RecentEdit[],
  open: string | null,
  photos: CatalogPhoto[],
  missing: ReadonlySet<string>,
  limit: number,
): CatalogPhoto[] {
  return entries.slice(0, Math.max(0, limit)).map((entry) => {
    const held = entry.project.key === open ? photoById(photos, entry.photo.id) : undefined;
    return held ?? standIn(entry, missing.has(entry.key));
  });
}

function standIn(entry: RecentEdit, missing: boolean): CatalogPhoto {
  // A stand-in is shown on its own: the stack it belongs to isn't in this catalogue.
  const { stackId: _stack, stackCover: _cover, ...photo } = entry.photo;
  return {
    ...photo,
    id: standInId(entry),
    directoryHandle: null,
    fileHandle: null,
    thumbnailBlob: entry.preview,
    thumbnailUrl: null,
    ...(missing ? { missing: true } : {}),
  };
}

let entries: RecentEdit[] = [];
let open: RecentEditProject | null = null;
let missing: ReadonlySet<string> = new Set();
let version = 0;
const listeners = new Set<() => void>();

function changed(): void {
  version++;
  shown = null;
  byStandIn = null;
  for (const listener of [...listeners]) listener();
}

/** Changes whenever recentPhotos or recentEditOf may give another answer. */
export function recentEditsVersion(): number {
  return version;
}

/** Hear that the list changed. Returns the unsubscribe. */
export function subscribeRecentEdits(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** Tell the list which project is open: its photos are shown as the catalogue
 *  holds them, and edits are recorded under it. Null with none open. */
export function showRecentEditsOf(project: RecentEditProject | null): void {
  if (open?.key === project?.key) return;
  open = project;
  changed();
  checkOriginals();
}

let shown: { photos: CatalogPhoto[]; limit: number; list: CatalogPhoto[] } | null = null;

/** The Recent scope's photos, newest edit first, for the open catalogue `photos`. */
export function recentPhotos(photos: CatalogPhoto[]): CatalogPhoto[] {
  const limit = getSettings().recentEditsLimit;
  if (shown?.photos !== photos || shown.limit !== limit) {
    shown = { photos, limit, list: recentPhotosOf(entries, open?.key ?? null, photos, missing, limit) };
  }
  return shown.list;
}

let byStandIn: Map<string, RecentEdit> | null = null;

/** The entry behind `id`: a stand-in's, or a photo's of the open project. */
export function recentEditOf(id: string): RecentEdit | undefined {
  if (isRecentStandIn(id)) {
    byStandIn ??= new Map(entries.map((e) => [standInId(e), e]));
    return byStandIn.get(id);
  }
  const project = open;
  return project ? entries.find((e) => e.key === recentEditKey(project.key, id)) : undefined;
}

/** Note that `photo`, of the open project, was edited at `at`. */
export function recordRecentEdit(photo: CatalogPhoto, at = Date.now()): Promise<void> {
  if (!open) return Promise.resolve();
  const entry: RecentEdit = {
    key: recentEditKey(open.key, photo.id),
    project: open,
    photo: storedPhoto(photo),
    preview: photo.thumbnailBlob,
    editedAt: at,
  };
  entries = addRecentEdit(entries, entry, getSettings().recentEditsLimit);
  changed();
  return store();
}

/** Take `preview`, drawn after an edit of the open project's photo `photoId`,
 *  for its entry. */
export function noteRecentPreview(photoId: string, preview: Blob): Promise<void> {
  const entry = recentEditOf(photoId);
  if (!entry || isRecentStandIn(photoId) || entry.preview === preview) return Promise.resolve();
  entries = entries.map((e) => (e === entry ? { ...e, preview } : e));
  changed();
  return store();
}

/** Drop the entry `key`: its photo is no longer in its project. */
export function forgetRecentEdit(key: string): Promise<void> {
  if (!entries.some((e) => e.key === key)) return Promise.resolve();
  entries = entries.filter((e) => e.key !== key);
  changed();
  return store();
}

/** Project `from` is now at `to` (its drive has another letter): its entries go
 *  along. */
export function moveRecentEdits(from: string, to: RecentEditProject): Promise<void> {
  if (!entries.some((e) => e.project.key === from)) return Promise.resolve();
  entries = entries.map((e) =>
    e.project.key === from ? { ...e, key: recentEditKey(to.key, e.photo.id), project: to } : e,
  );
  changed();
  return store();
}

/** Empty the list as this window holds it, without storing that. For tests. */
export function resetRecentEdits(): void {
  entries = [];
  open = null;
  missing = new Set();
  changed();
}

// Whether each stand-in's original is still where its edit was made. Desktop
// only: the browser build can't look up a path.
function checkOriginals(): void {
  lookForOriginals().catch((e: unknown) => console.warn("[recent edits] couldn't look for the originals:", e));
}

async function lookForOriginals(): Promise<void> {
  const fs = nativeFs();
  if (!fs) return;
  const asked = version;
  const gone = await Promise.all(
    entries.map(async ({ key, project, photo }) => {
      if (project.path === null || project.key === open?.key) return null;
      const path = `${project.path.replace(/[/\\]+$/, "")}/${photo.relPath}`;
      return (await fs.exists(path).catch(() => true)) ? null : key;
    }),
  );
  if (asked !== version) return;
  missing = new Set(gone.filter((key): key is string => key !== null));
  if (missing.size > 0) changed();
}

const DB_NAME = "safelight-recent-edits";
const STORE = "lists";
const LIST_KEY = "edits";
const CHANNEL = "safelight-recent-edits";

let channel: BroadcastChannel | null = null;
let writes: Promise<void> = Promise.resolve();

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function withStore<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDB();
  try {
    return await new Promise<T>((resolve, reject) => {
      const req = run(db.transaction(STORE, mode).objectStore(STORE));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  } finally {
    db.close();
  }
}

// Writes go one after another, each the whole list as this window holds it.
function store(): Promise<void> {
  if (typeof indexedDB === "undefined") return Promise.resolve();
  const list = entries;
  writes = writes
    .then(() => withStore("readwrite", (s) => s.put(list, LIST_KEY)))
    .then(() => channel?.postMessage("changed"))
    .catch((e: unknown) => console.warn("[recent edits] couldn't store the list:", e));
  return writes;
}

async function read(): Promise<void> {
  try {
    const list = await withStore<RecentEdit[] | undefined>("readonly", (s) => s.get(LIST_KEY));
    entries = Array.isArray(list) ? list : [];
    changed();
    checkOriginals();
  } catch (e) {
    console.warn("[recent edits] couldn't read the list:", e);
  }
}

/** Read the stored list, and read it again whenever another window changes it. */
export function loadRecentEdits(): Promise<void> {
  if (typeof indexedDB === "undefined") return Promise.resolve();
  if (!channel && typeof BroadcastChannel !== "undefined") {
    channel = new BroadcastChannel(CHANNEL);
    channel.onmessage = () => void read();
  }
  return read();
}

/** Where a recently edited photo is: its folder's name, and the whole place. */
export interface RecentPlace {
  folder: string;
  place: string;
}

/** Where the photo of `entry` is. */
export function recentPlaceOf({ project, photo }: RecentEdit): RecentPlace {
  const base = project.path ?? project.name;
  const separator = base.includes("\\") && !base.includes("/") ? "\\" : "/";
  const parts = photo.folder === "" ? [] : photo.folder.split("/");
  return {
    folder: parts.at(-1) ?? project.name,
    place: [base.replace(/[/\\]+$/, ""), ...parts].join(separator),
  };
}

/** React hook: the entry behind `id` (recentEditOf), or undefined for none or a
 *  null id; draws again when the list changes. */
export function useRecentEdit(id: string | null): RecentEdit | undefined {
  const read = () => (id === null ? undefined : recentEditOf(id));
  return useSyncExternalStore(subscribeRecentEdits, read, read);
}
