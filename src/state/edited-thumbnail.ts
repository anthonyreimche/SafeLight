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
//
// Extensions may then finish the drawn preview (finish-preview.ts), such as one
// whose look is made by a program rather than a render stage.

import type { CatalogPhoto, DevelopParams } from "@/catalog/types";
import { NEUTRAL_TEMPERATURE_K } from "@/catalog/types";
import { editFingerprint } from "@/catalog/edit-fingerprint";
import { loadSavedEdit } from "@/catalog/edit-params";
import { historyCursor } from "@/catalog/history-cursor";
import { getRenderBridge, needStageVariants, type RenderBridge } from "@/rendering/render-bridge";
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
import { dropFinish, finishPreview, type FinishOutcome } from "./finish-preview";
import { lacksDrawablePart, undrawableParts } from "./drawn-without";
import { isFinished, lackingName, onFinishedTurned } from "./finished-name";
import { previewParts } from "./finished-preview";
import { frameCropFor, framedPreviewEdit, previewNamesEdit, wholeFrame } from "./framed-preview";
import { PREVIEW_JPEG_QUALITY } from "./preview-picture";
import { renderBag } from "./render-look";

// Cap for the thumb renderer's resident source — small enough to stay cheap, with
// headroom above thumbMaxEdge (max 960) so a tight crop still resolves.
const THUMB_SOURCE_MAX_EDGE = 1280;

// A preview an extension finishes sooner than this replaces the old one in one
// step; past it, the preview shows without the extension's part meanwhile. One
// that shows an earlier edit with that part stays longer: a frame that went and
// came back with every pause in the editing would flicker in the Filmstrip.
const UNFINISHED_AFTER_MS = 2000;
const FINISHED_KEPT_MS = 10_000;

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
  dropFinish(photoId);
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

onFinishedTurned(refreshStoredThumbnails);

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
    if (!force && previewNamesEdit(photo, params, paramBag)) return;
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
  await withVariants(frameStageBag(params, drawnBag, photoId), () =>
    renderAndStore(photo, params, asShotTemperature, paramBag, drawnBag, leaving),
  );
}

/** `draw` with the stage texture variants `bag` names held, or null, with the
 *  reason in the console, when one can't be had. */
async function withVariants<T>(bag: Record<string, unknown>, draw: () => Promise<T>): Promise<T | null> {
  const needed = needStageVariants(bag, { worker: true });
  const lease = needed && (await needed);
  try {
    if (!lease?.failure) return await draw();
    console.warn(`[render] ${lease.failure}`);
    return null;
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
  const look = { asShotTemperature, maxEdge, bag };
  const undrawable = () => undrawableParts(params, paramBag ?? {}, asShotTemperature);
  const lacking = undrawable();

  const blob = await drawPreview(bridge, photo, { ...look, params: drawn, encoding: { quality: PREVIEW_JPEG_QUALITY } });
  if (!blob) return;

  // An extension may stop or start meanwhile: the preview then lacks its part, as
  // far as can be told, and one that is back already has it drawn again.
  const store = async (preview: Blob, shows: string) => {
    const name = lackingName(shows, [...new Set([...lacking, ...undrawable()])].sort());
    const outcome = await storePreview(photo, preview, name, storage, leaving);
    return outcome ?? (!leaving && lacksDrawablePart(name) ? "outdated" : undefined);
  };
  if (previewParts(photoId, params, paramBag ?? {}).length === 0) {
    if ((await store(blob, previewEdit)) === "outdated") await run(photoId, params, asShotTemperature, paramBag);
    return;
  }

  const finishing = finishPreview({
    photo,
    params,
    paramBag: paramBag ?? {},
    maxEdge,
    leaving: leaving !== undefined,
    draw: () => withVariants(bag, () => drawPreview(bridge, photo, { ...look, params, encoding: { lossless: true } })),
    wanted: () => leaving !== undefined || catalogStorage() === storage,
  });
  const patience = isFinished(photo.previewEdit) ? FINISHED_KEPT_MS : UNFINISHED_AFTER_MS;
  const stored = storeFinished(finishing, blob, previewEdit, patience, async (preview, shows) => {
    if ((await store(preview, shows)) === "outdated") void regenerateEditedThumbnail(photoId, params, asShotTemperature, paramBag);
  });
  // The next edit's preview doesn't wait for this one to be finished.
  if (leaving) await stored;
  else stored.catch((error) => console.warn(`[edited-thumbnail] couldn't store the preview of ${photoId}:`, error));
}

interface PreviewLook {
  params: DevelopParams;
  asShotTemperature: number;
  maxEdge: number;
  bag: Record<string, unknown>;
  encoding: { quality: number } | { lossless: true };
}

/** `photo` drawn with `look` from the best source that can be had, or null for
 *  none: the grid then keeps the preview it has. */
async function drawPreview(bridge: RenderBridge, photo: CatalogPhoto, look: PreviewLook): Promise<Blob | null> {
  const key = photoSourceKey(photo);

  // 1) Render from the viewport's scene-linear source if it's already resident in
  //    the thumb renderer (every commit after the first). Matches the viewport
  //    tone exactly (base curve applied via the cached source's render state).
  const resident = await renderFromSource(bridge, key, look);
  if (resident) return resident;

  // 2) First commit for this photo: decode (warm cache while editing, so the RAW
  //    fast path returns the float16 preview in ~50ms — no libraw), upload a capped
  //    copy into the thumb renderer once, then render from it. A preview the load
  //    fell back on is rendered from once instead (standsForPhoto), and the stored
  //    preview not at all (isStoredPreview): the grid keeps it as it is until the
  //    photo's original can be read.
  const decoded = await loadPhotoImage(photo, {
    background: true,
    repeatable: true,
    ...convertedTargetEdge(photo, THUMB_SOURCE_MAX_EDGE),
  });
  if (decoded?.kind === "bitmap" && isStoredPreview(decoded)) {
    decoded.bitmap.close();
    return null;
  }
  if (decoded) {
    const image =
      decoded.kind === "bitmap"
        ? { kind: "bitmap" as const, bitmap: decoded.bitmap }
        : decoded;
    let drawn: Blob | null;
    if (standsForPhoto(decoded)) {
      bridge.uploadSource(
        "thumb",
        key,
        image,
        THUMB_SOURCE_MAX_EDGE,
        decoded.kind === "float" ? decoded.isFallbackPreview : false,
      );
      drawn = await renderFromSource(bridge, key, look);
    } else {
      drawn = await renderOnce(bridge, image, look);
    }
    if (drawn) return drawn;
  }

  // 3) Last resort: the in-memory camera JPEG preview. Flatter than the viewport,
  //    but better than leaving the grid stale if the source can't be obtained. One
  //    that already shows an edit would get the edit twice.
  if (photo.thumbnailBlob && photo.previewEdit === undefined) {
    try {
      const bitmap = await createImageBitmap(photo.thumbnailBlob);
      return await renderOnce(bridge, { kind: "bitmap", bitmap }, look);
    } catch {
      // A preview that can't be decoded must not lose the existing one.
    }
  }
  return null;
}

const LATE = Symbol("late");

/** Stores the preview extensions are finishing once it is done. `plain`, the one
 *  drawn without them, is stored in its place when they have no part in it after
 *  all, and meanwhile when they take longer than `patience` ms. */
async function storeFinished(
  finishing: Promise<FinishOutcome>,
  plain: Blob,
  plainEdit: string,
  patience: number,
  store: (preview: Blob, previewEdit: string) => Promise<void>,
): Promise<void> {
  let clock: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<typeof LATE>((resolve) => {
    clock = setTimeout(() => resolve(LATE), patience);
  });
  const first = await Promise.race([finishing, late]);
  clearTimeout(clock);
  if (first === LATE) await store(plain, plainEdit);
  const finished = await finishing;
  if (finished === "dropped") return;
  if (finished) await store(finished.blob, finished.previewEdit);
  else if (first !== LATE) await store(plain, plainEdit);
}

/** Puts `blob`, drawn from `photo`, in the catalogue as its preview, naming the
 *  edit it shows. "outdated" when the photo or its file was turned or read again
 *  since: it has to be drawn from the photo as it is now. */
async function storePreview(
  photo: CatalogPhoto,
  blob: Blob,
  previewEdit: string,
  storage: CatalogStorage,
  leaving?: LeftPhoto,
): Promise<"outdated" | void> {
  const photoId = photo.id;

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
  if (outdated(current)) return "outdated";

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
    return "outdated";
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
  bridge: RenderBridge,
  image: Parameters<RenderBridge["renderThumbnailAsync"]>[0]["image"],
  { params, asShotTemperature, maxEdge, bag, encoding }: PreviewLook,
): Promise<Blob | null> {
  try {
    return await bridge.renderThumbnailAsync({
      requestId: `edit-thumb-once-${++reqSeq}`,
      image,
      params,
      asShotTemperature,
      maxEdge,
      ...encoding,
      contributedParams: bag,
    });
  } catch {
    return null;
  }
}

// Render a thumbnail from a source resident in the thumb renderer's cache.
// Resolves null on a cache miss (caller uploads the source and retries) or a
// render failure (caller falls back), so it never throws.
function renderFromSource(
  bridge: RenderBridge,
  key: string,
  { params, asShotTemperature, maxEdge, bag, encoding }: PreviewLook,
): Promise<Blob | null> {
  return bridge.renderThumbnailFromSource({
    requestId: `edit-thumb-${key}-${++reqSeq}`,
    key,
    params,
    asShotTemperature,
    maxEdge,
    ...encoding,
    contributedParams: bag,
    preview: true,
  });
}
