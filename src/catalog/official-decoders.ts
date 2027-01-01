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
//
// The DNG Decoder extension's two hold no place in a format's list: they stand on
// either side of LibRaw (raw/dng-decode.ts), and what they make is kept as its.

import type { ExtensionChainEntry } from "./image-decoders";
import { extensionsStarting } from "@/extensions/startup";

const OFFICIAL = {
  libraw: { extension: "safelight.libraw", unnamedVersion: "0.22.1+4" },
  heif: { extension: "safelight.heif", unnamedVersion: "1.23.5+1" },
  tiff: { extension: "safelight.tiff", unnamedVersion: "1" },
  netpbm: { extension: "safelight.netpbm", unnamedVersion: "1" },
  "dng-float": { extension: "safelight.dng", unnamedVersion: "1" },
  dng: { extension: "safelight.dng", unnamedVersion: "1" },
} as const;

export type OfficialDecoderId = keyof typeof OFFICIAL;

export const OFFICIAL_DECODERS = Object.keys(OFFICIAL) as OfficialDecoderId[];

export const isOfficialDecoder = (id: string): id is OfficialDecoderId => Object.hasOwn(OFFICIAL, id);

/** The extension that provides decoder `id`. */
export const officialOwner = (id: OfficialDecoderId): string => OFFICIAL[id].extension;

/** The built-in decoder that `extensionId`'s own decoder `id` stands in the place
 *  of, or null for any other. Only the official extension can run under its id
 *  (official-extensions.ts manifestIdRefusal). */
export function officialDecoderOf(extensionId: string, id: string): OfficialDecoderId | null {
  return isOfficialDecoder(id) && officialOwner(id) === extensionId ? id : null;
}

/** Whether extension `id` provides one of these decoders. */
export const isOfficialOwner = (id: string): boolean => Object.values(OFFICIAL).some(({ extension }) => extension === id);

const running = new Map<OfficialDecoderId, ExtensionChainEntry>();
const arrivals = new Set<() => void>();

export const officialDecoder = (id: OfficialDecoderId): ExtensionChainEntry | null => running.get(id) ?? null;

export function setOfficialDecoder(id: OfficialDecoderId, entry: ExtensionChainEntry | null): void {
  if (!entry) running.delete(id);
  else {
    running.set(id, entry);
    keepVersion(id, entry.version);
  }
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

const lastVersionKey = (id: OfficialDecoderId): string => `safelight.decoder-version.${id}`;

/** The version decoder `id` was at when it last ran on this computer, so keys made
 *  before the extensions have started, or while it is off, name what it kept. */
function lastVersion(id: OfficialDecoderId): string | null {
  try {
    return globalThis.localStorage?.getItem(lastVersionKey(id)) ?? null;
  } catch {
    return null;
  }
}

function keepVersion(id: OfficialDecoderId, version: string): void {
  try {
    if (lastVersion(id) !== version) globalThis.localStorage?.setItem(lastVersionKey(id), version);
  } catch {
    // Without storage the keys name it once it runs.
  }
}

/** The version core last held: what made every decode, and every edit, that names none. */
export const unnamedVersionOf = (id: OfficialDecoderId): string => OFFICIAL[id].unnamedVersion;

/** The version decoder `id` is at, or was when it last ran. */
export const versionOf = (id: OfficialDecoderId): string =>
  officialDecoder(id)?.version ?? lastVersion(id) ?? unnamedVersionOf(id);

/** `version`, when decoder `id` runs at another and can still read files as it. */
export function earlierVersion(id: OfficialDecoderId, version: string | undefined): string | undefined {
  const entry = officialDecoder(id);
  if (version === undefined || !entry || entry.version === version) return undefined;
  return entry.decoder.readsAs?.includes(version) ? version : undefined;
}

/** How a key of a kept decode names decoder `id` reading as `version`, the one it
 *  is at by default. */
export function decoderKeyName(id: string, version?: string): string {
  if (!isOfficialDecoder(id)) return id;
  const at = version ?? versionOf(id);
  return at === unnamedVersionOf(id) ? id : `${id}@${at}`;
}

/** The id the markers of decoder `id` are kept under: a verdict is on one version. */
export const officialMarkerId = (id: OfficialDecoderId): string => `${id}-${versionOf(id)}`;
