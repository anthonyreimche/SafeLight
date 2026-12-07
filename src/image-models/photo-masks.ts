// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// api.imageModels.photoMask: a model's mask for a photo, made once per model
// and photo source and shared by every extension that asks. A virtual copy
// shares its original's masks, kept with the original. A mask is found in
// memory, then in the photo's kept masks, then made: the model runs only when
// the asking extension's copy of its file is downloaded. One made from the
// camera preview is shown, never kept, and the extensions that got it are
// asked again once the photo's own source arrives (a run on the preview that
// the source overtakes is run again on it); those that got nothing for want of
// the file are asked again once any extension's download of it finishes. A
// photo holds a few masks, the newest, each named by its model and how the
// model reads the photo; each write merges with what the photo keeps.

import type { ImageModelMask, ImageModelSpec } from "@/extensions/api/image-models";
import { maskRev, packMasks, sourceKeyOf, unpackMasks, type KeptMask } from "./kept-masks";
import type { Raster } from "./shape";
import { checkedModel, type CheckedModel } from "./spec";

/** An extension asking: `id` names its mask component kinds, `folder` its
 *  files (a kept version's folder differs from its id). */
export interface Owner {
  id: string;
  folder: string;
}

/** A photo's frame as the model reads it: 8-bit sRGB RGBA rows from the top
 *  of the uncropped source, and whether it came from the photo itself rather
 *  than the camera preview. */
export interface ModelFrame {
  rgba: Uint8ClampedArray;
  width: number;
  height: number;
  final: boolean;
}

export interface PhotoMaskDeps {
  photo(id: string): { id: string; copyOf?: string; relPath: string; fileSize: number; rotation?: number } | undefined;
  frame(photoId: string): Promise<ModelFrame | null>;
  fileStatus(owner: Owner, model: CheckedModel): Promise<"missing" | "ready">;
  loadFile(owner: Owner, model: CheckedModel): Promise<ArrayBuffer>;
  run(model: CheckedModel, load: () => Promise<ArrayBuffer>, frame: ModelFrame): Promise<Raster>;
  readKept(photoId: string): Promise<Uint8Array | null>;
  writeKept(photoId: string, bytes: Uint8Array): void;
  /** Ask `owner`'s mask component kinds for coverage again. */
  refresh(owner: Owner): void;
  /** Hear the open photo's own source arrive. */
  onSourceArrived(listener: (photoId: string) => void): () => void;
  /** Hear a cached file's download finish. */
  onFileReady(listener: (sha256: string) => void): () => void;
}

interface Made {
  mask: KeptMask;
  final: boolean;
}

interface PhotoEntry {
  /** keyOf(mask) → the mask, oldest first. */
  masks: Map<string, Made>;
  loading: Promise<void> | null;
}

const MAX_PHOTOS = 8;
/** The masks a photo holds and keeps, the newest. */
export const MAX_MASKS_PER_PHOTO = 4;

const keyOf = (mask: { sha256: string; rev: string }) => `${mask.sha256}|${mask.rev}`;

/** `made` held in `masks` as the newest, the oldest let go past the cap. */
function hold(masks: Map<string, Made>, made: Made): void {
  const key = keyOf(made.mask);
  masks.delete(key);
  masks.set(key, made);
  for (const old of masks.keys()) {
    if (masks.size <= MAX_MASKS_PER_PHOTO) break;
    masks.delete(old);
  }
}

const abortError = () => new DOMException("The mask was stopped.", "AbortError");

/** `work`'s answer, or an AbortError as soon as `signal` aborts: the work runs
 *  on for whoever asks next. */
function unlessAborted<T>(work: Promise<T>, signal: AbortSignal | undefined): Promise<T> {
  if (!signal) return work;
  if (signal.aborted) {
    work.catch(() => undefined);
    return Promise.reject(abortError());
  }
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(abortError());
    signal.addEventListener("abort", onAbort, { once: true });
    work.then(
      (value) => {
        signal.removeEventListener("abort", onAbort);
        resolve(value);
      },
      (error: unknown) => {
        signal.removeEventListener("abort", onAbort);
        reject(error);
      },
    );
  });
}

const copyOf = ({ mask, final }: Made): ImageModelMask => ({ width: mask.width, height: mask.height, data: mask.data.slice(), final });

export function createPhotoMasks(deps: PhotoMaskDeps) {
  const photos = new Map<string, PhotoEntry>();
  const jobs = new Map<string, Promise<Made | null>>();
  /** Each photo's writes in order, so a slower pack never lands over a newer one. */
  const writing = new Map<string, Promise<void>>();
  /** photo id → the extensions that got a mask made from its camera preview,
   *  or nothing because it had no frame yet. */
  const previewed = new Map<string, Map<string, Owner>>();
  /** model sha256 → the extensions that got nothing because their copy of its
   *  file wasn't downloaded. */
  const wanting = new Map<string, Map<string, Owner>>();
  /** photo id → how many times its own source has arrived. */
  const arrivals = new Map<string, number>();
  let stopListening: (() => void)[] = [];

  const note = (map: Map<string, Map<string, Owner>>, key: string, owner: Owner) => {
    const owners = map.get(key) ?? new Map<string, Owner>();
    owners.set(owner.id, owner);
    map.set(key, owners);
  };

  /** The photo whose data keeps `photo`'s masks: its original, for a copy
   *  whose original the catalogue still holds. */
  const homeOf = (photo: { id: string; copyOf?: string }): string => (photo.copyOf && deps.photo(photo.copyOf) ? photo.copyOf : photo.id);

  function listen(): void {
    if (stopListening.length) return;
    stopListening = [
      deps.onSourceArrived((photoId) => {
        arrivals.set(photoId, (arrivals.get(photoId) ?? 0) + 1);
        const photo = deps.photo(photoId);
        const entry = photo && photos.get(homeOf(photo));
        for (const [key, made] of entry?.masks ?? []) if (!made.final) entry?.masks.delete(key);
        const owners = previewed.get(photoId);
        previewed.delete(photoId);
        for (const owner of owners?.values() ?? []) deps.refresh(owner);
      }),
      deps.onFileReady((sha256) => {
        const owners = wanting.get(sha256);
        wanting.delete(sha256);
        for (const owner of owners?.values() ?? []) deps.refresh(owner);
      }),
    ];
  }

  function entryFor(photoId: string): PhotoEntry {
    let entry = photos.get(photoId);
    if (entry) photos.delete(photoId);
    else entry = { masks: new Map(), loading: null };
    photos.set(photoId, entry);
    for (const old of photos.keys()) {
      if (photos.size <= MAX_PHOTOS) break;
      photos.delete(old);
    }
    return entry;
  }

  async function loadKept(photoId: string, entry: PhotoEntry): Promise<void> {
    entry.loading ??= (async () => {
      try {
        await writing.get(photoId);
        const kept = await readKept(photoId);
        const held = [...entry.masks.values()];
        entry.masks.clear();
        for (const mask of kept) hold(entry.masks, { mask, final: true });
        for (const made of held) hold(entry.masks, made);
      } catch {
        // Nothing kept that can be read: the model makes it again.
      }
    })();
    await entry.loading;
  }

  async function readKept(photoId: string): Promise<KeptMask[]> {
    const bytes = await deps.readKept(photoId);
    return (bytes && (await unpackMasks(bytes))) || [];
  }

  /** Keep the photo's final masks: what it keeps already, then those held now,
   *  newest last. */
  function writeKept(photoId: string, entry: PhotoEntry): void {
    const write = (writing.get(photoId) ?? Promise.resolve())
      .then(async () => {
        const merged = new Map<string, Made>();
        for (const mask of await readKept(photoId).catch(() => [])) hold(merged, { mask, final: true });
        for (const made of (photos.get(photoId) ?? entry).masks.values()) if (made.final) hold(merged, made);
        if (merged.size > 0) deps.writeKept(photoId, await packMasks([...merged.values()].map((m) => m.mask)));
      })
      .catch(() => {
        // Kept in memory only.
      });
    writing.set(photoId, write);
    void write.then(() => {
      if (writing.get(photoId) === write) writing.delete(photoId);
    });
  }

  async function make(owner: Owner, photoId: string, home: string, model: CheckedModel, rev: string, entry: PhotoEntry): Promise<Made | null> {
    for (;;) {
      const arrived = arrivals.get(photoId) ?? 0;
      const frame = await deps.frame(photoId);
      if (!frame) {
        note(previewed, photoId, owner);
        return null;
      }
      const raster = await deps.run(model, () => deps.loadFile(owner, model), frame);
      if (!frame.final && (arrivals.get(photoId) ?? 0) !== arrived) continue;
      const made: Made = { mask: { sha256: model.sha256, rev, ...raster }, final: frame.final };
      const live = photos.get(home) ?? entry;
      hold(live.masks, made);
      if (made.final) writeKept(home, live);
      return made;
    }
  }

  async function find(owner: Owner, photoId: string, model: CheckedModel): Promise<Made | null> {
    const photo = deps.photo(photoId);
    if (!photo) return null;
    const rev = maskRev(model, sourceKeyOf(photo));
    const home = homeOf(photo);
    const entry = entryFor(home);
    await loadKept(home, entry);
    const hit = entry.masks.get(keyOf({ sha256: model.sha256, rev }));
    if (hit) {
      hold(entry.masks, hit);
      return hit;
    }

    const key = `${home}|${rev}`;
    const running = jobs.get(key);
    if (running) return running;
    if ((await deps.fileStatus(owner, model)) !== "ready") {
      note(wanting, model.sha256, owner);
      return null;
    }
    const again = jobs.get(key);
    if (again) return again;
    const job = make(owner, photoId, home, model, rev, entry).finally(() => jobs.delete(key));
    jobs.set(key, job);
    return job;
  }

  return {
    /** See ImageModelsAPI.photoMask. */
    async photoMask(owner: Owner, photoId: string, spec: ImageModelSpec, options: { signal?: AbortSignal } = {}): Promise<ImageModelMask | null> {
      const model = checkedModel(spec);
      if (options.signal?.aborted) throw abortError();
      listen();
      const made = await unlessAborted(find(owner, photoId, model), options.signal);
      if (!made) return null;
      if (!made.final) note(previewed, photoId, owner);
      return copyOf(made);
    },

    /** Forget everything held, and stop listening: for tests and teardown. */
    reset(): void {
      for (const stop of stopListening) stop();
      stopListening = [];
      photos.clear();
      jobs.clear();
      previewed.clear();
      wanting.clear();
      arrivals.clear();
    },
  };
}
