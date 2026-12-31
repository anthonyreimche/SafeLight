// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import type { Translation } from "../../catalogue-types";
import type en from "./en";

export default {
  "extensions.ai.local": "Lokale KI",
  "extensions.ai.server": "Online-KI",
  "extensions.ai.local.tooltip": "Laut Autor nutzt sie ein KI-Modell, das auf Ihrem Computer läuft. Safelight hat das nicht geprüft.",
  "extensions.ai.server.tooltip": "Laut Autor sendet sie Fotos an einen Server, wo ein KI-Modell sie verarbeitet. Safelight hat das nicht geprüft.",
} satisfies Translation<typeof en>;
