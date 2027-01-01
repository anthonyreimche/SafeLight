// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Where the added languages live: the main process keeps each file in the user
// data folder, as it speaks them too, and the windows read them from there. A
// record in localStorage says which there are, so a start without any doesn't
// wait for the answer, and tells the other windows of a change.

import { privilegedWindow } from "@/native/privileged";
import { saveText } from "@/extensions/api/files";
import type { NativeWindowBridge } from "@/extensions/types";
import { getSettings, updateSettings } from "@/state/settings-store";
import { setLanguageFiles, useAddedLanguages } from "./added-languages";
import { CATALOGUES } from "./catalogue";
import { extensionTexts } from "./extension-messages";
import { currentLanguage, t } from "./index";
import {
  keptFileText,
  languageFileText,
  ownName,
  parseLanguageFile,
  type LanguageEntry,
  type LanguageFile,
  type ShippedTexts,
  type SourceText,
  type TextProblem,
} from "./language-file";
import { isBuiltInLanguage, markPageLanguage, offeredLanguages } from "./languages";
import type { Message } from "./format";
import { SYSTEM_TEXTS } from "./system-texts";

const RECORD_KEY = "sl_added_languages";

type LanguageStore = Required<Pick<NativeWindowBridge, "languageFiles" | "keepLanguage" | "forgetLanguage">>;

function store(): LanguageStore | null {
  const bridge = privilegedWindow();
  return bridge?.languageFiles && bridge.keepLanguage && bridge.forgetLanguage ? (bridge as LanguageStore) : null;
}

/** Whether languages can be added here: not in a plain browser. */
export const canAddLanguages = (): boolean => store() !== null;

/** Whether this profile had added languages when it was last used: a window that
 *  has waits for them, so it doesn't open in English first. */
export function expectsAddedLanguages(): boolean {
  try {
    return localStorage.getItem(RECORD_KEY) !== null;
  } catch {
    return false;
  }
}

function record(): void {
  const { languages } = useAddedLanguages.getState();
  try {
    if (languages.length === 0) localStorage.removeItem(RECORD_KEY);
    else localStorage.setItem(RECORD_KEY, JSON.stringify({ codes: languages.map((l) => l.code), at: Date.now() }));
  } catch {}
}

/** Read the kept files and speak them. Never rejects: a file that can't be read
 *  any more is left out, with a warning. */
export async function loadAddedLanguages(): Promise<void> {
  const files: LanguageFile[] = [];
  try {
    for (const text of (await store()?.languageFiles()) ?? []) {
      try {
        files.push(parseLanguageFile(text));
      } catch (e) {
        console.warn("[i18n] a kept language file can't be used:", e);
      }
    }
  } catch (e) {
    console.warn("[i18n] couldn't read the added languages:", e);
  }
  if (files.length === 0 && useAddedLanguages.getState().languages.length === 0) return;
  setLanguageFiles(files);
  markPageLanguage(currentLanguage());
}

/** Follow languages added or removed in another window. Returns the unsubscribe. */
export function watchAddedLanguages(): () => void {
  const changed = (e: StorageEvent) => {
    if (e.key === RECORD_KEY) void loadAddedLanguages();
  };
  window.addEventListener("storage", changed);
  return () => window.removeEventListener("storage", changed);
}

const shippedIn = <T extends ShippedTexts>(tables: Readonly<Record<string, T>>, code: string): ShippedTexts =>
  isBuiltInLanguage(code) ? tables[code] : {};

/** Add the language `text`, a language file, holds, or its corrections to one
 *  Safelight has. Throws a MessageError when it can't be used. */
export async function addLanguageFile(text: string): Promise<LanguageFile> {
  const file = parseLanguageFile(text);
  const extensions = await extensionTexts(file.code);
  const kept = keptFileText(file, {
    texts: shippedIn(CATALOGUES, file.code),
    systemTexts: shippedIn(SYSTEM_TEXTS, file.code),
    extensions: Object.fromEntries([...extensions].map(([id, texts]) => [id, texts.shipped])),
  });
  await store()?.keepLanguage(file.code, kept);
  await loadAddedLanguages();
  record();
  return file;
}

/** Take the added language `code`, or the corrections to it, out. */
export async function removeLanguage(code: string): Promise<void> {
  await store()?.forgetLanguage(code);
  if (getSettings().language === code && !isBuiltInLanguage(code)) updateSettings({ language: "system" });
  await loadAddedLanguages();
  record();
}

/** What keeps a text from being used, in the language in use. */
export function problemText(problem: TextProblem): string {
  switch (problem.kind) {
    case "placeholders":
      return problem.names
        ? t("languageFile.problem.placeholders", { names: problem.names })
        : t("languageFile.problem.noPlaceholders");
    case "shape":
      return t("languageFile.problem.shape");
    case "other":
      return t("languageFile.problem.other");
    case "long":
      return t("languageFile.problem.long");
    case "characters":
      return t("languageFile.problem.characters");
  }
}

const ABOUT = [
  "languageFile.about.write",
  "languageFile.about.quotes",
  "languageFile.about.braces",
  "languageFile.about.plurals",
  "languageFile.about.order",
  "languageFile.about.load",
] as const;

function sourcesOf(
  english: Readonly<Record<string, Message>>,
  entries: Readonly<Record<string, LanguageEntry>> = {},
  shipped: ShippedTexts,
): SourceText[] {
  return Object.entries(english).map(([key, source]) => ({
    key,
    english: source,
    ...(Object.hasOwn(entries, key) ? { entry: entries[key] } : {}),
    ...(Object.hasOwn(shipped, key) ? { shipped: shipped[key] } : {}),
  }));
}

/** The language file for `code` with every text there is now: Safelight's, those
 *  of the extensions that are on, and any an earlier file has for others. */
export async function languageTexts(code: string): Promise<string> {
  const file = useAddedLanguages.getState().languages.find((l) => l.code === code)?.file;
  const installed = await extensionTexts(code);
  const extensions: Record<string, SourceText[]> = {};
  for (const id of [...new Set([...installed.keys(), ...Object.keys(file?.extensions ?? {})])].sort()) {
    const entries = file?.extensions[id] ?? {};
    const texts = installed.get(id);
    const english = texts?.english ?? Object.fromEntries(Object.entries(entries).map(([key, e]) => [key, e.english]));
    extensions[id] = sourcesOf(english, entries, texts?.shipped ?? {});
  }
  return languageFileText({
    code,
    name: file?.name ?? offeredLanguages().find((l) => l.code === code)?.name ?? ownName(code),
    about: ABOUT.map((key) => t(key)),
    madeWith: __APP_VERSION__,
    texts: sourcesOf(CATALOGUES.en, file?.texts, shippedIn(CATALOGUES, code)),
    systemTexts: sourcesOf(SYSTEM_TEXTS.en, file?.systemTexts, shippedIn(SYSTEM_TEXTS, code)),
    extensions,
    explain: problemText,
  });
}

/** Save the language file for `code` where the person points; false when they cancel. */
export const saveLanguageTexts = async (code: string): Promise<boolean> =>
  saveText(`safelight-${code}.json`, await languageTexts(code), "application/json");
