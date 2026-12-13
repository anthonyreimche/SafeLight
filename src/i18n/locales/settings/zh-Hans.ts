// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import type { Translation } from "../../catalogue-types";
import type en from "./en";

export default {
  "settings.theme": "主题",
  "settings.uiFont": "界面字体",
  "settings.uiFont.afacad": "Afacad（默认）",
  "settings.uiFont.jetbrainsMono": "JetBrains Mono",
  "settings.uiFont.systemSans": "系统无衬线字体",
  "settings.uiFont.inter": "Inter",
  "settings.uiFont.serif": "衬线字体",
  "settings.uiScale": "界面缩放",
  "settings.uiScale.decrease": "缩小界面",
  "settings.uiScale.increase": "放大界面",
  "settings.accessibility": "辅助功能",
  "settings.highContrast": "高对比度",
  "settings.largerText": "更大的文字",
  "settings.largerControls": "更大的控件",
  "settings.strongFocus": "醒目的焦点指示",
  "settings.lowercaseHeadings": "标题不用全大写",
  "settings.reduceTransparency": "减少透明效果",
  "settings.reduceMotion": "减少动态效果",
  "settings.canvasSurround": "画布背景",
  "settings.canvasSurround.shade": "画布背景色调",
  "settings.shade.black": "黑色",
  "settings.shade.darkGrey": "深灰",
  "settings.shade.grey": "灰色",
  "settings.shade.midGrey": "中灰",
  "settings.shade.middleGrey": "中性灰",
  "settings.shade.lightGrey": "浅灰",
  "settings.shade.white": "白色",
  "settings.sliderJumpToCursor": "滑块跳到指针处",
  "settings.singleKeyShortcuts": "单键快捷键",
  "settings.restoreLastProject": "启动时恢复上次的项目",
} satisfies Translation<typeof en>;
