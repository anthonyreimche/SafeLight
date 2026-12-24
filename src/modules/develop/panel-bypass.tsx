// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import {
  DEFAULT_DEVELOP_PARAMS,
  assignDevelopParam,
  type DevelopParams,
} from "@/catalog/types";
import { useRegistry } from "@/extensions/registry";
import { getAllDescriptors, isComputedParam } from "@/extensions/param-registry";
import { DEFAULT_PIPELINE, effectivePipelineAmong } from "@/extensions/pipelines";
import { same } from "@/catalog/edit-equality";

// Per-panel preview-off ("bypass"): the develop renderer neutralizes a held
// panel's contribution so the user can see the image without it. View-only and
// momentary — it never touches the stored edit or history, so values survive.
//
// Three mechanisms cover every panel:
//  • Owned params — the DevelopParams keys the panel declares
//    (PanelContribution.owns), or for an Essential's panel that doesn't declare
//    them yet, the keys listed below by panel id. They are reset to their
//    factory defaults. Nested params (vignette, grain, hsl, …) reset as whole
//    sub-objects; arrays (masks, retouch) reset to []. The renderer re-derives
//    all of its uniforms/textures from these each frame, so clearing them is a
//    complete, side-effect-free bypass (no shader change).
//  • Owned bag keys — the param-bag keys the panel declares
//    (PanelContribution.ownsBag), for an extension whose stages serve several
//    panels. `bypassParamBag` drops just those, exact or by "prefix.".
//  • Stage params — for every panel that owns neither. Its effect
//    comes from GPU processing stage(s); `bypassParamBag` drops the owning
//    extension's stage params from the contributed bag, so the renderer binds
//    each uniform's declared default (renderer.ts: `?? b.default`) — the
//    stage's neutral state. Its stages' texture values (coverage, paint,
//    atlas), which have no uniform, are dropped with them. No worker change.
//    When the photo draws with a display transform the extension registers,
//    drawing with it is the panel's effect, its params at their defaults too
//    (#446, #449), so off the photo draws with the transform it would without
//    its pick.
//
// Crop & Straighten and Transform ARE included (people want to see the framed
// vs unframed image). Bypassing Crop shows the full frame; bypassing Transform
// shows the original geometry — and also drops the crop, because the crop rect
// is authored in the *transformed* frame and is meaningless without it, so
// keeping it would reframe the image to garbage. Transform takes the frame
// only while it corrects something (PANEL_FRAME_KEYS): a photo that is only
// cropped and straightened is Crop's alone (#388). The interactive crop /
// guided overlays are hidden while their panel is held (see DevelopCanvas) so
// stale handles never float over the neutralized image.
export const PANEL_BYPASS_PARAM_KEYS: Record<string, (keyof DevelopParams)[]> = {
  "core.white-balance": ["temperature", "tint"],
  "core.basic": [
    "exposure", "contrast", "highlights", "highlightDetail", "shadows",
    "shadowDetail", "whites", "blacks",
    "texture", "clarity", "dehaze", "vibrance", "saturation",
  ],
  "core.tone-curve": ["toneCurve"],
  "core.color-grading": ["colorGrading"],
  "core.detail": [
    "sharpening", "sharpenRadius", "sharpenDetail", "sharpenMasking",
    "luminanceNR", "luminanceNRDetail", "luminanceNRContrast",
    "luminanceNRShadows", "luminanceNRHighlights",
    "colorNR", "colorNRDetail", "colorNRSmoothness",
  ],
  "core.effects": ["vignette", "grain"],
  "core.hsl": ["hsl"],
  "core.masks": ["masks"],
  "core.retouch": ["retouch"],
  "core.crop": ["crop", "straighten"],
  "core.transform": ["transform", "uprightMode", "guidedLines"],
};

/** The frame a panel's own params are drawn against, taken with them once any
 *  of them is off its default, and left alone while none is. */
const PANEL_FRAME_KEYS: Record<string, (keyof DevelopParams)[]> = {
  "core.transform": ["straighten", "crop"],
};

type RegistryState = ReturnType<typeof useRegistry.getState>;

/** The DevelopParams keys previewing `panelId` off resets: its `owns`, else
 *  the list's. */
const panelOwnedParams = (
  panelId: string,
  state: RegistryState,
): readonly (keyof DevelopParams)[] | undefined =>
  state.panels[panelId]?.owns ?? PANEL_BYPASS_PARAM_KEYS[panelId];

/** The DevelopParams keys taking `panelId` off resets in `params`: its own,
 *  and its frame while any of its own is off `neutral`'s value. */
function panelParamKeys(
  panelId: string,
  params: DevelopParams,
  neutral: (key: keyof DevelopParams) => DevelopParams[keyof DevelopParams],
  state: RegistryState,
): (keyof DevelopParams)[] {
  const own = panelOwnedParams(panelId, state) ?? [];
  const frame = PANEL_FRAME_KEYS[panelId];
  if (!frame || !own.some((key) => !same(params[key], neutral(key)))) return [...own];
  return [...own, ...frame];
}

const factoryDefault = (key: keyof DevelopParams): DevelopParams[keyof DevelopParams] => DEFAULT_DEVELOP_PARAMS[key];

/** The extensions `panelIds` stand for whole: those of the panels that own
 *  neither DevelopParams nor bag keys. */
function wholeExtensions(panelIds: readonly string[], state: RegistryState): Set<string> {
  const ids = new Set<string>();
  for (const panelId of panelIds) {
    const panel = state.panels[panelId];
    if (panel && !panel.ownsBag && !panelOwnedParams(panelId, state)?.length) ids.add(panel.extensionId);
  }
  return ids;
}

/** The `displayTransform` that takes a transform `panelIds` stand for off a
 *  photo picking `displayTransform`: no pick, so the photo follows the
 *  Preferences default, or the built-in transform where that default is theirs
 *  too. Undefined when the photo draws with another transform. */
function transformOff(
  panelIds: readonly string[],
  displayTransform: DevelopParams["displayTransform"],
  state: RegistryState,
): DevelopParams["displayTransform"] | undefined {
  const extensions = wholeExtensions(panelIds, state);
  const drawsTheirs = (pick: DevelopParams["displayTransform"]): boolean => {
    const drawn = effectivePipelineAmong(state.pipelines, pick);
    return drawn !== DEFAULT_PIPELINE && extensions.has(state.pipelines[drawn]?.extensionId);
  };
  if (!drawsTheirs(displayTransform)) return undefined;
  return drawsTheirs(null) ? DEFAULT_PIPELINE : null;
}

// Return a copy of `params` with every bypassed panel's owned keys reset to
// factory defaults and its extension's display transform taken off. Returns the
// same object when no bypassed panel owns any (cheap no-op for the common case).
export function applyPanelBypass(
  params: DevelopParams,
  bypassed: Record<string, boolean>,
  state: RegistryState = useRegistry.getState(),
): DevelopParams {
  const held = Object.keys(bypassed).filter((id) => bypassed[id]);
  const keys = held.flatMap((id) => panelParamKeys(id, params, factoryDefault, state));
  const transform = transformOff(held, params.displayTransform, state);
  if (keys.length === 0 && transform === undefined) return params;
  const next = { ...params };
  for (const k of keys) {
    assignDevelopParam(next, k, structuredClone(DEFAULT_DEVELOP_PARAMS[k]));
  }
  if (transform !== undefined) next.displayTransform = transform;
  return next;
}

/** Whether bag key `k` is one of `ownsBag`'s: an exact key, or under a
 *  prefix ending in ".". */
const inOwnsBag = (ownsBag: readonly string[], k: string): boolean =>
  ownsBag.some((o) => k === o || (o.endsWith(".") && k.startsWith(o)));

// Return a copy of the contributed (extension stage) param bag, view values
// included, without what bypassed panels own there: the keys a panel's
// `ownsBag` names, or, for a panel that owns neither DevelopParams nor bag
// keys, every stage param of its extension, so the renderer falls back to each
// uniform's declared default and each texture value's empty one. Returns the
// same object when no bypassed panel owns anything in the bag.
export function bypassParamBag(
  bag: Record<string, unknown>,
  bypassed: Record<string, boolean>,
  state: RegistryState = useRegistry.getState(),
): Record<string, unknown> {
  const held = Object.keys(bypassed).filter((id) => bypassed[id]);
  const owners = wholeExtensions(held, state);
  const ownedKeys = held.flatMap((id) => state.panels[id]?.ownsBag ?? []);
  if (owners.size === 0 && ownedKeys.length === 0) return bag;
  const descriptors = getAllDescriptors();
  const stagePrefixes = Object.values(state.processingStages)
    .filter((st) => owners.has(st.extensionId))
    .map((st) => `${st.id}.`);
  const ownedByExtension = (k: string): boolean => {
    if (owners.size === 0) return false;
    const d = descriptors.get(k);
    return d ? owners.has(d.extensionId) : stagePrefixes.some((pre) => k.startsWith(pre));
  };
  const owned = (k: string): boolean => inOwnsBag(ownedKeys, k) || ownedByExtension(k);
  let changed = false;
  const next: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(bag)) {
    if (owned(k)) {
      changed = true; // drop -> renderer binds the uniform default (neutral)
      continue;
    }
    next[k] = v;
  }
  return changed ? next : bag;
}

/** An edit as the develop store holds it. */
export interface PanelEdit {
  params: DevelopParams;
  paramBag: Record<string, unknown>;
}

/** What switching panels off made of an edit. */
export interface PanelsSwitchedOff {
  /** The edit with the panels' settings at their defaults and their extension
   *  values dropped. The very `params` or `paramBag` given when nothing in it
   *  changed. */
  edit: PanelEdit;
  /** The settings and extension values switching them off changed, as they
   *  stood: merge them back over the edit to switch the panels on again. Empty
   *  when the panels were already at their defaults. */
  taken: { params: Partial<DevelopParams>; paramBag: Record<string, unknown> };
}

function takeParam<K extends keyof DevelopParams>(
  from: DevelopParams,
  into: Partial<DevelopParams>,
  key: K,
): void {
  into[key] = from[key];
}

// The edit with `panelIds` switched off for good, by the rules the preview-off
// eye draws with, except that temperature goes back to the photo's as shot as
// the panel's reset does, an extension's computed values stay (they are the
// photo's, not settings), a declared stage setting is written at its default
// rather than dropped, so a paste of the edit carries the switch off over a
// target's own values, and the settings of a display transform the photo
// doesn't draw with stay, doing nothing to it.
export function switchPanelsOff(
  edit: PanelEdit,
  panelIds: readonly string[],
  asShotTemperature: number,
  state: RegistryState = useRegistry.getState(),
): PanelsSwitchedOff {
  const taken: PanelsSwitchedOff["taken"] = { params: {}, paramBag: {} };
  let params = edit.params;
  const neutralOf = (key: keyof DevelopParams): DevelopParams[keyof DevelopParams] =>
    key === "temperature" ? asShotTemperature : DEFAULT_DEVELOP_PARAMS[key];
  for (const key of new Set(panelIds.flatMap((id) => panelParamKeys(id, edit.params, neutralOf, state)))) {
    if (key === "processVersion") continue;
    const neutral = neutralOf(key);
    if (same(edit.params[key], neutral)) continue;
    if (params === edit.params) params = { ...edit.params };
    takeParam(edit.params, taken.params, key);
    assignDevelopParam(params, key, structuredClone(neutral));
  }
  const transform = transformOff(panelIds, edit.params.displayTransform, state);
  if (transform !== undefined) {
    if (params === edit.params) params = { ...edit.params };
    taken.params.displayTransform = edit.params.displayTransform;
    params.displayTransform = transform;
  }

  const off = Object.fromEntries(panelIds.map((id) => [id, true]));
  const kept = bypassParamBag(edit.paramBag, off, state);
  let paramBag = edit.paramBag;
  if (kept !== edit.paramBag) {
    paramBag = {};
    const descriptors = getAllDescriptors();
    const drawn = effectivePipelineAmong(state.pipelines, edit.params.displayTransform);
    for (const [key, value] of Object.entries(edit.paramBag)) {
      if (key in kept || isComputedParam(key)) {
        paramBag[key] = value;
        continue;
      }
      const declared = descriptors.get(key);
      const idle = declared && declared.stageId !== drawn && declared.stageId in state.pipelines;
      if (idle || (declared && same(value, declared.default))) {
        paramBag[key] = value;
        continue;
      }
      taken.paramBag[key] = value;
      if (declared) paramBag[key] = structuredClone(declared.default);
    }
    if (Object.keys(taken.paramBag).length === 0) paramBag = edit.paramBag;
  }
  return { edit: { params, paramBag }, taken };
}

// Whether a panel has something the renderer can preview off: owned params or
// bag keys, or an owning extension that registers at least one GPU processing
// stage or display transform. Panels with no previewable effect (Histogram,
// Edit, Presets) return false so the eye is hidden there.
export function panelIsPreviewable(
  panelId: string,
  state: RegistryState,
): boolean {
  if (panelOwnedParams(panelId, state)?.length) return true;
  const ownsBag = state.panels[panelId]?.ownsBag;
  if (ownsBag) return ownsBag.length > 0;
  const ext = state.panels[panelId]?.extensionId;
  if (!ext) return false;
  return (
    Object.values(state.processingStages).some((st) => st.extensionId === ext) ||
    Object.values(state.pipelines).some((p) => p.extensionId === ext && p.id !== DEFAULT_PIPELINE)
  );
}
