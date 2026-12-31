// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import type { Translation } from "../../catalogue-types";
import type en from "./en";

export default {
  "dock.missing": "面板「{id}」已停用或未安裝。",
  "dock.header.click": "按一下可收合或展開 · Alt+按一下僅展開此面板",
  "dock.header.clickSolo": "按一下可收合，或展開並收合其他面板 · Alt+按一下可單獨收合或展開",
  "dock.header.return": "Ctrl+按一下可放回原位",
  "dock.header.returnMac": "Cmd+按一下可放回原位",
  "dock.header.drag": "拖曳可移動",
  "dock.header.menu": "按右鍵可查看更多選項",
  "dock.returnToPlace": "放回原位",
  "dock.pin": "釘選到頂端",
  "dock.unpin": "取消釘選",
  "dock.resetDefaults": "重設為預設值",
  "dock.viewInExtensions": "在「{extensions}」中檢視",
  "dock.openInPreferences": "在「{preferences}」中開啟",
  "dock.pinned.tooltip": "捲動時釘選在該欄頂端 · 按一下可取消釘選",
  "dock.unpinPanel": "取消釘選{title}",
  "dock.close.tooltip": "關閉面板",
  "dock.closePanel": "關閉{title}面板",
  "dock.fitHeight": "拖曳可調整大小 · 按兩下可讓高度符合面板",
  "dock.move.up": "上移",
  "dock.move.down": "下移",
  "dock.move.left": "左移",
  "dock.move.right": "右移",
  "dock.move.leftSide": "移到左側",
  "dock.move.rightSide": "移到右側",
  "dock.move.bottom": "移到底部",
  "dock.move.float": "浮動",
  "dock.leftPanels": "左側面板",
  "dock.rightPanels": "右側面板",
  "dock.bottomPanels": "底部面板",
  "dock.leftWidth": "左側面板的寬度",
  "dock.rightWidth": "右側面板的寬度",
  "dock.bottomHeight": "底部面板的高度",
  "dock.windowWidth": "「{title}」視窗的寬度",
  "dock.windowHeight": "「{title}」視窗的高度",
  "dock.naturalHeight": "符合面板",
  "dock.effectDot.photo": "「{title}」會改變這張相片",
  "dock.effectDot.selection": "「{title}」會改變至少一張所選相片",
} satisfies Translation<typeof en>;
