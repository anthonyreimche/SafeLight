// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Looking a key up through a chain of languages: core's catalogue and each
// extension's locale files go through the same steps, so a missing key falls
// back the same way everywhere.

import { formatMessage, type Message, type MessageValues } from "./format";

/** Message tables by language code. */
export type MessageTables = Readonly<Record<string, Readonly<Record<string, Message>> | undefined>>;

/** The message for `key` in the first language of `chain` that has it, and
 *  which language that was (its plural rules apply), or null. */
export function lookupMessage(
  tables: MessageTables,
  chain: readonly string[],
  key: string,
): { message: Message; language: string } | null {
  for (const language of chain) {
    if (!Object.hasOwn(tables, language)) continue;
    const table = tables[language];
    if (table && Object.hasOwn(table, key)) return { message: table[key], language };
  }
  return null;
}

const reported = new Set<string>();

/** `key` looked up through `chain` and formatted. A key no language has shows
 *  as itself, with one warning per key, so a missing string reads as a bug
 *  rather than an empty label. */
export function translateWith(
  tables: MessageTables,
  chain: readonly string[],
  key: string,
  values?: MessageValues,
): string {
  const found = lookupMessage(tables, chain, key);
  if (found) return formatMessage(found.message, values, found.language);
  if (!reported.has(key)) {
    reported.add(key);
    console.warn(`[i18n] no message for "${key}" in ${chain.join(", ")}`);
  }
  return key;
}
