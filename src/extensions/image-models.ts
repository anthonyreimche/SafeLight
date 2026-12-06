// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// api.imageModels as an extension holds it: core's one runner for image
// models, fed the photo as mask components compare it, with masks kept in the
// photo's own data and the model's file read through the asking extension's
// cachedFile, so its manifest still has to declare where the file comes from.

import type { ImageModelsAPI } from "./api/image-models";
import { cachedFileAPI, onCachedFileReady } from "./cached-file";
import { captureDevelopFloatFrame, renderDevelopPhotoFloatFrame } from "./develop-host";
import { catalogStorage } from "@/catalog/storage";
import { KEPT_MASKS_KEY, MASK_EDGE } from "@/image-models/kept-masks";
import { createPhotoMasks, type ModelFrame, type Owner } from "@/image-models/photo-masks";
import { ModelRunner } from "@/image-models/runner";
import { privilegedGpu } from "@/native/privileged";
import { shapeMaskOffThread } from "@/image-models/shape-client";
import type { CheckedModel } from "@/image-models/spec";
import type { FloatFrame } from "@/rendering/float-frame";
import {
  maskComponentKind,
  refreshMaskCoverageOf,
  registerMaskComponentKind,
  subscribeMaskComponentKinds,
  unregisterMaskComponentKind,
} from "@/rendering/mask-component-kinds";
import { encodeSrgb8 } from "@/rendering/source-pixels";
import { useCatalogStore } from "@/state/catalog-store";
import { useDevelopStore } from "@/state/develop-store";
import { getPhotoData, putPhotoData } from "@/state/photo-blob-store";
import { createModelMaskKinds } from "./model-mask-kinds";

/** A float frame as the models read it: 8-bit sRGB, values past 0 and 1
 *  clipped. */
function modelFrame(frame: FloatFrame): ModelFrame {
  const n = frame.width * frame.height;
  const rgba = new Uint8ClampedArray(4 * n);
  const src = frame.data;
  for (let i = 0; i < n; i++) {
    rgba[4 * i] = encodeSrgb8(src[4 * i]);
    rgba[4 * i + 1] = encodeSrgb8(src[4 * i + 1]);
    rgba[4 * i + 2] = encodeSrgb8(src[4 * i + 2]);
    rgba[4 * i + 3] = 255;
  }
  return { rgba, width: frame.width, height: frame.height, final: frame.finalSource !== false };
}

/** The colour the masks compare: the live frame for the open photo, a render
 *  at its current step for any other (an export, a batch). */
async function photoFrame(photoId: string): Promise<ModelFrame | null> {
  const develop = useDevelopStore.getState();
  if (develop.photoId === photoId) {
    const frame = await captureDevelopFloatFrame(develop.params, { point: "mask", maxEdge: MASK_EDGE });
    // The live frame is whichever photo is open by now: another one's is no use.
    return frame && useDevelopStore.getState().photoId === photoId ? modelFrame(frame) : null;
  }
  const edit = await catalogStorage().getEditState(photoId);
  const step = edit?.stack[edit.currentIndex];
  if (!step) return null;
  const frame = await renderDevelopPhotoFloatFrame(photoId, step.params, {
    point: "mask",
    maxEdge: MASK_EDGE,
    ...(step.paramBag ? { paramBag: step.paramBag } : {}),
  });
  return frame && modelFrame(frame);
}

const fileOf = (owner: Owner, model: Pick<CheckedModel, "url" | "sha256" | "bytes" | "name">) =>
  cachedFileAPI(owner.folder, { url: model.url, sha256: model.sha256, bytes: model.bytes, name: model.name });

let runner: ModelRunner | null = null;

/** Main hears whether a model found the graphics card, which decides whether
 *  later launches start Vulkan on Linux. Off the desktop app nothing listens. */
const tellGraphicsCard = async (found: boolean): Promise<{ restart: boolean }> =>
  (await privilegedGpu()?.graphicsCardFound(found)) ?? { restart: false };

const masks = createPhotoMasks({
  photo: (id) => useCatalogStore.getState().photos.find((p) => p.id === id),
  frame: photoFrame,
  fileStatus: (owner, model) => fileOf(owner, model).status(),
  loadFile: (owner, model) => fileOf(owner, model).load(),
  run: (model, load, frame) => (runner ??= new ModelRunner({ graphicsCard: tellGraphicsCard })).run(model, load, frame),
  readKept: (photoId) => getPhotoData(KEPT_MASKS_KEY, photoId),
  writeKept: (photoId, bytes) => putPhotoData(KEPT_MASKS_KEY, bytes, photoId),
  refresh: (owner) => refreshMaskCoverageOf(owner.id),
  onSourceArrived: (listener) =>
    useDevelopStore.subscribe((state, prev) => {
      if (state.photoId !== null && state.photoId === prev.photoId && state.sourceSize !== prev.sourceSize) listener(state.photoId);
    }),
  onFileReady: onCachedFileReady,
});

const maskKinds = createModelMaskKinds({
  photoMask: (owner, photoId, model, options) => masks.photoMask(owner, photoId, model, options),
  shapeMask: (mask, shape, options) => shapeMaskOffThread(mask, shape, options),
  file: fileOf,
  register: registerMaskComponentKind,
  unregister: unregisterMaskComponentKind,
  registeredControls: (owner, name) => maskComponentKind(`${owner}.${name}`)?.Controls,
  onKindsChanged: subscribeMaskComponentKinds,
  refresh: refreshMaskCoverageOf,
  useOpenPhoto: () => useDevelopStore((s) => s.photoId),
});

/** api.imageModels for extension `extensionId`, whose files are kept under
 *  `folder`. */
export function imageModelsAPI(extensionId: string, folder: string = extensionId): ImageModelsAPI {
  const owner: Owner = { id: extensionId, folder };
  return {
    registerMaskKind: (kind) => maskKinds.register(owner, kind),
    photoMask: (photoId, model, options) => masks.photoMask(owner, photoId, model, options),
    shapeMask: (mask, shape, options) => shapeMaskOffThread(mask, shape, options),
  };
}
