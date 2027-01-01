// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A RAW by LibRaw, which the LibRaw Decoder extension runs. It stands in core's
// place in the format's order (official-decoders.ts), so it is asked where core's
// own decoder would be.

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
  const decoded = await decodeWithExtension(decoder, file, name, request, read);
  if (request?.readAs === undefined || !("failure" in decoded) || decoded.failure !== "unsupported") return decoded;
  // The version the photo's edits name can't read the file, so they were made on the
  // camera's preview: the one that runs may know the camera.
  const { readAs: _readAs, ...asItRuns } = request;
  return decodeWithExtension(decoder, file, name, asItRuns, read);
}
