// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The rules for language files, for use outside the app: the website's Translate
// page and the workflow for translations sent in. They load this bundled, as
// site/translation-rules.js (npm run build:translation-rules), and a test holds
// the bundle to these sources.

import {
  languageFileOf,
  LanguageFileError,
  languageFileText,
  languageTemplate,
  MAX_FILE_BYTES,
  ownName,
  parseLanguageFile,
  problemRemark,
  remarkInEnglish,
  reviewText,
  sameMessage,
  type TextProblem,
} from "./language-file";
import { canonicalTag, SOURCE_LANGUAGE } from "./language-tags";
import { newLocale, readLocale, withLanguage, withTexts } from "./locale-source";
import { OTHER_LANGUAGES } from "./other-languages";
import { correctionsText, LICENCE_SENTENCE, mailText, readSentText } from "./sent-as-text";
import { judgeSent, SHIPS_FROM } from "./sent-translation";

/** The folders of src/i18n/locales, as a page can't list them. */
const AREAS =
  "actions common controls develop dialogs dock export extensions kit language naming notices palette photos preferences prefs-interface prefs-library prefs-more project settings shell shortcuts store welcome workspace".split(
    " ",
  );

const problemText = (problem: TextProblem): string => remarkInEnglish(problemRemark(problem));

/** What a language file says of itself, for whoever opens it in a text editor. */
const ABOUT = (["write", "quotes", "braces", "plurals", "order", "load"] as const).map((about) => remarkInEnglish({ key: `languageFile.about.${about}` }));

const TRANSLATION_RULES = {
  ABOUT,
  AREAS,
  LICENCE_SENTENCE,
  MAX_FILE_BYTES,
  OTHER_LANGUAGES,
  SHIPS_FROM,
  SOURCE_LANGUAGE,
  LanguageFileError,
  canonicalTag,
  correctionsText,
  judgeSent,
  languageFileOf,
  languageFileText,
  languageTemplate,
  mailText,
  newLocale,
  ownName,
  parseLanguageFile,
  /** Why a text can't be used, in English. */
  problemText,
  readLocale,
  readSentText,
  reviewText,
  sameMessage,
  withLanguage,
  withTexts,
};

export type TranslationRules = typeof TRANSLATION_RULES;

Object.assign(globalThis, { SafelightTranslationRules: TRANSLATION_RULES });
