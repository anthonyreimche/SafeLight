// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Pixel layers made again (api.layers.remake). A layer keeps the look it was
// made with, so an edit under it leaves it behind (layer-input-key.ts); the
// extension that made it, if it said how (api.layers.registerMaker), makes its
// picture again from the photo as it is now.

import { useMemo } from "react";
import { create } from "zustand";
import type { PixelLayer } from "@/catalog/pixel-layers";
import type { LayerMaker, LayerPhoto, OutdatedLayer } from "@/extensions/api/layers";
import { getExtensionName } from "@/extensions/param-registry";
import { useRegistry } from "@/extensions/registry";
import { useRunningPlugins } from "@/extensions/running-plugins";
import { useExternalPluginsSettled } from "@/extensions/startup";
import { t } from "@/i18n";
import { MessageError } from "@/i18n/message-error";
import { photoById, useCatalogStore } from "./catalog-store";
import { useDevelopStore } from "./develop-store";
import { layerInputKey, type LayeredEdit } from "./layer-input-key";
import { layerInput, layerOf, listLayers, replaceLayer, useLayers } from "./pixel-layers";

/** The runs under way, by photo and layer: a virtual copy's layers have their
 *  original's ids. */
const useRuns = create<{ runs: ReadonlyMap<string, Promise<void>> }>(() => ({ runs: new Map() }));

const runKey = (photoId: string, id: string): string => `${photoId}/${id}`;

function setRun(key: string, run: Promise<void> | null): void {
  useRuns.setState(({ runs }) => {
    const next = new Map(runs);
    if (run) next.set(key, run);
    else next.delete(key);
    return { runs: next };
  });
}

const makerOf = (layer: PixelLayer): LayerMaker | undefined => useRegistry.getState().layerMakers[layer.by];

/** Why `layer` can't be made again now, or null when it can. */
function whyNot(layer: PixelLayer): string | null {
  const maker = makerOf(layer);
  if (!maker) {
    const on = useRunningPlugins.getState().ids.includes(layer.by);
    return t(on ? "develop.layers.cantRemake" : "develop.layers.makerOff", { name: getExtensionName(layer.by) });
  }
  try {
    return maker.blocked?.(layer) ?? null;
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}

/** Those of `layers`, photo `photoId`'s, that were made before what is under them
 *  was last changed. One whose edit isn't known isn't told of. */
export function outdatedLayers(layers: readonly PixelLayer[], edit: LayeredEdit, photoId: string): readonly OutdatedLayer[] {
  if (!layers.some((l) => l.madeFrom !== undefined)) return [];
  const key = layerInputKey(edit);
  if (key === null) return [];
  const { runs } = useRuns.getState();
  return layers
    .filter((l) => l.madeFrom !== undefined && l.madeFrom !== key)
    .map((l) => ({ id: l.id, updating: runs.has(runKey(photoId, l.id)), blocked: whyNot(l) }));
}

const NONE: readonly OutdatedLayer[] = [];

/** React hook: outdatedLayers of the open photo, by its last step, so a drag
 *  hashes nothing. None until the extensions have started: their stages say what
 *  an edit is made of. */
export function useOutdatedLayers(): readonly OutdatedLayer[] {
  const layers = useLayers();
  const photoId = useDevelopStore((s) => s.photoId);
  const step = useDevelopStore((s) => s.history[s.historyIndex]);
  const processingStages = useRegistry((s) => s.processingStages);
  const pipelines = useRegistry((s) => s.pipelines);
  const layerMakers = useRegistry((s) => s.layerMakers);
  const { runs } = useRuns();
  const running = useRunningPlugins((s) => s.ids);
  const settled = useExternalPluginsSettled((s) => s.settled);
  return useMemo(
    () => (settled && photoId !== null && step ? outdatedLayers(layers, { params: step.params, paramBag: step.paramBag ?? {} }, photoId) : NONE),
    // What the call reads beside its arguments.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [settled, photoId, step, layers, processingStages, pipelines, layerMakers, running, runs],
  );
}

async function remade(photoId: string, layer: PixelLayer, maker: LayerMaker, signal: AbortSignal): Promise<void> {
  const input = await layerInput({ photoId, maxEdge: Math.max(layer.pixels.width, layer.pixels.height) });
  if (!input) throw new MessageError("develop.layers.noInput");
  signal.throwIfAborted();
  const picture = await maker.make(input, layer, signal);
  signal.throwIfAborted();
  const gone = !photoById(useCatalogStore.getState().photos, photoId) || !(await listLayers(photoId)).some((l) => l.id === layer.id);
  if (!gone) await replaceLayer(layer.by, layer.id, picture, { from: input, label: "Update layer" });
}

/** Have layer `id`'s maker make it again from the photo as it is now: one step in
 *  its maker's name that keeps the layer's settings. Asked again while that runs,
 *  the run under way. Resolves without a step when the layer is gone by the end. */
export async function remakeLayer(id: string, { photoId, signal }: LayerPhoto & { signal?: AbortSignal } = {}): Promise<void> {
  const { photo, layer } = await layerOf(id, photoId);
  const key = runKey(photo.id, id);
  const running = useRuns.getState().runs.get(key);
  if (running) return running;
  const maker = makerOf(layer);
  const reason = whyNot(layer);
  if (!maker || reason !== null) throw new Error(reason ?? "");
  const run = remade(photo.id, layer, maker, signal ?? new AbortController().signal).finally(() => setRun(key, null));
  setRun(key, run);
  return run;
}
