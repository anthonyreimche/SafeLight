// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import type { Translation } from "../../catalogue-types";
import type en from "./en";

export default {
  "language.label": "語言",
  "language.system": "跟隨系統（{language}）",
  "language.tooltip": "Safelight 選單、視窗和面板使用的語言。「跟隨系統」會在 Safelight 支援時使用電腦的語言，否則使用英文。附帶翻譯的擴充功能也會隨之切換。",
  "common.continue": "繼續",
  "common.back": "返回",
  "common.cancel": "取消",
  "common.ok": "確定",
  "common.close": "關閉",
  "common.save": "儲存",
  "common.done": "完成",
  "common.skip": "略過",
  "common.reset": "重設",
  "common.delete": "刪除",
  "common.remove": "移除",
  "common.apply": "套用",
  "common.open": "開啟",
  "common.browse": "瀏覽…",
  "common.retry": "重試",
  "common.on": "開",
  "common.off": "關",
  "common.yes": "是",
  "common.no": "否",
  "common.loading": "正在載入…",
  "common.search": "搜尋",
  "common.maximize": "最大化",
  "common.restore": "還原",
  "common.percent": "{value}%",
  "common.sentenceGap": "",
  "scaleStepper.decrease": "減小：{name}",
  "scaleStepper.increase": "增大：{name}",
  "module.library": "圖庫",
  "module.develop": "沖印",
  "colourWheel.disc": "{label}：色相和飽和度",
  "colourWheel.hue": "{label}：色相",
  "colourWheel.saturation": "{label}：飽和度",
  "colourWheel.level": "{label}：{level}",
  "colourWheel.gestures": "拖曳以設定色相和飽和度 · 按住 Shift 精細調整 · 方向鍵逐步調整（Shift：10）· 按兩下重設",
} satisfies Translation<typeof en>;
