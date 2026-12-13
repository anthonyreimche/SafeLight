// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Extensions' own translations (#326). An extension declares its languages in
// safelight.json (`languages: { fallback, available }`) and ships one flat
// JSON file per language at locales/<code>.json. Before it activates, the
// files the app's language needs are read: that language, the extension's
// fallback, then English, so api.i18n.t is synchronous from activate on. When
// the app's language changes, the new files are read first and the extension
// switches once they're in, so its text never flashes through English.

import { useMemo } from "react";
import { create } from "zustand";
import type { ExtensionLanguages } from "@/extensions/api/store-types";
import { useSettings } from "@/state/settings-store";
import { formatMessage, isMessage, type Message, type MessageValues } from "./format";
import { languageChain, matchLanguage, resolveLanguage, systemLanguages } from "./languages";
import { lookupMessage } from "./lookup";

export type { ExtensionLanguages };

/** Reads one of the extension's files, `path` from its folder, as parsed JSON. */
export type ReadLocale = (path: string) => Promise<unknown>;

// A BCP 47-shaped code: letters and digits in dash-separated parts. Nothing
// that could step out of locales/ when it names a file.
const CODE = /^[A-Za-z]{2,3}(-[A-Za-z0-9]{1,8}){0,3}$/;
const MAX_LANGUAGES = 64;

/** `value` as a languages declaration, without the codes that aren't codes and
 *  a fallback that isn't one of the languages; null when no language is left. */
export function sanitizeLanguages(value: unknown): ExtensionLanguages | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const { fallback, available } = value as { fallback?: unknown; available?: unknown };
  if (!Array.isArray(available)) return null;
  const codes = available.filter((c): c is string => typeof c === "string" && CODE.test(c)).slice(0, MAX_LANGUAGES);
  if (codes.length !== available.length)
    console.warn(`[i18n] ignored language codes that aren't codes: ${JSON.stringify(available.filter((c) => !codes.includes(c)))}`);
  if (codes.length === 0) return null;
  if (fallback === undefined) return { available: codes };
  if (typeof fallback === "string" && codes.includes(fallback)) return { fallback, available: codes };
  console.warn(`[i18n] the fallback language ${JSON.stringify(fallback)} isn't one of ${codes.join(", ")}; ignored`);
  return { available: codes };
}

interface Entry {
  /** Null for an extension that declared none but listens for changes. */
  languages: ExtensionLanguages | null;
  read: ReadLocale;
  /** Messages by declared code; a file that couldn't be read is an empty table. */
  tables: Record<string, Record<string, Message>>;
  /** The app language the tables were last made complete for. */
  language: string;
  listeners: Set<(language: string) => void>;
}

const entries = new Map<string, Entry>();

/** Told the id of each extension whose language switches, after its own
 *  listeners: core re-translates the text that extension registered. */
const switchListeners = new Set<(id: string) => void>();

/** Bumped per extension whenever its language switches, for useT. */
const useRevisions = create<Record<string, number>>(() => ({}));

const appLanguage = (): string => resolveLanguage(useSettings.getState().language, systemLanguages());

/** The declared files to look `language` up in, in order. */
function codesFor(languages: ExtensionLanguages | null, language: string): string[] {
  const codes: string[] = [];
  if (!languages) return codes;
  for (const tag of languageChain(language, languages.fallback)) {
    const code = matchLanguage(tag, languages.available);
    if (code && !codes.includes(code)) codes.push(code);
  }
  return codes;
}

function messagesOf(id: string, code: string, data: unknown): Record<string, Message> {
  if (typeof data !== "object" || data === null || Array.isArray(data)) {
    console.warn(`[i18n] ${id}: locales/${code}.json isn't an object of messages; ignored`);
    return {};
  }
  const table: Record<string, Message> = {};
  const refused: string[] = [];
  for (const [key, message] of Object.entries(data)) {
    if (isMessage(message)) table[key] = message;
    else refused.push(key);
  }
  if (refused.length)
    console.warn(`[i18n] ${id}: locales/${code}.json has messages that are neither text nor plural forms: ${refused.join(", ")}`);
  return table;
}

async function readTable(id: string, entry: Entry, code: string): Promise<void> {
  if (Object.hasOwn(entry.tables, code)) return;
  let data: unknown;
  try {
    data = await entry.read(`locales/${code}.json`);
  } catch (e) {
    console.warn(`[i18n] ${id}: couldn't read locales/${code}.json:`, e);
    data = {};
  }
  entry.tables[code] = messagesOf(id, code, data);
}

let followingSettings = false;

function followLanguageChanges(): void {
  if (followingSettings) return;
  followingSettings = true;
  useSettings.subscribe((s, prev) => {
    if (s.language === prev.language) return;
    for (const id of entries.keys()) void loadExtensionMessages(id);
  });
}

/** Remember extension `id`'s languages and how to read its files. Call before
 *  loadExtensionMessages; a later call replaces the earlier one. */
export function declareExtensionLanguages(id: string, languages: ExtensionLanguages, read: ReadLocale): void {
  entries.set(id, { languages, read, tables: {}, language: "", listeners: entries.get(id)?.listeners ?? new Set() });
  followLanguageChanges();
}

/** Give extension `id` its messages from tables held in memory, by language
 *  code, available at once: for Safelight's built-in extensions, which ship
 *  no files and activate before a read could finish. */
export function defineExtensionMessages(id: string, tables: Readonly<Record<string, Readonly<Record<string, Message>>>>): void {
  const codes = Object.keys(tables);
  declareExtensionLanguages(id, { available: codes }, async (path) => {
    const code = codes.find((c) => path === `locales/${c}.json`);
    return code === undefined ? {} : tables[code];
  });
  const entry = entries.get(id);
  if (!entry) return;
  for (const code of codes) entry.tables[code] = { ...tables[code] };
  entry.language = appLanguage();
}

/** Read the files the app's language needs that aren't read yet, then switch
 *  the extension to that language, telling its listeners when it changed. */
export async function loadExtensionMessages(id: string): Promise<void> {
  const entry = entries.get(id);
  if (!entry) return;
  const language = appLanguage();
  await Promise.all(codesFor(entry.languages, language).map((code) => readTable(id, entry, code)));
  if (entries.get(id) !== entry || appLanguage() !== language || entry.language === language) return;
  const first = entry.language === "";
  entry.language = language;
  useRevisions.setState((r) => ({ [id]: (r[id] ?? 0) + 1 }));
  if (first) return;
  for (const listener of entry.listeners) listener(language);
  for (const listener of switchListeners) listener(id);
}

/** Drop extension `id`'s messages and listeners, as it stops. */
export function forgetExtensionMessages(id: string): void {
  entries.delete(id);
  useRevisions.setState((r) => ({ [id]: (r[id] ?? 0) + 1 }));
}

/** Extension `id`'s declared languages, or null when it declared none. */
export const extensionLanguages = (id: string): ExtensionLanguages | null => entries.get(id)?.languages ?? null;

/** The app language extension `id` is speaking: the one its files were last
 *  read for, which trails a change until they are in. */
export const extensionLanguage = (id: string): string => entries.get(id)?.language || appLanguage();

/** Text extension `id` registered (a panel title, a setting's label), as it
 *  shows in the extension's language: the message its files give under that
 *  English text as the key, else the text as registered. A plural message
 *  shows its `other` form. */
export function extensionLabel(id: string, text: string): string {
  const entry = entries.get(id);
  if (!entry) return text;
  const found = lookupMessage(entry.tables, codesFor(entry.languages, extensionLanguage(id)), text);
  if (!found) return text;
  return typeof found.message === "string" ? found.message : found.message.other;
}

/** Call `listener` with an extension's id each time its language switches.
 *  Returns the unsubscribe. */
export function onAnyExtensionLanguageChange(listener: (id: string) => void): () => void {
  switchListeners.add(listener);
  return () => void switchListeners.delete(listener);
}

/** `key` from extension `id`'s files, in its language, filled from `values`. */
/** `key` from extension `id`'s files, in its language, filled from `values`.
 *  A key no file has is taken as English text, so an extension can key its
 *  messages by their English and ship no English file. */
export function extensionTranslate(id: string, key: string, values?: MessageValues): string {
  const entry = entries.get(id);
  const found = entry && lookupMessage(entry.tables, codesFor(entry.languages, extensionLanguage(id)), key);
  return found ? formatMessage(found.message, values, found.language) : formatMessage(key, values, "en");
}

/** Call `listener` with the new language each time extension `id` switches,
 *  once its files for it are read. Returns the unsubscribe. */
export function onExtensionLanguageChange(id: string, listener: (language: string) => void): () => void {
  let entry = entries.get(id);
  if (!entry) {
    entry = { languages: null, read: async () => ({}), tables: {}, language: appLanguage(), listeners: new Set() };
    entries.set(id, entry);
    followLanguageChanges();
  }
  const listeners = entry.listeners;
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** React hook: extension `id`'s language, re-rendering when it switches. */
export function useExtensionLanguage(id: string): string {
  useRevisions((r) => r[id] ?? 0);
  useSettings((s) => s.language);
  return extensionLanguage(id);
}

/** React hook: a translator for extension `id`, re-rendering when it switches. */
export function useExtensionT(id: string): (key: string, values?: MessageValues) => string {
  const revision = useRevisions((r) => r[id] ?? 0);
  return useMemo(
    // A new revision is a new language: a new translator, so a memo keyed on
    // it re-runs.
    () => (key: string, values?: MessageValues) => extensionTranslate(id, key, values),
    [id, revision],
  );
}
