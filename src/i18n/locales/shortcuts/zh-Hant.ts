// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import type { Translation } from "../../catalogue-types";
import type en from "./en";

export default {
  "shortcuts.space": "空白鍵",
  "shortcuts.none": "無",
  "shortcuts.field": "{action} 的快速鍵",
  "shortcuts.ofExtension": "{action}（{extension}）",
  "shortcuts.conflict": "與 {actions} 衝突。按一下以選擇其他按鍵。",
  "shortcuts.conflict.holder": "與 {actions} 衝突。這些按鍵歸 {holder} 使用。按一下以選擇其他按鍵。",
  "shortcuts.rollWheel": "滾動滾輪…",
  "shortcuts.pressKeys": "按下按鍵…",
  "shortcuts.resetTo": "重設為 {keys}",
  "shortcuts.choose": "選擇按鍵",
  "shortcuts.clash.core": { other: "{extensions} 使用了 {keys}，而這是 Safelight 自己的快速鍵；Safelight 會保留它。" },
  "shortcuts.clash.twice": "{extension} 兩次使用了 {keys}；該組合歸 {action} 使用。",
  "shortcuts.clash.extensions": { other: "{extensions} 都使用 {keys}；該組合歸 {holder} 使用。" },
  "shortcuts.clash.many": "{count} 個擴充功能快速鍵與其他動作共用按鍵。",
  "cursors.pick": "取色器",
  "cursors.pan": "平移",
  "cursors.panning": "平移（拖曳中）",
  "cursors.crosshair": "十字準線",
  "cursors.crop-move": "移動",
  "cursors.crop-resize-nwse": "調整大小（↖↘）",
  "cursors.crop-resize-nesw": "調整大小（↗↙）",
  "cursors.crop-resize-ns": "調整大小（↕）",
  "cursors.crop-resize-ew": "調整大小（↔）",
  "cursors.crop-rotate": "旋轉",
  "shortcuts.wheel": "滾輪",
  "shortcuts.click": "按一下",
  "shortcuts.drag": "拖曳",
} satisfies Translation<typeof en>;
