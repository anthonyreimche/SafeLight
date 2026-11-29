// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The camera's own JPEG inside a RAW photo, for an extension that wants the
// camera's rendering (api.catalog.embeddedPreview).

import { distrustsEmbeddedPreview, extractRawPreview, isRawFile } from "@/raw/raw-preview";
import { verifyPermission } from "./permissions";
import type { CatalogPhoto } from "./types";

/** The largest decodable JPEG embedded in `photo`'s RAW, Exif stripped, or null
 *  when the photo isn't RAW or its format's embedded preview can't be trusted,
 *  when it has no readable original (no handle, access not already granted, a
 *  file that won't open) or when nothing in the file decodes. Never asks for
 *  access. */
export async function readEmbeddedPreview(photo: Pick<CatalogPhoto, "fileHandle"> | undefined): Promise<Blob | null> {
  if (!photo?.fileHandle || !(await verifyPermission(photo.fileHandle))) return null;
  try {
    const file = await photo.fileHandle.getFile();
    if (!isRawFile(file) || distrustsEmbeddedPreview(file)) return null;
    return await extractRawPreview(file);
  } catch {
    return null;
  }
}
