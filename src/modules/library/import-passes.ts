// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The background passes over photos already in the catalogue: repair of missing
// previews, pending libraw metadata, preview rebuild and re-import from disk.

import type { CatalogPhoto, ExifData } from "@/catalog/types";
import { EXIF_HEAD_BYTES, EXIF_READER, parseExif, parseExifDate, parseXmp } from "@/catalog/exif";
import {
  bakeFor,
  bakeRotation,
  manualRotation,
  normalizeRotation,
  orientationToRotation,
} from "@/catalog/orient";
import { hashContents, nextFileRevision, resizedRevision, writtenSince } from "@/catalog/file-revision";
import {
  CURRENT_FILE_READING,
  hasFileReading,
  leavesTurnUnsaid,
  LEGACY_FILE_READING,
  rawReadsAnew,
  readsOwnCodes,
} from "@/catalog/file-reading";
import { withoutStandIn } from "@/catalog/decode-learned";
import { decodedByCurrent, decoderReadsAnew } from "@/catalog/decoded-as";
import { officialDecoderComing } from "@/catalog/official-decoders";
import { factsOf, readPicture } from "@/catalog/file-types";
import { writeInTurn } from "@/catalog/edit-writes";
import { losesAt8Bits } from "@/raw/file-probe";
import { isRawFile } from "@/raw/raw-preview";
import type { DecodeRequest } from "@/raw/decode-request";
import { deletePhotoDecodes, unsupportedByEvery } from "@/raw/photo-cache-key";
import { getSettings } from "@/state/settings-store";
import { photoById, useCatalogStore, type RebuiltChange } from "@/state/catalog-store";
import { catalogStorage, type PutOptions } from "@/catalog/storage";
import { createThumbnail } from "./import-thumb-task";
import {
  catalogSize,
  decodeImportBitmap,
  rawBytesOf,
  readRawMetadata,
  storable,
  turned,
  type Size,
} from "./import-decode";
import { decodeFailureReason, mimeTypeFromName } from "./import-record";
import { isSourceFile, sourceItemOf } from "@/project/library-sources";
import { partsOf, readFileSlice } from "@/project/native-fs";
import { baselineExposureFor } from "@/rendering/baseline-tone";

/** Store what a repair, rebuild or re-import worked out for `photo`, on the photo
 *  as the catalogue holds it once the decode is done. The decode takes a while, and
 *  the photo may have been rated or changed meanwhile, here or in another window;
 *  those changes stay. Nothing is stored for a photo that left the catalogue, nor a
 *  preview built for a turn the photo no longer has. Resolves with what was
 *  stored and the fields that changed, or null. Only those fields are for the
 *  catalogue to take on (mergeRebuiltPhoto): the photo may change again while the
 *  preview is written. A preview built here comes from the file, so it shows no
 *  edit: an edited one it replaces no longer counts as the photo's look. */
/** For passes that run unasked over the whole catalogue: a lost save leaves the
 *  pending mark or the missing size, so a later open runs the pass again. What the
 *  user asks for (rebuild, reimport) saves on the normal cadence. */
const DERIVED_AGAIN: PutOptions = { lazy: true };

async function storeOnCurrent(
  photo: CatalogPhoto,
  change: Omit<RebuiltChange, "thumbnailUrl" | "previewEdit">,
  save: PutOptions = {},
): Promise<{ photo: CatalogPhoto; change: RebuiltChange } | null> {
  const current = photoById(useCatalogStore.getState().photos, photo.id);
  if (!current) return null;
  if (change.thumbnailBlob && current.rotation !== photo.rotation) return null;
  const changed: RebuiltChange = changedFields(change, current);
  if (change.thumbnailBlob) {
    changed.thumbnailUrl = URL.createObjectURL(change.thumbnailBlob);
    if (current.previewEdit !== undefined) changed.previewEdit = undefined;
  }
  const updated: CatalogPhoto = { ...current, ...changed };
  try {
    await catalogStorage().putPhoto(updated, save); // writes the preview + persists
  } catch (error) {
    if (changed.thumbnailUrl) URL.revokeObjectURL(changed.thumbnailUrl);
    throw error;
  }
  if (!photoById(useCatalogStore.getState().photos, photo.id)) {
    if (changed.thumbnailUrl) URL.revokeObjectURL(changed.thumbnailUrl);
    return null;
  }
  return { photo: updated, change: changed };
}

/** The fields of `change` whose values differ from `photo`'s. */
function changedFields<T extends object>(change: T, photo: T): Partial<T> {
  const changed: Partial<T> = {};
  for (const key in change) if (change[key] !== photo[key]) changed[key] = change[key];
  return changed;
}

/**
 * Retry building previews for records imported without one (width 0). Updates
 * each in place — same id, so ratings/edits are untouched — writes its grid
 * preview, persists, and hands `onRepaired` the fields it changed so the live
 * grid refreshes. Records that still can't decode are left as-is and retried on
 * a later open. A RAW the decoder has failed on for good (see raw-cache.ts)
 * would only fail again, so it is left alone until a Reimport.
 * Sequential + fire-and-forget, like the RAW pre-decode. `signal` belongs to
 * the project: once the user leaves it, the pass reads and stores no more. A
 * library source's photos are left to the grid, which reads their previews
 * from the source as they come into view.
 */
export async function repairMissingPreviews(
  photos: CatalogPhoto[],
  onRepaired?: (photo: CatalogPhoto, change: RebuiltChange) => void,
  signal?: AbortSignal,
): Promise<void> {
  const request: DecodeRequest = { background: true, signal };
  const todo = photos.filter((p) => p.fileHandle && p.width === 0 && !isSourceFile(p.fileHandle));
  for (const photo of todo) {
    if (signal?.aborted) return;
    try {
      const raw = isRawFile({ name: photo.filename } as File);
      if (raw && (await unsupportedByEvery(photo))) continue;
      // Never shown, so it has no older reading whose look it must keep.
      const unread = photo.fileReading === undefined && hasFileReading(photo.filename);
      const file = await readPicture(photo.fileHandle!, signal);
      if (signal?.aborted) return;
      const bytes = await rawBytesOf(file);
      const decoded = storable(
        await decodeImportBitmap(
          file, photo.exif.orientation, request, undefined, photo.relPath, bytes, unread || readsOwnCodes(photo),
        ),
      );
      if (!decoded) continue; // still can't — try again next open
      if (signal?.aborted) {
        decoded.bitmap.close();
        return;
      }
      const rawMeta = await readRawMetadata(file, request, bytes);

      const { bitmap, oriented } = decoded;
      // Keep the photo's canonical rotation (EXIF + manual). The thumbnail only
      // needs to bake whatever this decode hasn't already applied: when the
      // decoder pre-oriented the pixels, subtract the EXIF portion so only the
      // manual rotation is baked.
      const { rotation, manual, bake } = bakeFor(photo, oriented);
      let thumb: Blob;
      let width: number;
      let height: number;
      try {
        thumb = await createThumbnail(bitmap, bake, getSettings().thumbMaxEdge);
        ({ width, height } = catalogSize(rawMeta?.frame, manual, decoded, bake));
      } finally {
        bitmap.close();
      }
      if (signal?.aborted) return;

      const updated = await storeOnCurrent(photo, {
        thumbnailBlob: thumb,
        width,
        height,
        rotation,
        decodeError: undefined, // a preview built this time — clear the marker
        ...(unread ? { fileReading: CURRENT_FILE_READING } : {}),
      }, DERIVED_AGAIN);
      if (updated) onRepaired?.(updated.photo, updated.change);

      await new Promise<void>((res) => setTimeout(res, 0));
    } catch {
      // One failure shouldn't stop the rest.
    }
  }
}

/** What an import that read no EXIF from a photo's file missed, under what the
 *  photo knows by now. Two things would change how it shows, so they stay out: an
 *  orientation, which its stored preview wasn't turned by (a re-import takes it),
 *  and its maker's exposure offset, for a photo decoded without a camera match. */
function withMissedExif(known: ExifData, { orientation: _, ...read }: ExifData): ExifData {
  const exif = { ...read, ...known };
  const offset = (e: ExifData) => baselineExposureFor(e.cameraMake, e.cameraModel);
  if (known.baselineExposure === null && offset(exif) !== offset(known)) {
    exif.baselineExposure = offset(known);
  }
  return exif;
}

/**
 * Read the EXIF of each RAW in the catalogue without a capture time again, from
 * the parts of its file that hold it: an earlier version couldn't read some cameras' files.
 * The capture time, the camera and what else the photo lacks are stored on it,
 * and `onRead` is handed the fields that changed; its preview isn't touched. A
 * file that gives no capture time is marked, so later opens leave it alone; one
 * that can't be read now is tried again at the next open. Sequential background
 * work, stopped by the project's `signal`, like repairMissingPreviews. A photo
 * whose metadata is still pending waits for a later open, as readPendingMetadata
 * writes its exif too.
 */
export async function readMissingCaptureTimes(
  photos: CatalogPhoto[],
  onRead?: (photo: CatalogPhoto, change: RebuiltChange) => void,
  signal?: AbortSignal,
): Promise<void> {
  const undated = (p: CatalogPhoto) =>
    !p.exif.dateTimeOriginal && !p.metadataPending && (p.undatedBy ?? 0) < EXIF_READER;
  const todo = photos.filter(
    (p) => undated(p) && p.fileHandle && !isSourceFile(p.fileHandle) && isRawFile({ name: p.filename } as File),
  );
  for (const photo of todo) {
    if (signal?.aborted) return;
    try {
      const head = await readFileSlice(photo.fileHandle!, 0, EXIF_HEAD_BYTES);
      const read = await parseExif(partsOf(photo.fileHandle!, head));
      if (signal?.aborted) return;

      const current = photoById(useCatalogStore.getState().photos, photo.id);
      if (!current || !undated(current)) continue;
      const change: RebuiltChange = read.dateTimeOriginal
        ? {
            exif: withMissedExif(current.exif, read),
            dateCreated: parseExifDate(read.dateTimeOriginal) ?? current.dateCreated,
            undatedBy: undefined,
          }
        : { undatedBy: EXIF_READER };
      const updated = await storeOnCurrent(current, change, DERIVED_AGAIN);
      if (updated) onRead?.(updated.photo, updated.change);

      await new Promise<void>((res) => setTimeout(res, 0));
    } catch {
      // The file can't be read now; a later open tries again.
    }
  }
}

/** LibRaw's quarter turn to the left, clockwise. */
const UNSAID_TURN = 270;

/** What makes a RAW whose EXIF leaves its turn unsaid upright, its frame `frame`.
 *  Up to 3.3.0 it was shown a quarter turn to the left. One edited or turned since
 *  stays as its person saw it, the quarter turn now its own, so no crop or mask moves. */
function uprightChange(photo: CatalogPhoto, edited: boolean, frame: Size): Pick<CatalogPhoto, "rotation" | "width" | "height"> {
  const turn = photo.rotation ?? 0;
  const rotation = edited || turn !== 0 ? normalizeRotation(turn + UNSAID_TURN) : 0;
  return { rotation, ...turned(frame, rotation) };
}

/** The photo's grid preview from its file as it is read now, or null when it can't
 *  be made now. */
async function currentThumb(photo: CatalogPhoto, request: DecodeRequest): Promise<Blob | null> {
  const file = await photo.fileHandle!.getFile();
  const decoded = storable(
    await decodeImportBitmap(file, photo.exif.orientation, request, undefined, photo.relPath),
  );
  if (!decoded) return null;
  try {
    return await createThumbnail(decoded.bitmap, bakeFor(photo, decoded.oriented).bake, getSettings().thumbMaxEdge);
  } finally {
    decoded.bitmap.close();
  }
}

/**
 * Settle how each TIFF, PNG and netpbm file from before 3.3.1, and each RAW from before
 * 3.4.0 whose record tells that it reads otherwise now, is read (file-reading.ts). An
 * edited RAW stays on the decoder version it was edited on (decoded-as.ts), but for one
 * whose turn its file leaves unsaid, which takes the turn it was shown at as its own. One
 * that was edited keeps the reading its edits were made on, unless its file reads
 * the same either way; any other is read at its own bit depth and through its
 * profile from now on, and gets a new grid preview where that shows. A file that
 * can't be read now is left for a later open. A library source's photo isn't
 * fetched for it: edited, it keeps the older reading. Sequential background work,
 * stopped by the project's `signal`, like repairMissingPreviews; `onSettled` is
 * handed the fields that changed.
 */
export async function settleFileReadings(
  photos: CatalogPhoto[],
  onSettled?: (photo: CatalogPhoto, change: RebuiltChange) => void,
  signal?: AbortSignal,
): Promise<void> {
  const request: DecodeRequest = { background: true, signal };
  await officialDecoderComing("libraw");
  const unsettled = (p: CatalogPhoto) =>
    p.fileReading === undefined && (hasFileReading(p.filename) || (rawReadsAnew(p) && decoderReadsAnew()));
  const edited = async (id: string) => ((await catalogStorage().getEditState(id))?.stack.length ?? 0) > 0;
  for (const photo of photos.filter((p) => unsettled(p) && p.fileHandle)) {
    if (signal?.aborted) return;
    try {
      const handle = photo.fileHandle!;
      const source = isSourceFile(handle);
      const raw = rawReadsAnew(photo);
      // A source gives its photos' sizes and turns itself.
      const unturned = raw && !source && leavesTurnUnsaid(photo);
      const frame = unturned ? (await readRawMetadata(await handle.getFile(), request))?.frame : undefined;
      if (unturned && !frame) continue;
      const differs =
        raw || source || (await losesAt8Bits(photo.filename, async (a, b) => (await readFileSlice(handle, a, b)).data));
      const redraw = differs && !source && !(await edited(photo.id));
      const shown = frame ? { ...photo, ...uprightChange(photo, false, frame) } : photo;
      const thumbnailBlob = redraw ? await currentThumb(shown, request) : null;
      if (signal?.aborted) return;

      // Between the edits' own writes, so one made meanwhile is seen.
      const updated = await writeInTurn(photo.id, async () => {
        const current = photoById(useCatalogStore.getState().photos, photo.id);
        if (!current || !unsettled(current)) return null;
        const isEdited = differs && (await edited(photo.id));
        const preview = thumbnailBlob && !isEdited ? { thumbnailBlob } : {};
        let change: RebuiltChange = { fileReading: CURRENT_FILE_READING, ...preview };
        if (frame) {
          const decodedAs = isEdited ? decodedByCurrent(current) : undefined;
          change = { ...change, ...uprightChange(current, isEdited, frame), ...(decodedAs ? { decodedAs } : {}) };
        } else if (isEdited && !raw) change = { fileReading: LEGACY_FILE_READING };
        if (raw) change.exif = withoutStandIn(current.exif);
        return storeOnCurrent(photo, change, DERIVED_AGAIN);
      });
      if (updated) onSettled?.(updated.photo, updated.change);

      await new Promise<void>((res) => setTimeout(res, 0));
    } catch {
      // The file can't be read now; a later open tries again.
    }
  }
}

/**
 * Read what libraw knows of each RAW whose import left it pending (see
 * importPhoto) from the whole file: its frame size, as-shot white balance and
 * exposure bias. Each is stored on the photo as the catalogue holds it once libraw
 * is done, the frame turned by the photo's manual rotation then, and `onRead` is
 * handed the fields that changed. A white balance the file's EXIF declared stays.
 * A RAW libraw can't read keeps its preview's size and isn't tried again; one
 * whose file can't be read now keeps its mark for a later open. A photo whose
 * mark was cleared meanwhile, or that left the catalogue, isn't read at all.
 * Sequential background work, like repairMissingPreviews. `signal` belongs to the
 * project: once the user leaves it, the pass reads and stores no more.
 */
export async function readPendingMetadata(
  photos: CatalogPhoto[],
  onRead?: (photo: CatalogPhoto, change: RebuiltChange) => void,
  signal?: AbortSignal,
): Promise<void> {
  return readMetadataOf(photos, { background: true, signal }, onRead);
}

/** Read now, ahead of the background pass, the metadata still pending for the
 *  photos among `ids`, and show it on them in the catalogue: for an action about to
 *  start an edit from a photo's as-shot white balance. Libraw takes it as work
 *  the user waits on. */
export async function settlePendingMetadata(ids: readonly string[]): Promise<void> {
  const wanted = new Set(ids);
  const pending = useCatalogStore
    .getState()
    .photos.filter((p) => p.metadataPending && wanted.has(p.id));
  if (pending.length === 0) return;
  await readMetadataOf(pending, { background: false }, (p, change) =>
    useCatalogStore.getState().mergeRebuiltPhoto(p.id, change),
  );
}

/** The photo selected last whose pending metadata is still to be read, and the
 *  run of reads under way. */
let selectedNext: string | null = null;
let selectedReads: Promise<void> | null = null;

/** Read the pending metadata of the photo the Library shows (null: one with
 *  nothing pending), as settlePendingMetadata does, one photo at a time. A read
 *  under way finishes, then only the photo selected last is read, so arrowing
 *  through the grid reads the photo it stops on, not every photo it passes.
 *  Resolves once the run of reads ends. */
export function settleSelectedPhoto(id: string | null): Promise<void> {
  selectedNext = id;
  selectedReads ??= (async () => {
    try {
      while (selectedNext !== null) {
        const next = selectedNext;
        selectedNext = null;
        await settlePendingMetadata([next]);
      }
    } finally {
      selectedReads = null;
    }
  })();
  return selectedReads;
}

async function readMetadataOf(
  photos: CatalogPhoto[],
  request: DecodeRequest,
  onRead?: (photo: CatalogPhoto, change: RebuiltChange) => void,
): Promise<void> {
  const signal = request.signal;
  const held = (id: string) => photoById(useCatalogStore.getState().photos, id);
  for (const photo of photos) {
    if (signal?.aborted) return;
    if (!photo.metadataPending || !photo.fileHandle || !held(photo.id)?.metadataPending) continue;
    try {
      const file = await photo.fileHandle.getFile();
      if (signal?.aborted) return;
      const bytes = await rawBytesOf(file);
      const hash = await hashContents(bytes ?? file);
      const meta = await readRawMetadata(file, request, bytes);
      if (signal?.aborted) return;

      const current = held(photo.id);
      if (!current?.metadataPending) continue;
      const exif = { ...current.exif };
      if (meta?.colorTemperature && !exif.colorTemperature) {
        exif.colorTemperature = meta.colorTemperature;
      }
      if (meta?.asShotMultipliers && !exif.asShotMultipliers) exif.asShotMultipliers = meta.asShotMultipliers;
      if (meta?.rawExposureBias !== undefined) exif.rawExposureBias = meta.rawExposureBias;
      const manual = manualRotation(current.rotation, current.exif.orientation);
      const { width, height } = meta?.frame ? turned(meta.frame, manual) : current;
      const asImported = file.size === current.fileSize && !writtenSince(current, file.lastModified);
      const updated = await storeOnCurrent(current, {
        width,
        height,
        exif,
        metadataPending: undefined,
        ...(hash !== null && asImported ? { fileHash: hash } : {}),
      }, DERIVED_AGAIN);
      if (updated) onRead?.(updated.photo, updated.change);

      await new Promise<void>((res) => setTimeout(res, 0));
    } catch {
      // The file can't be read now; the mark stays for a later open.
    }
  }
}

/**
 * Re-decode every catalogue photo and regenerate its grid preview at the current
 * "Thumbnail quality" (thumbMaxEdge). Unlike repairMissingPreviews this rebuilds
 * ALL previews, not just missing ones — it's the way a changed thumbMaxEdge takes
 * effect on an existing library, since known photos are otherwise never re-decoded
 * on open. Updates each photo in place (same id), rewrites its disk preview and
 * hands `onRebuilt` the fields it changed. Reports progress so a Preferences
 * button can show "12 / 340". Sequential to keep memory sane; one failure doesn't
 * stop the rest. `signal` belongs to the project: once the user leaves it, the
 * rebuild reads and stores no more. A library source's photos read nothing
 * here: their kept previews are forgotten at once and the grid reads each from
 * the source again as it comes into view (leaveToGrid); `refetched` says how
 * many.
 */
export async function rebuildThumbnails(
  photos: CatalogPhoto[],
  onProgress?: (done: number, total: number) => void,
  onRebuilt?: (photo: CatalogPhoto, change: RebuiltChange) => void,
  signal?: AbortSignal,
): Promise<{ refetched: number }> {
  const all = photos.filter((p) => p.fileHandle);
  const fromSource = all.filter((p) => isSourceFile(p.fileHandle));
  const todo = all.filter((p) => !isSourceFile(p.fileHandle));
  let done = 0;
  onProgress?.(0, all.length);
  if (fromSource.length > 0 && !signal?.aborted) {
    await leaveToGrid(fromSource);
    done += fromSource.length;
    onProgress?.(done, all.length);
  }
  // Long enough that the user goes on editing: a photo opened meanwhile goes first.
  const request: DecodeRequest = { background: true, signal };
  for (const photo of todo) {
    if (signal?.aborted) break;
    try {
      const file = await readPicture(photo.fileHandle!, signal);
      if (signal?.aborted) return { refetched: fromSource.length };
      const bytes = await rawBytesOf(file);
      const decoded = storable(
        await decodeImportBitmap(
          file, photo.exif.orientation, request, undefined, photo.relPath, bytes, readsOwnCodes(photo),
        ),
      );
      if (decoded) {
        if (signal?.aborted) {
          decoded.bitmap.close();
          return { refetched: fromSource.length };
        }
        const rawMeta = await readRawMetadata(file, request, bytes);
        const { bitmap, oriented } = decoded;
        // Preserve the photo's canonical rotation (EXIF + any manual rotation);
        // a rebuild changes pixels, not orientation. Bake only what this decode
        // hasn't already applied — subtract the EXIF portion when pre-oriented.
        const { rotation, manual, bake } = bakeFor(photo, oriented);
        let thumb: Blob;
        let width: number;
        let height: number;
        try {
          thumb = await createThumbnail(bitmap, bake, getSettings().thumbMaxEdge);
          ({ width, height } = catalogSize(rawMeta?.frame, manual, decoded, bake));
        } finally {
          bitmap.close();
        }
        if (signal?.aborted) return { refetched: fromSource.length };

        const updated = await storeOnCurrent(photo, {
          thumbnailBlob: thumb,
          width,
          height,
          rotation,
          decodeError: undefined, // a preview built this time — clear the marker
        });
        if (updated) onRebuilt?.(updated.photo, updated.change);
      }
    } catch {
      // One failure shouldn't stop the rest.
    }
    onProgress?.(++done, all.length);
    await new Promise<void>((res) => setTimeout(res, 0));
  }
  return { refetched: fromSource.length };
}

/** Forget the previews kept for these library source photos, on disk and in the
 *  grid, so each is read from the source again when its cell comes into view, as
 *  on a fresh open. Nothing is fetched here. */
async function leaveToGrid(photos: CatalogPhoto[]): Promise<void> {
  await catalogStorage().dropStoredPreviews?.(photos.map((p) => p.id));
  const ids = new Set(photos.map((p) => p.id));
  const shown = useCatalogStore
    .getState()
    .photos.flatMap((p) => (ids.has(p.id) && p.thumbnailBlob ? [{ id: p.id, blob: p.thumbnailBlob }] : []));
  if (shown.length > 0) useCatalogStore.getState().dropThumbnails(shown);
}

/** Re-import a library source's photo from what the source lists of it now,
 *  keeping the user's curation and rotation, as reimportPhotos does for a file
 *  on disk. Nothing is read from the source: its preview is left to the grid
 *  (leaveToGrid). Null when nothing was stored. */
async function reimportSourcePhoto(
  photo: CatalogPhoto,
): Promise<{ photo: CatalogPhoto; change: RebuiltChange } | null> {
  const item = sourceItemOf(photo.fileHandle);
  if (!item) return null;
  const exif = { ...item.exif };
  const fileSize = item.size ?? photo.fileSize;
  return storeOnCurrent(photo, {
    fileSize,
    ...(fileSize !== photo.fileSize ? { fileRevision: resizedRevision(fileSize) } : {}),
    mimeType: item.mimeType || mimeTypeFromName(photo.filename) || photo.mimeType,
    exif,
    dateCreated: parseExifDate(exif.dateTimeOriginal) ?? item.taken ?? item.modified ?? photo.dateCreated,
  });
}

export interface ReadAgainOptions {
  background?: boolean;
  ifChanged?: boolean;
}

// The last read of each photo's file that reimportPhotos began: two calls can
// have the same photo at once, and the one that read the file first may end last.
let reads = 0;
const latestRead = new Map<string, number>();

/**
 * Re-import photos from disk: re-read each source file, refresh its EXIF and
 * file metadata, regenerate the grid preview at the current Thumbnail quality,
 * and invalidate the develop-preview cache so the next Develop open re-decodes
 * the (possibly changed) pixels. User curation — rating, label, flag, keywords,
 * manual rotation — and develop edits are preserved (they key off the stable
 * photo id, not the file). A file with other contents than before gives its photo
 * a new fileRevision, so nothing decoded of the old ones is used again, whatever
 * its size. Updates each record in place, persists, hands
 * `onReimported` the fields it changed, and reports progress. Sequential; one
 * failure doesn't stop the rest.
 * Returns how many succeeded / failed. A photo removed while it was read, or
 * turned while its new preview was built, counts as neither: nothing was stored.
 * Nor is a read that a later call's overtook stored; that call stores the file as
 * it is now.
 * `signal` belongs to the project: once the user leaves it, the re-import
 * reads, drops and stores no more, and the photos it didn't finish count as
 * neither. A library source's photos take what the source lists of them now,
 * and their previews are left to the grid, which reads each again as it comes
 * into view; `refetched` says how many (left out for a folder project).
 * `background`: nobody waits on it, so what the person opens is decoded first; a
 * photo whose decode is passed over for that keeps everything, and counts as
 * neither. `ifChanged`: a file that holds what it did when it was last read
 * (fileHash) has only its new time kept, and counts as re-imported.
 */
export async function reimportPhotos(
  photos: CatalogPhoto[],
  onProgress?: (done: number, total: number) => void,
  onReimported?: (photo: CatalogPhoto, change: RebuiltChange) => void,
  signal?: AbortSignal,
  { background = false, ifChanged = false }: ReadAgainOptions = {},
): Promise<{ ok: number; failed: number; refetched?: number }> {
  const all = photos.filter((p) => p.fileHandle);
  const fromSource = all.filter((p) => isSourceFile(p.fileHandle));
  const todo = all.filter((p) => !isSourceFile(p.fileHandle));
  let done = 0;
  let ok = 0;
  let failed = 0;
  onProgress?.(0, all.length);
  if (fromSource.length > 0 && !signal?.aborted) {
    for (const photo of fromSource) {
      try {
        const updated = await reimportSourcePhoto(photo);
        if (updated) {
          onReimported?.(updated.photo, updated.change);
          ok++;
        }
      } catch (e) {
        console.warn(`[import] re-import failed: ${photo.filename}`, e);
        failed++;
      }
    }
    await leaveToGrid(fromSource);
    done += fromSource.length;
    onProgress?.(done, all.length);
  }
  const request: DecodeRequest = background ? { background, signal } : { signal };
  const readAt = Date.now();
  for (const photo of todo) {
    if (signal?.aborted) break;
    const read = ++reads;
    latestRead.set(photo.id, read);
    const overtaken = () => latestRead.get(photo.id) !== read;
    // A decode of the old contents may have been kept since the delete below, and
    // once the photo has a new revision no key names it.
    const dropOldDecodes = async (change: RebuiltChange | undefined) => {
      if (change?.fileRevision && !signal?.aborted) await deletePhotoDecodes(photo, { spareKept: true });
    };
    try {
      const file = await readPicture(photo.fileHandle!, signal);
      // Checked in the step that sends the delete: the next project's cache,
      // which may hold the same key, is set only after its open stops this.
      if (signal?.aborted) break;
      const current = () => photoById(useCatalogStore.getState().photos, photo.id) ?? photo;
      const bytes = await rawBytesOf(file);
      const facts = factsOf(file);
      // A still says nothing of whether the file it was made from changed.
      const hash = facts ? null : await hashContents(bytes ?? file);
      if (signal?.aborted) break;
      if (ifChanged && hash !== null && hash === current().fileHash) {
        const updated = await storeOnCurrent(photo, { fileModified: file.lastModified }, DERIVED_AGAIN);
        if (updated) {
          onReimported?.(updated.photo, updated.change);
          ok++;
        }
        onProgress?.(++done, all.length);
        continue;
      }

      // Drop the stale develop-preview cache entry, and any marker that the
      // decoder can't use the file, so the next Develop open re-decodes from
      // the current file, even one whose contents are the same. An offline copy
      // stays: once the contents change it is no longer drawn from, and it tells that
      // the photo needs a new one (offline-copies.ts).
      await deletePhotoDecodes(photo, { spareKept: true });

      // Refresh file-derived metadata. Re-parse EXIF (date / orientation /
      // camera) and, for RAW, the frame size and as-shot WB (metadata-only).
      // Deliberately does NOT re-seed rating / label / keywords from XMP — those
      // are the user's curation now, not the file's.
      const exif = { ...(await parseExif(file)), ...facts?.exif };
      if (!exif.imageDescription) {
        const xmp = await parseXmp(file);
        if (xmp.title) exif.imageDescription = xmp.title;
      }
      const rawMeta = await readRawMetadata(file, request, bytes);
      if (rawMeta?.colorTemperature && !exif.colorTemperature) {
        exif.colorTemperature = rawMeta.colorTemperature;
      }
      if (rawMeta?.asShotMultipliers && !exif.asShotMultipliers) exif.asShotMultipliers = rawMeta.asShotMultipliers;
      if (rawMeta?.rawExposureBias !== undefined) exif.rawExposureBias = rawMeta.rawExposureBias;

      const meta = {
        fileSize: facts?.size ?? file.size,
        mimeType: facts?.mimeType || file.type || mimeTypeFromName(file.name) || photo.mimeType,
        exif,
        dateCreated: facts?.taken ?? parseExifDate(exif.dateTimeOriginal) ?? file.lastModified,
        fileRevision: nextFileRevision(current(), file, hash, readAt),
        fileModified: file.lastModified,
        fileHash: hash ?? undefined,
      };

      const decoded = await decodeImportBitmap(
        file,
        exif.orientation,
        request,
        undefined,
        photo.relPath,
        bytes,
        readsOwnCodes(photo),
      ).catch(() => null);
      if (signal?.aborted) {
        if (decoded && !("failure" in decoded)) decoded.bitmap.close();
        break;
      }
      if (overtaken()) {
        if (decoded && !("failure" in decoded)) decoded.bitmap.close();
        ok++;
        onProgress?.(++done, all.length);
        continue;
      }
      if (background && decoded?.passedOver) {
        if (!("failure" in decoded)) decoded.bitmap.close();
        onProgress?.(++done, all.length);
        continue;
      }
      if (!decoded || "failure" in decoded) {
        // The file is readable but undecodable right now — keep the existing
        // preview, just surface the reason. (A missing/locked file throws above
        // and counts as a failure with nothing changed.)
        console.warn(
          `[import] re-import kept the old preview: ${file.name}`,
          decoded?.reason ?? "no decoder could read it",
        );
        const updated = await storeOnCurrent(photo, {
          ...meta,
          decodeError: decodeFailureReason(file, decoded),
        });
        if (updated) {
          onReimported?.(updated.photo, updated.change);
          failed++;
        }
        await dropOldDecodes(updated?.change);
        onProgress?.(++done, all.length);
        continue;
      }

      const { bitmap, oriented, colorTemperature, asShotMultipliers } = decoded;
      if (colorTemperature && !exif.colorTemperature) {
        exif.colorTemperature = colorTemperature;
      }
      if (asShotMultipliers && !exif.asShotMultipliers) exif.asShotMultipliers = asShotMultipliers;
      // Recompute the canonical rotation (EXIF + manual) against the FRESHLY
      // parsed EXIF — the orientation tag may have changed on disk since import
      // (the reason to re-import). Peel the manual turns off the OLD EXIF, then
      // re-add the new EXIF portion. Bake only what this decode hasn't already
      // applied — subtract the EXIF portion when pre-oriented.
      const manual = manualRotation(
        photo.rotation ?? orientationToRotation(photo.exif.orientation),
        photo.exif.orientation,
      );
      const rotation = normalizeRotation(manual + orientationToRotation(exif.orientation));
      const bake = bakeRotation(rotation, exif.orientation, oriented);
      let thumb: Blob;
      let width: number;
      let height: number;
      try {
        thumb = await createThumbnail(bitmap, bake, getSettings().thumbMaxEdge);
        ({ width, height } = catalogSize(rawMeta?.frame, manual, decoded, bake));
      } finally {
        bitmap.close();
      }
      if (signal?.aborted) break;
      if (overtaken()) {
        ok++;
        onProgress?.(++done, all.length);
        continue;
      }

      const updated = await storeOnCurrent(photo, {
        ...meta,
        thumbnailBlob: thumb,
        width,
        height,
        rotation,
        decodeError: undefined,
        metadataPending: undefined, // libraw read the file above
      });
      if (updated) {
        onReimported?.(updated.photo, updated.change);
        ok++;
      }
      await dropOldDecodes(updated?.change);
    } catch (e) {
      console.warn(`[import] re-import failed: ${photo.filename}`, e);
      failed++;
    } finally {
      if (!overtaken()) latestRead.delete(photo.id);
    }
    onProgress?.(++done, all.length);
    await new Promise<void>((res) => setTimeout(res, 0));
  }
  return fromSource.length > 0 ? { ok, failed, refetched: fromSource.length } : { ok, failed };
}
