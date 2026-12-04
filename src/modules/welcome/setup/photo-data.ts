// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Where ratings, keywords and edits are kept: in Safelight's own catalogue
// only, or in .xmp sidecars beside the photos too, for other programs to
// read. The sidecars are XMP Tools' work, and it writes them only once its
// own setting is on, so the welcome setup asks, installs it with the rest and
// turns that setting on.

import { bannedReasonIn, isVerifiedIn } from "@/extensions/trust";
import type { TrustList } from "@/extensions/types";
import type { KitExtension } from "./kits";

export type PhotoData = "catalog" | "xmp";

export const XMP_TOOLS = {
  /** Lowercased, like every repo the setup keeps. */
  repo: "anthonyreimche/xmp-tools",
  id: "com.safelight.xmp-tools",
  writeSetting: "writeXmpSidecars",
} as const;

export const XMP_TOOLS_INSTALL: KitExtension = {
  repo: XMP_TOOLS.repo,
  name: "XMP Tools",
  summary: "Reads and writes .xmp sidecars beside your photos.",
};

/** Whether the trust list lets setup install XMP Tools now. */
export const xmpToolsOffered = (trust: TrustList): boolean =>
  isVerifiedIn(trust, XMP_TOOLS.repo) && !bannedReasonIn(trust, XMP_TOOLS.repo);
