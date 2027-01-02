// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// What a grid preview was drawn without. An edit keeps the values of an
// extension that is off, and draws without them, so its preview is named with
// the parts nothing could draw (lackingName). Once one of them can be drawn
// again, the preview isn't the one the grid wants: it is drawn again when its
// photo is next opened, and in the background when the part comes back while
// Safelight runs. Turning an extension off leaves the previews drawn with it.

import type { DevelopParams } from "@/catalog/types";
import { ESSENTIAL_ADJUSTMENTS, missingAdjustments, stoppedEssentials } from "@/extensions/essential-params";
import { DEFAULT_PIPELINE } from "@/extensions/pipelines";
import { useRegistry } from "@/extensions/registry";
import { useRunningPlugins } from "@/extensions/running-plugins";
import { useExternalPluginsSettled } from "@/extensions/startup";
import { maskComponentKinds, subscribeMaskComponentKinds } from "@/rendering/mask-component-kinds";
import { LAYERS_KEY } from "@/catalog/pixel-layers";
import { layersTexture } from "@/rendering/webgl/stage-layers";
import { useCatalogStore } from "./catalog-store";
import { lackedParts } from "./finished-name";

/** An extension's stages often register one after another. */
const RETURN_SETTLE_MS = 500;

/** The adjustments in DevelopParams an Essential draws, apart from the stage and
 *  bag names, which may start with the same id. */
const essentialPart = (id: string): string => `@${id}`;

/** Every part of an edit that can be drawn now: the ids of the registered stages,
 *  display transforms and mask component kinds, the extensions that finish
 *  previews, which read keys of their own, the photo's layers while a stage draws
 *  them, and the running Essentials. */
function drawableParts(): ReadonlySet<string> {
  const { processingStages, pipelines, thumbnailFinishers } = useRegistry.getState();
  const stopped = stoppedEssentials(useRunningPlugins.getState().ids, Object.values(processingStages));
  return new Set([
    DEFAULT_PIPELINE,
    ...Object.keys(processingStages),
    ...Object.keys(pipelines),
    ...Object.values(thumbnailFinishers).map((f) => f.extensionId),
    ...maskComponentKinds().map((k) => k.type),
    ...(Object.values(processingStages).some(layersTexture) ? [LAYERS_KEY] : []),
    ...ESSENTIAL_ADJUSTMENTS.filter((e) => !stopped.includes(e.id)).map((e) => essentialPart(e.id)),
  ]);
}

/** Whether `parts` holds `part`, or what it belongs to: a stage's data keys may
 *  have dots of their own. */
function holds(parts: ReadonlySet<string>, part: string): boolean {
  for (let end = part.length; end > 0; end = part.lastIndexOf(".", end - 1)) {
    if (parts.has(part.slice(0, end))) return true;
  }
  return false;
}

const keyOwner = (key: string): string => (key === LAYERS_KEY ? key : key.slice(0, Math.max(key.lastIndexOf("."), 0)) || key);

const ownersIn = (bag: Record<string, unknown> | undefined): string[] =>
  Object.entries(bag ?? {}).flatMap(([key, value]) => (value === undefined ? [] : [keyOwner(key)]));

/** The parts of an edit that nothing can draw now, sorted. */
export function undrawableParts(
  params: DevelopParams,
  paramBag: Record<string, unknown>,
  asShotTemperature: number,
): string[] {
  const drawable = drawableParts();
  const essentials = missingAdjustments(params, (id) => drawable.has(essentialPart(id)), asShotTemperature);
  const used = new Set([
    ...ownersIn(paramBag),
    ...params.masks.flatMap((m) => [
      ...ownersIn(m.bag),
      ...m.components.flatMap((c) => (c.extension ? [c.extension.type] : [])),
    ]),
    ...(params.displayTransform ? [params.displayTransform] : []),
  ]);
  return [...[...used].filter((part) => !holds(drawable, part)), ...essentials.map((e) => essentialPart(e.id))].sort();
}

/** Whether a stored preview lacks a part that can be drawn now. */
export function lacksDrawablePart(previewEdit: string | undefined): boolean {
  const lacked = lackedParts(previewEdit);
  if (lacked.length === 0) return false;
  const drawable = drawableParts();
  return lacked.some((part) => holds(drawable, part));
}

/** Hand `redraw` the photos whose preview lacks a part, each time one comes back
 *  once the extensions have started; returns the stop. The parts that come as the
 *  app starts draw nothing. */
export function watchReturnedParts(redraw: (photoIds: readonly string[]) => void): () => void {
  let drawable = drawableParts();
  const returned = new Set<string>();
  let clock: ReturnType<typeof setTimeout> | undefined;
  const flush = () => {
    const ids = useCatalogStore
      .getState()
      .photos.filter((p) => lackedParts(p.previewEdit).some((part) => holds(returned, part)))
      .map((p) => p.id);
    returned.clear();
    if (ids.length > 0) redraw(ids);
  };
  const look = () => {
    const before = drawable;
    drawable = drawableParts();
    if (!useExternalPluginsSettled.getState().settled) return;
    const came = [...drawable].filter((part) => !before.has(part));
    if (came.length === 0) return;
    came.forEach((part) => returned.add(part));
    clearTimeout(clock);
    clock = setTimeout(flush, RETURN_SETTLE_MS);
  };
  const stops = [
    useRegistry.subscribe((now, before) => {
      if (
        now.processingStages !== before.processingStages ||
        now.pipelines !== before.pipelines ||
        now.thumbnailFinishers !== before.thumbnailFinishers
      )
        look();
    }),
    useRunningPlugins.subscribe(look),
    subscribeMaskComponentKinds(look),
  ];
  return () => {
    clearTimeout(clock);
    stops.forEach((stop) => stop());
  };
}
