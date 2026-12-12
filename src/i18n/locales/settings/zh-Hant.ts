// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import type { Translation } from "../../catalogue-types";
import type en from "./en";

export default {
  "settings.theme": "主題",
  "settings.uiFont": "介面字型",
  "settings.uiFont.afacad": "Afacad（預設）",
  "settings.uiFont.jetbrainsMono": "JetBrains Mono",
  "settings.uiFont.systemSans": "系統無襯線字型",
  "settings.uiFont.inter": "Inter",
  "settings.uiFont.serif": "襯線字型",
  "settings.uiScale": "介面縮放",
  "settings.uiScale.decrease": "縮小介面",
  "settings.uiScale.increase": "放大介面",
  "settings.accessibility": "無障礙",
  "settings.highContrast": "高對比",
  "settings.largerText": "較大的文字",
  "settings.largerControls": "較大的控制項",
  "settings.strongFocus": "醒目的焦點指示",
  "settings.lowercaseHeadings": "標題不用全大寫",
  "settings.reduceTransparency": "減少透明效果",
  "settings.reduceMotion": "減少動態效果",
  "settings.canvasSurround": "畫布背景",
  "settings.canvasSurround.shade": "畫布背景色調",
  "settings.shade.black": "黑色",
  "settings.shade.darkGrey": "深灰",
  "settings.shade.grey": "灰色",
  "settings.shade.midGrey": "中灰",
  "settings.shade.middleGrey": "中性灰",
  "settings.shade.lightGrey": "淺灰",
  "settings.shade.white": "白色",
  "settings.sliderJumpToCursor": "滑桿跳到指標處",
  "settings.singleKeyShortcuts": "單鍵快速鍵",
  "settings.restoreLastProject": "啟動時還原上次的專案",
} satisfies Translation<typeof en>;
