// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The official brush under a pen (api.develop.brush): which of its settings
// the press changes, as Preferences ▸ Interface says, and the dabs a move of
// the pointer lays. A mouse and a finger paint at the brush's settings.
// Opacity is what follows a press by default: it caps a stroke, so a stroke
// pressed by half covers by half, while flow builds up over the dabs that
// overlap and is nearly full by then.

import type { BrushDab } from "@/catalog/types";
import { useSettings } from "@/state/settings-store";
import { BRUSH_DAB_SPACING, shouldStamp, type BrushSettings } from "./brush";

/** What a pointer event says of a press. */
export type PointerPress = Pick<PointerEvent, "pointerType" | "pressure">;

/** Smallest the lightest press makes the brush, as a share of its size. */
const LEAST_SIZE = 0.1;

/** The most dabs one move lays: a tiny brush flung across the photo spaces
 *  them wider instead. */
const MAX_MOVE_DABS = 256;

/** How much harder a press gets before a pen that stays put lays a dab. */
const PRESS_STEP = 0.05;

const round = (v: number, places: number) => Number(v.toFixed(places));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** What a press changes: nothing for a mouse, a finger, or with every pen
 *  pressure preference off. */
function pressureUse(e: PointerPress): { opacity: boolean; flow: boolean; size: boolean } | null {
  if (e.pointerType !== "pen") return null;
  const { penPressureOpacity: opacity, penPressureFlow: flow, penPressureSize: size } = useSettings.getState();
  return opacity || flow || size ? { opacity, flow, size } : null;
}

/** `settings` as pressed in the pointer event `e`: each one Preferences ▸
 *  Interface lets a pen's pressure change, as a share of itself. Size keeps a
 *  tenth of itself under the lightest press. */
export function withPressure<S extends Partial<BrushSettings>>(settings: S, e: PointerPress): S {
  const use = pressureUse(e);
  if (!use) return settings;
  const press = Number.isFinite(e.pressure) ? Math.max(0, Math.min(1, e.pressure)) : 1;
  const pressed = { ...settings };
  if (use.opacity && settings.opacity !== undefined) pressed.opacity = round(settings.opacity * press, 3);
  if (use.flow && settings.flow !== undefined) pressed.flow = round(settings.flow * press, 3);
  if (use.size && settings.size !== undefined) pressed.size = round(settings.size * Math.max(LEAST_SIZE, press), 5);
  return pressed;
}

/** `dab` as it is `t` of the way from `last`, in place and press. */
function partWay<D extends BrushDab>(last: BrushDab, dab: D, t: number): D {
  return {
    ...dab,
    x: mix(last.x, dab.x, t),
    y: mix(last.y, dab.y, t),
    radius: round(mix(last.radius, dab.radius, t), 5),
    ...(dab.opacity === undefined ? {} : { opacity: round(mix(last.opacity ?? 1, dab.opacity, t), 3) }),
    ...(dab.flow === undefined ? {} : { flow: round(mix(last.flow ?? 1, dab.flow, t), 3) }),
  };
}

function pressedHarder(last: BrushDab, dab: BrushDab): boolean {
  return (
    (dab.opacity ?? 1) - (last.opacity ?? 1) >= PRESS_STEP ||
    (dab.flow ?? 1) - (last.flow ?? 1) >= PRESS_STEP ||
    dab.radius > last.radius * (1 + PRESS_STEP)
  );
}

/** The dabs a stroke lays as the pointer moves from `last`, the dab it laid
 *  before, to `dab`, where the pointer is now with its settings as pressed
 *  (withPressure). The last of them is the next move's `last`; none until the
 *  pointer is `spacing` of the radius away, in source UV with x scaled by
 *  `aspect`. A mouse or a finger lays `dab` itself (shouldStamp). A pen lays
 *  one every `spacing` on the way, easing from one press to the next, and
 *  `dab` when it presses harder without moving. */
export function strokeDabs<D extends BrushDab>(
  e: PointerPress,
  last: BrushDab,
  dab: D,
  aspect: number,
  spacing: number = BRUSH_DAB_SPACING,
): D[] {
  if (!pressureUse(e)) return shouldStamp(last, dab, dab.radius, aspect, spacing) ? [dab] : [];
  const distance = Math.hypot((dab.x - last.x) * aspect, dab.y - last.y);
  const least = distance / MAX_MOVE_DABS;
  const dabs: D[] = [];
  for (let along = 0; ; ) {
    const t = distance > 0 ? along / distance : 0;
    const step = Math.max(mix(last.radius, dab.radius, t) * spacing, least);
    along += step;
    // A hair of room, so a spacing that divides the way exactly keeps its last dab.
    if (!(step > 0) || along > distance * (1 + 1e-9)) break;
    dabs.push(partWay(last, dab, Math.min(1, along / distance)));
  }
  return dabs.length === 0 && pressedHarder(last, dab) ? [dab] : dabs;
}
