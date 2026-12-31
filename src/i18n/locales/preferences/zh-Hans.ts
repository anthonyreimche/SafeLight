// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import type { Translation } from "../../catalogue-types";
import type en from "./en";

export default {
  "prefs.title": "偏好设置",
  "prefs.place": "{window} ▸ {section}",
  "prefs.group.general": "通用",
  "prefs.group.extensions": "扩展",
  "prefs.section.interface": "界面",
  "prefs.section.library": "图库",
  "prefs.section.previews": "预览",
  "prefs.section.fileFormats": "文件格式",
  "prefs.section.rendering": "渲染",
  "prefs.section.performance": "性能",
  "prefs.section.export": "导出",
  "prefs.section.shortcuts": "快捷键",
  "prefs.section.extensions": "扩展",
  "prefs.section.updates": "更新",
  "prefs.section.about": "关于",
  "prefs.section.accessibility": "辅助功能",
  "prefs.search.placeholder": "搜索设置…",
  "prefs.search.label": "搜索设置",
  "prefs.search.clear": "清除搜索",
  "prefs.search.none": "没有与“{query}”匹配的设置。",
  "prefs.search.open": "打开{section}",
  "prefs.search.crumb": "{group} ›",
  "prefs.rail.resize": "拖动以调整宽度",
  "prefs.rail.width": "分区列表的宽度",
  "prefs.resetAll": "恢复默认设置",
  "prefs.resetAll.tooltip": "将所有偏好设置恢复为默认值（保留主题和布局）",
  "prefs.appliesNow": "更改立即生效",
} satisfies Translation<typeof en>;
