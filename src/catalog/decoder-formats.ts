// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The photo formats a decoder can be ordered for, and which of core's decoders
// reads each. A leaf module, so what stores a photo can tell its decoder without
// the decoder lists (image-decoders.ts).

import photoTypes from "../../electron/photo-types.json";
import { getExtension } from "@/raw/raw-preview";

export type CoreDecoderId = "browser" | "tiff" | "netpbm" | "heif" | "libraw";

export interface DecoderFormat {
  id: string;
  label: string;
  extensions: readonly string[];
  raw: boolean;
  core: CoreDecoderId;
}

const STANDARD_FORMATS: readonly DecoderFormat[] = [
  { id: "jpeg", label: "JPEG", extensions: [".jpg", ".jpeg"], raw: false, core: "browser" },
  { id: "png", label: "PNG", extensions: [".png"], raw: false, core: "browser" },
  { id: "webp", label: "WebP", extensions: [".webp"], raw: false, core: "browser" },
  { id: "avif", label: "AVIF", extensions: [".avif"], raw: false, core: "browser" },
  { id: "tiff", label: "TIFF", extensions: [".tif", ".tiff"], raw: false, core: "tiff" },
  { id: "netpbm", label: "NetPBM", extensions: [".ppm", ".pgm", ".pbm", ".pnm"], raw: false, core: "netpbm" },
  { id: "heif", label: "HEIC / HEIF", extensions: [".heic", ".heif", ".hif"], raw: false, core: "heif" },
];

const RAW_FORMATS: readonly DecoderFormat[] = Object.keys(photoTypes.raw).map((ext) => ({
  id: ext.slice(1),
  label: ext.slice(1).toUpperCase(),
  extensions: [ext],
  raw: true,
  core: "libraw",
}));

/** Every format a decoder can be ordered for: the standard ones, then one per
 *  RAW extension. */
export const DECODER_FORMATS: readonly DecoderFormat[] = [...STANDARD_FORMATS, ...RAW_FORMATS];

export const FORMAT_BY_EXTENSION = new Map(
  DECODER_FORMATS.flatMap((format) => format.extensions.map((ext) => [ext, format] as const)),
);
export const FORMAT_BY_ID = new Map(DECODER_FORMATS.map((format) => [format.id, format]));

/** A file format as extensions see it. */
export interface FileFormat {
  /** "jpeg", "heif", a RAW format's extension such as "nef". */
  id: string;
  /** Its name, the same in every language: "JPEG", "HEIC / HEIF", "NEF". */
  label: string;
  raw: boolean;
}

export function fileFormat(name: string): FileFormat | null {
  const format = formatOf(name);
  return format && { id: format.id, label: format.label, raw: format.raw };
}

/** The format of the file named `name`, by its extension, or null. */
export function formatOf(name: string): DecoderFormat | null {
  return FORMAT_BY_EXTENSION.get(getExtension(name)) ?? null;
}
