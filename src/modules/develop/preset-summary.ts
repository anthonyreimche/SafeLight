// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Preset adjustment metadata, shared by the hover tooltip and the Save dialogue.
//
// A preset stores only the keys it carries (a Partial<DevelopParams>):
//   • summarizePreset() lists those keys for the tooltip.
//   • presetFields() enumerates the selectable adjustments (including the display
//     transform) when saving, flagging which currently differ from the defaults
//     (checked by default).
//   • buildPartialParams() copies the chosen fields out of the live params.

import {
  DEFAULT_DEVELOP_PARAMS,
  DEFAULT_CROP,
  DEFAULT_TRANSFORM,
  DEFAULT_VIGNETTE,
  DEFAULT_GRAIN,
  defaultHSL,
  defaultColorGrading,
  isDefaultToneCurves,
  type DevelopParams,
} from "@/catalog/types";
import type { TransformPresetField } from "@/extensions/pipelines";
import { useRegistry } from "@/extensions/registry";
import { t, type CoreKey } from "@/i18n";

type ScalarKey = {
  [K in keyof DevelopParams]: DevelopParams[K] extends number ? K : never;
}[keyof DevelopParams];

/** Display labels for scalar develop params (also the set of scalars surfaced
 *  in the tooltip). Shared so panels could reuse these later. */
export const PARAM_LABELS: Partial<Record<ScalarKey, CoreKey>> = {
  exposure: "adjust.exposure",
  contrast: "adjust.contrast",
  highlights: "adjust.highlights",
  shadows: "adjust.shadows",
  highlightDetail: "adjust.highlightDetail",
  shadowDetail: "adjust.shadowDetail",
  whites: "adjust.whites",
  blacks: "adjust.blacks",
  texture: "adjust.texture",
  clarity: "adjust.clarity",
  dehaze: "adjust.dehaze",
  vibrance: "adjust.vibrance",
  saturation: "adjust.saturation",
  temperature: "adjust.temperature",
  tint: "adjust.tint",
  straighten: "adjust.straighten",
  sharpening: "adjust.sharpening",
  sharpenRadius: "adjust.sharpenRadius",
  sharpenDetail: "adjust.sharpenDetail",
  sharpenMasking: "adjust.sharpenMasking",
  luminanceNR: "adjust.luminanceNR",
  luminanceNRDetail: "adjust.luminanceNRDetail",
  luminanceNRContrast: "adjust.luminanceNRContrast",
  luminanceNRShadows: "adjust.luminanceNRShadows",
  luminanceNRHighlights: "adjust.luminanceNRHighlights",
  colorNR: "adjust.colorNR",
  colorNRDetail: "adjust.colorNRDetail",
  colorNRSmoothness: "adjust.colorNRSmoothness",
};

export interface PresetDiff {
  label: string;
  value: string;
}

function formatScalar(key: ScalarKey, value: number): string {
  if (key === "temperature") return `${Math.round(value)}K`;
  if (key === "exposure") {
    const s = value.toFixed(2);
    return value > 0 ? `+${s}` : s;
  }
  if (key === "sharpenRadius") {
    const s = value.toFixed(1);
    return value > 0 ? `+${s}` : s;
  }
  const r = Math.round(value);
  return r > 0 ? `+${r}` : `${r}`;
}

function differs(a: number, b: number): boolean {
  return Math.abs(a - b) > 1e-6;
}

function jsonDiffers(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) !== JSON.stringify(b);
}

/** A display transform's name, or its id when the extension that registers
 *  it isn't installed. */
function transformName(id: string): string {
  return useRegistry.getState().pipelines[id]?.name ?? id;
}

/** Build the list of adjustments present in `params`, for display. Only keys the
 *  preset actually carries are considered, and among those only the ones that
 *  differ from the defaults are shown (so the tooltip stays meaningful for both
 *  partial presets and older full snapshots). */
export function summarizePreset(params: Partial<DevelopParams>): PresetDiff[] {
  const out: PresetDiff[] = [];

  // Scalars
  for (const key of Object.keys(PARAM_LABELS) as ScalarKey[]) {
    const value = params[key];
    if (typeof value !== "number") continue;
    if (differs(value, DEFAULT_DEVELOP_PARAMS[key] as number)) {
      out.push({ label: t(PARAM_LABELS[key]!), value: formatScalar(key, value) });
    }
  }

  // Complex sub-structures → one summary line each
  if (typeof params.displayTransform === "string") {
    out.push({ label: t("develop.transform"), value: transformName(params.displayTransform) });
  }
  if (params.toneCurve && !isDefaultToneCurves(params.toneCurve)) {
    out.push({ label: t("adjust.toneCurve"), value: t("adjust.edited") });
  }
  if (params.hsl && jsonDiffers(params.hsl, defaultHSL())) {
    out.push({ label: t("adjust.hsl"), value: t("adjust.adjusted") });
  }
  if (params.colorGrading && jsonDiffers(params.colorGrading, defaultColorGrading())) {
    out.push({ label: t("adjust.colorGrading"), value: t("adjust.adjusted") });
  }
  if (params.masks && params.masks.length > 0) {
    out.push({ label: t("adjust.masks"), value: `${params.masks.length}` });
  }
  if (params.retouch && params.retouch.length > 0) {
    out.push({ label: t("adjust.retouch"), value: `${params.retouch.length}` });
  }
  if (params.crop && jsonDiffers(params.crop, DEFAULT_CROP)) {
    out.push({ label: t("adjust.crop"), value: t("adjust.set") });
  }
  if (params.transform && jsonDiffers(params.transform, DEFAULT_TRANSFORM)) {
    out.push({ label: t("adjust.transform"), value: t("adjust.set") });
  }
  if (params.vignette && jsonDiffers(params.vignette, DEFAULT_VIGNETTE)) {
    out.push({ label: t("adjust.vignette"), value: t("adjust.set") });
  }
  if (params.grain && jsonDiffers(params.grain, DEFAULT_GRAIN)) {
    out.push({ label: t("adjust.grain"), value: t("adjust.set") });
  }

  return out;
}

// ─── Save-dialogue field enumeration ──────────────────────────────────────────

/** One selectable adjustment in the Save Preset dialogue. `keys` are the
 *  DevelopParams keys copied when the field is checked; `changed` marks fields
 *  that differ from the defaults (pre-checked by default). */
export interface PresetField {
  id: string;
  label: string;
  keys: (keyof DevelopParams)[];
  changed: boolean;
  /** Short current value, shown beside scalar fields. */
  value?: string;
  /** Qualified paramBag keys copied when checked (extension-stage fields and
   *  the Display transform field; core fields leave this unset and copy `keys`
   *  from DevelopParams instead). */
  bagKeys?: string[];
  /** The Display transform field's defaults for `bagKeys`, copied in place of
   *  a key the bag holds no value for (see transformPresetField). */
  bagDefaults?: Record<string, unknown>;
  /** "global" (default) is offered and pre-checked when changed; "per-image" is
   *  hidden under "Show all" and never pre-selected — spatial edits (crop,
   *  retouch, warp …) that don't transfer meaningfully to another photo. */
  scope?: "global" | "per-image";
  /** Set on extension-contributed stage fields (drives the "per-image" tag). */
  extension?: boolean;
}

/** An external processing stage offered as a savable preset field. Shaped to
 *  match `collectPresetStages` in the extensions registry, kept as a local type
 *  so this module stays decoupled from the registry. */
export interface PresetStageInfo {
  stageId: string;
  label: string;
  scope: "global" | "per-image";
  paramKeys: string[];
  changed: boolean;
}

/** Enumerate the adjustments that can be saved from the given live params, in a
 *  stable, panel-like order. External extension stages (from the registry) are
 *  appended after the core fields when provided; `transform` adds the display
 *  transform's params to its field (see transformPresetField). */
export function presetFields(
  params: DevelopParams,
  extStages: PresetStageInfo[] = [],
  transform?: TransformPresetField,
): PresetField[] {
  const fields: PresetField[] = [];

  for (const key of Object.keys(PARAM_LABELS) as ScalarKey[]) {
    // straighten is offered solely inside the per-image "Crop & transform" field;
    // its label stays in PARAM_LABELS only for tooltip display of older presets.
    if (key === "straighten") continue;
    const value = params[key];
    if (typeof value !== "number") continue;
    const changed = differs(value, DEFAULT_DEVELOP_PARAMS[key] as number);
    fields.push({
      id: key,
      label: t(PARAM_LABELS[key]!),
      keys: [key],
      changed,
      value: formatScalar(key, value),
    });
  }

  // Crop/transform and retouch are tied to one photo's framing and content, so
  // they're "per-image": offered only under "Show all" and never pre-checked.
  const complex: { id: string; label: string; keys: (keyof DevelopParams)[]; changed: boolean; scope?: "per-image"; bagKeys?: string[]; bagDefaults?: Record<string, unknown> }[] = [
    {
      id: "displayTransform",
      label: t("develop.transform"),
      keys: ["displayTransform"],
      changed: params.displayTransform !== null || (transform?.changed ?? false),
      ...(transform && transform.bagKeys.length > 0 ? { bagKeys: transform.bagKeys, bagDefaults: transform.bagDefaults } : {}),
    },
    { id: "toneCurve", label: t("adjust.toneCurve"), keys: ["toneCurve"], changed: !isDefaultToneCurves(params.toneCurve) },
    { id: "hsl", label: t("adjust.hsl"), keys: ["hsl"], changed: jsonDiffers(params.hsl, defaultHSL()) },
    { id: "colorGrading", label: t("adjust.colorGrading"), keys: ["colorGrading"], changed: jsonDiffers(params.colorGrading, defaultColorGrading()) },
    { id: "geometry", label: t("adjust.cropTransform"), keys: ["crop", "straighten", "transform", "uprightMode", "guidedLines"], changed: jsonDiffers(params.crop, DEFAULT_CROP) || jsonDiffers(params.transform, DEFAULT_TRANSFORM) || differs(params.straighten, 0), scope: "per-image" },
    { id: "vignette", label: t("adjust.vignette"), keys: ["vignette"], changed: jsonDiffers(params.vignette, DEFAULT_VIGNETTE) },
    { id: "grain", label: t("adjust.grain"), keys: ["grain"], changed: jsonDiffers(params.grain, DEFAULT_GRAIN) },
    { id: "masks", label: t("adjust.masks"), keys: ["masks"], changed: params.masks.length > 0 },
    { id: "retouch", label: t("adjust.retouch"), keys: ["retouch"], changed: params.retouch.length > 0, scope: "per-image" },
  ];
  for (const c of complex) {
    fields.push({
      id: c.id,
      label: c.label,
      keys: c.keys,
      changed: c.changed,
      scope: c.scope,
      ...(c.bagKeys ? { bagKeys: c.bagKeys, bagDefaults: c.bagDefaults } : {}),
    });
  }

  for (const s of extStages) {
    fields.push({
      id: `ext:${s.stageId}`,
      label: s.label,
      keys: [],
      changed: s.changed,
      bagKeys: s.paramKeys,
      scope: s.scope,
      extension: true,
    });
  }

  return fields;
}

/** Copy the DevelopParams keys of the selected fields into a partial. */
export function buildPartialParams(
  params: DevelopParams,
  fields: PresetField[],
  selectedIds: Set<string>,
): Partial<DevelopParams> {
  const out: Partial<DevelopParams> = {};
  for (const f of fields) {
    if (!selectedIds.has(f.id)) continue;
    for (const k of f.keys) {
      // Index assignment across a heterogeneous key set; safe because we copy a
      // value straight from params under the same key.
      (out as Record<string, unknown>)[k] = structuredClone(params[k]);
    }
  }
  return out;
}

/** Copy the extension-stage paramBag keys of the selected fields into a partial
 *  bag, so a preset carries only the chosen extension adjustments (not the whole
 *  live bag). A field with `bagDefaults` carries every key, the default where
 *  the bag holds no value, so applying it leaves none of a target's own. */
export function buildPartialBag(
  bag: Record<string, unknown>,
  fields: PresetField[],
  selectedIds: Set<string>,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const f of fields) {
    if (!f.bagKeys || !selectedIds.has(f.id)) continue;
    for (const k of f.bagKeys) {
      const fallback = f.bagDefaults?.[k];
      if (bag[k] === undefined && fallback !== undefined) out[k] = structuredClone(fallback);
      else if (k in bag) out[k] = structuredClone(bag[k]);
    }
  }
  return out;
}
