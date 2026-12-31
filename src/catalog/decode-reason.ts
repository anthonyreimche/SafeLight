// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Why a photo has no preview (CatalogPhoto.decodeError). The reason is saved with
// the photo, in English whatever the language, and put into words again where it
// is shown.

import { CATALOGUES, type CoreKey } from "@/i18n/catalogue";
import type { Translate } from "@/i18n";

const REASONS = {
  rawUnsupported: "photos.decode.rawUnsupported",
  rawUnread: "photos.decode.rawUnread",
  tiff: "photos.decode.tiff",
  heic: "photos.decode.heic",
  none: "photos.decode.none",
} as const satisfies Record<string, CoreKey>;

/** The reason as it is saved. */
export const savedReason = (reason: keyof typeof REASONS): string => CATALOGUES.en[REASONS[reason]];

/** A saved reason in the language of `t`; one another version saved stays as it is. */
export function shownReason(t: Translate, saved: string): string {
  const key = Object.values(REASONS).find((k) => CATALOGUES.en[k] === saved);
  return key ? t(key) : saved;
}
