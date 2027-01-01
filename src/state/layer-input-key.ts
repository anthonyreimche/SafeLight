// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The edit a pixel layer was made from (PixelLayer.madeFrom): a key of what the
// photo that reaches the layers is made of, and of nothing else, so a layer is
// told to be older than the edit only when making it again would change it.

import { editFingerprint } from "@/catalog/edit-fingerprint";
import { same } from "@/catalog/edit-equality";
import { withoutLayers } from "@/catalog/pixel-layers";
import { DEFAULT_DEVELOP_PARAMS, type DevelopParams, type Mask } from "@/catalog/types";
import { getParamDescriptor, isComputedParam } from "@/extensions/param-registry";
import { effectivePipelineId } from "@/extensions/pipelines";
import { useRegistry, type RegisteredProcessingStage } from "@/extensions/registry";
import { layersTexture } from "@/rendering/webgl/stage-layers";
import { sortStages } from "@/rendering/webgl/stage-order";

/** An edit as it is drawn: its params and stage values. */
export interface LayeredEdit {
  params: DevelopParams;
  paramBag: Record<string, unknown>;
}

/** The registered stage that draws the photos' layers, if one does. */
export const drawingStage = (stages = useRegistry.getState().processingStages): RegisteredProcessingStage | undefined =>
  Object.values(stages).find((s) => layersTexture(s) !== undefined);

/** What only frames the photo, or is laid over the layers. */
const PAST_THE_LAYERS = ["crop", "straighten", "transform", "uprightMode", "guidedLines", "vignette", "grain"] as const satisfies readonly (keyof DevelopParams)[];

/** Whether a bag key's value reaches the layers of a photo drawn with
 *  `transform`: one of the display transform's, of a stage ahead of the one that
 *  draws them, bar those that only move the image, or that an extension with such
 *  a stage keeps beside its stages' own. */
function reachesLayers(drawing: RegisteredProcessingStage, transform: string): (key: string) => boolean {
  const stages = Object.values(useRegistry.getState().processingStages);
  const ordered = sortStages(stages);
  const ahead = new Set(
    ordered
      .slice(0, ordered.findIndex((s) => s.id === drawing.id))
      .filter((s) => s.phase !== "geometry" && !s.viewOnly && (s.transform === undefined || s.transform === transform))
      .map((s) => s.id),
  );
  const extensions = new Set(stages.filter((s) => ahead.has(s.id)).map((s) => s.extensionId));
  return (key) => {
    const under = (id: string): boolean => key.startsWith(id) && /^[^\w-]/.test(key.slice(id.length));
    if (under(transform)) return true;
    const owners = stages.filter((s) => under(s.id));
    if (owners.length > 0) return ahead.has(owners.reduce((a, b) => (b.id.length > a.id.length ? b : a)).id);
    return [...extensions].some(under);
  };
}

function valuesAhead(bag: Readonly<Record<string, unknown>> | undefined, reaches: (key: string) => boolean): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(bag ?? {}).filter(
      ([key, value]) =>
        value !== undefined && !isComputedParam(key) && reaches(key) && !same(value, getParamDescriptor(key)?.default),
    ),
  );
}

/** `mask` as far as it changes what reaches the layers, or none: one made only
 *  to limit a layer adjusts nothing. */
function maskAhead(mask: Mask, reaches: (key: string) => boolean): Mask[] {
  const bag = valuesAhead(mask.bag, reaches);
  const adjusts = Object.values(mask.adj).some((v) => v !== 0) || mask.hsl || mask.toneCurve || Object.keys(bag).length > 0;
  return mask.visible && mask.opacity > 0 && adjusts ? [{ ...mask, id: "", name: "", panels: [], bag }] : [];
}

/** The key of what the photo that reaches the layers is made from, or null while
 *  no stage draws them. */
export function layerInputKey({ params, paramBag }: LayeredEdit): string | null {
  const drawing = drawingStage();
  if (!drawing) return null;
  const displayTransform = effectivePipelineId(params.displayTransform);
  const reaches = reachesLayers(drawing, displayTransform);
  const framed = Object.fromEntries(PAST_THE_LAYERS.map((k) => [k, DEFAULT_DEVELOP_PARAMS[k]]));
  const masks = params.masks.flatMap((m) => maskAhead(m, reaches));
  return editFingerprint({ ...params, ...framed, displayTransform, masks }, valuesAhead(withoutLayers(paramBag), reaches));
}
