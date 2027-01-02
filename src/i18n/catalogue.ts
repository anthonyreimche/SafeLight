// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The core string catalogue: every area's tables (locales/<area>/<code>.ts)
// merged per language, for the languages in language-list.ts. English (Canadian) is the source; its keys are the
// CoreKey type, so a call naming a key that doesn't exist fails the type check.

import type { Message } from "./format";
import { LANGUAGES } from "./language-list";
import type { BuiltInLanguage } from "./languages";
import actions from "./locales/actions/en";
import common from "./locales/common/en";
import controls from "./locales/controls/en";
import develop from "./locales/develop/en";
import dialogs from "./locales/dialogs/en";
import dock from "./locales/dock/en";
import exporting from "./locales/export/en";
import extensions from "./locales/extensions/en";
import kit from "./locales/kit/en";
import language from "./locales/language/en";
import naming from "./locales/naming/en";
import notices from "./locales/notices/en";
import palette from "./locales/palette/en";
import photos from "./locales/photos/en";
import preferences from "./locales/preferences/en";
import prefsInterface from "./locales/prefs-interface/en";
import prefsLibrary from "./locales/prefs-library/en";
import prefsMore from "./locales/prefs-more/en";
import project from "./locales/project/en";
import settings from "./locales/settings/en";
import shell from "./locales/shell/en";
import shortcuts from "./locales/shortcuts/en";
import store from "./locales/store/en";
import welcome from "./locales/welcome/en";
import workspace from "./locales/workspace/en";

// A new area goes here; its translations are found by their place.
const ENGLISH = {
  ...common,
  ...settings,
  ...shell,
  ...dialogs,
  ...dock,
  ...extensions,
  ...store,
  ...kit,
  ...controls,
  ...naming,
  ...preferences,
  ...prefsInterface,
  ...prefsLibrary,
  ...prefsMore,
  ...project,
  ...photos,
  ...exporting,
  ...welcome,
  ...notices,
  ...develop,
  ...shortcuts,
  ...workspace,
  ...actions,
  ...palette,
  ...language,
};

/** A key of the core catalogue. */
export type CoreKey = keyof typeof ENGLISH & string;

export type CoreTable = Partial<Record<CoreKey, Message>>;

const TRANSLATIONS = import.meta.glob<CoreTable>(["./locales/*/*.ts", "!./locales/*/en.ts"], { eager: true, import: "default" });

const merged = (code: string): CoreTable =>
  Object.assign({}, ...Object.keys(TRANSLATIONS).filter((file) => file.endsWith(`/${code}.ts`)).map((file) => TRANSLATIONS[file]));

/** The table of each language Safelight comes with. English is typed whole: every key is there. */
export const CATALOGUES = {
  ...Object.fromEntries(LANGUAGES.map(({ code }) => [code, merged(code)])),
  en: ENGLISH,
} as { en: typeof ENGLISH } & Record<BuiltInLanguage, CoreTable>;

/** Whether `key` is a key of the core catalogue, for keys built at run time. */
export const isCoreKey = (key: string): key is CoreKey => Object.hasOwn(ENGLISH, key);
