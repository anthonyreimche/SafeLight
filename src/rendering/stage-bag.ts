// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import type { DevelopParams, Mask } from "@/catalog/types";
import { contentsRevision } from "@/catalog/file-revision";
import { photoById, useCatalogStore } from "@/state/catalog-store";
import { effectivePipelineId, resolvePipelineFor } from "@/extensions/pipelines";
import { useRegistry } from "@/extensions/registry";
import { variantTextureKey } from "./webgl/stage-texture-variant";
import { bagForRender } from "@/extensions/transform-derive";
import { derivedUniformEntries } from "./stage-derived-uniforms";
import { denoiseBag } from "./webgl/builtin-denoise";
import { simpleHash } from "./webgl/hash";
import { maskComponentKind, maskComponentKinds, maskRasterChannels, type RegisteredMaskComponentKind } from "./mask-component-kinds";
import { isMaskableStage, maskCopiesOf } from "./webgl/mask-stage-instances";
import { isDormant } from "./webgl/stage-coverage";
import { dormantRule } from "./webgl/stage-injection";
import { layersTexture, layersUniformKeys, layersUniforms } from "./webgl/stage-layers";
import { hash64 } from "@/catalog/edit-fingerprint";
import { layerOwner, layersIn, type LayerPixels } from "@/catalog/pixel-layers";
import type { ProcessingStageContribution } from "@/extensions/types";

/** The stage bag a frame of `params` draws with: `paramBag`, the photo's own stage
 *  entries, under the entries Safelight's built-in stages take from `params` (the
 *  Detail panel's noise reduction) and the stages' derived uniforms, the masks'
 *  copies' included (stage-derived-uniforms.ts). Every render of an edit draws with it: the live
 *  Develop view (with its bypassed panels taken out first), the edited grid
 *  thumbnail, `api.develop.renderPhotoFrame`, export and the Library histogram. The
 *  render bridge adds the display transform's derived uniforms to a bag it is
 *  handed; a renderer in the window takes windowFrameBag. */
export function frameStageBag(
  params: DevelopParams,
  paramBag: Record<string, unknown>,
  photoId?: string,
): Record<string, unknown> {
  const own = {
    ...maskRasterNames(params, photoId),
    ...drawnLayers(params, paramBag, photoId),
    ...paramBag,
    ...denoiseBag(params),
  };
  const derived = derivedUniformEntries(Object.values(useRegistry.getState().processingStages), params.masks, own);
  const bag = Object.keys(derived).length === 0 ? own : { ...own, ...derived };
  return { ...photoVariants(params, bag, photoId), ...bag };
}

/** Masking's raster of the extension mask components (#287), one channel each. */
export const MASK_RASTERS_KEY = "safelight.masks.coverage.uMaskRasters";

/** What a variant of MASK_RASTERS_KEY holds: the photo's extension components
 *  in channel order (maskRasterChannels), each with what its coverage is made
 *  from and whether the raster holds it inverted. */
export interface MaskRasterVariant {
  photoId: string;
  components: { id: string; type: string; values: Record<string, unknown>; invert: boolean }[];
}

// The variants named lately, by name, for the provider that makes them
// (render-bridge/mask-rasters.ts); the least recently named go first.
const MAX_NAMED_RASTERS = 256;
const rasterVariants = new Map<string, MaskRasterVariant>();
const namedFor = new WeakMap<
  readonly Mask[],
  { photoId: string; contents: string | undefined; kinds: readonly RegisteredMaskComponentKind[]; name: string | null }
>();

function fileRaster(name: string, variant: MaskRasterVariant): void {
  rasterVariants.delete(name);
  rasterVariants.set(name, variant);
  if (rasterVariants.size > MAX_NAMED_RASTERS) rasterVariants.delete(rasterVariants.keys().next().value!);
}

/** What raster variant `name` holds, while it is among those named lately. */
export function maskRasterVariant(name: string): MaskRasterVariant | undefined {
  return rasterVariants.get(name);
}

function rasterOf(masks: readonly Mask[], photoId: string): MaskRasterVariant | null {
  const channels = maskRasterChannels(masks);
  const components: MaskRasterVariant["components"] = [];
  for (const mask of masks) {
    for (const c of mask.components) {
      if (!c.extension || (channels[c.id] ?? -1) < 0) continue;
      components.push({ id: c.id, type: c.extension.type, values: c.extension.values, invert: c.invert });
    }
  }
  return components.length > 0 ? { photoId, components } : null;
}

/** The variant of Masking's raster a frame of photo `photoId` draws: named by
 *  the photo, each extension component's kind, values and inversion in channel
 *  order, each kind's generation, so new coverage is a new variant, and the
 *  contents saved over the photo's file, which its coverage is made from. None
 *  without extension components, or while Masking declares no raster. */
function maskRasterNames(params: DevelopParams, photoId: string | undefined): Record<string, string> {
  if (photoId === undefined || params.masks.length === 0) return {};
  const stage = useRegistry.getState().processingStages["safelight.masks.coverage"];
  if (!stage?.textures?.some((t) => `${stage.id}.${t.key}` === MASK_RASTERS_KEY)) return {};
  const kinds = maskComponentKinds();
  const photo = photoById(useCatalogStore.getState().photos, photoId);
  const contents = photo && contentsRevision(photo);
  const known = namedFor.get(params.masks);
  if (known?.photoId === photoId && known.kinds === kinds && known.contents === contents) {
    if (known.name === null) return {};
    const variant = rasterVariants.get(known.name);
    if (variant) {
      fileRaster(known.name, variant);
      return { [MASK_RASTERS_KEY]: known.name };
    }
  }
  const raster = rasterOf(params.masks, photoId);
  let name: string | null = null;
  if (raster) {
    const made = raster.components.map((c) => [c.type, c.values, c.invert, maskComponentKind(c.type)?.generation ?? null]);
    const text = JSON.stringify(contents ? [made, contents] : made);
    name = `${simpleHash(photoId)}-${simpleHash(text)}-${text.length.toString(36)}`;
    fileRaster(name, raster);
  }
  namedFor.set(params.masks, { photoId, contents, kinds, name });
  return name ? { [MASK_RASTERS_KEY]: name } : {};
}

/** What a variant of a layers texture holds: the pixels of a photo's layers, by
 *  the id their files are stored under, each picture once. */
export interface LayersVariant {
  owner: string;
  pixels: readonly LayerPixels[];
}

const MAX_NAMED_LAYERS = 256;
const layersVariants = new Map<string, LayersVariant>();

/** What layers variant `name` holds, while it is among those named lately. */
export function layersVariant(name: string): LayersVariant | undefined {
  return layersVariants.get(name);
}

/** What a frame of photo `photoId` draws each layers texture with: the variant
 *  of its pixels and how each layer lies over the photo. The hidden layers'
 *  pixels are in the variant while any shows, in an order of their own, so
 *  showing one or moving it never loads the others again. Only what goes by the
 *  layers' order is named for a photo none of whose layers shows. */
function drawnLayers(
  params: DevelopParams,
  paramBag: Readonly<Record<string, unknown>>,
  photoId: string | undefined,
): Record<string, unknown> {
  const layers = photoId === undefined ? [] : layersIn(paramBag);
  if (photoId === undefined || layers.length === 0) return {};
  const keys = Object.values(useRegistry.getState().processingStages).flatMap((stage) => {
    const texture = layersTexture(stage);
    return texture ? [`${stage.id}.${texture.key}`] : [];
  });
  const photo = keys.length > 0 ? photoById(useCatalogStore.getState().photos, photoId) : undefined;
  if (!photo) return {};
  const pixels = [...new Map(layers.map((l) => [l.pixels.id, l.pixels])).values()].sort((a, b) => (a.id < b.id ? -1 : 1));
  const owner = layerOwner(photo);
  const name = `${hash64(owner)}-${hash64(pixels.map((p) => p.id).join())}`;
  layersVariants.delete(name);
  layersVariants.set(name, { owner, pixels });
  if (layersVariants.size > MAX_NAMED_LAYERS) layersVariants.delete(layersVariants.keys().next().value!);
  const slotOf = (id: string): number => pixels.findIndex((p) => p.id === id);
  const drawn: Record<string, unknown> = {};
  for (const key of keys) {
    const uniforms = layersUniforms(key, paramBag, params.masks, photo.rotation ?? 0, slotOf);
    Object.assign(drawn, uniforms, uniforms[layersUniformKeys(key).count] === 0 ? {} : { [key]: name });
  }
  return drawn;
}

/** Whether a frame of `params` with `bag` leaves `stage` dormant
 *  (ProcessingStageContribution.dormantWhen), the masks' copies of it with it. */
function restsIn(stage: ProcessingStageContribution, params: DevelopParams, bag: Record<string, unknown>): boolean {
  const rule = dormantRule(stage);
  if (rule === null || !isDormant(rule, bag)) return false;
  return !isMaskableStage(stage) || maskCopiesOf(stage, params.masks).length === 0;
}

/** The variant each per-photo stage texture (TextureRequirement.perPhoto)
 *  draws for photo `photoId`: the one filed under its id. A stage the frame
 *  doesn't draw names none, so the frame never waits on its provider: one that
 *  belongs to a transform the photo doesn't render with, or one `bag` leaves
 *  dormant (a provider drawing its own photo at the defaults to make the
 *  variant would wait on itself). */
function photoVariants(
  params: DevelopParams,
  bag: Record<string, unknown>,
  photoId: string | undefined,
): Record<string, string> {
  const named: Record<string, string> = {};
  if (photoId === undefined) return named;
  const transform = effectivePipelineId(params.displayTransform);
  for (const stage of Object.values(useRegistry.getState().processingStages)) {
    if (stage.transform !== undefined && stage.transform !== transform) continue;
    if (restsIn(stage, params, bag)) continue;
    for (const t of stage.textures ?? []) {
      const key = `${stage.id}.${t.key}`;
      if (t.perPhoto === true && variantTextureKey(key, photoId)) named[key] = photoId;
    }
  }
  return named;
}

/** frameStageBag with the derived uniforms of the display transform `params`
 *  picks (bagForRender), for a renderer in the window, which the render bridge
 *  doesn't feed. */
export function windowFrameBag(
  params: DevelopParams,
  paramBag: Record<string, unknown>,
  photoId?: string,
): Record<string, unknown> {
  return bagForRender(resolvePipelineFor(params.displayTransform), frameStageBag(params, paramBag, photoId));
}
