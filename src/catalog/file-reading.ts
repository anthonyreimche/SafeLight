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

import { formatOf } from "./image-decoders";
import type { CatalogPhoto } from "./types";

/** At 8 bits a channel, a TIFF's profile unread. */
export const LEGACY_FILE_READING = 1;
/** At the file's bit depth, through its profile. */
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

/** Whether the photo was edited on the older reading of a file the current one
 *  reads otherwise: when Update processing has something to do. */
export function usesOlderFileReading(photo: Pick<CatalogPhoto, "fileReading">): boolean {
  return photo.fileReading === LEGACY_FILE_READING;
}
