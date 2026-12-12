// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import type { Translation } from "../../catalogue-types";
import type en from "./en";

export default {
  "dialogs.window.restore.tooltip": "还原为窗口",
  "dialogs.report.titleLabel": "标题",
  "dialogs.report.titlePlaceholder": "简短概述，例如：导出后滑块不再响应",
  "dialogs.report.descriptionLabel": "发生了什么？",
  "dialogs.report.descriptionPlaceholder": "发生了什么？在那之前你正在做什么？如果能再次重现，请列出步骤。",
  "dialogs.report.attach": "附加窗口截图",
  "dialogs.report.screenshotAlt": "窗口截图",
  "dialogs.report.screenshotNote": "截图会显示此窗口中的所有内容，包括你的照片。“在 GitHub 上打开”会将其复制到剪贴板，替换其中原有的内容；在问题中按 {key} 即可附加。",
  "dialogs.report.copyImage": "复制图像",
  "dialogs.report.included": "随报告附带",
  "dialogs.report.collecting": "正在收集…",
  "dialogs.report.privacy": "GPS 位置和序列号从不包含在内，Safelight 识别出的文件夹名称和照片文件名也会被隐藏。但仍请检查文本：你看到的内容会原样写入问题，而问题是公开的。",
  "dialogs.report.nothingSent": "Safelight 不会发送任何内容。GitHub 会在浏览器中打开并填好这些内容，提交前你仍可在那里修改。没有 GitHub 帐户？复制报告并通过电子邮件发送到 {email}。",
  "dialogs.report.security": "安全问题？请私下报告",
  "dialogs.report.copied": "已复制",
  "dialogs.report.copyReport": "复制报告",
  "dialogs.report.openOnGitHub": "在 GitHub 上打开",
  "dialogs.report.collectFailed": "无法收集诊断信息（{error}）。你仍然可以描述问题。",
  "dialogs.report.browserUnconfirmed": "Safelight 无法确认浏览器已打开。如果没有出现 GitHub 页面，请使用“复制报告”，然后将其粘贴到 GitHub 上的新问题中。",
  "dialogs.report.screenshotNotAttached": "无法复制截图。GitHub 已在不含截图的情况下打开：请使用“复制图像”，然后将其粘贴到问题中。",
  "dialogs.report.clipboardFailed": "无法复制到剪贴板（{error}）。",
  "dialogs.report.screenshotNotCopied": "无法复制截图。",
  "dialogs.report.tooLong": "内容太长，无法放入链接：请缩短描述，或使用“复制报告”。",
  "dialogs.report.listSeparator": "、",
  "dialogs.report.link.errors": {
    other: "链接省略了最早的 {count} 条错误。“复制报告”包含全部内容。",
  },
  "dialogs.report.link.sections": "链接缩短了{sections}。“复制报告”包含全部内容。",
  "dialogs.report.link.description": "链接截掉了描述的结尾。“复制报告”包含全部内容。",
  "dialogs.report.link.errorsSections": {
    other: "链接省略了最早的 {count} 条错误，并缩短了{sections}。“复制报告”包含全部内容。",
  },
  "dialogs.report.link.errorsDescription": {
    other: "链接省略了最早的 {count} 条错误，并截掉了描述的结尾。“复制报告”包含全部内容。",
  },
  "dialogs.report.link.sectionsDescription": "链接缩短了{sections}，并截掉了描述的结尾。“复制报告”包含全部内容。",
  "dialogs.report.link.all": {
    other: "链接省略了最早的 {count} 条错误，缩短了{sections}，并截掉了描述的结尾。“复制报告”包含全部内容。",
  },
  "dialogs.report.section.include": "包含{section}",
  "dialogs.report.section.edited": "已编辑",
  "dialogs.report.section.show": "显示",
  "dialogs.report.section.hide": "隐藏",
  "dialogs.report.section.showNamed": "显示{section}",
  "dialogs.report.section.hideNamed": "隐藏{section}",
  "dialogs.report.section.text": "{section}文本",
  "dialogs.report.section.clear": "清除",
  "dialogs.report.section.clearNamed": "清除{section}",
  "dialogs.report.deleteLog": "删除已保存的日志",
} satisfies Translation<typeof en>;
