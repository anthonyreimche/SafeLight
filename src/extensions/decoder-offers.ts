// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// What a person can do about a photo no decoder here reads: turn on one that is
// installed, take another version of the one that failed, or look for others. Each
// only opens a page or a switch; nothing is installed without a click there.

import { listExtensions } from "./bundled";
import { setExtensionEnabled, useDisabledExtensions } from "./loader";
import { officialExtension } from "./official-extensions";
import type { ExtensionManifest } from "./types";
import { isOfficialDecoder, officialOwner } from "@/catalog/official-decoders";
import type { UndecodedPhotos } from "@/catalog/undecoded";
import { openExtensionsFor, openExtensionsOn } from "@/ui/components/extensions-dialog-store";

export interface DecoderOffers {
  /** The extension to turn on, and doing so. */
  turnOn: { name: string; run(): Promise<void> } | null;
  /** Its versions, for a decoder that runs and failed. */
  versions: (() => void) | null;
  /** The decoders of the open source extension library. */
  find(): void;
}

const reads = (manifest: ExtensionManifest, formats: readonly string[]): boolean =>
  Array.isArray(manifest.decodes) && manifest.decodes.some((ext) => formats.includes(String(ext).replace(/^\./, "").toLowerCase()));

/** `extensions`: every one on this computer, turned on or not. */
export function decoderOffers(
  { decoder, cause, formats, label }: Pick<UndecodedPhotos, "decoder" | "cause" | "formats" | "label">,
  extensions: readonly ExtensionManifest[],
  disabled: readonly string[],
): DecoderOffers {
  const owner = isOfficialDecoder(decoder) ? officialOwner(decoder) : null;
  const off = extensions.filter((m) => disabled.includes(m.id));
  const resting = off.find((m) => m.id === owner) ?? off.find((m) => reads(m, formats));
  const repo = owner ? officialExtension(owner)?.repo : undefined;
  return {
    turnOn: resting ? { name: resting.name, run: () => setExtensionEnabled(resting.id, true) } : null,
    versions: cause === "failed" && repo ? () => openExtensionsOn(repo) : null,
    find: () => openExtensionsFor(`${label} decoder`),
  };
}

/** decoderOffers for this computer as it is now. */
export async function currentDecoderOffers(photos: UndecodedPhotos): Promise<DecoderOffers> {
  const extensions = await listExtensions().catch((): ExtensionManifest[] => []);
  return decoderOffers(photos, extensions, useDisabledExtensions.getState().ids);
}
