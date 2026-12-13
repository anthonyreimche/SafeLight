// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Library and Develop are core's own module ids, which the interface names in
// many places (hints, shortcuts, the tabs). Core names them, so every mention
// reads the same in every language; the extensions that register them supply
// only the English label. Other modules keep their extensions' labels.

import type { CoreKey } from "./catalogue";

const CORE_MODULE_NAMES: Readonly<Record<string, CoreKey>> = {
  library: "module.library",
  develop: "module.develop",
};

/** The catalogue key naming core module `id`, or undefined for any other. */
export const coreModuleNameKey = (id: string): CoreKey | undefined =>
  Object.hasOwn(CORE_MODULE_NAMES, id) ? CORE_MODULE_NAMES[id] : undefined;
