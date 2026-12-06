// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// An effect panel's one on/off switch (PanelContribution.switch), read and
// written in the scope it is drawn in: the photo's bag in the dock, the mask's
// in the panel's card in a mask. The dock header draws it, and the Masking
// panel spreads it into its card's Section.

import { getParamDescriptor } from "@/extensions/param-registry";
import { panelTitle, useRegistry } from "@/extensions/registry";
import type { PanelSwitchContribution } from "@/extensions/types";
import { commitsAs, useDevelopStore } from "@/state/develop-store";
import { useScopeMaskId } from "./mask-scope";

/** A panel's switch as the kit Section takes it. */
export interface PanelSwitchProps {
  /** Whether the param says the effect is on. */
  enabled: boolean;
  /** Writes the param, with the switch's `patch`, as one undo step named
   *  "<title> on" or "<title> off". */
  onEnabledChange: (on: boolean) => void;
  /** The panel's reason the effect can't apply here; the switch is held off. */
  switchDisabled?: string;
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

function flip(sw: PanelSwitchContribution, extensionId: string, title: string, maskId: string | null, on: boolean) {
  const params = storedParams(maskId);
  const value = typeof valueIn(params[sw.param], sw.param) === "number" ? (on ? 1 : 0) : on;
  const patch = { ...sw.patch?.(on, { ...params, [sw.param]: value }), [sw.param]: value };
  const s = useDevelopStore.getState();
  if (maskId === null) s.setDynParams(patch);
  else s.updateMaskBag(maskId, patch);
  void commitsAs(extensionId, () => s.commitEdit(`${title} ${on ? "on" : "off"}`));
}

/** React hook: panel `panelId`'s own switch in the scope it is drawn in (a
 *  mask's inside the Masking panel's Adjust tab), or null for a panel without
 *  one. Spread it into a Section to draw it there. */
export function usePanelSwitch(panelId: string): PanelSwitchProps | null {
  const sw = useRegistry((s) => s.panels[panelId]?.switch);
  const extensionId = useRegistry((s) => s.panels[panelId]?.extensionId);
  const title = useRegistry((s) => panelTitle(s.panels, panelId));
  const maskId = useScopeMaskId();
  const stored = useDevelopStore((s) => {
    if (!sw) return undefined;
    const bag = maskId === null ? s.paramBag : s.params.masks.find((m) => m.id === maskId)?.bag;
    return bag?.[sw.param];
  });
  const reason = (sw?.useDisabled ?? free)();
  if (!sw || extensionId === undefined) return null;
  return {
    enabled: switchIsOn(valueIn(stored, sw.param)),
    onEnabledChange: (on) => flip(sw, extensionId, title, maskId, on),
    ...(reason !== undefined && { switchDisabled: reason }),
  };
}
