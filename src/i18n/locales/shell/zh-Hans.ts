// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import type { Translation } from "../../catalogue-types";
import type en from "./en";

export default {
  "shell.home.tooltip": "返回欢迎界面",
  "shell.preferences.tooltip": "{preferences} (Ctrl+,)",
  "shell.extensions": "扩展",
  "shell.reportIssue": "报告问题",
  "shell.developerTools": "开发者工具",
  "shell.developerTools.tooltip": "在单独的窗口中打开开发者工具",
  "shell.closeProject.title": "关闭项目",
  "shell.closeProject.message": "照片仍在导入中。现在关闭会停止导入；已添加的照片会保留在项目中。",
  "shell.closeProject.keepWorking": "继续工作",
  "shell.reconnect": "重新连接原片",
  "shell.reconnecting": "正在重新连接",
  "shell.reconnect.tooltip": "重新授予项目文件夹的访问权限，让 Develop 和导出使用全分辨率原片（浏览器每次会话都会重置此权限）。",
  "shell.reattach": "重新停靠",
  "shell.reattach.tooltip": "将此窗口放回主程序",
  "shell.modules": "模块",
  "shell.module.focus": "在其窗口中打开",
  "shell.module.reattach.tooltip": "重新停靠到此窗口",
  "shell.module.popOut.tooltip": "在新窗口中打开",
  "shell.module.reattach": "{module}：重新停靠到此窗口",
  "shell.module.popOut": "{module}：在新窗口中打开",
  "shell.view": "视图",
  "shell.view.panels": "面板",
  "shell.panelFromSource": "{title} · 来自 {source}",
  "shell.layout": "布局",
  "shell.layout.custom": "自定义",
  "shell.layout.custom.tooltip": "你自己的排列。对布局所做的任何更改都会保存在这里。",
  "shell.layout.manage": "管理布局…",
  "shell.layout.manage.tooltip": "在{preferences}中添加、重命名或删除布局",
  "shell.removeFromRecents": "从最近项目中移除",
} satisfies Translation<typeof en>;
