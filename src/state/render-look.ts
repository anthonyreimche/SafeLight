// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The bag a render of a photo draws outside the live Develop view: grid
// thumbnails, the Library histogram, headless frames, exports and the engine's
// frames. A stage's computed uniforms (UniformDeclaration.computed) are worked
// out by its extension for the photo open in Develop; any other photo holds
// only those stored when it was last open there, none when never opened, and
// a paste's or preset's target holds its old ones. Every such render takes its
// bag from here, so each draws the values its stages work out for the photo.

import type { CatalogPhoto } from "@/catalog/types";
import { loadPhotoImage, type DecodedImage } from "@/catalog/load-image";
import { useRegistry } from "@/extensions/registry";
import { computedUniformEntries, computing, decodedSource, type ComputeSource } from "@/rendering/stage-computed-uniforms";
import { openPhotoComputedValues } from "./develop-store";

/** What a render works computed values out from: the decode it has in hand,
 *  or a source fetched only once a stage asks (heldSource). */
export type RenderSource = ComputeSource | (() => Promise<ComputeSource>);

function askingStages() {
  return Object.values(useRegistry.getState().processingStages).filter((s) => typeof s.computeUniforms === "function");
}

function sourceOf(image: DecodedImage): ComputeSource {
  const source = decodedSource(image);
  if (image.kind === "bitmap") image.bitmap.close();
  return source;
}

/** The source of a render drawn from a source it already holds (the thumb
 *  renderer's, the engine's): the photo's size as the catalogue holds it, and
 *  its decode read only when a stage asks for the sample, or for the size of
 *  a photo whose size isn't known yet. */
export function heldSource(photo: CatalogPhoto): () => Promise<ComputeSource> {
  return async () => {
    let decode: Promise<ComputeSource | null> | undefined;
    const decoded = () =>
      (decode ??= loadPhotoImage(photo, { sample: true, background: true, repeatable: true }).then((image) => image && sourceOf(image)));
    const known = photo.width > 0 && photo.height > 0 && photo.metadataPending !== true;
    const size = { width: photo.width, height: photo.height };
    if (known) return { sourceSize: size, readSourceSample: async () => (await decoded())?.readSourceSample() ?? null };
    return (await decoded()) ?? { sourceSize: size, readSourceSample: async () => null };
  };
}

/** Whether a render of `photoId` outside Develop asks the stages for its
 *  computed values: any stage can, and the photo isn't open in Develop. */
export function asksStages(photoId: string): boolean {
  return openPhotoComputedValues(photoId) === null && askingStages().length > 0;
}

/** The computed values every stage's computeUniforms works out for `photo`
 *  from `bag` and `source`, by the keys the bag holds them under; null when
 *  no stage asks, or for a render `startedBy` begins of the photo it is
 *  working values out for (a stage measuring it). */
export async function workedOutValues(
  photo: CatalogPhoto,
  bag: Readonly<Record<string, unknown>>,
  source: RenderSource,
  startedBy?: string,
): Promise<Record<string, unknown> | null> {
  const stages = askingStages();
  if (stages.length === 0 || computing.includes(startedBy, photo.id)) return null;
  return computedUniformEntries(stages, photo, bag, typeof source === "function" ? await source() : source);
}

/** The computed values a render of `photo` draws over `bag`: those Develop
 *  holds while the photo is open there, stored or not yet, else those its
 *  stages work out (workedOutValues). */
export async function renderValues(
  photo: CatalogPhoto,
  bag: Readonly<Record<string, unknown>>,
  source: RenderSource = heldSource(photo),
  startedBy?: string,
): Promise<Record<string, unknown> | null> {
  return openPhotoComputedValues(photo.id) ?? (await workedOutValues(photo, bag, source, startedBy));
}

/** `bag` as a render of `photo` outside the live view draws it: with
 *  renderValues over it. */
export async function renderBag(
  photo: CatalogPhoto,
  bag: Record<string, unknown>,
  startedBy?: string,
): Promise<Record<string, unknown>> {
  return withValues(bag, await renderValues(photo, bag, heldSource(photo), startedBy));
}

/** `bag` with `values` drawn over it, or `bag` itself without any. */
export function withValues(
  bag: Record<string, unknown>,
  values: Record<string, unknown> | null,
): Record<string, unknown> {
  return values && Object.keys(values).length > 0 ? { ...bag, ...values } : bag;
}
