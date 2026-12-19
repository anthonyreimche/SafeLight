// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Whether a panel's effect does something to a photo, for the dot in its dock
// header (#371): what switching the panel off would take from the edit, less
// the values of a stage its dormantWhen says draws nothing, and nothing at all
// while the panel's own switch is off. While it is on, its stage draws unless
// dormant, at its defaults too, as an effect on by default does (#388).

import { getParamDescriptor } from "@/extensions/param-registry";
import { useRegistry } from "@/extensions/registry";
import { declaredUniforms } from "@/extensions/stage-validation";
import { isDormant } from "@/rendering/webgl/stage-coverage";
import { dormantRule } from "@/rendering/webgl/stage-injection";
import { panelIsPreviewable, switchPanelsOff, type PanelEdit } from "./panel-bypass";
import { switchIsOn } from "./panel-switch";

type RegistryState = ReturnType<typeof useRegistry.getState>;

/** Whether stage `stageId`'s dormantWhen holds on `bag`. False for a stage
 *  without a rule core can read from the bag alone: one naming a value the
 *  stage or its transform derives each frame isn't in the bag. */
function stageDormant(state: RegistryState, stageId: string, bag: Record<string, unknown>): boolean {
  const stage = state.processingStages[stageId];
  const rule = stage ? dormantRule(stage) : null;
  if (!stage || !rule || rule.some(({ binding }) => binding.qualifiedKey.includes("#"))) return false;
  const named = new Set(Object.keys(stage.dormantWhen ?? {}));
  if (declaredUniforms(stage).some((u) => u.derived && named.has(u.key))) return false;
  return isDormant(rule, bag);
}

/** The stage a bag key belongs to: the longest stage id it starts with. */
function stageOfKey(state: RegistryState, key: string): string | null {
  let found: string | null = null;
  for (const id of Object.keys(state.processingStages)) {
    if (key.startsWith(`${id}.`) && (found === null || id.length > found.length)) found = id;
  }
  return found;
}

/** Whether panel `panelId`'s effect changes `edit`. */
export function panelChangesPhoto(
  panelId: string,
  edit: PanelEdit,
  asShotTemperature: number,
  state: RegistryState = useRegistry.getState(),
): boolean {
  if (!panelIsPreviewable(panelId, state)) return false;
  const sw = state.panels[panelId]?.switch;
  if (sw) {
    if (!switchIsOn(edit.paramBag[sw.param] ?? getParamDescriptor(sw.param)?.default)) return false;
    const switched = stageOfKey(state, sw.param);
    if (switched !== null && !stageDormant(state, switched, edit.paramBag)) return true;
  }
  const { taken } = switchPanelsOff(edit, [panelId], asShotTemperature, state);
  if (Object.keys(taken.params).length > 0) return true;
  return Object.keys(taken.paramBag).some((key) => {
    const stageId = stageOfKey(state, key);
    return stageId === null || !stageDormant(state, stageId, edit.paramBag);
  });
}
