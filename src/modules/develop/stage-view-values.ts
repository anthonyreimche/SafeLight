// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { create } from "zustand";

// Stage values the live view draws over the photo's own (api.develop
// .setViewValues): view-only feedback an extension gives on its own stages,
// such as a hovered layer's highlight. Never saved, undone or exported, and
// not in thumbnails; a panel held off drops those it owns with the rest of
// its values in the bag (panel-bypass.tsx). Values set for a mask are drawn
// over that mask's bag instead, so they reach only its copy of the stage.
// Each extension sets its own, dropped when it stops.

type Values = Readonly<Record<string, unknown>>;
type ByOwner = Readonly<Record<string, Values>>;

const EMPTY: Values = Object.freeze({});
const NO_MASKS: Readonly<Record<string, Values>> = Object.freeze({});

interface StageViewValues {
  byOwner: ByOwner;
  /** Every extension's values in one bag, the same empty object while none. */
  merged: Values;
  /** Each mask's values by extension, by mask id. */
  byMask: Readonly<Record<string, ByOwner>>;
  /** Every extension's values for each mask, by mask id: the same empty object
   *  while no mask has any. */
  masks: Readonly<Record<string, Values>>;
}

export const useStageViewValues = create<StageViewValues>(() => ({
  byOwner: {},
  merged: EMPTY,
  byMask: {},
  masks: NO_MASKS,
}));

/** The entries of `values` under a stage `owner` registered ("{stageId}.…"). */
export function ownStageValues(
  owner: string,
  values: Record<string, unknown>,
  stages: readonly { id: string; extensionId: string }[],
): Record<string, unknown> {
  const prefixes = stages.filter((s) => s.extensionId === owner).map((s) => `${s.id}.`);
  return Object.fromEntries(Object.entries(values).filter(([k]) => prefixes.some((p) => k.startsWith(p))));
}

const mergeOwners = (byOwner: ByOwner): Values => {
  const owners = Object.values(byOwner);
  return owners.length > 0 ? Object.assign({}, ...owners) : EMPTY;
};

/** `byOwner` with `owner`'s values replaced; the same object when nothing changes. */
function withOwner(byOwner: ByOwner, owner: string, values: Record<string, unknown> | null): ByOwner {
  if (values && Object.keys(values).length > 0) return { ...byOwner, [owner]: { ...values } };
  if (!(owner in byOwner)) return byOwner;
  const next = { ...byOwner };
  delete next[owner];
  return next;
}

function setMasks(byMask: Readonly<Record<string, ByOwner>>): void {
  const ids = Object.keys(byMask).filter((id) => Object.keys(byMask[id]).length > 0);
  useStageViewValues.setState({
    byMask: Object.fromEntries(ids.map((id) => [id, byMask[id]])),
    masks: ids.length > 0 ? Object.fromEntries(ids.map((id) => [id, mergeOwners(byMask[id])])) : NO_MASKS,
  });
}

/** Set `owner`'s view values, for the photo or, with `maskId`, for that mask,
 *  replacing its last there; null or none clears them. */
export function setStageViewValues(
  owner: string,
  values: Record<string, unknown> | null,
  maskId: string | null = null,
): void {
  const state = useStageViewValues.getState();
  if (maskId === null) {
    const next = withOwner(state.byOwner, owner, values);
    if (next === state.byOwner) return;
    useStageViewValues.setState({ byOwner: next, merged: mergeOwners(next) });
    return;
  }
  const held = state.byMask[maskId] ?? {};
  const next = withOwner(held, owner, values);
  if (next === held) return;
  setMasks({ ...state.byMask, [maskId]: next });
}

/** Clear every view value `owner` set, the photo's and each mask's. */
export function dropStageViewValues(owner: string): void {
  setStageViewValues(owner, null);
  const { byMask } = useStageViewValues.getState();
  if (!Object.values(byMask).some((by) => owner in by)) return;
  setMasks(Object.fromEntries(Object.entries(byMask).map(([id, by]) => [id, withOwner(by, owner, null)])));
}
