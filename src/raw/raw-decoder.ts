// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// What core asks of the RAW decoders besides a decode: what a file's headers tell,
// to be ready before the first photo, and how many decodes run at once.

import { parseExif } from "@/catalog/exif";
import { answeringChain, decodesAtOnce, formatOf, isExtensionEntry, readExtensionInfo } from "@/catalog/image-decoders";
import { officialDecoder, officialDecoderComing } from "@/catalog/official-decoders";
import type { DecodeRequest } from "./decode-request";
import { positive, reportedOf } from "./decoder-report";

/** What a RAW's headers tell of it. */
export interface RawMetadata {
  /** As-shot Kelvin, from the camera's multipliers. */
  colorTemperature?: number;
  /** Those multipliers, green at 1. */
  asShotMultipliers?: [number, number, number];
  /** EV the sensor sat below the tagged ISO (Fujifilm DR modes); the float
   *  decode compensates it, so this is informational. */
  rawExposureBias?: number;
  /** The frame this RAW decodes to, without the masked sensor borders and
   *  already EXIF-upright. */
  frame?: { width: number; height: number };
}

/** What the RAW's headers tell, from the first of its decoders that reads them:
 *  the size of its frame, upright, and its as-shot white balance. `bytes`: the
 *  file's, when held already; they are left intact. */
export async function readRawInfo(
  file: File,
  request?: DecodeRequest,
  bytes?: ArrayBuffer,
): Promise<RawMetadata | undefined> {
  await officialDecoderComing("libraw");
  const format = formatOf(file.name);
  const { orientation } = await parseExif(file);
  for (const listed of format?.raw ? answeringChain(format.id, file.name, file.size) : []) {
    const entry = isExtensionEntry(listed) ? listed : officialDecoder("libraw");
    if (!entry) continue;
    const info = await readExtensionInfo(entry, file, {
      name: file.name,
      ...(orientation !== undefined ? { orientation } : {}),
      fullSize: true,
      background: request?.background ?? false,
      ...(bytes ? { read: () => Promise.resolve(bytes.slice(0)) } : {}),
      ...(request?.signal ? { signal: request.signal } : {}),
    });
    if (!info) continue;
    const { width, height } = info;
    return { ...reportedOf(info), ...(positive(width) && positive(height) ? { frame: { width, height } } : {}) };
  }
  return undefined;
}

/** Get the RAW decoder ready ahead of the first photo. */
export async function warmRawDecoder(): Promise<void> {
  const coming = officialDecoderComing("libraw");
  if (coming) await coming;
  await officialDecoder("libraw")?.decoder.warm?.();
}

/** How many RAWs may decode at once, the last of them never for background work. */
export function rawDecodesAtOnce(): number {
  const own = officialDecoder("libraw");
  return own ? decodesAtOnce(own) : 1;
}
