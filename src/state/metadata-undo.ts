// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Undo for catalogue metadata: the ratings, flags, colour labels, keywords and
// turns this window makes, and the file readings it updates. A develop edit has a history per photo (develop-store);
// these changes belong to the catalogue, so each window keeps one stack of them,
// where a change made to many photos at once is one step. catalog-store records
// the steps as its setters write and plays them back (undoMetadata, redoMetadata).
//
// A step holds only what it changed: a rating, flag or label as it was and became,
// the keywords it put on and took off, the degrees it turned. Undo puts back just
// that onto each photo as the catalogue holds it then, so what else has changed
// since, here or in another window, stays, and the write is stored, stamped and
// sent to the other windows like any change. Records another window sends are
// never steps here: each window undoes its own changes. Steps of a project are
// forgotten once another one is open.
//
// An extension command that writes in several calls (a keyword rename adds the new
// name, then takes the old off) makes them one step with groupMetadataUndo
// (api.catalog.groupUndo), named by its label and told of the step's undo and redo.
// Each undo and redo shows a short notice saying what it changed (catalog-store).
//
// In Develop the develop history keeps priority. Ctrl+Z takes back a metadata step
// only while it is newer than this window's last develop change (a commit, an undo,
// a redo, a step picked in History), or when the open photo has no develop step
// left to take back. Redo mirrors it: a metadata step undone after the last develop
// change comes back first, or when the photo has nothing to redo.

import type { CatalogPhoto, ColorLabel, FlagStatus } from "@/catalog/types";
import { UPDATE_PROCESSING_LABEL } from "@/catalog/process-version";
import { t } from "@/i18n";
import { catalogStorage, type CatalogStorage } from "@/catalog/storage";

interface Swap<T> {
  from: T;
  to: T;
}

/** What one step changed on one photo. */
export interface PhotoChange {
  rating?: Swap<number>;
  flag?: Swap<FlagStatus>;
  colorLabel?: Swap<ColorLabel>;
  fileReading?: Swap<number | undefined>;
  decodedAs?: Swap<string | undefined>;
  /** The keywords the step put on the photo, and those it took off. */
  keywords?: { added: string[]; removed: string[] };
}

/** Told when a group's step is taken back or made again, once its writes are
 *  stored: an extension puts its own state (a keyword tree) back in step. */
export interface MetadataGroupHooks {
  onUndo?(): void;
  onRedo?(): void;
}

export type MetadataStep =
  | { kind: "fields"; changes: ReadonlyMap<string, PhotoChange> }
  | { kind: "turn"; ids: readonly string[]; degrees: number }
  | { kind: "group"; label: string; steps: readonly MetadataStep[]; hooks: readonly MetadataGroupHooks[] };

export type UndoDirection = "undo" | "redo";

interface OpenGroup {
  label: string;
  steps: MetadataStep[];
  hooks: MetadataGroupHooks[];
}

// The group being made: every step recorded meanwhile joins it.
let openGroup: OpenGroup | null = null;

interface Entry {
  step: MetadataStep;
  storage: CatalogStorage;
  /** When the step was made or last redone, by `clock`. */
  at: number;
}

// Steps kept per window; the oldest go first.
const LIMIT = 200;

// One clock orders metadata steps against develop changes.
let clock = 0;
let developChangedAt = 0;
const done: Entry[] = [];
const undone: Entry[] = [];

/** What `after` changes of `before`'s metadata, or null for nothing. */
export function photoChange(before: CatalogPhoto, after: CatalogPhoto): PhotoChange | null {
  const change: PhotoChange = {};
  if (before.rating !== after.rating) change.rating = { from: before.rating, to: after.rating };
  if (before.flag !== after.flag) change.flag = { from: before.flag, to: after.flag };
  if (before.colorLabel !== after.colorLabel) change.colorLabel = { from: before.colorLabel, to: after.colorLabel };
  if (before.fileReading !== after.fileReading) change.fileReading = { from: before.fileReading, to: after.fileReading };
  if (before.decodedAs !== after.decodedAs) change.decodedAs = { from: before.decodedAs, to: after.decodedAs };
  const added = after.keywords.filter((k) => !before.keywords.includes(k));
  const removed = before.keywords.filter((k) => !after.keywords.includes(k));
  if (added.length > 0 || removed.length > 0) change.keywords = { added, removed };
  return Object.keys(change).length > 0 ? change : null;
}

/** `photo` with `change` taken back (undo) or made again (redo), and every other
 *  field, keywords the change didn't name included, as the photo holds it. */
export function withChange(photo: CatalogPhoto, change: PhotoChange, direction: UndoDirection): CatalogPhoto {
  const end = <T>(swap: Swap<T>): T => (direction === "undo" ? swap.from : swap.to);
  const next = { ...photo };
  if (change.rating) next.rating = end(change.rating);
  if (change.flag) next.flag = end(change.flag);
  if (change.colorLabel) next.colorLabel = end(change.colorLabel);
  if (change.fileReading) next.fileReading = end(change.fileReading);
  if (change.decodedAs) next.decodedAs = end(change.decodedAs);
  if (change.keywords) {
    const { added, removed } = change.keywords;
    const [put, take] = direction === "undo" ? [removed, added] : [added, removed];
    const kept = photo.keywords.filter((k) => !take.includes(k));
    next.keywords = [...kept, ...put.filter((k) => !kept.includes(k))];
  }
  return next;
}

// Steps of a project no longer open can't be taken back.
function dropStale(): void {
  const storage = catalogStorage();
  for (const list of [done, undone]) {
    const live = list.filter((entry) => entry.storage === storage);
    list.splice(0, list.length, ...live);
  }
}

/** Record a step this window made. A new step drops the ones that could be redone. */
export function recordMetadataStep(step: MetadataStep): void {
  if (openGroup) {
    openGroup.steps.push(step);
    return;
  }
  dropStale();
  done.push({ step, storage: catalogStorage(), at: ++clock });
  if (done.length > LIMIT) done.shift();
  undone.length = 0;
}

/** Run `run`, and make the metadata steps recorded while it runs one step named
 *  `label`, with `hooks` told when it is undone or redone. A group started
 *  inside another joins it, its hooks with it. A group that changes nothing
 *  makes no step, and one whose function throws keeps what it wrote. While it
 *  runs, every metadata change in this window joins it, so keep it to the writes
 *  of one command. */
export async function groupMetadataUndo<T>(
  label: string,
  run: () => T | Promise<T>,
  hooks?: MetadataGroupHooks,
): Promise<T> {
  if (openGroup) {
    if (hooks) openGroup.hooks.push(hooks);
    return await run();
  }
  const group: OpenGroup = { label, steps: [], hooks: hooks ? [hooks] : [] };
  openGroup = group;
  try {
    return await run();
  } finally {
    openGroup = null;
    if (group.steps.length > 0) recordMetadataStep({ kind: "group", ...group });
  }
}

/** What a step changed, to follow "Undid" or "Redid" in its notice: "rating on
 *  3 photos", "keyword “dune”", or a group's own label. */
export function describeMetadataStep(step: MetadataStep): string {
  if (step.kind === "group")
    return step.label === UPDATE_PROCESSING_LABEL ? t("photos.menu.updateProcessing") : step.label;
  if (step.kind === "turn") return t("undo.step.rotation", { count: step.ids.length });
  const changes = [...step.changes.values()];
  const count = changes.length;
  const fields = new Set(changes.flatMap((c) => Object.keys(c) as (keyof PhotoChange)[]));
  if (fields.size !== 1) return t("undo.step.metadata", { count });
  const [field] = fields;
  if (field !== "keywords") return t(`undo.step.${field}`, { count });
  const named = new Set(changes.flatMap((c) => [...(c.keywords?.added ?? []), ...(c.keywords?.removed ?? [])]));
  const [keyword] = named;
  return named.size === 1 ? t("undo.step.keyword", { count, keyword }) : t("undo.step.keywords", { count });
}

/** The step to take back now, moved onto the redo list, or null for none. */
export function takeUndoStep(): MetadataStep | null {
  dropStale();
  const entry = done.pop();
  if (!entry) return null;
  undone.push({ ...entry, at: ++clock });
  return entry.step;
}

/** The step to make again now, moved back onto the undo list, or null for none. */
export function takeRedoStep(): MetadataStep | null {
  dropStale();
  const entry = undone.pop();
  if (!entry) return null;
  done.push({ ...entry, at: ++clock });
  return entry.step;
}

export function canUndoMetadata(): boolean {
  dropStale();
  return done.length > 0;
}

export function canRedoMetadata(): boolean {
  dropStale();
  return undone.length > 0;
}

/** Develop's history moved in this window: a commit, an undo, a redo or a jump. */
export function noteDevelopChange(): void {
  developChangedAt = ++clock;
}

/** Whether Ctrl+Z in Develop takes back the last metadata step rather than a step
 *  of the open photo's develop history (see the rule at the top). */
export function undoTakesMetadata(developCanUndo: boolean): boolean {
  dropStale();
  const last = done.at(-1);
  return last !== undefined && (!developCanUndo || last.at > developChangedAt);
}

/** Whether redo in Develop makes the last undone metadata step again rather than
 *  redoing the open photo's develop history. */
export function redoTakesMetadata(developCanRedo: boolean): boolean {
  dropStale();
  const last = undone.at(-1);
  return last !== undefined && (!developCanRedo || last.at > developChangedAt);
}
