// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Changes to a photo's pixel layers (api.layers, catalog/pixel-layers.ts). Each
// is one history step, in the name of the extension that made it: on the photo
// open in Develop through its own history, on any other through its stored edit.
// The pixels are written before the step that names them (layer-files.ts).

import { appendStoredSnapshots, settledSnapshotTargets } from "@/catalog/stored-edit";
import { loadSavedEdit } from "@/catalog/edit-params";
import {
  MAX_LAYER_EDGE,
  MAX_LAYER_PIXELS,
  MAX_PIXEL_LAYERS,
  blendNumber,
  clampOpacity,
  layerOwner,
  layersIn,
  withLayers,
  withoutLayers,
  type PixelLayer,
} from "@/catalog/pixel-layers";
import { catalogStorage } from "@/catalog/storage";
import type { CatalogPhoto, DevelopParams } from "@/catalog/types";
import type { LayerAddition, LayerInput, LayerPhoto, LayerPicture, LayerSettings, LayerSource } from "@/extensions/api/layers";
import { getExtensionName } from "@/extensions/param-registry";
import { MessageError } from "@/i18n/message-error";
import type { StageSource } from "@/rendering/float-frame";
import { BLEND_MODES } from "@/rendering/blend-modes";
import { WHOLE_IMAGE } from "@/rendering/geometry";
import { geometryOf } from "@/rendering/photo-geometry";
import { getRenderBridge } from "@/rendering/render-bridge";
import { hasLiveView, liveSourceIsFinal } from "@/rendering/render-bridge/live-status";
import { mat3Mul } from "@/rendering/transform";
import { photoById, useCatalogStore } from "./catalog-store";
import { commitsAs, useDevelopStore } from "./develop-store";
import { renderPhotoStageSource } from "./headless-frame";
import { readPixels, storePixels, sweepLayerFilesSoon } from "./layer-files";
import { drawingStage, layerInputKey, type LayeredEdit } from "./layer-input-key";

const isOpen = (photoId: string): boolean => useDevelopStore.getState().photoId === photoId;

function photoOf(photoId: string | undefined): CatalogPhoto {
  const id = photoId ?? useDevelopStore.getState().photoId;
  const photo = id === null ? undefined : photoById(useCatalogStore.getState().photos, id);
  if (!photo) throw new Error(photoId === undefined ? "no photo is open in Develop" : `photo ${photoId} isn't in the catalogue`);
  return photo;
}

async function editOf(photo: CatalogPhoto): Promise<LayeredEdit> {
  if (isOpen(photo.id)) {
    const { params, paramBag } = useDevelopStore.getState();
    return { params, paramBag };
  }
  return loadSavedEdit(photo.id, photo.exif.colorTemperature);
}

/** The matrix from a place in the whole photo to one in the frame its crop and
 *  Transform show, or undefined when they show all of it as it is. */
function framePlace(photo: CatalogPhoto, params: DevelopParams): number[] | undefined {
  const { sourceSize } = useDevelopStore.getState();
  const size = isOpen(photo.id) && sourceSize.height > 0 ? sourceSize : photo;
  const { region, forward } = geometryOf(params, size.height > 0 ? size.width / size.height : 1);
  const { x, y, width, height } = region;
  const whole = (["x", "y", "width", "height"] as const).every((k) => region[k] === WHOLE_IMAGE[k]);
  const place = mat3Mul([1 / width, 0, -x / width, 0, 1 / height, -y / height, 0, 0, 1], forward);
  return whole && place.every((v, i) => Math.abs(v - (i % 4 === 0 ? 1 : 0)) < 1e-9) ? undefined : place;
}

/** Change photo `photoId`'s layers to what `next` makes of them, as one step
 *  labelled `label` in extension `by`'s name; `live`, without a step, until
 *  commitLayers. `next` gives null to change nothing. `also` gives the other
 *  values the step sets, of those the photo holds as it is made. */
async function change(
  photoId: string,
  by: string,
  label: string,
  next: (layers: readonly PixelLayer[]) => readonly PixelLayer[] | null,
  { live = false, detail, also }: { live?: boolean; detail?: string } & Pick<LayerAddition, "also"> = {},
): Promise<void> {
  const changed = (bag: Record<string, unknown>, layers: readonly PixelLayer[]) => withLayers({ ...bag, ...also?.(bag) }, layers);
  if (isOpen(photoId)) {
    const develop = useDevelopStore.getState();
    if (develop.editError !== null) throw new Error(develop.editError);
    const layers = next(layersIn(develop.paramBag));
    if (!layers) return;
    useDevelopStore.setState((s) => ({ paramBag: changed(s.paramBag, layers) }));
    if (!live) await commitsAs(by, () => useDevelopStore.getState().commitEdit(label, { detail }));
  } else {
    await appendStoredSnapshots(
      await settledSnapshotTargets([photoId]),
      label,
      (base) => {
        const layers = next(layersIn(base.paramBag));
        return layers && { params: base.params, paramBag: changed(base.paramBag, layers) };
      },
      { source: by, detail },
    );
  }
  if (!live) sweepLayerFilesSoon();
}

function found(layers: readonly PixelLayer[], id: string): PixelLayer {
  const layer = layers.find((l) => l.id === id);
  if (!layer) throw new Error(`the photo has no layer ${id}`);
  return layer;
}

/** Layer `id` of photo `photoId` (the one open in Develop when left out). */
export async function layerOf(id: string, photoId?: string): Promise<{ photo: CatalogPhoto; layer: PixelLayer }> {
  const photo = photoOf(photoId);
  return { photo, layer: found(await listLayers(photo.id), id) };
}

/** `layer` with `settings` over it, each held to what can be drawn. */
function withSettings(layer: PixelLayer, settings: LayerSettings): PixelLayer {
  const { name, visible, opacity, blend, mask, recipe } = settings;
  const next = { ...layer };
  if (name !== undefined) next.name = String(name);
  if (visible !== undefined) next.visible = visible;
  if (opacity !== undefined) next.opacity = clampOpacity(opacity);
  if (blend !== undefined) next.blend = blendNumber(blend);
  if (recipe !== undefined) next.recipe = structuredClone(recipe);
  if (mask === null) delete next.mask;
  else if (mask !== undefined) next.mask = mask;
  return next;
}

/** What `picture` puts in a layer of `photo`: its pixels, stored, and where they
 *  lie. */
async function made(photo: CatalogPhoto, picture: LayerPicture, { from }: Pick<LayerSource, "from">): Promise<Pick<PixelLayer, "pixels" | "place" | "turn" | "madeFrom">> {
  const edit = await editOf(photo);
  const place = from ? undefined : framePlace(photo, edit.params);
  const pixels = await storePixels(catalogStorage(), layerOwner(photo), picture);
  const madeFrom = from ? from.key : layerInputKey(edit);
  return { pixels, turn: from?.turn ?? photo.rotation ?? 0, ...(madeFrom === null ? {} : { madeFrom }), ...(place ? { place } : {}) };
}

/** The layers of photo `photoId` (the one open in Develop when left out), bottom
 *  to top. */
export async function listLayers(photoId?: string): Promise<readonly PixelLayer[]> {
  return layersIn((await editOf(photoOf(photoId))).paramBag);
}

/** The open photo's layers, bottom to top, as Develop draws them now. */
export const useLayers = (): readonly PixelLayer[] => useDevelopStore((s) => layersIn(s.paramBag));

/** Lay `picture` over the photo as its top layer. Resolves with the layer's id. */
export async function addLayer(
  by: string,
  picture: LayerPicture,
  { photoId, from, also, ...settings }: LayerAddition = {},
): Promise<string> {
  const photo = photoOf(photoId ?? from?.photoId);
  const full = (layers: readonly PixelLayer[]): boolean => layers.length >= MAX_PIXEL_LAYERS;
  const tooMany = () => new MessageError("develop.layers.full", { count: MAX_PIXEL_LAYERS });
  if (full(await listLayers(photo.id))) throw tooMany();
  const id = crypto.randomUUID();
  const own = { id, name: getExtensionName(by), by, visible: true, opacity: 1, blend: 0 };
  const layer = withSettings({ ...own, ...(await made(photo, picture, { from })) }, settings);
  await change(
    photo.id,
    by,
    "Add layer",
    (layers) => {
      if (full(layers)) throw tooMany();
      return [...layers, layer];
    },
    { detail: layer.name, also },
  );
  return id;
}

/** Give layer `id` other pixels, as a step named `label`; its name, mask, blend
 *  mode, opacity and place in the order stay. It is `by`'s from then on, so the
 *  recipe of another extension goes. */
export async function replaceLayer(
  by: string,
  id: string,
  picture: LayerPicture,
  { photoId, from, recipe, label = "Replace layer" }: LayerSource & { recipe?: unknown; label?: string } = {},
): Promise<void> {
  const photo = photoOf(photoId ?? from?.photoId);
  const { name } = found(await listLayers(photo.id), id);
  const source = await made(photo, picture, { from });
  const settings = recipe === undefined ? {} : { recipe };
  await change(
    photo.id,
    by,
    label,
    (layers) => {
      const { place: _place, madeFrom: _madeFrom, recipe: held, ...kept } = found(layers, id);
      const own = kept.by === by && held !== undefined ? { recipe: held } : {};
      const next = withSettings({ ...kept, ...own, ...source, by }, settings);
      return layers.map((l) => (l.id === id ? next : l));
    },
    { detail: name },
  );
}

/** The settings of a layer that History names a change of by itself. */
const CHANGED: readonly (readonly [keyof LayerSettings, string])[] = [
  ["opacity", "Layer opacity"],
  ["blend", "Layer blend mode"],
  ["visible", "Layer visibility"],
  ["mask", "Layer mask"],
  ["name", "Rename layer"],
];

/** What `settings` set, as History tells it beside the layer's name. */
function valueText(layer: PixelLayer, settings: LayerSettings): string {
  if (settings.opacity !== undefined) return `${Math.round(layer.opacity * 100)}%`;
  if (settings.blend !== undefined) return BLEND_MODES[layer.blend]?.label ?? "";
  return "";
}

/** Change layer `id`'s settings. `live` draws the change without a history step,
 *  as a slider does while it is dragged; the next one without it takes them all. */
export async function updateLayer(
  by: string,
  id: string,
  settings: LayerSettings,
  { photoId, live }: LayerPhoto & { live?: boolean } = {},
): Promise<void> {
  const photo = photoOf(photoId);
  if (live && !isOpen(photo.id)) return;
  const label = CHANGED.find(([key]) => settings[key] !== undefined)?.[1] ?? "Edit layer";
  const held = isOpen(photo.id) ? layersIn(useDevelopStore.getState().paramBag) : await listLayers(photo.id);
  const next = withSettings(found(held, id), settings);
  await change(
    photo.id,
    by,
    label,
    (layers) => layers.map((l) => (l.id === id ? withSettings(l, settings) : l)),
    { live, detail: [next.name, valueText(next, settings)].filter(Boolean).join(" · ") },
  );
}

/** Move layer `id` to place `index`, 0 the bottom, held to the ends. */
export async function moveLayer(by: string, id: string, index: number, { photoId }: LayerPhoto = {}): Promise<void> {
  const photo = photoOf(photoId);
  const { name } = found(await listLayers(photo.id), id);
  await change(
    photo.id,
    by,
    "Move layer",
    (layers) => {
      const layer = found(layers, id);
      const rest = layers.filter((l) => l !== layer);
      const to = Math.min(rest.length, Math.max(0, Math.round(index)));
      return layers.indexOf(layer) === to ? null : [...rest.slice(0, to), layer, ...rest.slice(to)];
    },
    { detail: name },
  );
}

/** Take layer `id` off the photo. Its pixels stay until no history step has it. */
export async function removeLayer(by: string, id: string, { photoId }: LayerPhoto = {}): Promise<void> {
  const photo = photoOf(photoId);
  const { name } = found(await listLayers(photo.id), id);
  await change(photo.id, by, "Remove layer", (layers) => layers.filter((l) => l.id !== id), { detail: name });
}

/** Layer `id`'s own picture, or null when its pixels aren't on this computer. */
export async function layerPicture(id: string, { photoId }: LayerPhoto = {}): Promise<ImageBitmap | null> {
  const photo = photoOf(photoId);
  return readPixels(layerOwner(photo), found(await listLayers(photo.id), id).pixels.id);
}

/** The extension that draws the photos' layers, or null when none does: layers
 *  are kept then, and show once one is installed and on. */
export function layersDrawnBy(): { id: string; name: string } | null {
  const stage = drawingStage();
  return stage ? { id: stage.extensionId, name: getExtensionName(stage.extensionId) } : null;
}

/** As large as Develop holds a layer (SHARED_LAYERS_EDGE). */
const DEFAULT_INPUT_EDGE = 4096;

/** The photo as it reaches its layers, whole, at most `maxEdge` px on its long
 *  edge (left out: as large as Develop holds the open photo) and never more than a
 *  layer may hold: what to make a layer from. Null when the photo can't be drawn.
 *  Rejects when no extension draws layers. */
export async function layerInput({ photoId, maxEdge }: LayerPhoto & { maxEdge?: number } = {}): Promise<LayerInput | null> {
  const photo = photoOf(photoId);
  const stage = drawingStage();
  if (!stage) throw new MessageError("develop.layers.notDrawn");
  const edit = await editOf(photo);
  const key = layerInputKey(edit);
  const [long, short] = photo.width > photo.height ? [photo.width, photo.height] : [photo.height, photo.width];
  const edge = Math.floor(Math.min(maxEdge ?? DEFAULT_INPUT_EDGE, MAX_LAYER_EDGE, Math.sqrt(MAX_LAYER_PIXELS * (short > 0 ? long / short : 1))));
  const live = await liveStageSource(photo.id, edit, stage.id, edge);
  const enough = live && (maxEdge === undefined || Math.max(live.width, live.height) >= Math.min(edge, long));
  const source = enough ? live : await renderPhotoStageSource(photo.id, edit.params, withoutLayers(edit.paramBag), stage.id, edge);
  if (!source || key === null) return null;
  return { photoId: photo.id, key, turn: photo.rotation ?? 0, image: new ImageData(source.data, source.width, source.height) };
}

const OWN_SOURCE_MS = 3_000;

/** The open photo's from the source the view holds, no larger than that is, once
 *  it is the photo's own: one just opened is still waiting for it. Null when that
 *  doesn't come, or the view draws something other than the edit as it is stored. */
async function liveStageSource(photoId: string, { params }: LayeredEdit, stage: string, edge: number): Promise<StageSource | null> {
  const until = performance.now() + OWN_SOURCE_MS;
  const ours = (): boolean => isOpen(photoId) && hasLiveView();
  while (ours() && !liveSourceIsFinal() && performance.now() < until) await new Promise((resolve) => setTimeout(resolve, 50));
  const { bypassedPanels, previewParams } = useDevelopStore.getState();
  if (!ours() || !liveSourceIsFinal() || previewParams !== null || Object.values(bypassedPanels).some(Boolean)) return null;
  const source = await getRenderBridge().captureStageSource(params, stage, edge);
  return isOpen(photoId) ? source : null;
}
