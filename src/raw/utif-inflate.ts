// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// UTIF asks `require` for its inflater, or the global scope where there is no
// `require`. A worker's bundle has neither, so there a deflated TIFF ("ZIP" in
// most editors) failed to read. Import this ahead of utif2, which looks once, as
// it loads.

import pako from "pako";

(globalThis as { pako?: typeof pako }).pako ??= pako;
