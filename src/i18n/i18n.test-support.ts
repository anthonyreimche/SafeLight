// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { CATALOGUES, type CoreKey } from "./catalogue";
import type { MessageValues } from "./format";
import type { LanguageCode } from "./languages";
import { translateWith } from "./lookup";

/** `key` as `language` shows it, for tests that switch language and look for
 *  the result without hard-coding a translation. */
export const textIn = (language: LanguageCode, key: CoreKey, values?: MessageValues): string =>
  translateWith(CATALOGUES, [language, "en"], key, values);
