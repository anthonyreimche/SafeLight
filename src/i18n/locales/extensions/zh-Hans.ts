// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import type { Translation } from "../../catalogue-types";
import type en from "./en";

export default {
  "extensions.ai.local": "本地 AI",
  "extensions.ai.server": "在线 AI",
  "extensions.ai.local.tooltip": "作者称它使用在你的电脑上运行的 AI 模型。Safelight 未核实此说明。",
  "extensions.ai.server.tooltip": "作者称它会将照片发送到服务器，由那里的 AI 模型处理。Safelight 未核实此说明。",
} satisfies Translation<typeof en>;
