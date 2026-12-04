// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Local history (#281): the steps one extension made, read out of the photo's
// one history by the `source` each step was committed with. A local undo, redo
// or jump is itself a step of the global history, made in that extension's
// name and marked `local`, that takes back or brings forward only the values
// the extension's steps changed: every other tool's later edits stay.

import type { DevelopParams, EditSnapshot, Mask } from "@/catalog/types";
import { withoutComputedParams } from "@/extensions/param-registry";
import type { LocalHistory, LocalStep } from "./local-history-types";

export type { LocalHistory, LocalStep };

/** An extension picked in the History panel's place of the latest edited
 *  one, for one photo (history-choice.ts drops it). */
export interface HistoryPin {
  photoId: string;
  source: string;
}

export interface Look {
  params: DevelopParams;
  paramBag: Record<string, unknown>;
}

/** The extension that made `step`, or undefined for core's own steps and those
 *  saved before 3.2.8. */
export function stepSource(step: EditSnapshot): string | undefined {
  return typeof step.source === "string" && step.source ? step.source : undefined;
}

/** Where a local move went: a step's index in the history, null for before
 *  the first step, or undefined when `step` is no local move. */
function localTarget(step: EditSnapshot): number | null | undefined {
  const local: unknown = step.local;
  if (typeof local !== "object" || local === null || !("to" in local)) return undefined;
  const to = local.to;
  return to === null || typeof to === "number" ? to : undefined;
}

export function localHistory(history: readonly EditSnapshot[], historyIndex: number, source: string): LocalHistory {
  let steps: LocalStep[] = [];
  let cursor = -1;
  for (let index = 1; index <= historyIndex && index < history.length; index++) {
    const step = history[index];
    if (stepSource(step) !== source) continue;
    const to = localTarget(step);
    if (to === undefined) {
      steps = steps.slice(0, cursor + 1);
      steps.push({ index, label: step.label, timestamp: step.timestamp });
      cursor = steps.length - 1;
    } else {
      cursor = to === null ? -1 : steps.findIndex((s) => s.index === to);
    }
  }
  return { source, steps, cursor };
}

/** Every extension with a step the photo shows, the most recently edited first. */
export function historySources(history: readonly EditSnapshot[], historyIndex: number): string[] {
  const seen = new Set<string>();
  for (let index = Math.min(historyIndex, history.length - 1); index > 0; index--) {
    const source = stepSource(history[index]);
    if (source) seen.add(source);
  }
  return [...seen];
}

/** The extension the local history shows: the one picked for this photo, or
 *  the one behind the latest step the photo shows. */
export function chosenSource(
  history: readonly EditSnapshot[],
  historyIndex: number,
  photoId: string | null,
  pin: HistoryPin | null,
): string | null {
  if (pin && pin.photoId === photoId) return pin.source;
  for (let index = Math.min(historyIndex, history.length - 1); index > 0; index--) {
    const source = stepSource(history[index]);
    if (source) return source;
  }
  return null;
}

interface Touched {
  params: Set<keyof DevelopParams>;
  bag: Set<string>;
  /** Masks the extension's steps added or removed, by id. */
  masks: Set<string>;
  /** In the masks it didn't add or remove, by id: each setting its steps
   *  changed, with the steps that changed it, oldest first. */
  maskSettings: Map<string, Map<MaskSetting, number[]>>;
}

/** Everything the extension's steps changed: settings, extension values (never
 *  the computed ones), masks it added or removed, and settings within masks
 *  others added. The process version is no adjustment. */
function touchedBy(history: readonly EditSnapshot[], local: LocalHistory): Touched {
  const touched: Touched = { params: new Set(), bag: new Set(), masks: new Set(), maskSettings: new Map() };
  for (const { index } of local.steps) {
    const before = history[index - 1];
    const after = history[index];
    for (const key of unionKeys(before.params, after.params) as (keyof DevelopParams)[]) {
      if (key === "processVersion" || sameValue(before.params[key], after.params[key])) continue;
      if (key === "masks") noteMaskChanges(touched, index, before.params.masks, after.params.masks);
      else touched.params.add(key);
    }
    const bagBefore = withoutComputedParams(before.paramBag ?? {});
    const bagAfter = withoutComputedParams(after.paramBag ?? {});
    for (const key of unionKeys(bagBefore, bagAfter)) {
      if (!sameValue(bagBefore[key], bagAfter[key])) touched.bag.add(key);
    }
  }
  return touched;
}

/** `live` with the extension's own values as they stood after its step at
 *  `position`, or before its first step at -1. */
export function localLook(history: readonly EditSnapshot[], local: LocalHistory, position: number, live: Look): Look {
  const first = local.steps[0];
  const at = local.steps[position];
  if (!first || position < -1 || position >= local.steps.length) return live;
  const reference = at ? history[at.index] : history[first.index - 1];
  const touched = touchedBy(history, local);

  const params = { ...live.params };
  const values = params as unknown as Record<string, unknown>;
  const from = reference.params as unknown as Record<string, unknown>;
  for (const key of touched.params) values[key] = structuredClone(from[key]);
  if (touched.masks.size > 0) params.masks = maskedBack(live.params.masks, reference.params.masks ?? [], touched.masks);
  if (touched.maskSettings.size > 0) {
    const referenceIndex = at ? at.index : first.index - 1;
    params.masks = (params.masks ?? []).map((mask) => {
      const settings = touched.maskSettings.get(mask.id);
      if (!settings || touched.masks.has(mask.id)) return mask;
      return settingsBack(mask, settings, (steps) => {
        const kept = reference.params.masks?.find((m) => m.id === mask.id);
        if (kept) return kept;
        // Added by another tool after the reference: as it stood before the
        // extension's first change to this setting since.
        const next = steps.find((i) => i > referenceIndex);
        return next === undefined ? undefined : history[next - 1].params.masks?.find((m) => m.id === mask.id);
      });
    });
  }

  const paramBag = { ...live.paramBag };
  const bag = reference.paramBag ?? {};
  for (const key of touched.bag) {
    if (key in bag) paramBag[key] = structuredClone(bag[key]);
    else delete paramBag[key];
  }
  return { params, paramBag };
}

/** The new step's name: one step back or forward after the step undone or
 *  redone, a longer move after the step it lands on. */
export function localMoveLabel(local: LocalHistory, position: number): string {
  const landing = position < 0 ? "Original" : local.steps[position]?.label;
  if (position === local.cursor - 1) return `Undo ${local.steps[local.cursor].label}`;
  if (position === local.cursor + 1) return `Redo ${landing}`;
  return position < local.cursor ? `Undo to ${landing}` : `Redo to ${landing}`;
}

function maskedBack(live: readonly Mask[], reference: readonly Mask[], ids: ReadonlySet<string>): Mask[] {
  const wanted = new Map(reference.filter((m) => ids.has(m.id)).map((m) => [m.id, m]));
  const masks = live.flatMap((m) => {
    if (!ids.has(m.id)) return [m];
    const back = wanted.get(m.id);
    wanted.delete(m.id);
    return back ? [structuredClone(back)] : [];
  });
  for (const back of wanted.values()) {
    const at = reference.findIndex((m) => m.id === back.id);
    masks.splice(Math.min(at, masks.length), 0, structuredClone(back));
  }
  return masks;
}

/** A step's mask changes: a mask added or removed whole, and the settings
 *  changed within one there before and after. */
function noteMaskChanges(touched: Touched, index: number, before: readonly Mask[] = [], after: readonly Mask[] = []): void {
  const was = new Map(before.map((m) => [m.id, m]));
  const now = new Set(after.map((m) => m.id));
  for (const mask of before) if (!now.has(mask.id)) touched.masks.add(mask.id);
  for (const mask of after) {
    const old = was.get(mask.id);
    if (!old) {
      touched.masks.add(mask.id);
      continue;
    }
    for (const setting of changedSettings(old, mask)) {
      const settings = touched.maskSettings.get(mask.id) ?? new Map<MaskSetting, number[]>();
      touched.maskSettings.set(mask.id, settings);
      settings.set(setting, [...(settings.get(setting) ?? []), index]);
    }
  }
}

/** A mask's settings by name: "adj:" and "bag:" one per value, "panel:" one
 *  per sub-panel (whether the mask has it), and "field:" for the rest whole. */
type MaskSetting = `${"adj" | "bag" | "panel" | "field"}:${string}`;

/** A mask's fields by name. Mask is a closed type, but its settings are walked
 *  by name here, generically over every field it holds. */
function fieldsOf(mask: Mask): Record<string, unknown> {
  return mask as unknown as Record<string, unknown>;
}

function changedSettings(before: Mask, after: Mask): MaskSetting[] {
  const out: MaskSetting[] = [];
  const a = fieldsOf(before);
  const b = fieldsOf(after);
  for (const field of unionKeys(a, b)) {
    if (field === "id" || sameValue(a[field], b[field])) continue;
    if (field === "adj" || field === "bag") {
      const was = (a[field] ?? {}) as Record<string, unknown>;
      const now = (b[field] ?? {}) as Record<string, unknown>;
      for (const key of unionKeys(was, now)) if (!sameValue(was[key], now[key])) out.push(`${field}:${key}`);
    } else if (field === "panels") {
      const was = new Set(before.panels ?? []);
      const now = new Set(after.panels ?? []);
      for (const id of new Set([...was, ...now])) if (was.has(id) !== now.has(id)) out.push(`panel:${id}`);
    } else out.push(`field:${field}`);
  }
  return out;
}

/** `live` with each of `settings` as it stood in the mask `baseline` gives for
 *  the steps that changed it. A setting with no baseline mask stays as it is. */
function settingsBack(
  live: Mask,
  settings: ReadonlyMap<MaskSetting, readonly number[]>,
  baseline: (steps: readonly number[]) => Mask | undefined,
): Mask {
  const mask = structuredClone(live);
  const fields = fieldsOf(mask);
  for (const [setting, steps] of settings) {
    const from = baseline(steps);
    if (!from) continue;
    const old = fieldsOf(from);
    const colon = setting.indexOf(":");
    const group = setting.slice(0, colon);
    const name = setting.slice(colon + 1);
    if (group === "adj" || group === "bag") {
      const was = old[group] as Record<string, unknown> | undefined;
      const now = { ...((fields[group] ?? {}) as Record<string, unknown>) };
      if (was && name in was) now[name] = structuredClone(was[name]);
      else delete now[name];
      if (was === undefined && Object.keys(now).length === 0) delete fields[group];
      else fields[group] = now;
    } else if (group === "panel") {
      const panels = mask.panels ?? [];
      const wanted = from.panels?.includes(name) ?? false;
      if (wanted !== panels.includes(name)) mask.panels = wanted ? [...panels, name] : panels.filter((id) => id !== name);
    } else if (name in old) fields[name] = structuredClone(old[name]);
    else delete fields[name];
  }
  return mask;
}

function unionKeys(a: object, b: object): string[] {
  return [...new Set([...Object.keys(a), ...Object.keys(b)])];
}

/** Equal as stored values: numbers by value (NaN as itself), arrays item by
 *  item, objects key by key, a key holding undefined as one left out. */
function sameValue(a: unknown, b: unknown): boolean {
  if (a === b || (Number.isNaN(a) && Number.isNaN(b))) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const left = Object.entries(a).filter(([, v]) => v !== undefined);
  const right = new Map(Object.entries(b).filter(([, v]) => v !== undefined));
  return left.length === right.size && left.every(([key, value]) => right.has(key) && sameValue(value, right.get(key)));
}
