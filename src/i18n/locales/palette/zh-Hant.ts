// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import type { Translation } from "../../catalogue-types";
import type en from "./en";

export default {
  "palette.placeholder": "搜尋命令、資料夾和相片…",
  "palette.words": "{name} 的參數",
  "palette.recent": "最近使用",
  "palette.commands": "命令",
  "palette.folders": "資料夾",
  "palette.photos": "相片",
  "palette.photo": "相片",
  "palette.firstOf": "{shown}/{count}",
  "palette.none": "沒有符合「{query}」的項目。",
  "palette.unavailable": "目前無法使用",
  "palette.goToModule": "前往{module}",
  "palette.section": "{group} › {name}",
  "palette.userGuide": "使用者指南",
  "palette.whatsNew": "最新消息",
  "palette.projectFolder": "整個專案",
  "palette.examples": "範例",
  "palette.usage": "用法",
  "palette.running": "正在執行 {name}",
  "palette.stop": "停止",
  "palette.finished": "{name} 已完成。",
  "palette.saved": "{name} 已儲存 {files}。",
  "palette.failed": "{name} 無法完成：{reason}",
  "palette.results": "{count} 個結果",
} satisfies Translation<typeof en>;
