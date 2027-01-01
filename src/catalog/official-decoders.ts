// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The decoders Safelight's own extensions provide (official-extensions.json), in
// the place of a format's built-in one: the entry a format's list names "libraw"
// is read by the LibRaw Decoder extension, whichever version of it runs. A leaf
// module, so the RAW cache can name what made a decode without importing the
// decoder lists.
//
// The saved order, the RAW cache's keys and the failure markers name such a
// decoder by that id, as they did while core held the decoder itself. The version
// core last held is the one that adds nothing to a key, so what it decoded stays
// good, for its extension and for an earlier Safelight; any other version is named.

import type { ExtensionChainEntry } from "./image-decoders";
import { extensionsStarting } from "@/extensions/startup";

const OFFICIAL = {
  libraw: { extension: "safelight.libraw", unnamedVersion: "0.22.1+4" },
} as const;

export type OfficialDecoderId = keyof typeof OFFICIAL;

export const isOfficialDecoder = (id: string): id is OfficialDecoderId => Object.hasOwn(OFFICIAL, id);

/** The extension that provides decoder `id`. */
export const officialOwner = (id: OfficialDecoderId): string => OFFICIAL[id].extension;

/** The built-in decoder that `extensionId`'s own decoder `id` stands in the place
 *  of, or null for any other. Only the official extension can run under its id
 *  (official-extensions.ts manifestIdRefusal). */
export function officialDecoderOf(extensionId: string, id: string): OfficialDecoderId | null {
  return isOfficialDecoder(id) && officialOwner(id) === extensionId ? id : null;
}

const running = new Map<OfficialDecoderId, ExtensionChainEntry>();
const arrivals = new Set<() => void>();

export const officialDecoder = (id: OfficialDecoderId): ExtensionChainEntry | null => running.get(id) ?? null;

export function setOfficialDecoder(id: OfficialDecoderId, entry: ExtensionChainEntry | null): void {
  if (!entry) running.delete(id);
  else running.set(id, entry);
  for (const heard of [...arrivals]) heard();
}

/** Settles once decoder `id` runs, or once the extensions have started without it:
 *  it is turned off, or didn't start. Null, at once, when there is nothing to wait
 *  for. */
export function officialDecoderComing(id: OfficialDecoderId): Promise<void> | null {
  const starting = officialDecoder(id) ? null : extensionsStarting();
  return starting && arrivalOf(id, starting);
}

async function arrivalOf(id: OfficialDecoderId, starting: Promise<unknown>): Promise<void> {
  let heard = () => {};
  const arrived = new Promise<void>((resolve) => {
    heard = () => {
      if (officialDecoder(id)) resolve();
    };
    arrivals.add(heard);
  });
  try {
    await Promise.race([arrived, starting]);
  } finally {
    arrivals.delete(heard);
  }
}

const versionOf = (id: OfficialDecoderId): string => officialDecoder(id)?.version ?? OFFICIAL[id].unnamedVersion;

/** How a key of a kept decode names decoder `id` as it runs now. */
export const decoderKeyName = (id: string): string =>
  isOfficialDecoder(id) && versionOf(id) !== OFFICIAL[id].unnamedVersion ? `${id}@${versionOf(id)}` : id;

/** The id the markers of decoder `id` are kept under: a verdict is on one version. */
export const officialMarkerId = (id: OfficialDecoderId): string => `${id}-${versionOf(id)}`;
