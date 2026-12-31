// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A project folder's separate catalogues: the working dirs the desktop bridge
// keeps for it in the app's data (or the separate catalogue location), keyed by
// the folder's path, "<leaf>-<hash>[-<variant>]/.safelight".

import type { NativeFsBridge } from "@/extensions/api/native-bridge";

type SeparateBridge = Pick<NativeFsBridge, "externalCatalogDir" | "externalCatalogVariants">;

/** The file that marks a catalogue this computer kept for its folder as moved back
 *  into the folder (move-back.ts). It stays as it was then, for the person to
 *  return to or delete, and no folder opens on it. */
export const MOVED_BACK_MARK = ".moved-back";

/** How many separate catalogues an older bridge, which can't list them, is asked
 *  for at one source path. */
const MOST_CATALOGS_PER_PATH = 99;

/** The separate catalogue `variant` of `rootPath` under `base` (null: the default):
 *  made with `create`, else only if it holds a catalogue. */
export const catalogVariantDir = (
  fs: SeparateBridge,
  rootPath: string,
  base: string | null,
  create: boolean,
  variant: number,
): Promise<string | null> =>
  variant === 1
    ? fs.externalCatalogDir!(rootPath, base, create)
    : fs.externalCatalogDir!(rootPath, base, create, variant);

/** The separate catalogues of `rootPath` under `base` that hold a catalogue, in order:
 *  every one, though one before it was deleted in the Stored-catalogues manager. */
export async function separateCatalogs(
  fs: SeparateBridge,
  rootPath: string,
  base: string | null,
): Promise<{ variant: number; dir: string }[]> {
  const kept: { variant: number; dir: string }[] = [];
  if (typeof fs.externalCatalogVariants === "function") {
    for (const variant of await fs.externalCatalogVariants(rootPath, base)) {
      const dir = await catalogVariantDir(fs, rootPath, base, false, variant);
      if (dir) kept.push({ variant, dir });
    }
    return kept;
  }
  // An older bridge: up to the first missing one. One that has no further
  // catalogues hands the first one back.
  const seen = new Set<string>();
  for (let variant = 1; variant <= MOST_CATALOGS_PER_PATH; variant++) {
    const dir = await catalogVariantDir(fs, rootPath, base, false, variant);
    if (!dir || seen.has(dir)) break;
    seen.add(dir);
    kept.push({ variant, dir });
  }
  return kept;
}
