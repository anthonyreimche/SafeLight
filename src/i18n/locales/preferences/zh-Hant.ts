// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import type { Translation } from "../../catalogue-types";
import type en from "./en";

export default {
  "prefs.title": "偏好設定",
  "prefs.place": "{window} ▸ {section}",
  "prefs.group.general": "一般",
  "prefs.group.extensions": "擴充功能",
  "prefs.section.interface": "介面",
  "prefs.section.library": "圖庫",
  "prefs.section.previews": "預覽",
  "prefs.section.fileFormats": "檔案格式",
  "prefs.section.rendering": "算繪",
  "prefs.section.performance": "效能",
  "prefs.section.export": "匯出",
  "prefs.section.shortcuts": "快速鍵",
  "prefs.section.extensions": "擴充功能",
  "prefs.section.updates": "更新",
  "prefs.section.about": "關於",
  "prefs.section.accessibility": "無障礙",
  "prefs.search.placeholder": "搜尋設定…",
  "prefs.search.label": "搜尋設定",
  "prefs.search.clear": "清除搜尋",
  "prefs.search.none": "沒有符合「{query}」的設定。",
  "prefs.search.open": "開啟{section}",
  "prefs.search.crumb": "{group} ›",
  "prefs.rail.resize": "拖曳以調整寬度",
  "prefs.rail.width": "區段清單的寬度",
  "prefs.resetAll": "還原為預設值",
  "prefs.resetAll.tooltip": "將所有偏好設定還原為預設值（保留主題與版面配置）",
  "prefs.appliesNow": "變更會立即套用",
} satisfies Translation<typeof en>;
