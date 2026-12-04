// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The official brush: what every painting tool (Masking, Heal, Paint Layers,
// Lens Blur...) starts with and how the rebindable brush shortcuts
// (Preferences ▸ Shortcuts) change it. A tool holds its own brush; it reads
// the defaults and steps from here (api.develop.brush) so all of them behave
// as one brush does. Size is a radius as a share of the photo's height, as a
// BrushDab's is; the rest run 0 to 1.

import type { BrushDab } from "@/catalog/types";

export interface BrushSettings {
  size: number;
  feather: number;
  opacity: number;
  flow: number;
}

export type BrushSetting = keyof BrushSettings;

export const BRUSH_DEFAULTS: Readonly<BrushSettings> = Object.freeze({ size: 0.08, feather: 0.5, opacity: 1, flow: 1 });

interface Step {
  key: BrushSetting;
  by: number;
  min: number;
  max: number;
}

/** Each setting's range, as the shortcuts and BrushControls hold it. */
export const BRUSH_RANGES: Readonly<Record<BrushSetting, Readonly<{ min: number; max: number }>>> = Object.freeze({
  size: Object.freeze({ min: 0.01, max: 0.5 }),
  feather: Object.freeze({ min: 0, max: 1 }),
  opacity: Object.freeze({ min: 0.01, max: 1 }),
  flow: Object.freeze({ min: 0.01, max: 1 }),
});

const STEPS: Readonly<Record<string, Step>> = {
  "brush.smaller": { key: "size", by: -0.01, ...BRUSH_RANGES.size },
  "brush.larger": { key: "size", by: 0.01, ...BRUSH_RANGES.size },
  "brush.featherDown": { key: "feather", by: -0.05, ...BRUSH_RANGES.feather },
  "brush.featherUp": { key: "feather", by: 0.05, ...BRUSH_RANGES.feather },
  "brush.opacityDown": { key: "opacity", by: -0.1, ...BRUSH_RANGES.opacity },
  "brush.opacityUp": { key: "opacity", by: 0.1, ...BRUSH_RANGES.opacity },
  "brush.flowDown": { key: "flow", by: -0.1, ...BRUSH_RANGES.flow },
  "brush.flowUp": { key: "flow", by: 0.1, ...BRUSH_RANGES.flow },
};

/** The keybinding ids of the brush shortcuts, which only the held canvas
 *  tool acts on. */
export const BRUSH_ACTIONS: readonly string[] = Object.freeze(Object.keys(STEPS));

/** A tool's own limits for a setting, where they differ from the brush's
 *  (red-eye rings run far smaller than a mask brush). */
export type BrushRange = Partial<Record<BrushSetting, { min?: number; max?: number }>>;

/** The setting a brush shortcut changes and its value after the step, held to
 *  its range (the tool's own `range` where given); null for an action that
 *  isn't a brush shortcut, or one for a setting `brush` doesn't have, so a
 *  tool without flow leaves the flow keys alone. A step never moves a setting
 *  the wrong way. A canvas tool answers onAction and wants with it. */
export function stepBrush(
  action: string,
  brush: Partial<BrushSettings>,
  range?: BrushRange,
): { key: BrushSetting; value: number } | null {
  const s = Object.hasOwn(STEPS, action) ? STEPS[action] : undefined;
  const now = s ? brush[s.key] : undefined;
  if (!s || now === undefined) return null;
  const min = range?.[s.key]?.min ?? s.min;
  const max = range?.[s.key]?.max ?? s.max;
  // Rounded to the step's grid, so 0.08 + 0.01 is 0.09 and not 0.09000000000000001.
  const stepped = Math.max(min, Math.min(max, Math.round((now + s.by) * 1000) / 1000));
  return { key: s.key, value: s.by < 0 ? Math.min(now, stepped) : Math.max(now, stepped) };
}

/** The gap between a stroke's dabs, as a share of the brush's radius, measured
 *  on screen (x scaled by the photo's aspect, so the spacing is round). */
export const BRUSH_DAB_SPACING = 0.25;

export interface BrushPoint {
  x: number;
  y: number;
}

/** What a dab takes from the brush: all of a BrushDab but where it lands and
 *  whether it starts a stroke, with whatever else a painter keeps on its dabs
 *  (a colour). */
export type BrushDabStyle = Omit<BrushDab, "x" | "y" | "strokeStart">;

function onScreen(a: BrushPoint, b: BrushPoint, aspect: number): number {
  return Math.hypot((b.x - a.x) * aspect, b.y - a.y);
}

/** Whether a stroke lays a dab at `cur`: always for its first (`last` null),
 *  then once the pointer is `spacing` of the radius `size` from the last dab,
 *  in source UV with x scaled by `aspect` (the photo's width over its
 *  height). Masking's spacing, which every brush shares. */
export function shouldStamp(
  last: BrushPoint | null,
  cur: BrushPoint,
  size: number,
  aspect: number,
  spacing: number = BRUSH_DAB_SPACING,
): boolean {
  return last === null || onScreen(last, cur, aspect) >= size * spacing;
}

/** A Shift+click line from `from` to `to` (source UV): `dab` laid at equal
 *  steps of at most `spacing` of its radius, past `from` and ending on `to`,
 *  as its own stroke. The first dab carries `strokeStart` and the `tip`, if
 *  `dab` names one, which the stroke's other dabs inherit. */
export function lineDabs<D extends BrushDabStyle>(
  from: BrushPoint,
  to: BrushPoint,
  dab: D,
  aspect: number,
  spacing: number = BRUSH_DAB_SPACING,
): (Omit<D, "tip"> & BrushPoint & Pick<BrushDab, "strokeStart" | "tip">)[] {
  const { tip, ...rest } = dab;
  const span = Math.ceil(onScreen(from, to, aspect) / (dab.radius * spacing));
  // A radius or spacing of 0 (or NaN) gives no step: one dab on the end.
  const steps = Number.isFinite(span) ? Math.max(1, span) : 1;
  const dabs: (Omit<D, "tip"> & BrushPoint & Pick<BrushDab, "strokeStart" | "tip">)[] = [];
  for (let i = 1; i <= steps; i++) {
    const f = i / steps;
    const at = { x: from.x + (to.x - from.x) * f, y: from.y + (to.y - from.y) * f };
    dabs.push(i === 1 ? { ...rest, ...at, strokeStart: true, ...(tip === undefined ? {} : { tip }) } : { ...rest, ...at });
  }
  return dabs;
}
