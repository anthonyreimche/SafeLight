// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import type { Translation } from "../../catalogue-types";
import type en from "./en";

export default {
  "shortcuts.space": "空格",
  "shortcuts.none": "无",
  "shortcuts.field": "{action} 的快捷键",
  "shortcuts.ofExtension": "{action}（{extension}）",
  "shortcuts.conflict": "与 {actions} 冲突。单击以选择其他按键。",
  "shortcuts.conflict.holder": "与 {actions} 冲突。这些按键归 {holder} 使用。单击以选择其他按键。",
  "shortcuts.rollWheel": "滚动滚轮…",
  "shortcuts.pressKeys": "按下按键…",
  "shortcuts.resetTo": "重置为 {keys}",
  "shortcuts.choose": "选择按键",
  "shortcuts.clash.core": { other: "{extensions} 使用了 {keys}，而这是 Safelight 自己的快捷键；Safelight 会保留它。" },
  "shortcuts.clash.twice": "{extension} 两次使用了 {keys}；该组合归 {action} 使用。",
  "shortcuts.clash.extensions": { other: "{extensions} 都使用 {keys}；该组合归 {holder} 使用。" },
  "shortcuts.clash.many": "{count} 个扩展快捷键与其他操作共用按键。",
  "cursors.pick": "取色器",
  "cursors.pan": "平移",
  "cursors.panning": "平移（拖动中）",
  "cursors.crosshair": "十字准线",
  "cursors.crop-move": "移动",
  "cursors.crop-resize-nwse": "调整大小（↖↘）",
  "cursors.crop-resize-nesw": "调整大小（↗↙）",
  "cursors.crop-resize-ns": "调整大小（↕）",
  "cursors.crop-resize-ew": "调整大小（↔）",
  "cursors.crop-rotate": "旋转",
  "shortcuts.wheel": "滚轮",
  "shortcuts.click": "单击",
  "shortcuts.drag": "拖动",
} satisfies Translation<typeof en>;
