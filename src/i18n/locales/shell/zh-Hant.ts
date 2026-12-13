// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import type { Translation } from "../../catalogue-types";
import type en from "./en";

export default {
  "shell.home.tooltip": "返回歡迎畫面",
  "shell.preferences.tooltip": "{preferences} (Ctrl+,)",
  "shell.extensions": "擴充功能",
  "shell.reportIssue": "回報問題",
  "shell.developerTools": "開發人員工具",
  "shell.developerTools.tooltip": "在獨立視窗中開啟開發人員工具",
  "shell.closeProject.title": "關閉專案",
  "shell.closeProject.message": "照片仍在匯入中。現在關閉會停止匯入；已加入的照片會保留在專案中。",
  "shell.closeProject.keepWorking": "繼續工作",
  "shell.reconnect": "重新連接原始檔",
  "shell.reconnecting": "正在重新連接",
  "shell.reconnect.tooltip": "重新授予專案資料夾的存取權，讓 Develop 和輸出使用完整解析度的原始檔（瀏覽器每次工作階段都會重設此權限）。",
  "shell.reattach": "重新停駐",
  "shell.reattach.tooltip": "將此視窗放回主程式",
  "shell.modules": "模組",
  "shell.module.focus": "在其視窗中開啟",
  "shell.module.reattach.tooltip": "重新停駐到此視窗",
  "shell.module.popOut.tooltip": "在新視窗中開啟",
  "shell.module.reattach": "{module}：重新停駐到此視窗",
  "shell.module.popOut": "{module}：在新視窗中開啟",
  "shell.view": "檢視",
  "shell.view.panels": "面板",
  "shell.panelFromSource": "{title} · 來自 {source}",
  "shell.layout": "版面配置",
  "shell.layout.custom": "自訂",
  "shell.layout.custom.tooltip": "你自己的排列。對版面配置所做的任何變更都會儲存在這裡。",
  "shell.layout.manage": "管理版面配置…",
  "shell.layout.manage.tooltip": "在{preferences}中新增、重新命名或刪除版面配置",
  "shell.removeFromRecents": "從最近使用的專案中移除",
} satisfies Translation<typeof en>;
