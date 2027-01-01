// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// What a RAW decode learns about its photo that the RAW cache doesn't keep: the
// as-shot white balance, the exposure bias a Fujifilm DR mode left in the raw,
// and the camera match. Develop's open and the cache pass both store it. Also the
// size of a library source's photo its source listed none for.

import type { CatalogPhoto, ExifData } from "./types";
import { usesOlderFileReading } from "./file-reading";
import { CAMERA_MATCH_VERSION, type CameraMatch } from "@/raw/camera-match";
import { UNSTATED_EXPOSURE_SHIFT } from "@/raw/decode-result";
import { catalogStorage } from "./storage";
import { useCatalogStore } from "@/state/catalog-store";
import { sourceItemOf } from "@/project/library-sources";

const OLDER_MATCH = "older";

export type DecodeLearned = Partial<
  Pick<
    ExifData,
    | "colorTemperature"
    | "asShotMultipliers"
    | "rawExposureBias"
    | "baselineExposure"
    | "baselineShadows"
    | "cameraMatchVersion"
    | "cameraMatchDecoders"
  >
>;

/** What a camera match names as its decoders: `signature` (image-decoders.ts
 *  chainSignature), and that the photo is read as an earlier version read it, as
 *  that is another frame too. */
export function matchDecoders(photo: CatalogPhoto, signature: string): string {
  if (!usesOlderFileReading(photo)) return signature;
  return signature ? `${signature}:${OLDER_MATCH}` : OLDER_MATCH;
}

const holdsMatch = ({ exif }: CatalogPhoto, decoders: string): boolean =>
  exif?.cameraMatchVersion === CAMERA_MATCH_VERSION && (exif.cameraMatchDecoders ?? "") === decoders;

/** Whether the photo has its camera match from the current version, learned
 *  from the decoders that read it now (`signature`: image-decoders.ts
 *  chainSignature). An older one is learned again: the first held only an
 *  exposure, which left Active D-Lighting shots too bright in the highlights,
 *  and read the scene down a few columns of some frame widths. So is one
 *  learned from other decoders, whose frames differ from these. */
export function hasCameraMatch(photo: CatalogPhoto, signature: string): boolean {
  return holdsMatch(photo, matchDecoders(photo, signature));
}

/** A camera match as the photo keeps it, learned from the decoders
 *  `signature` names: null for both when the decode found no usable match, so
 *  the maker table applies and it isn't sought again. */
export function learnedMatch(match: CameraMatch | undefined, photo: CatalogPhoto, signature: string): DecodeLearned {
  const decoders = matchDecoders(photo, signature);
  return {
    baselineExposure: match?.exposure ?? null,
    baselineShadows: match?.shadows ?? null,
    cameraMatchVersion: CAMERA_MATCH_VERSION,
    ...(decoders || photo.exif?.cameraMatchDecoders !== undefined ? { cameraMatchDecoders: decoders || undefined } : {}),
  };
}

type CameraMatchFields = Pick<ExifData, "baselineExposure" | "baselineShadows" | "cameraMatchVersion" | "cameraMatchDecoders">;

const cameraMatchOf = ({ baselineExposure, baselineShadows, cameraMatchVersion, cameraMatchDecoders }: ExifData): CameraMatchFields => ({
  baselineExposure,
  baselineShadows,
  cameraMatchVersion,
  ...(cameraMatchDecoders !== undefined ? { cameraMatchDecoders } : {}),
});

/** The photo's exif once it is settled how its RAW is read: its camera match is the
 *  older reading's, which a photo that stays on that keeps and any other learns
 *  anew. LibRaw's stand-in for an exposure shift goes either way: it says nothing. */
export function exifOnReading(known: ExifData, keepsOlder: boolean): ExifData {
  const { rawExposureBias, ...others } = known;
  const exif = rawExposureBias === UNSTATED_EXPOSURE_SHIFT ? others : known;
  if (exif.cameraMatchVersion === undefined) return exif;
  if (keepsOlder) return { ...exif, cameraMatchDecoders: OLDER_MATCH };
  const { baselineExposure: _e, baselineShadows: _s, cameraMatchVersion: _v, cameraMatchDecoders: _d, ...rest } = exif;
  return rest;
}

/** The catalogue's record of `photo` as it is now, unless its file was read
 *  again since: what is known of the one then says nothing of the other. */
function currentRecord(photo: CatalogPhoto): CatalogPhoto | undefined {
  const current = useCatalogStore.getState().photos.find((p) => p.id === photo.id);
  return current?.fileRevision === photo.fileRevision ? current : undefined;
}

/** Gives `photo`, a copy its caller took from the catalogue earlier, what the
 *  catalogue has learned of it since: a batch holds its photos for minutes while
 *  the metadata read and the cache pass go on. */
export function catchUpOnLearned(photo: CatalogPhoto): void {
  const now = currentRecord(photo)?.exif;
  const had = photo.exif;
  if (!now || now === had) return;
  const since: DecodeLearned = {};
  if (had?.colorTemperature === undefined && now.colorTemperature !== undefined) since.colorTemperature = now.colorTemperature;
  if (had?.asShotMultipliers === undefined && now.asShotMultipliers !== undefined) since.asShotMultipliers = now.asShotMultipliers;
  if (had?.rawExposureBias === undefined && now.rawExposureBias !== undefined) since.rawExposureBias = now.rawExposureBias;
  if (now.cameraMatchVersion === CAMERA_MATCH_VERSION && !holdsMatch(photo, now.cameraMatchDecoders ?? "")) {
    Object.assign(since, cameraMatchOf(now));
  }
  if (Object.keys(since).length > 0) photo.exif = { ...had, ...since };
}

/** Whether the photo's file was read again since `photo` was taken from the
 *  catalogue: a decode of it may be of contents the file no longer has. */
export function fileReadAgainSince(photo: CatalogPhoto): boolean {
  const current = useCatalogStore.getState().photos.find((p) => p.id === photo.id);
  return current !== undefined && current.fileRevision !== photo.fileRevision;
}

/** Puts what the decode learned on `photo` for the load in hand, and on the
 *  catalogue's record of it as the record is now: a decode takes seconds, and
 *  another window may have changed the photo meanwhile. Of two decodes at once,
 *  the first's camera match stands. A photo that left the catalogue in that
 *  time, or whose file was read again, gets nothing stored. */
export function rememberLearned(photo: CatalogPhoto, decoded: DecodeLearned): void {
  if (Object.keys(decoded).length === 0) return;
  const current = currentRecord(photo);
  const matchedFirst =
    decoded.cameraMatchVersion !== undefined && current !== undefined && holdsMatch(current, decoded.cameraMatchDecoders ?? "");
  const learned = matchedFirst ? { ...decoded, ...cameraMatchOf(current.exif) } : decoded;
  if (current) {
    const exif = { ...current.exif, ...learned };
    // Stored first: the storage may hold the very record shown, and finds what
    // changed by comparing the two. Lazy: a decode learns it again if the save is lost.
    void catalogStorage().putPhoto({ ...current, exif }, { lazy: true });
    // The record shown takes it too: the next load or metadata read starts from that.
    current.exif = exif;
  }
  // A new exif, not the one in hand changed in place: the catalogue's records,
  // a virtual copy's among them, may share it, and its save text is kept per record.
  photo.exif = { ...photo.exif, ...learned };
}

/** A library source's photo listed without a size is catalogued at its grid
 *  preview's until its original is decoded: then the original's own size,
 *  upright as the photo is turned, takes its place in the catalogue and the
 *  grid. A size the source listed, or a photo turned or gone meanwhile, is left
 *  as it is. */
export function rememberSourceFrame(photo: CatalogPhoto, width: number, height: number): void {
  const item = sourceItemOf(photo.fileHandle);
  if (!item || (item.width && item.height) || !(width > 0 && height > 0)) return;
  const current = useCatalogStore.getState().photos.find((p) => p.id === photo.id);
  if (!current || current.rotation !== photo.rotation) return;
  if (current.width === width && current.height === height) return;
  useCatalogStore.getState().mergeRebuiltPhoto(photo.id, { width, height });
  // Lazy: the next decode learns it again if the save is lost.
  void catalogStorage()
    .putPhoto({ ...current, width, height }, { lazy: true })
    .catch((e: unknown) => console.warn(`[load] the size of ${photo.filename} wasn't stored:`, e));
}
