// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import type { Translation } from "../../catalogue-types";
import type en from "./en";

export default {
  "language.search": "添加语言 更正翻译 翻译 Safelight 语言文件",
  "language.add": "从文件添加…",
  "language.add.title": "用“保存待翻译文本…”生成的文件添加一种语言，或更正 Safelight 已有的语言。已添加过的语言，新文件会替换之前的文件。文件只会改变文字，但错误的文字可能误导你：请只使用你信任的人提供的文件。",
  "language.saveTexts": "保存待翻译文本…",
  "language.saveTexts.title": "选择一种语言，保存一个包含 Safelight 及已启用扩展的文本的文件，每条都有英文和填写译文的位置。缺少译文或英文已更改的文本排在最前面。",
  "language.files": "语言文件",
  "language.added": "已添加的语言",
  "language.progress": "{total} 条文本中的 {done} 条",
  "language.corrections": { other: "{count} 条更正" },
  "language.toCheck": "{count} 条待检查",
  "language.notUsed": "{count} 条未使用",
  "language.notUsed.title": "显示无法使用的文本及原因",
  "language.detail.madeWith": "根据 Safelight {version} 的文本制作。",
  "language.detail.missing": { other: "{count} 条文本尚无译文。" },
  "language.detail.changed": { other: "{count} 条文本的英文在翻译后已更改。" },
  "language.detail.changedOwn": { other: "{count} 条文本的英文此后已更改，因此显示 Safelight 自带的译文。" },
  "language.detail.extensions": { other: "其中还有 {count} 个扩展的文本。" },
  "language.detail.rightToLeft": "该语言从右向左书写；Safelight 的面板位置保持不变。",
  "language.remove": "移除{name}",
  "language.removeCorrections": "移除对{name}的更正",
  "language.remove.message": "Safelight 会删除自己保存的这些文本的副本。你添加时所用的文件会留在原处。",
  "languageFile.notJson": "该文件不是有效的 JSON：可能缺少引号或逗号。",
  "languageFile.notJsonLine": "该文件不是有效的 JSON：第 {line} 行附近可能缺少引号或逗号。",
  "languageFile.notOne": "这不是 Safelight 语言文件。",
  "languageFile.newer": "此文件由更新版本的 Safelight 制作。请更新 Safelight 后再使用。",
  "languageFile.noCode": "该文件没有说明是哪种语言。其“code”必须是语言代码，例如 pl 或 pt-BR。",
  "languageFile.english": "Safelight 自身的文本是英文，因此文件不能更改该语言。如需其他英语，请使用 en-GB 之类的代码。",
  "languageFile.tooLarge": "该文件过大，不像语言文件。",
  "languageFile.failed": "操作未成功：{reason}",
  "languageFile.problem.placeholders": "花括号中的名称必须正好是：{names}",
  "languageFile.problem.noPlaceholders": "不能含有花括号中的名称",
  "languageFile.problem.shape": "不是文本，或含有不存在的复数形式",
  "languageFile.problem.other": "需要复数形式“other”",
  "languageFile.problem.long": "比英文长得多",
  "languageFile.problem.characters": "含有隐藏字符",
  "languageFile.about.write": "每条文本都有英文和填写译文的位置。请在 \"translation\" 后面的引号之间填写，其余保持不变。留空的文本会显示英文。",
  "languageFile.about.quotes": "文本中的引号请使用你的语言自己的引号，例如“ ”，不要使用直引号。",
  "languageFile.about.braces": "花括号中的名称（例如 {{name}}）请保持原样：Safelight 会在那里填入名称或数字。",
  "languageFile.about.plurals": "带数字的文本会为你的语言的每种数量形式留出位置，例如 \"one\"、\"few\" 和 \"other\"。",
  "languageFile.about.order": "未完成的内容排在最前面。\"problem\" 说明文本为何无法使用。\"was\" 是翻译时所依据、此后已更改的英文：请检查译文，然后删除 \"was\" 这一行。",
  "languageFile.about.load": "要在 Safelight 中查看效果，请在“偏好设置”的“界面”中添加此文件。",
} satisfies Translation<typeof en>;
