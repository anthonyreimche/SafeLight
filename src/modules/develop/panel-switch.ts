// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// An effect panel's one on/off switch (PanelContribution.switch), read and
// written in the scope it is drawn in: the photo's bag in the dock, the mask's
// in the panel's card in a mask. The dock header draws it, and the Masking
// panel spreads it into its card's Section.

import type { ComponentType } from "react";
import { same } from "@/catalog/edit-equality";
import { getParamDescriptor } from "@/extensions/param-registry";
import { registeredPanelTitle, useRegistry } from "@/extensions/registry";
import type { PanelSwitchContribution } from "@/extensions/types";
import { commitsAs, commitsSwitch, useDevelopStore } from "@/state/develop-store";
import { photoParamScope, useOptionalMaskScope, type ParamScope } from "./mask-scope";
import { switchPanelsOff } from "./panel-bypass";

/** A panel's switch as the kit Section takes it. */
export interface PanelSwitchProps {
  /** Whether the param says the effect is on. */
  enabled: boolean;
  /** Writes the param, with the switch's `patch`, as one undo step named
   *  "<title> on" or "<title> off". */
  onEnabledChange: (on: boolean) => void;
  /** The panel's reason the effect can't apply here; the switch is held off. */
  switchDisabled?: string;
  /** What the panel shows in place of its body while the switch is off
   *  (PanelSwitchContribution.offBody). */
  offBody?: ComponentType;
  /** Nothing of the panel's is set: its switch and every value it holds are
   *  at their defaults. Switched off, it shows as an untouched panel rather
   *  than one switched off with its settings kept. */
  atDefaults?: boolean;
}

const NO_PARAMS: Readonly<Record<string, unknown>> = {};
const free = (): string | undefined => undefined;

export const switchIsOn = (value: unknown): boolean =>
  value === true || (typeof value === "number" && value >= 0.5);

function storedParams(maskId: string | null): Readonly<Record<string, unknown>> {
  const s = useDevelopStore.getState();
  if (maskId === null) return s.paramBag;
  return s.params.masks.find((m) => m.id === maskId)?.bag ?? NO_PARAMS;
}

/** The param's value in a scope, or its registered default where it stores none. */
const valueIn = (stored: unknown, key: string): unknown => stored ?? getParamDescriptor(key)?.default;

/** The key the switch flips in a scope: its mask key in a mask, if it has one. */
const keyIn = (sw: PanelSwitchContribution, maskId: string | null): string =>
  maskId === null ? sw.param : (sw.maskParam ?? sw.param);

function flip(
  panelId: string,
  sw: PanelSwitchContribution,
  extensionId: string,
  scope: ParamScope,
  on: boolean,
) {
  const { maskId } = scope;
  const params = storedParams(maskId);
  const key = keyIn(sw, maskId);
  const value = typeof valueIn(params[key], key) === "number" ? (on ? 1 : 0) : on;
  const patch = { ...sw.patch?.(on, { ...params, [key]: value }), [key]: value };
  const s = useDevelopStore.getState();
  if (maskId === null) s.setDynParams(patch);
  else s.updateMaskBag(maskId, patch);
  // Saved with the edit, so it names the panel as registered, in English.
  const label = `${registeredPanelTitle(panelId)} ${on ? "on" : "off"}`;
  void commitsSwitch({ panelId, on }, () => commitsAs(extensionId, () => s.commitEdit(label)));
  sw.onFlip?.(on, { ...scope, commit: (label, options) => commitsAs(extensionId, () => scope.commit(label, options)) });
}

type DevelopState = ReturnType<typeof useDevelopStore.getState>;

/** Whether nothing of panel `panelId`'s is set in a scope: switching it off
 *  would take nothing, its switch's value included. */
function untouched(panelId: string, sw: PanelSwitchContribution, maskId: string | null, s: DevelopState): boolean {
  const registry = useRegistry.getState();
  if (maskId === null) {
    const { taken } = switchPanelsOff({ params: s.params, paramBag: s.paramBag }, [panelId], s.asShotTemperature, registry);
    return Object.keys(taken.params).length === 0 && Object.keys(taken.paramBag).length === 0;
  }
  const bag = s.params.masks.find((m) => m.id === maskId)?.bag ?? NO_PARAMS;
  const keys = [keyIn(sw, maskId), ...(registry.panels[panelId]?.mask?.owns ?? [])];
  return keys.every((key) => same(valueIn(bag[key], key), getParamDescriptor(key)?.default));
}

/** React hook: whether panel `panelId`'s own switch is held off for the open
 *  photo, its effect not applying here. */
export function usePanelSwitchHeld(panelId: string): boolean {
  const sw = useRegistry((s) => s.panels[panelId]?.switch);
  return (sw?.useDisabled ?? free)() !== undefined;
}

/** React hook: panel `panelId`'s own switch in the scope it is drawn in (a
 *  mask's inside the Masking panel's Adjust tab), or null for a panel without
 *  one. Spread it into a Section to draw it there. */
export function usePanelSwitch(panelId: string): PanelSwitchProps | null {
  const sw = useRegistry((s) => s.panels[panelId]?.switch);
  const extensionId = useRegistry((s) => s.panels[panelId]?.extensionId);
  const scope = useOptionalMaskScope() ?? photoParamScope;
  const maskId = scope.maskId;
  const stored = useDevelopStore((s) => {
    if (!sw) return undefined;
    const bag = maskId === null ? s.paramBag : s.params.masks.find((m) => m.id === maskId)?.bag;
    return bag?.[keyIn(sw, maskId)];
  });
  const atDefaults = useDevelopStore((s) => !!sw && untouched(panelId, sw, maskId, s));
  const reason = (sw?.useDisabled ?? free)();
  if (!sw || extensionId === undefined) return null;
  return {
    enabled: switchIsOn(valueIn(stored, keyIn(sw, maskId))),
    onEnabledChange: (on) => flip(panelId, sw, extensionId, scope, on),
    ...(reason !== undefined && { switchDisabled: reason }),
    ...(sw.offBody && { offBody: sw.offBody }),
    ...(atDefaults && { atDefaults }),
  };
}
