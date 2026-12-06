// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Project data an extension keeps outside the catalogue (its collections, a
// keyword tree) that it wants in the project's history: it gives a value to
// commit and takes one back on a checkout or merge
// (api.registerHistorySection). Kept as sections/<extension id>/<id>.json.

export interface HistorySection {
  /** Names the file: letters, digits, ".", "_" and "-", up to 80. */
  id: string;
  /** The value for the open project, as JSON, or null to keep no file. */
  read(): unknown;
  /** Take back a value from the history (null: the commit had no file). */
  write(value: unknown): void | Promise<void>;
}

export interface RegisteredSection {
  extensionId: string;
  path: string;
  section: HistorySection;
}

const SECTION_ID = /^[A-Za-z0-9._-]{1,80}$/;
const EXTENSION_ID = /^[A-Za-z0-9._-]{1,120}$/;
const sections = new Map<string, RegisteredSection>();

/** Register `section` for `extensionId`; returns the call that removes it. */
export function registerHistorySection(extensionId: string, section: HistorySection): () => void {
  if (!section || typeof section.read !== "function" || typeof section.write !== "function")
    throw new Error("registerHistorySection: a section needs an id, read() and write()");
  if (!SECTION_ID.test(String(section.id))) throw new Error("registerHistorySection: an id is 1 to 80 letters, digits, '.', '_' or '-'");
  if (!EXTENSION_ID.test(extensionId)) throw new Error(`registerHistorySection: ${extensionId} can't name a history folder`);
  const path = `sections/${extensionId}/${section.id}.json`;
  const entry = { extensionId, path, section };
  sections.set(path, entry);
  return () => {
    if (sections.get(path) === entry) sections.delete(path);
  };
}

export const historySections = (): RegisteredSection[] => [...sections.values()];
