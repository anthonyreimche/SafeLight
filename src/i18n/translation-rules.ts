// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The rules for language files, for use outside the app: the website's Translate
// page and the workflow for translations sent in. They load this bundled, as
// site/translation-rules.js (npm run build:translation-rules), and a test holds
// the bundle to these sources.

import { LanguageFileError, MAX_FILE_BYTES, parseLanguageFile, problemRemark, remarkInEnglish, type TextProblem } from "./language-file";
import { canonicalTag, SOURCE_LANGUAGE } from "./language-tags";
import { newLocale, readLocale, withLanguage, withTexts } from "./locale-source";
import { judgeSent, SHIPS_FROM } from "./sent-translation";

/** The folders of src/i18n/locales, as a page can't list them. */
const AREAS =
  "actions common controls develop dialogs dock export extensions kit language naming notices palette photos preferences prefs-interface prefs-library prefs-more project settings shell shortcuts store welcome workspace".split(
    " ",
  );

const TRANSLATION_RULES = {
  AREAS,
  MAX_FILE_BYTES,
  SHIPS_FROM,
  SOURCE_LANGUAGE,
  LanguageFileError,
  canonicalTag,
  judgeSent,
  newLocale,
  parseLanguageFile,
  /** Why a text can't be used, in English. */
  problemText: (problem: TextProblem): string => remarkInEnglish(problemRemark(problem)),
  readLocale,
  withLanguage,
  withTexts,
};

export type TranslationRules = typeof TRANSLATION_RULES;

Object.assign(globalThis, { SafelightTranslationRules: TRANSLATION_RULES });
