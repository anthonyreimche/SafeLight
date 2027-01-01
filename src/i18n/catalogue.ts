// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The core string catalogue: every area's tables (locales/<area>/<code>.ts)
// merged per language. English (Canadian) is the source; its keys are the
// CoreKey type, so a call naming a key that doesn't exist fails the type check.

import type { Message } from "./format";
import type { BuiltInLanguage } from "./languages";
import actions from "./locales/actions";
import common from "./locales/common";
import controls from "./locales/controls";
import develop from "./locales/develop";
import dialogs from "./locales/dialogs";
import dock from "./locales/dock";
import exporting from "./locales/export";
import extensions from "./locales/extensions";
import kit from "./locales/kit";
import language from "./locales/language";
import naming from "./locales/naming";
import notices from "./locales/notices";
import palette from "./locales/palette";
import photos from "./locales/photos";
import preferences from "./locales/preferences";
import prefsInterface from "./locales/prefs-interface";
import prefsLibrary from "./locales/prefs-library";
import prefsMore from "./locales/prefs-more";
import project from "./locales/project";
import settings from "./locales/settings";
import shell from "./locales/shell";
import shortcuts from "./locales/shortcuts";
import store from "./locales/store";
import welcome from "./locales/welcome";
import workspace from "./locales/workspace";

// A new area goes in both: the spread keeps English's key types.
const AREAS = [common, settings, shell, dialogs, dock, extensions, store, kit, controls, naming, preferences, prefsInterface, prefsLibrary, prefsMore, project, photos, exporting, welcome, notices, develop, shortcuts, workspace, actions, palette, language];
const ENGLISH = {
  ...common.en,
  ...settings.en,
  ...shell.en,
  ...dialogs.en,
  ...dock.en,
  ...extensions.en,
  ...store.en,
  ...kit.en,
  ...controls.en,
  ...naming.en,
  ...preferences.en,
  ...prefsInterface.en,
  ...prefsLibrary.en,
  ...prefsMore.en,
  ...project.en,
  ...photos.en,
  ...exporting.en,
  ...welcome.en,
  ...notices.en,
  ...develop.en,
  ...shortcuts.en,
  ...workspace.en,
  ...actions.en,
  ...palette.en,
  ...language.en,
};

/** A key of the core catalogue. */
export type CoreKey = keyof typeof ENGLISH & string;

export type CoreTable = Partial<Record<CoreKey, Message>>;

const merged = (code: BuiltInLanguage): CoreTable =>
  AREAS.reduce<CoreTable>((table, area) => ({ ...table, ...area[code] }), {});

/** The table of each language Safelight comes with. English is typed whole: every key is there. */
export const CATALOGUES: { en: typeof ENGLISH } & Record<BuiltInLanguage, CoreTable> = {
  en: ENGLISH,
  fr: merged("fr"),
  de: merged("de"),
  "zh-Hans": merged("zh-Hans"),
  "zh-Hant": merged("zh-Hant"),
};

/** Whether `key` is a key of the core catalogue, for keys built at run time. */
export const isCoreKey = (key: string): key is CoreKey => Object.hasOwn(ENGLISH, key);
