// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// What a caller asks of a RAW decode, whichever decoder takes it.

// Background work shares the decoders with the photo the user is looking at: the
// "Cache all" pre-decode, the preview repair and rebuild, grid previews built from
// the file, Develop's neighbour prefetch, edited-thumbnail regeneration and
// off-screen measuring (renderPhotoFrame: batch Auto, samplers). A background
// request waits behind every interactive one and never takes a decoder's last place
// (image-decoders.ts), so an opened photo waits only when other interactive decodes
// are running; each class is served first-come.
interface DecodePriority {
  background?: boolean;
}

// `signal` abandons a request still waiting its turn (the user moved on from the
// photo): it leaves the queue. LibRaw can't be interrupted, so a decode that has
// begun runs to its end.
export interface DecodeRequest extends DecodePriority {
  signal?: AbortSignal;
  /** The long edge, in pixels, the caller renders from. A frame whose half
   *  size still reaches it is decoded at half size (libraw's half_size): about
   *  a quarter of the pixels to demosaic and convert. Unset: full size. */
  targetEdge?: number;
  /** Clockwise degrees to bake into a frame, which arrives EXIF-upright:
   *  the photo's manual turns (catalog/orient.ts manualRotation). The turn is
   *  made off the main thread, as the frame is converted. */
  turn?: number;
  /** Also build the develop-preview cache entry for the frame, its preview
   *  downscaled to this long edge, off the main thread (raw-cache.ts). */
  cacheEdge?: number;
  /** Asked once libraw has answered a request whose `signal` fired meanwhile:
   *  the caller that has taken the decode over since, if one has (decode.ts). Its
   *  frame is then built for that caller instead of being dropped. */
  heir?: () => DecodeHeir | null;
}

/** A caller waiting on a decode another caller began and then left. */
export interface DecodeHeir {
  signal?: AbortSignal;
}
