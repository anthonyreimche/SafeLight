// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The shapes of api.imageModels: a model that finds something in a photo (a
// subject, the sky), run by Safelight once per photo for every extension that
// names it, and the Edge and Feather a mask component draws its answer with.

import type { CachedFileSpec } from "./network";

/** Where a model may run: on the graphics card ("webgpu") or the processor
 *  ("wasm"). */
export type ImageModelBackend = "webgpu" | "wasm";

/** A segmentation model: an ONNX file with one image input (1 × 3 × size ×
 *  size, RGB planes) whose first output plane says, per pixel, how much
 *  belongs to what it finds. The file is your extension's cached file
 *  (`api.network.cachedFile` with the same url, sha256 and name), downloaded
 *  when the person asks. */
export interface ImageModelSpec extends CachedFileSpec {
  /** The square the model reads, in pixels, 64 to 2048: the whole photo is
   *  stretched to it. */
  inputSize: number;
  /** Per channel (red, green, blue), on values 0 to 1: each is read as
   *  (value - mean) / std. ImageNet's are [0.485, 0.456, 0.406] and
   *  [0.229, 0.224, 0.225]. */
  mean: readonly [number, number, number];
  std: readonly [number, number, number];
  /** How the output becomes 0 to 1: "sigmoid" for logits, "linear" for an
   *  answer already 0 to 1 (clipped), "stretch" for one stretched so its least
   *  is 0 and its most 1. */
  activation: "sigmoid" | "linear" | "stretch";
  /** Where it may run, tried in order; ["webgpu", "wasm"] when left out. The
   *  processor's memory for a model is 4 GB: a model that needs more names
   *  "webgpu" alone. */
  backends?: readonly ImageModelBackend[];
}

/** What a model found in a photo: one byte a pixel over the whole uncropped
 *  source, row 0 at source v 0, at most 2048 px on its long edge, as a mask
 *  component's coverage is. */
export interface ImageModelMask {
  width: number;
  height: number;
  data: Uint8Array;
  /** False while it was found in the camera preview, before the RAW decoded:
   *  it isn't kept, and once the photo's own source arrives Safelight asks your
   *  mask component kinds for coverage again. */
  final: boolean;
}

/** How a mask is drawn: `invert` first (the complement, as a background is
 *  the subject's), then `edge` from -100 (shrink) to 100 (grow) moves its
 *  outline by up to 1.5 % of the long edge, then `feather` from 0 to 100
 *  softens it by up to 1 %: the Edge and Feather every model-backed mask
 *  component offers. */
export interface MaskShape {
  edge?: number;
  feather?: number;
  invert?: boolean;
}

/** A mask component kind drawn from what a model finds (`registerMaskKind`). */
export interface ModelMaskKind {
  /** The kind's name among yours: lower-case letters, digits and dashes. */
  name: string;
  /** As Masking lists it; the panel's undo steps start with it too
   *  ("Select Subject Edge"). */
  label: string;
  /** A short glyph for Masking's menus. */
  icon?: string;
  /** The model (see ImageModelSpec): its file is your cached file, so
   *  declare its origin in `permissions.network`. */
  model: ImageModelSpec;
  /** What the model finds, one or two lower-case words the panel names it by:
   *  "subject" reads "Finding the subject", "No clear subject found in this
   *  photo." and "Downloading the subject model". */
  finds: string;
  /** Cover everything but what the model finds, as a background is the
   *  subject's complement. */
  invert?: boolean;
}

/** Models that find things in photos, run on the person's computer.
 *  Needs Safelight 3.2.10. */
export interface ImageModelsAPI {
  /** Register a mask component kind drawn from what `kind.model` finds, in
   *  one call: Masking lists it and makes it at once from its menus (there is
   *  nothing to place), with Edge (-100 to 100, from 0) and Feather (0 to 100,
   *  from 10) in its panel, each an undo step; an inverted kind starts at 3
   *  and 3, over the edge of what is found. The first time, the panel
   *  offers the model's download (its tooltip gives the size, names every
   *  installed kind that shares the file, and says where it runs); it then
   *  says while the model looks at the open photo, when it found nothing
   *  clear, and why it couldn't run, until dismissed. The mask is
   *  `photoMask`'s, kept with the photo, so every kind naming the same file
   *  shares one run per photo; it is drawn with `shapeMask`. Your kinds that
   *  name one model share one panel state and download. Returns the way to
   *  take the kind back; it goes when your extension stops too. Throws a
   *  TypeError for a model or `finds` that is wrong; a name or label Masking
   *  can't use is refused with a console warning, as by
   *  `api.develop.registerMaskComponentKind`. */
  registerMaskKind(kind: ModelMaskKind): () => void;
  /** What `model` finds in photo `photoId`. It is found once per model and
   *  photo source (a virtual copy shares its original's; a replaced file or a
   *  rotation is another source) and shared by every extension that names
   *  the same file, then kept with the photo, so reopening, exporting or
   *  another computer without the model never runs it again. The photo is
   *  read as mask components compare it: the open photo's live frame, any
   *  other photo rendered at its current edit. Null when nothing is kept and
   *  your copy of the model isn't downloaded (offer the download then), or
   *  for a photo the catalogue doesn't hold. Rejects with a reason worded for
   *  the person when the model can't run here, and with an "AbortError" when
   *  `signal` aborts; the model's run goes on for whoever asks next. Each call
   *  hands over a copy. When any extension's download of the file finishes,
   *  Safelight asks your mask component kinds for coverage again. */
  photoMask(photoId: string, model: ImageModelSpec, options?: { signal?: AbortSignal }): Promise<ImageModelMask | null>;
  /** `mask` drawn with `shape` (see MaskShape), in a worker of its own, so a
   *  slider's release never waits behind a model. A new array; rejects with an
   *  "AbortError" when `signal` aborts. */
  shapeMask(
    mask: { width: number; height: number; data: Uint8Array },
    shape: MaskShape,
    options?: { signal?: AbortSignal },
  ): Promise<Uint8Array>;
}
