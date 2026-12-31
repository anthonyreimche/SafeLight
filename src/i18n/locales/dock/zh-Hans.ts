// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import type { Translation } from "../../catalogue-types";
import type en from "./en";

export default {
  "dock.missing": "面板“{id}”已停用或未安装。",
  "dock.header.click": "单击可折叠或展开 · Alt+单击仅展开此面板",
  "dock.header.clickSolo": "单击可折叠，或展开并折叠其他面板 · Alt+单击可单独折叠或展开",
  "dock.header.return": "Ctrl+单击可放回原位",
  "dock.header.returnMac": "Cmd+单击可放回原位",
  "dock.header.drag": "拖动可移动",
  "dock.header.menu": "右键单击可查看更多选项",
  "dock.returnToPlace": "放回原位",
  "dock.pin": "固定到顶部",
  "dock.unpin": "取消固定",
  "dock.resetDefaults": "恢复默认值",
  "dock.viewInExtensions": "在“{extensions}”中查看",
  "dock.openInPreferences": "在“{preferences}”中打开",
  "dock.pinned.tooltip": "滚动时固定在该列顶部 · 单击可取消固定",
  "dock.unpinPanel": "取消固定{title}",
  "dock.close.tooltip": "关闭面板",
  "dock.closePanel": "关闭{title}面板",
  "dock.fitHeight": "拖动可调整大小 · 双击可使高度适合面板",
  "dock.effectDot.photo": "“{title}”会改变这张照片",
  "dock.effectDot.selection": "“{title}”会改变至少一张所选照片",
} satisfies Translation<typeof en>;
