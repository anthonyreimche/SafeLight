// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// An error a person may read. Its message is English, for the log, for `slu` and
// for code that reads messages; shownMessage (index.ts) says it in the language
// in use where it is shown. Kept free of the settings, so a module that only
// throws one doesn't load them.

import { CATALOGUES, type CoreKey } from "./catalogue";
import type { MessageValues } from "./format";
import { SOURCE_LANGUAGE } from "./languages";
import { translateWith } from "./lookup";

/** A value may be another error, shown in turn. */
export type ErrorValues = Readonly<Record<string, string | number | Error>>;

const english = (values: ErrorValues | undefined): MessageValues | undefined =>
  values &&
  Object.fromEntries(Object.entries(values).map(([name, v]) => [name, v instanceof Error ? v.message : v]));

interface Said {
  key: CoreKey;
  values: ErrorValues | undefined;
}

const said = new WeakMap<object, Said>();

/** The catalogue message `error` was made from, or undefined for any other error. */
export const saidBy = (error: unknown): Said | undefined =>
  typeof error === "object" && error !== null ? said.get(error) : undefined;

const inEnglish = (key: CoreKey, values: ErrorValues | undefined): string =>
  translateWith(CATALOGUES, [SOURCE_LANGUAGE], key, english(values));

export class MessageError extends Error {
  constructor(key: CoreKey, values?: ErrorValues) {
    super(inEnglish(key, values));
    said.set(this, { key, values });
  }
}

/** The same as a DOMException called `name`, as a browser's file handle throws. */
export function messageException(key: CoreKey, values: ErrorValues, name: string): DOMException {
  const error = new DOMException(inEnglish(key, values), name);
  said.set(error, { key, values });
  return error;
}
