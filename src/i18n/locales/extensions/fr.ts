// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import type { Translation } from "../../catalogue-types";
import type en from "./en";

export default {
  "extensions.ai.local": "IA locale",
  "extensions.ai.server": "IA en ligne",
  "extensions.ai.local.tooltip": "Selon son auteur, elle utilise un modèle d'IA qui s'exécute sur votre ordinateur. Safelight ne l'a pas vérifié.",
  "extensions.ai.server.tooltip": "Selon son auteur, elle envoie des photos à un serveur, où un modèle d'IA les traite. Safelight ne l'a pas vérifié.",
} satisfies Translation<typeof en>;
