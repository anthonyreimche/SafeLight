// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Which Safelight releases can open what this build saves, so going back to an
// earlier one never leaves a project it can't open. Only earlier releases are ever
// asked about, and this build knows them all.

import { compareSemver } from "@/update/semver";
import { CATALOG_VERSION } from "./catalog-errors";
import { EDIT_FORMAT } from "./edit-files";

/** The first release that opens each catalogue version, for the one this build
 *  saves. A raised version without its release here doesn't compile. */
const CATALOGUE_SINCE: Record<typeof CATALOG_VERSION, string> = { 2: "3.2.5" };
/** The same, for the edit file format. */
const EDITS_SINCE: Record<typeof EDIT_FORMAT, string> = { 1: "3.2.0" };

/** Whether the release `version`, older than this build, opens the catalogues and
 *  edits this build saves. A pre-release from before the format's release counts as
 *  one that can't: it may have been built before the change. */
export function opensSavedWork(version: string): boolean {
  return [CATALOGUE_SINCE[CATALOG_VERSION], EDITS_SINCE[EDIT_FORMAT]].every(
    (since) => compareSemver(version, since) >= 0,
  );
}
