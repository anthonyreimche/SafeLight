// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Regenerate one photo's grid thumbnail after its edit changes (a Develop
// commit, or a Library write such as Paste Settings), so the Library reflects it.
//
// Deliberately narrow in scope (see feedback-plain-grid-thumbnails): the old
// `useEditedThumbnails` pump re-rendered *every* edited photo through the GPU on
// folder open, decoding each on a cache miss. That was removed. This touches only
// the photos whose edit just changed.
//
// To make the thumbnail MATCH the Develop viewport (not the flatter camera JPEG),
// it renders from the same scene-linear source the viewport uses (cached RAW
// preview -> base curve applied), via the thumb renderer's resident source cache:
// the source is uploaded once per photo (capped small), then every later commit
// is a cheap render-from-source (no decode, no per-commit transfer, full frame,
// zoom-independent). Falls back to the in-memory camera JPEG only if that source
// can't be obtained. The folder-wide pass is not reintroduced.

import type { CatalogPhoto, DevelopParams } from "@/catalog/types";
import { NEUTRAL_TEMPERATURE_K } from "@/catalog/types";
import { editFingerprint } from "@/catalog/edit-fingerprint";
import { loadSavedEdit } from "@/catalog/edit-params";
import { historyCursor } from "@/catalog/history-cursor";
import { getRenderBridge, needStageVariants } from "@/rendering/render-bridge";
import { frameStageBag } from "@/rendering/stage-bag";
import { loadPhotoImage, photoSourceKey } from "@/catalog/load-image";
import { convertedTargetEdge } from "@/catalog/input-profiles";
import { getSettings } from "@/state/settings-store";
import { catalogStorage, type CatalogStorage } from "@/catalog/storage";
import { hasLiveView, liveSourceIsFinal } from "@/rendering/render-bridge/live-status";
import { isRawFile } from "@/raw/raw-preview";
import { extensionsStarting } from "@/extensions/startup";
import { settlePendingMetadata } from "@/modules/library/import-passes";
import { useCatalogStore } from "./catalog-store";
import { useDevelopStore } from "./develop-store";
import { noteRecentPreview } from "@/project/recent-edits";
import { isStoredPreview, standsForPhoto } from "./fallback-rules";
import { frameCropFor, framedPreviewEdit, wantedPreviewEdit, wholeFrame } from "./framed-preview";
import { renderBag } from "./render-look";

// Cap for the thumb renderer's resident source — small enough to stay cheap, with
// headroom above thumbMaxEdge (max 960) so a tight crop still resolves.
const THUMB_SOURCE_MAX_EDGE = 1280;

let reqSeq = 0;
// Per-photo coalescing: while one regen is in flight, a newer commit overwrites
// the pending params and re-runs once at the end — so rapid edits collapse to a
// single trailing render that reflects the latest committed look.
const inFlight = new Set<string>();
const pending = new Map<
  string,
  {
    params: DevelopParams;
    asShotTemperature: number;
    paramBag?: Record<string, unknown>;
    leaving?: LeftPhoto;
    waiters: (() => void)[];
  }
>();

/** A photo committed as its project is left: the photo as it stood and the
 *  catalogue it was in, both gone from the stores by the time the render ends. */
export interface LeftPhoto {
  photo: CatalogPhoto;
  storage: CatalogStorage;
}

/** Re-render and persist the grid thumbnail for a just-committed edit. The
 *  worker's thumb renderer carries the live stages / pipeline / param bag for the
 *  ACTIVE photo, so a commit to a different photo (batch sync/reset/auto) must
 *  pass that photo's own `paramBag` — otherwise the active photo's extension
 *  stage params bleed into the rendered thumbnail. `params` is the freshly
 *  committed look. `leaving` names the photo and catalogue of a project being left;
 *  the preview is then stored there and shown nowhere. Fire and forget — never
 *  blocks the commit; the promise, which never rejects, is for the caller that
 *  must wait for the preview to be stored. */
export function regenerateEditedThumbnail(
  photoId: string,
  params: DevelopParams,
  asShotTemperature: number,
  paramBag?: Record<string, unknown>,
  leaving?: LeftPhoto,
): Promise<void> {
  if (inFlight.has(photoId)) {
    return new Promise((resolve) => {
      const waiters = pending.get(photoId)?.waiters ?? [];
      pending.set(photoId, { params, asShotTemperature, paramBag, leaving, waiters: [...waiters, resolve] });
    });
  }
  inFlight.add(photoId);
  // Fire and forget means *contained*: a failed render (worker gone, disk write
  // refused) must not escape as an unhandled rejection, and must still release
  // the photo so the next commit regenerates.
  return run(photoId, params, asShotTemperature, paramBag, leaving)
    .catch(() => {})
    .finally(() => {
      inFlight.delete(photoId);
      const next = pending.get(photoId);
      if (next) {
        pending.delete(photoId);
        void regenerateEditedThumbnail(
          photoId,
          next.params,
          next.asShotTemperature,
          next.paramBag,
          next.leaving,
        ).then(() => next.waiters.forEach((resolve) => resolve()));
      }
    });
}

// Each refresh may decode its photo's original: two at a time keeps a paste onto
// a large selection from stalling Develop behind it.
const REFRESH_CONCURRENCY = 2;
// Photos waiting for a refresh, in the order asked. A photo asked for again
// before its turn keeps its place and is drawn once.
const refreshQueue = new Set<string>();
let refreshing = 0;
// Queued photos to draw even when their preview names their saved edit,
// with the bag-key prefixes their edit must hold to be drawn at all.
const forced = new Map<string, readonly string[] | null>();

/** Draw again, in the background, the grid previews of photos whose stored edit
 *  changed outside Develop (Paste Settings, Update processing, an extension's
 *  write). Each is drawn from its saved edit as read when its turn comes; a
 *  preview that already shows that edit, and a photo the catalogue no longer
 *  holds, are left. */
export function refreshStoredThumbnails(
  ids: readonly string[],
  /** `force`: draw even a preview that names the saved edit, as when the
   *  version of a stage changed (#332); then only photos whose edit holds a
   *  bag key starting with one of `bagPrefixes`, when given. */
  options: { force?: boolean; bagPrefixes?: readonly string[] } = {},
): void {
  for (const id of ids) {
    refreshQueue.add(id);
    if (options.force) forced.set(id, options.bagPrefixes ?? null);
  }
  while (refreshing < REFRESH_CONCURRENCY && refreshQueue.size > 0) {
    const [photoId] = refreshQueue;
    refreshQueue.delete(photoId);
    const force = forced.has(photoId);
    const prefixes = forced.get(photoId) ?? null;
    forced.delete(photoId);
    refreshing++;
    void refreshStored(photoId, force, prefixes).finally(() => {
      refreshing--;
      refreshStoredThumbnails([]);
    });
  }
}

const DECODE_CHECK_MS = 500;
const DECODE_MAX_WAIT_MS = 30_000;

/** Resolves once Develop, if it has the RAW `photoId` open, draws it from its own
 *  decode: background work passes over a file being decoded, and the preview would be
 *  drawn over the camera's instead. Each check comes after a wait, since the view takes
 *  a moment to begin loading a photo whose file changed. */
async function openDecodeSettled(photoId: string): Promise<void> {
  const loading = () =>
    useDevelopStore.getState().photoId === photoId && hasLiveView() && !liveSourceIsFinal();
  const until = performance.now() + DECODE_MAX_WAIT_MS;
  do await new Promise((resolve) => setTimeout(resolve, DECODE_CHECK_MS));
  while (loading() && performance.now() < until);
}

/** Draw the grid preview of a photo with its edit again, in the background, once
 *  one built from its file, without the edit, took its place. One without an
 *  edit, or back at its Original, keeps the preview from the file. */
export async function redrawEditedPreview(photoId: string): Promise<void> {
  try {
    const edit = await catalogStorage().getEditState(photoId);
    if (!edit || historyCursor(edit.currentIndex, edit.stack.length) === 0) return;
    const photo = useCatalogStore.getState().photos.find((p) => p.id === photoId);
    if (photo && isRawFile({ name: photo.filename } as File)) await openDecodeSettled(photoId);
    refreshStoredThumbnails([photoId]);
  } catch (error) {
    console.warn(`[edited-thumbnail] couldn't read the edit of ${photoId}:`, error);
  }
}

async function refreshStored(
  photoId: string,
  force = false,
  prefixes: readonly string[] | null = null,
): Promise<void> {
  // A RAW's import may have left its as-shot white balance to be read later.
  await settlePendingMetadata([photoId]);
  const photo = useCatalogStore.getState().photos.find((p) => p.id === photoId);
  if (!photo) return;
  const asShot = photo.exif.colorTemperature ?? NEUTRAL_TEMPERATURE_K;
  try {
    const { params, paramBag } = await loadSavedEdit(photoId, asShot);
    if (prefixes && !Object.keys(paramBag).some((k) => prefixes.some((p) => k.startsWith(p)))) return;
    if (!force && photo.previewEdit === wantedPreviewEdit(params, paramBag)) return;
    await regenerateEditedThumbnail(photoId, params, asShot, paramBag);
  } catch (error) {
    console.warn(`[edited-thumbnail] couldn't read the edit of ${photoId}:`, error);
  }
}

/** renderAndStore, with the bag the edit draws as a render outside Develop
 *  draws it (render-look.ts), once the stage texture variants made on demand
 *  that the frame's bag names (its photo's own per-photo variants among them)
 *  are held, and held across every source it tries: the grid keeps its
 *  preview, and nothing is decoded, when one can't be had. */
async function run(
  photoId: string,
  params: DevelopParams,
  asShotTemperature: number,
  paramBag?: Record<string, unknown>,
  leaving?: LeftPhoto,
): Promise<void> {
  // Without them it would name an edit it doesn't show, and stay.
  const starting = extensionsStarting();
  if (starting && !(await starting)) return;
  const photo = leaving?.photo ?? useCatalogStore.getState().photos.find((p) => p.id === photoId);
  if (!photo) return;
  const drawnBag = await renderBag(photo, paramBag ?? {});
  const needed = needStageVariants(frameStageBag(params, drawnBag, photoId), { worker: true });
  const lease = needed && (await needed);
  try {
    if (lease?.failure) {
      console.warn(`[render] ${lease.failure}`);
      return;
    }
    await renderAndStore(photo, params, asShotTemperature, paramBag, drawnBag, leaving);
  } finally {
    lease?.release();
  }
}

/** Draws `photo`'s preview with `drawnBag` and stores it, named by the edit
 *  of `params` and `paramBag`. */
async function renderAndStore(
  photo: CatalogPhoto,
  params: DevelopParams,
  asShotTemperature: number,
  paramBag: Record<string, unknown> | undefined,
  drawnBag: Record<string, unknown>,
  leaving?: LeftPhoto,
): Promise<void> {
  const photoId = photo.id;
  // The project this render belongs to: one opened meanwhile takes none of it.
  const storage = leaving?.storage ?? catalogStorage();

  const bridge = getRenderBridge();
  await bridge.ready;
  // No renderer to draw it: the grid keeps the preview it has.
  if (bridge.availability === "failed") return;

  const maxEdge = getSettings().thumbMaxEdge;
  const key = photoSourceKey(photo);
  // The thumb renderer draws a bag it is handed in place of its own, so it is the
  // whole bag the edit draws with, as Develop draws it; an edit without one draws
  // its params alone, never the bag another photo left in the renderer.
  const bag = frameStageBag(params, drawnBag, photoId);
  // Preferences ▸ Library ▸ Cropped photos: the whole frame, with the crop marked
  // over it in the grid (framed-preview.ts). The preview is named by the edit it
  // shows either way, and by the crop it marks.
  const frameCrop = frameCropFor(params);
  const drawn = frameCrop ? wholeFrame(params) : params;
  const fingerprint = editFingerprint(params, paramBag ?? {});
  const previewEdit = frameCrop ? framedPreviewEdit(fingerprint, frameCrop) : fingerprint;

  // 1) Render from the viewport's scene-linear source if it's already resident in
  //    the thumb renderer (every commit after the first). Matches the viewport
  //    tone exactly (base curve applied via the cached source's render state).
  let blob = await renderFromSource(bridge, key, drawn, asShotTemperature, maxEdge, bag);

  // 2) First commit for this photo: decode (warm cache while editing, so the RAW
  //    fast path returns the float16 preview in ~50ms — no libraw), upload a capped
  //    copy into the thumb renderer once, then render from it. A preview the load
  //    fell back on is rendered from once instead (standsForPhoto), and the stored
  //    preview not at all (isStoredPreview): the grid keeps it as it is until the
  //    photo's original can be read.
  if (!blob) {
    const decoded = await loadPhotoImage(photo, {
      background: true,
      repeatable: true,
      ...convertedTargetEdge(photo, THUMB_SOURCE_MAX_EDGE),
    });
    if (decoded?.kind === "bitmap" && isStoredPreview(decoded)) {
      decoded.bitmap.close();
      return;
    }
    if (decoded) {
      const image =
        decoded.kind === "bitmap"
          ? { kind: "bitmap" as const, bitmap: decoded.bitmap }
          : decoded;
      if (standsForPhoto(decoded)) {
        bridge.uploadSource(
          "thumb",
          key,
          image,
          THUMB_SOURCE_MAX_EDGE,
          decoded.kind === "float" ? decoded.isFallbackPreview : false,
        );
        blob = await renderFromSource(bridge, key, drawn, asShotTemperature, maxEdge, bag);
      } else {
        blob = await renderOnce(bridge, image, drawn, asShotTemperature, maxEdge, bag);
      }
    }
  }

  // 3) Last resort: the in-memory camera JPEG preview. Flatter than the viewport,
  //    but better than leaving the grid stale if the source can't be obtained. One
  //    that already shows an edit would get the edit twice.
  if (!blob && photo.thumbnailBlob && photo.previewEdit === undefined) {
    try {
      const bitmap = await createImageBitmap(photo.thumbnailBlob);
      const image = { kind: "bitmap" as const, bitmap };
      blob = await renderOnce(bridge, image, drawn, asShotTemperature, maxEdge, bag);
    } catch {
      // A preview that can't be decoded must not lose the existing one.
    }
  }

  if (!blob) return;

  // No store shows a left project's photo: its preview goes to the catalogue alone.
  // Built on the record the catalogue holds now: the snapshot taken at close would
  // revert what another window changed since.
  if (leaving) {
    const held = storage.heldPhoto ? storage.heldPhoto(photoId) : photo;
    if (!held) return;
    await storage.putPhoto({
      ...held,
      thumbnailBlob: blob,
      previewEdit,
    });
    return;
  }

  // The photo may have been removed (or the project closed) while rendering.
  const current = useCatalogStore.getState().photos.find((p) => p.id === photoId);
  if (!current || catalogStorage() !== storage) return;
  // A preview rendered before the photo was turned shows it the old way round, and one
  // rendered before its file was read again shows the file as it was, so it is rendered
  // again from the photo as it is now. The same goes for either happening while it was
  // being stored: their own write lands after it. A photo saved with no rotation is
  // unturned.
  const outdated = (now: CatalogPhoto | undefined) =>
    now !== undefined &&
    ((now.rotation ?? 0) !== (photo.rotation ?? 0) || now.fileRevision !== photo.fileRevision);
  if (outdated(current)) return run(photoId, params, asShotTemperature, paramBag);

  const updated = {
    ...current,
    thumbnailBlob: blob,
    thumbnailUrl: URL.createObjectURL(blob),
    previewEdit,
  };
  await storage.putPhoto(updated); // persists, and writes <id>.jpg when previews are stored
  if (catalogStorage() !== storage) {
    URL.revokeObjectURL(updated.thumbnailUrl);
    return;
  }
  if (outdated(useCatalogStore.getState().photos.find((p) => p.id === photoId))) {
    URL.revokeObjectURL(updated.thumbnailUrl);
    return run(photoId, params, asShotTemperature, paramBag);
  }
  // Only the preview and the edit it shows go onto the photo as the store holds it
  // after the write. mergeRebuiltPhoto revokes the superseded object URL and
  // broadcasts catalog-change: the grid cell here repaints, and every other window
  // reloads the photo's preview (use-window-sync): the new <id>.jpg, or one built
  // from the file where previews aren't stored.
  const { thumbnailBlob, thumbnailUrl } = updated;
  useCatalogStore
    .getState()
    .mergeRebuiltPhoto(photoId, { thumbnailBlob, thumbnailUrl, previewEdit });
  void noteRecentPreview(photoId, thumbnailBlob);
}

// Render a thumbnail from `image` without keeping it in the thumb renderer's
// cache. Resolves null on a render failure, so it never throws: the existing
// preview stays.
async function renderOnce(
  bridge: ReturnType<typeof getRenderBridge>,
  image: Parameters<ReturnType<typeof getRenderBridge>["renderThumbnailAsync"]>[0]["image"],
  params: DevelopParams,
  asShotTemperature: number,
  maxEdge: number,
  paramBag?: Record<string, unknown>,
): Promise<Blob | null> {
  try {
    return await bridge.renderThumbnailAsync({
      requestId: `edit-thumb-once-${++reqSeq}`,
      image,
      params,
      asShotTemperature,
      maxEdge,
      quality: 0.8,
      contributedParams: paramBag,
    });
  } catch {
    return null;
  }
}

// Render a thumbnail from a source resident in the thumb renderer's cache.
// Resolves null on a cache miss (caller uploads the source and retries) or a
// render failure (caller falls back), so it never throws.
function renderFromSource(
  bridge: ReturnType<typeof getRenderBridge>,
  key: string,
  params: DevelopParams,
  asShotTemperature: number,
  maxEdge: number,
  paramBag?: Record<string, unknown>,
): Promise<Blob | null> {
  return bridge.renderThumbnailFromSource({
    requestId: `edit-thumb-${key}-${++reqSeq}`,
    key,
    params,
    asShotTemperature,
    maxEdge,
    quality: 0.8,
    contributedParams: paramBag,
    preview: true,
  });
}
