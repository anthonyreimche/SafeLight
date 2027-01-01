// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A RAW by LibRaw, which the LibRaw Decoder extension runs. It stands in core's
// place in the format's order (official-decoders.ts), so it is asked where core's
// own decoder would be.

import { parseExif } from "@/catalog/exif";
import { officialDecoder } from "@/catalog/official-decoders";
import type { DecodeFailure, RawFloatImage } from "./decode-result";
import { decodeWithExtension, type RawDecodeRequest } from "./extension-decode";

/** The file by LibRaw; `read` gives its bytes, as ImageDecodeRequest.read does.
 *  While the extension is off or didn't start there is no verdict on the file. */
export async function decodeByLibRaw(
  file: Blob,
  name: string,
  request: RawDecodeRequest | undefined,
  read: () => Promise<ArrayBuffer>,
): Promise<RawFloatImage | DecodeFailure> {
  const decoder = officialDecoder("libraw");
  if (!decoder) return { failure: "transient", reason: "the RAW decoder isn't running", noDecoder: true };
  // What the decoder needs to tell a file that leaves its turn unsaid.
  const orientation = request?.orientation ?? (await parseExif(file)).orientation;
  return decodeWithExtension(decoder, file, name, { ...request, ...(orientation !== undefined ? { orientation } : {}) }, read);
}
