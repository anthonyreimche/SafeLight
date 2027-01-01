// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The text a project's history holds for its catalogue (format 1):
//
//   safelight.json                          {"catalog": <catalogue id>, "format": 1}
//   photos/<hh>/<name>.json                 one per record, masters and virtual copies alike
//   blobs/<hh>/<name>/<rest>                the photo's files in blobs/, "<photo>.<rest>" there
//   sections/<extension id>/<id>.json       an extension's project data (registerHistorySection)
//   workspace.json                          the saved layout showing, with its lock's own
//                                           consent and times left out
//
// <hh>/<name> is the edit-file name (edit-files.ts fileOf) of the photo's key,
// not of its id: ids are made at random by each catalogue's import, so the same
// file has another id on another computer, while a history is shared between
// computers (a remote, Studio Collab). The key is the photo's path in the
// project, with "/" and Unicode NFC, plus the copy name for a virtual copy:
// Studio Collab's photoKey, so both match photos alike. The id is kept in the
// file for this computer's use. A photo's
// file holds what the catalogue stores for the person's work: the record's
// rating, flag, label, keywords, turn, stack, copy name and input profile, the
// edit at its history's cursor exactly as stored (never normalized, so a new
// default or an extension update changes no file), and the times of the
// change stamps of those parts, which merges compare. The file's facts (EXIF,
// size, dates), its previews and the edit's history steps stay out.

import type { CatalogPhoto, ColorLabel, EditState, FlagStatus, StoredPhoto } from "@/catalog/types";
import { historyCursor } from "@/catalog/history-cursor";
import { fileOf } from "@/project/edit-files";
import type { ChangeStamp, PhotoStamps } from "@/project/change-stamps";
import { stableText } from "./stable-json";
import { withoutComputedParams } from "@/extensions/param-registry";

export const MIRROR_FORMAT = 1;

/** The record groups a photo's file holds, by change-stamp group. */
export const MIRRORED_GROUPS = ["rating", "flag", "colorLabel", "keywords", "shape", "stack", "copyName", "inputProfile"] as const;
export type MirroredGroup = (typeof MIRRORED_GROUPS)[number];

/** What one photo's file holds. */
export interface MirrorPhoto {
  format: typeof MIRROR_FORMAT;
  /** The catalogue id the photo had where the file was written. */
  id: string;
  /** What names the file, the same on every computer (photoKey). */
  key: string;
  file: { filename: string; relPath: string; sourceKey?: string };
  copyOf?: string;
  copyName?: string;
  stack?: { id: string; cover?: true };
  rating: number;
  flag: FlagStatus;
  colorLabel: ColorLabel;
  keywords: string[];
  rotation: number;
  inputProfile?: string;
  /** The edit at the history's cursor as stored; null for a photo never edited. */
  edit: MirrorEdit | null;
  /** When each part last changed (ms), from the catalogue's change stamps. */
  changed: Partial<Record<MirroredGroup | "edit", number>>;
}

/** An edit as stored: its params and extension values, whatever keys they hold.
 *  Opaque here; the catalogue reads them through normalizeParams. */
export interface MirrorEdit {
  params: Record<string, unknown>;
  paramBag: Record<string, unknown>;
}

const PHOTO_ORDER = [
  "format", "id", "key", "file", "copyOf", "copyName", "stack", "rating", "flag", "colorLabel",
  "keywords", "rotation", "inputProfile", "edit", "changed",
];

/** A photo's key: its path in the project ("/", NFC), and for a virtual copy
 *  its copy name. Studio Collab's photoKey (src/sync/catalog-sync.ts), so a
 *  shared history and a shared room match photos alike. */
export function photoKey(photo: { relPath: string; copyOf?: string; copyName?: string }): string {
  const path = photo.relPath.replace(/\\/g, "/").normalize("NFC");
  return photo.copyOf ? `p:${path}#copy:${photo.copyName ?? "copy"}` : `p:${path}`;
}

/** The key of a photo whose own key another record of the catalogue holds
 *  already: its id, which only this catalogue knows. */
export const localKey = (id: string): string => `id:${id}`;

export const photoDir = (key: string): string => {
  const { shard, name } = fileOf(key);
  return `${shard}/${name}`;
};

/** The history path of the photo file with `key`. */
export const photoPath = (key: string): string => `photos/${photoDir(key)}.json`;

/** The edit a history holds for `state`: the step at its cursor, as stored. */
export function storedEdit(state: EditState | undefined): MirrorEdit | null {
  if (!state || state.stack.length === 0) return null;
  const cursor = historyCursor(state.currentIndex, state.stack.length);
  // On the Original step, every step undone, a photo counts as never edited,
  // as the Library's edited mark and filter count it (edit-times.ts).
  if (cursor <= 0) return null;
  const step = state.stack[cursor];
  if (!step) return null;
  return {
    // Kept opaque: the history holds the params as stored, whatever keys they have.
    params: (step.params ?? {}) as unknown as Record<string, unknown>,
    // Values an extension works out for each photo are no one's edit: a
    // commit, a diff and a merge leave them out.
    paramBag: withoutComputedParams(step.paramBag ?? {}),
  };
}

export function mirrorPhoto(
  record: CatalogPhoto | StoredPhoto,
  edit: EditState | undefined,
  stamps: { photo: PhotoStamps | undefined; edit: ChangeStamp | undefined },
  key: string = photoKey(record),
): MirrorPhoto {
  const changed: MirrorPhoto["changed"] = {};
  for (const group of MIRRORED_GROUPS) {
    const stamp = stamps.photo?.[group];
    if (stamp) changed[group] = stamp[0];
  }
  if (stamps.edit) changed.edit = stamps.edit[0];
  return {
    format: MIRROR_FORMAT,
    id: record.id,
    key,
    file: { filename: record.filename, relPath: record.relPath, ...(record.sourceKey ? { sourceKey: record.sourceKey } : {}) },
    ...(record.copyOf ? { copyOf: record.copyOf } : {}),
    ...(record.copyName ? { copyName: record.copyName } : {}),
    ...(record.stackId ? { stack: { id: record.stackId, ...(record.stackCover ? { cover: true as const } : {}) } } : {}),
    rating: record.rating,
    flag: record.flag,
    colorLabel: record.colorLabel,
    keywords: [...record.keywords],
    rotation: record.rotation,
    ...(record.inputProfile ? { inputProfile: record.inputProfile } : {}),
    edit: storedEdit(edit),
    changed,
  };
}

export const mirrorPhotoText = (photo: MirrorPhoto): string => stableText(photo, PHOTO_ORDER);

export class MirrorTooNewError extends Error {
  readonly format: number;
  constructor(format: number) {
    super(`This history was written by a newer Safelight (format ${format}).`);
    this.format = format;
  }
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const FLAGS: readonly string[] = ["none", "pick", "reject"];
const LABELS: readonly string[] = ["none", "red", "yellow", "green", "blue", "purple"];

const isText = (v: unknown, max = 1000): v is string => typeof v === "string" && v.length <= max;
const optionalText = (v: unknown, max = 1000) => v === undefined || isText(v, max);
const ROTATIONS: readonly number[] = [0, 90, 180, 270];

/** A photo file's text read back, every field checked, since a history may
 *  come from another machine: null when it isn't one. Throws
 *  MirrorTooNewError for a format this build doesn't read. */
export function parseMirrorPhoto(text: string): MirrorPhoto | null {
  let v: unknown;
  try {
    v = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(v)) return null;
  if (typeof v.format === "number" && v.format > MIRROR_FORMAT) throw new MirrorTooNewError(v.format);
  if (v.format !== MIRROR_FORMAT || !isText(v.id, 200) || v.id === "" || !isText(v.key, 5000) || v.key === "" || !isObject(v.file)) return null;
  const file = v.file;
  if (!isText(file.filename) || !isText(file.relPath, 4000) || !optionalText(file.sourceKey, 4000)) return null;
  if (typeof v.rating !== "number" || !Number.isInteger(v.rating) || v.rating < 0 || v.rating > 5) return null;
  if (!FLAGS.includes(String(v.flag)) || !LABELS.includes(String(v.colorLabel))) return null;
  if (!Array.isArray(v.keywords) || v.keywords.length > 10_000 || !v.keywords.every((k) => isText(k, 500))) return null;
  if (typeof v.rotation !== "number" || !ROTATIONS.includes(v.rotation)) return null;
  if (!optionalText(v.copyOf, 200) || !optionalText(v.copyName, 200) || !optionalText(v.inputProfile, 500)) return null;
  if (v.stack !== undefined && !(isObject(v.stack) && isText(v.stack.id, 200) && (v.stack.cover === undefined || v.stack.cover === true))) return null;
  if (v.edit !== null && !(isObject(v.edit) && isObject(v.edit.params) && isObject(v.edit.paramBag))) return null;
  const changed: MirrorPhoto["changed"] = {};
  if (isObject(v.changed))
    for (const [key, at] of Object.entries(v.changed))
      if (typeof at === "number" && Number.isFinite(at) && (key === "edit" || (MIRRORED_GROUPS as readonly string[]).includes(key)))
        changed[key as MirroredGroup | "edit"] = at;
  const edit = v.edit === null ? null : { params: v.edit.params as Record<string, unknown>, paramBag: v.edit.paramBag as Record<string, unknown> };
  return {
    format: MIRROR_FORMAT,
    id: v.id,
    key: v.key,
    file: { filename: file.filename, relPath: file.relPath, ...(file.sourceKey !== undefined ? { sourceKey: file.sourceKey as string } : {}) },
    ...(v.copyOf !== undefined ? { copyOf: v.copyOf as string } : {}),
    ...(v.copyName !== undefined ? { copyName: v.copyName as string } : {}),
    ...(isObject(v.stack) ? { stack: { id: v.stack.id as string, ...(v.stack.cover ? { cover: true as const } : {}) } } : {}),
    rating: v.rating,
    flag: v.flag as FlagStatus,
    colorLabel: v.colorLabel as ColorLabel,
    keywords: v.keywords as string[],
    rotation: v.rotation,
    ...(v.inputProfile !== undefined ? { inputProfile: v.inputProfile as string } : {}),
    edit,
    changed,
  };
}

// ── per-photo data files ─────────────────────────────────────────────────────

/** A file of blobs/ is "<photo>.<rest>", where <photo> is the photo id made a
 *  file name, which has no dot (photo-blob-store refuses dotted ids). In the
 *  history it lies under its photo's key, and goes back as "<that photo's id
 *  here>.<rest>", so the mapping is whole whatever the data's key was. Its
 *  photo is found among the ids the catalogue holds; `ownerOf` gives its key. */
export function blobMirrorPath(fileName: string, ownerOf: (safeId: string) => string | undefined): string | null {
  const dot = fileName.indexOf(".");
  if (dot <= 0) return null;
  const key = ownerOf(fileName.slice(0, dot));
  if (key === undefined) return null;
  return `blobs/${photoDir(key)}/${encodeURIComponent(fileName.slice(dot + 1))}`;
}

/** The blobs/ file name a history path came from, given the photo `id` whose
 *  folder holds it. */
export function blobFileName(mirrorPath: string, safeId: string): string | null {
  const rest = mirrorPath.split("/").at(-1);
  if (!rest) return null;
  let decoded: string;
  try {
    decoded = decodeURIComponent(rest);
  } catch {
    return null;
  }
  return /^[A-Za-z0-9._-]+$/.test(decoded) ? `${safeId}.${decoded}` : null;
}

/** Whether a history path holds data of one of `keys`, which stay on this
 *  computer (project/local-photo-blobs.ts). */
export function isLocalDataPath(mirrorPath: string, keys: ReadonlySet<string>): boolean {
  if (keys.size === 0 || !mirrorPath.startsWith("blobs/")) return false;
  const rest = blobFileName(mirrorPath, "")?.slice(1);
  return rest !== undefined && rest.endsWith(".bin") && keys.has(rest.slice(0, -".bin".length));
}

// ── the workspace ────────────────────────────────────────────────────────────

export interface MirrorWorkspace {
  active: string;
  layout: Record<string, unknown> | null;
}

/** The workspace as a history keeps it: the saved layout as stored, without
 *  what only this computer may say (a lock's `accepted`) or that changes with
 *  no change of the person's (a recording's `at`). */
export function mirrorWorkspace(active: string, layout: unknown): MirrorWorkspace {
  if (!isObject(layout)) return { active, layout: null };
  const copy: Record<string, unknown> = { ...layout };
  if (isObject(copy.lock)) {
    const lock: Record<string, unknown> = { ...copy.lock };
    delete lock.accepted;
    if (isObject(lock.recorded)) {
      const recorded = { ...lock.recorded };
      delete recorded.at;
      lock.recorded = recorded;
    }
    copy.lock = lock;
  }
  return { active, layout: copy };
}

/** A workspace file read back; a lock in it is never taken as accepted. */
export function parseMirrorWorkspace(text: string): MirrorWorkspace | null {
  try {
    const v: unknown = JSON.parse(text);
    if (!isObject(v) || typeof v.active !== "string") return null;
    return mirrorWorkspace(v.active, v.layout);
  } catch {
    return null;
  }
}

export const catalogMarkerText = (catalogId: string): string => stableText({ catalog: catalogId, format: MIRROR_FORMAT });
