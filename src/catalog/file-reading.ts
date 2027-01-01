// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// How the codes of a photo's TIFF, PNG or netpbm file are read. Up to 3.3.0 every
// one was read at 8 bits a channel, and the colour profile inside a TIFF was passed over.
// A photo edited then keeps that reading, so its edits look as they did, until
// its person updates it (Update processing); every other photo is read at the
// file's own bit depth and through its profile. The catalogue holds which
// (CatalogPhoto.fileReading), as the source is decoded before any edit is known.
// The RAWs 3.4.0 reads otherwise (rawReadsAnew) are kept or moved the same way.

import { formatOf } from "./image-decoders";
import { UNSTATED_EXPOSURE_SHIFT } from "@/raw/decode-result";
import type { CatalogPhoto } from "./types";

/** At 8 bits a channel, a TIFF's profile unread; a RAW as 3.3.0 read it. */
export const LEGACY_FILE_READING = 1;
/** At the file's bit depth, through its profile; a RAW as it is read now. */
export const CURRENT_FILE_READING = 2;

type ReadPhoto = Pick<CatalogPhoto, "filename" | "fileReading">;

/** Whether the two readings can differ for a file of this name. */
export function hasFileReading(filename: string): boolean {
  const id = formatOf(filename)?.id;
  return id === "tiff" || id === "png" || id === "netpbm";
}

/** Whether the photo's file is read at its own bit depth and through its
 *  profile. One not looked at yet (settleFileReadings) isn't. */
export function readsOwnCodes({ filename, fileReading }: ReadPhoto): boolean {
  return (fileReading ?? LEGACY_FILE_READING) >= CURRENT_FILE_READING && hasFileReading(filename);
}

const EMERALD_SENSOR = "DSC-F828";
/** EXIF's word for a turn the camera didn't note. */
const TURN_UNSAID = 0;

/** Whether the photo's EXIF leaves its turn unsaid. LibRaw takes that for a quarter
 *  turn to the left, and Safelight 3.3.0 went along with it. */
export const leavesTurnUnsaid = ({ exif }: Pick<CatalogPhoto, "exif">): boolean => exif?.orientation === TURN_UNSAID;

/** Whether the photo is a RAW read otherwise since 3.4.0, as far as its record
 *  tells: its turn, the white balance of the four-colour Sony, a Fujifilm that
 *  names no exposure shift. Of one its colours had turned down, only a decode
 *  tells (raw-reading.ts). */
export function rawReadsAnew(photo: Pick<CatalogPhoto, "filename" | "exif">): boolean {
  if (!formatOf(photo.filename)?.raw) return false;
  const { exif } = photo;
  return leavesTurnUnsaid(photo) || exif?.cameraModel === EMERALD_SENSOR || exif?.rawExposureBias === UNSTATED_EXPOSURE_SHIFT;
}

/** Whether the photo's RAW is read as 3.3.0 read it: it was edited on that, or
 *  hasn't been looked at yet. */
export function readsRawAsBefore(photo: Pick<CatalogPhoto, "filename" | "exif" | "fileReading">): boolean {
  if (photo.fileReading === undefined) return rawReadsAnew(photo);
  return photo.fileReading < CURRENT_FILE_READING && (formatOf(photo.filename)?.raw ?? false);
}

/** Whether the photo was edited on the older reading of a file the current one
 *  reads otherwise: when Update processing has something to do. */
export function usesOlderFileReading(photo: Pick<CatalogPhoto, "fileReading">): boolean {
  return photo.fileReading === LEGACY_FILE_READING;
}
