// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import type { Translation } from "../../catalogue-types";
import type en from "./en";

export default {
  "palette.placeholder": "搜索命令、文件夹和照片…",
  "palette.words": "{name} 的参数",
  "palette.recent": "最近使用",
  "palette.commands": "命令",
  "palette.folders": "文件夹",
  "palette.photos": "照片",
  "palette.photo": "照片",
  "palette.firstOf": "{shown}/{count}",
  "palette.none": "没有与“{query}”匹配的内容。",
  "palette.unavailable": "目前无法使用",
  "palette.goToModule": "转到{module}",
  "palette.section": "{group} › {name}",
  "palette.userGuide": "用户指南",
  "palette.whatsNew": "新增内容",
  "palette.projectFolder": "整个项目",
  "palette.examples": "示例",
  "palette.usage": "用法",
  "palette.running": "正在运行 {name}",
  "palette.stop": "停止",
  "palette.finished": "{name} 已完成。",
  "palette.saved": "{name} 已保存 {files}。",
  "palette.failed": "{name} 未能完成：{reason}",
  "palette.results": "{count} 个结果",
} satisfies Translation<typeof en>;
