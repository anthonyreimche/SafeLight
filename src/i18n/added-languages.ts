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
import type { LanguageFile } from "./language-file";
import { reviewLanguage, type LanguageReview } from "./language-review";
import { isBuiltInLanguage, offerLanguages, type Language } from "./languages";
import type { MessageTables } from "./lookup";
import { SYSTEM_TEXTS } from "./system-texts";

export interface AddedLanguage extends Language, Omit<LanguageReview, "own"> {
  file: LanguageFile;
  /** Whether it corrects a language Safelight comes with. */
  corrects: boolean;
  /** Safelight's texts it can show, by core key. */
  table: Readonly<Record<string, Message>>;
}

export const useAddedLanguages = create<{ languages: readonly AddedLanguage[] }>(() => ({ languages: [] }));

function judged(file: LanguageFile): AddedLanguage {
  const corrects = isBuiltInLanguage(file.code);
  const { own, ...counts } = reviewLanguage(file, { texts: CATALOGUES.en, systemTexts: SYSTEM_TEXTS.en }, corrects);
  const table = own.flatMap(({ from, key, state, message }): [string, Message][] =>
    // Safelight's own translation is of today's English.
    from === "texts" && message !== undefined && !(corrects && state === "changed") ? [[key, message]] : [],
  );
  return { code: file.code, name: file.name, file, corrects, table: Object.fromEntries(table), ...counts };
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

