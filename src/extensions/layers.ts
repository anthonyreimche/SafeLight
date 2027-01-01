// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// api.layers for one extension (api/layers.ts).

import { useMemo } from "react";
import { MAX_PIXEL_LAYERS } from "@/catalog/pixel-layers";
import { useMissingLayerPixels } from "@/rendering/render-bridge";
import {
  addLayer,
  layerInput,
  layerPicture,
  layersDrawnBy,
  listLayers,
  moveLayer,
  removeLayer,
  replaceLayer,
  updateLayer,
  useLayers,
} from "@/state/pixel-layers";
import { remakeLayer, useOutdatedLayers } from "@/state/layer-makers";
import type { LayersAPI } from "./api/layers";
import { registerLayerMaker } from "./registry";

function useMissing(): readonly string[] {
  const layers = useLayers();
  const missing = useMissingLayerPixels();
  return useMemo(() => layers.filter((l) => missing.has(l.pixels.id)).map((l) => l.id), [layers, missing]);
}

export const layersAPI = (extensionId: string): LayersAPI => ({
  max: MAX_PIXEL_LAYERS,
  list: listLayers,
  useLayers,
  useMissing,
  input: layerInput,
  add: (picture, options) => addLayer(extensionId, picture, options),
  replace: (id, picture, options) => replaceLayer(extensionId, id, picture, options),
  registerMaker: (maker) => registerLayerMaker(extensionId, maker),
  useOutdated: useOutdatedLayers,
  remake: remakeLayer,
  update: (id, settings, options) => updateLayer(extensionId, id, settings, options),
  move: (id, index, options) => moveLayer(extensionId, id, index, options),
  remove: (id, options) => removeLayer(extensionId, id, options),
  picture: layerPicture,
  drawnBy: layersDrawnBy,
});
