// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Comparing and merging photos as a history holds them, setting by setting: a
// record field, or one key of the edit's params or extension values. A merge
// takes each side's own changes; keywords merge as sets; where both sides
// changed one setting differently, the side whose part changed last (the
// change stamps' times: the record group's, or the edit's, stamped whole)
// wins and the conflict is listed. Pure: no git, no catalogue.

import { deltaStep, type DeltaOp } from "@/catalog/history-pack";
import { stableText } from "./stable-json";
import type { MirroredGroup, MirrorEdit, MirrorPhoto } from "./mirror-format";

const FIELDS = ["rating", "flag", "colorLabel", "keywords", "rotation", "stack", "copyName", "inputProfile"] as const;
type Field = (typeof FIELDS)[number];

const GROUP: Record<Field, MirroredGroup> = {
  rating: "rating",
  flag: "flag",
  colorLabel: "colorLabel",
  keywords: "keywords",
  rotation: "shape",
  stack: "stack",
  copyName: "copyName",
  inputProfile: "inputProfile",
};

export interface SettingChange {
  /** "rating", "flag", "colorLabel", "keywords", "rotation", "stack",
   *  "copyName", "inputProfile", "edit" (the whole edit, when one side has none),
   *  "params.<key>" or "paramBag.<qualified key>". */
  setting: string;
  before: unknown;
  after: unknown;
  /** For a setting holding an object (a curve, the masks): its changes by path. */
  detail?: DeltaOp[];
}

export interface PhotoConflict {
  photoId: string;
  setting: string;
  base: unknown;
  ours: unknown;
  theirs: unknown;
  picked: "ours" | "theirs";
  oursChangedAt: number | null;
  theirsChangedAt: number | null;
}

const same = (a: unknown, b: unknown): boolean =>
  a === b || (a !== undefined && b !== undefined && stableText(a) === stableText(b));

/** Each setting of a photo, by name. */
export function settingsOf(photo: MirrorPhoto): Map<string, unknown> {
  const out = new Map<string, unknown>();
  for (const field of FIELDS) out.set(field, photo[field]);
  if (photo.edit) {
    for (const [key, value] of Object.entries(photo.edit.params)) out.set(`params.${key}`, value);
    for (const [key, value] of Object.entries(photo.edit.paramBag)) out.set(`paramBag.${key}`, value);
  }
  return out;
}

/** `photo` with `setting` set to `value` (undefined removes a key). */
export function withSetting(photo: MirrorPhoto, setting: string, value: unknown): MirrorPhoto {
  const next: MirrorPhoto = { ...photo, keywords: [...photo.keywords] };
  if ((FIELDS as readonly string[]).includes(setting)) {
    // A record field by its name: FIELDS holds only MirrorPhoto keys, and the
    // value is one a history held for that same field.
    const record = next as unknown as Record<string, unknown>;
    if (value === undefined) delete record[setting];
    else record[setting] = value;
    return next;
  }
  if (setting === "edit") {
    next.edit = (value as MirrorPhoto["edit"]) ?? null;
    return next;
  }
  const part = setting.startsWith("params.") ? "params" : setting.startsWith("paramBag.") ? "paramBag" : null;
  if (!part) return next;
  const key = setting.slice(part.length + 1);
  const edit = { params: { ...(next.edit?.params ?? {}) }, paramBag: { ...(next.edit?.paramBag ?? {}) } };
  if (value === undefined) delete edit[part][key];
  else edit[part][key] = value;
  next.edit = edit;
  return next;
}

const changedAt = (photo: MirrorPhoto, setting: string): number | null => {
  if ((FIELDS as readonly string[]).includes(setting)) return photo.changed[GROUP[setting as Field]] ?? null;
  return photo.changed.edit ?? null;
};

const settingValue = (photo: MirrorPhoto | null, setting: string): unknown =>
  photo ? settingsOf(photo).get(setting) : undefined;

/** What differs between two versions of a photo, setting by setting. */
export function diffPhotos(before: MirrorPhoto | null, after: MirrorPhoto | null): SettingChange[] {
  if (!before || !after) return [];
  const changes: SettingChange[] = [];
  if (!before.edit !== !after.edit) changes.push({ setting: "edit", before: before.edit, after: after.edit });
  const a = settingsOf(before);
  const b = settingsOf(after);
  for (const setting of new Set([...a.keys(), ...b.keys()])) {
    const x = a.get(setting);
    const y = b.get(setting);
    if (same(x, y)) continue;
    const change: SettingChange = { setting, before: x, after: y };
    if (typeof x === "object" && x !== null && typeof y === "object" && y !== null)
      change.detail = deltaStep({ value: x }, { value: y }).delta.map(([path, ...rest]) => [path.slice(1), ...rest] as DeltaOp);
    changes.push(change);
  }
  return changes;
}

/** Keywords merged as sets: the base's, with what either side added and
 *  without what either side took off, in ours' order then theirs' additions. */
export function mergeKeywords(base: string[], ours: string[], theirs: string[]): string[] {
  const removed = new Set([...base.filter((k) => !ours.includes(k)), ...base.filter((k) => !theirs.includes(k))]);
  const out: string[] = [];
  for (const k of [...ours, ...theirs]) if (!removed.has(k) && !out.includes(k)) out.push(k);
  return out;
}

export interface PhotoMerge {
  /** The merged photo; null when neither side has it. */
  result: MirrorPhoto | null;
  /** Whether the result differs from ours: the catalogue needs a write. */
  changed: boolean;
  conflicts: PhotoConflict[];
}

/** Merge one photo of `theirs` into `ours`, from their common `base`. A photo
 *  one side removed is kept as the other side has it. `emptyEdit` is the edit
 *  a photo starts from (its starting look): where the base has no edit and
 *  both sides made one, each side's changes are what differs from it, so two
 *  people who moved different sliders don't conflict on every other one. */
export function mergePhoto(
  base: MirrorPhoto | null,
  ours: MirrorPhoto | null,
  theirs: MirrorPhoto | null,
  { emptyEdit }: { emptyEdit?: MirrorEdit } = {},
): PhotoMerge {
  if (!theirs) return { result: ours, changed: false, conflicts: [] };
  if (!ours) return { result: theirs, changed: true, conflicts: [] };
  let result: MirrorPhoto = ours;
  const conflicts: PhotoConflict[] = [];
  const pick = (setting: string, b: unknown, o: unknown, t: unknown): unknown => {
    if (same(t, b) || same(o, t)) return o;
    if (same(o, b)) return t;
    const oursChangedAt = changedAt(ours, setting);
    const theirsChangedAt = changedAt(theirs, setting);
    const picked = (theirsChangedAt ?? -Infinity) > (oursChangedAt ?? -Infinity) ? "theirs" : "ours";
    conflicts.push({ photoId: ours.id, setting, base: b, ours: o, theirs: t, picked, oursChangedAt, theirsChangedAt });
    return picked === "theirs" ? t : o;
  };

  for (const field of FIELDS) {
    const b = base?.[field];
    const value =
      field === "keywords"
        ? same(ours.keywords, theirs.keywords)
          ? ours.keywords
          : mergeKeywords(base?.keywords ?? [], ours.keywords, theirs.keywords)
        : pick(field, b, ours[field], theirs[field]);
    if (!same(value, ours[field])) result = withSetting(result, field, value);
  }

  if (!ours.edit || !theirs.edit) {
    const edit = pick("edit", base?.edit ?? null, ours.edit, theirs.edit) as MirrorPhoto["edit"];
    if (!same(edit, ours.edit)) result = withSetting(result, "edit", edit);
  } else {
    const baseEdit = base?.edit ?? emptyEdit ?? null;
    const b = baseEdit && base ? settingsOf({ ...base, edit: baseEdit }) : baseEdit ? settingsOf({ ...ours, edit: baseEdit }) : new Map<string, unknown>();
    const o = settingsOf(ours);
    const t = settingsOf(theirs);
    for (const setting of new Set([...o.keys(), ...t.keys()])) {
      if (!setting.startsWith("params.") && !setting.startsWith("paramBag.")) continue;
      const value = pick(setting, b.get(setting), o.get(setting), t.get(setting));
      if (!same(value, o.get(setting))) result = withSetting(result, setting, value);
    }
  }
  return { result, changed: result !== ours, conflicts };
}

/** `photo` with each listed setting taken from `from` ("base", "ours" or
 *  "theirs" of a merge's conflict). */
export function applyPicks(photo: MirrorPhoto, picks: { setting: string; value: unknown }[]): MirrorPhoto {
  let next = photo;
  for (const { setting, value } of picks) next = withSetting(next, setting, value);
  return next;
}

export { settingValue };
