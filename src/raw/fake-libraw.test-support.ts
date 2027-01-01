// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The LibRaw Decoder extension, faked: what core's decode chain runs on in a test,
// with the scheduling the real one asks for.

import { dropImageDecoders, registerImageDecoder, runExtensionDecoder } from "@/catalog/image-decoders";
import { officialDecoder } from "@/catalog/official-decoders";
import type { DecodedImageResult, ImageDecodeRequest, ImageDecoderContribution } from "@/extensions/api/library";

const EXTENSION = "safelight.libraw";
export const LIBRAW_PLACES = 3;

export type FakeDecode = (request: ImageDecodeRequest) => Promise<DecodedImageResult | null>;

export function startFakeLibRaw(decode: FakeDecode, more: Partial<ImageDecoderContribution> = {}): void {
  registerImageDecoder(EXTENSION, {
    id: "libraw",
    label: "LibRaw",
    version: "0.22.1+4",
    extensions: [".nef", ".arw", ".raf", ".dng", ".cr2"],
    concurrency: LIBRAW_PLACES,
    runsToEnd: true,
    decode: (_file, request) => decode(request),
    ...more,
  });
}

export const stopFakeLibRaw = (): void => dropImageDecoders(EXTENSION);

/** A decode's answer: a 2×2 grey frame. */
export const smallFrame = (): DecodedImageResult => ({
  kind: "samples",
  width: 2,
  height: 2,
  data: new Uint16Array(2 * 2 * 3).fill(12000),
  channels: 3,
  oriented: true,
});

export const never = <T>(): Promise<T> => new Promise<T>(() => {});

/** The first byte of the file, by which a test tells its files apart. */
export const firstByte = async (request: ImageDecodeRequest): Promise<number> => new Uint8Array(await request.read())[0];

export interface HeldPlace {
  release(): void;
}

/** The decoder's places, taken and given back by the test as decodes would. Any
 *  decode besides, once it has a place, is told to `others` and never ends. */
export function startLibRawPlaces({ others = () => {} }: { others?: () => void } = {}): {
  take(request?: { background?: boolean; signal?: AbortSignal }): Promise<HeldPlace | null>;
} {
  const begun = new Map<string, (place: HeldPlace) => void>();
  startFakeLibRaw(
    (request) =>
      new Promise((resolve) => {
        const taken = begun.get(request.name);
        if (taken) taken({ release: () => resolve(null) });
        else others();
      }),
  );
  let asked = 0;
  return {
    take: ({ background = false, signal } = {}) =>
      new Promise((resolve) => {
        const decoder = officialDecoder("libraw");
        if (!decoder) throw new Error("the fake decoder isn't running");
        const name = `place ${asked++}.nef`;
        begun.set(name, resolve);
        void runExtensionDecoder(decoder, new Blob([]), { name, fullSize: true, background, ...(signal ? { signal } : {}) }).then(
          (outcome) => {
            if (!outcome.ok && outcome.aborted) resolve(null);
          },
        );
      }),
  };
}
