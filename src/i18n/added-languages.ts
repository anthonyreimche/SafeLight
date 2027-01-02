// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The languages added from a file (#426), judged against the texts Safelight has
// now: what each one shows, what it lacks, and what can't be used. One whose code
// Safelight comes with is a set of corrections to that language. Kept free of the
// settings and of where the files are kept (kept-languages.ts).

import { create } from "zustand";
import { CATALOGUES } from "./catalogue";
import type { Message } from "./format";
import { reviewText, type LanguageEntries, type LanguageFile, type TextProblem } from "./language-file";
import { isBuiltInLanguage, offerLanguages, type Language } from "./languages";
import type { MessageTables } from "./lookup";
import { SYSTEM_TEXTS } from "./system-texts";

export interface RefusedText {
  /** The extension it belongs to, or null for Safelight's own. */
  extension: string | null;
  key: string;
  problem: TextProblem;
}

export interface AddedLanguage extends Language {
  file: LanguageFile;
  /** Whether it corrects a language Safelight comes with. */
  corrects: boolean;
  /** Safelight's texts it can show, by core key. */
  table: Readonly<Record<string, Message>>;
  /** Of Safelight's own texts, the main process's included. */
  total: number;
  /** Translated from the English Safelight has now; of corrections, those to
   *  extensions' texts too. */
  done: number;
  missing: number;
  /** Translated from an English that has changed since. */
  changed: number;
  refused: readonly RefusedText[];
}

export const useAddedLanguages = create<{ languages: readonly AddedLanguage[] }>(() => ({ languages: [] }));

const textsOf = (entries: LanguageEntries, key: string) => (Object.hasOwn(entries, key) ? entries[key] : undefined);

function judged(file: LanguageFile): AddedLanguage {
  const corrects = isBuiltInLanguage(file.code);
  const table: [string, Message][] = [];
  const refused: RefusedText[] = [];
  const counts = { done: 0, missing: 0, changed: 0, refused: 0 };

  const judge = (english: Readonly<Record<string, Message>>, entries: LanguageEntries, take?: (key: string, message: Message) => void) => {
    for (const [key, source] of Object.entries(english)) {
      const entry = textsOf(entries, key);
      if (corrects && !entry) continue;
      const { state, message, problem } = reviewText(source, entry, file.code);
      counts[state]++;
      if (problem) refused.push({ extension: null, key, problem });
      // Safelight's own translation is of today's English.
      if (message !== undefined && !(corrects && state === "changed")) take?.(key, message);
    }
  };
  judge(CATALOGUES.en, file.texts, (key, message) => table.push([key, message]));
  judge(SYSTEM_TEXTS.en, file.systemTexts);

  for (const [extension, entries] of Object.entries(file.extensions))
    for (const [key, entry] of Object.entries(entries)) {
      const { state, problem } = reviewText(entry.english, entry, file.code);
      if (problem) refused.push({ extension, key, problem });
      if (corrects && state === "done") counts.done++;
    }

  return {
    code: file.code,
    name: file.name,
    file,
    corrects,
    table: Object.fromEntries(table),
    total: Object.keys(CATALOGUES.en).length + Object.keys(SYSTEM_TEXTS.en).length,
    done: counts.done,
    missing: counts.missing,
    changed: counts.changed,
    refused,
  };
}

/** Make `files` the added languages, in place of any before. */
export function setLanguageFiles(files: readonly LanguageFile[]): void {
  const languages = files.map(judged).sort((a, b) => a.name.localeCompare(b.name));
  offerLanguages(languages.map(({ code, name }) => ({ code, name })));
  useAddedLanguages.setState({ languages });
}

let tables: { of: readonly AddedLanguage[]; merged: MessageTables } | null = null;

/** Safelight's texts by language, the added ones over those it comes with. */
export function coreTables(): MessageTables {
  const { languages } = useAddedLanguages.getState();
  if (tables?.of === languages) return tables.merged;
  const merged: Record<string, Readonly<Record<string, Message>>> = { ...CATALOGUES };
  for (const { code, table } of languages) merged[code] = { ...merged[code], ...table };
  tables = { of: languages, merged };
  return merged;
}

