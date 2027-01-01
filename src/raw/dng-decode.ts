// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The DNGs LibRaw doesn't read, by the DNG Decoder extension: one of its decoders goes
// ahead of LibRaw, for the floating-point ones (HDR and panorama merges, denoised
// photos), and the other stands in where LibRaw fails, for integer linear DNGs and
// uncompressed sensor data.

import { askAccepts } from "@/catalog/image-decoders";
import { officialDecoder, officialDecoderComing } from "@/catalog/official-decoders";
import { parseExif } from "@/catalog/exif";
import type { DecodeFailure, RawFloatImage } from "./decode-result";
import { decodeWithExtension, type RawDecodeRequest } from "./extension-decode";
import { getExtension } from "./raw-preview";

type Read = () => Promise<ArrayBuffer>;

export const isDng = (name: string): boolean => getExtension(name) === ".dng";

/** The file by the decoder that goes ahead of LibRaw, whose answer is the file's; null
 *  for a file it leaves to LibRaw, as it does every one while the extension is off. */
export async function decodeAheadOfLibRaw(
  file: Blob,
  name: string,
  request: RawDecodeRequest | undefined,
  read: Read,
): Promise<RawFloatImage | DecodeFailure | null> {
  if (!isDng(name)) return null;
  await officialDecoderComing("dng-float");
  const decoder = officialDecoder("dng-float");
  if (!decoder || !(await askAccepts(decoder, file, name))) return null;
  return decodeWithExtension(decoder, file, name, request, read);
}

/** The file by the decoder that stands in for LibRaw; null while the extension is off. */
export async function decodeInsteadOfLibRaw(
  file: Blob,
  name: string,
  request: RawDecodeRequest | undefined,
  read: Read,
): Promise<RawFloatImage | DecodeFailure | null> {
  await officialDecoderComing("dng");
  const decoder = officialDecoder("dng");
  if (!decoder) return null;
  // Sensor data comes as it lay, and is turned by this.
  const orientation = request?.orientation ?? (await parseExif(file)).orientation;
  return decodeWithExtension(decoder, file, name, { ...request, ...(orientation !== undefined ? { orientation } : {}) }, read);
}
