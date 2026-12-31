// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import type { Translation } from "../../catalogue-types";
import type en from "./en";

export default {
  "extensions.ai.local": "本機 AI",
  "extensions.ai.server": "線上 AI",
  "extensions.ai.local.tooltip": "作者表示它使用在你的電腦上執行的 AI 模型。Safelight 未查證此說明。",
  "extensions.ai.server.tooltip": "作者表示它會將照片傳送到伺服器，由那裡的 AI 模型處理。Safelight 未查證此說明。",
} satisfies Translation<typeof en>;
