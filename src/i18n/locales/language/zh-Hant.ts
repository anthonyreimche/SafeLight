// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import type { Translation } from "../../catalogue-types";
import type en from "./en";

export default {
  "language.search": "新增語言 更正翻譯 翻譯 Safelight 語言檔案",
  "language.add": "從檔案新增…",
  "language.add.title": "用「儲存待翻譯文字…」產生的檔案新增一種語言，或更正 Safelight 已有的語言。已新增過的語言，新檔案會取代先前的檔案。檔案只會改變文字，但錯誤的文字可能誤導你：請只使用你信任的人提供的檔案。",
  "language.saveTexts": "儲存待翻譯文字…",
  "language.saveTexts.title": "選擇一種語言，儲存一個包含 Safelight 及已啟用擴充功能之文字的檔案，每則都有英文和填寫譯文的位置。缺少譯文或英文已變更的文字排在最前面。",
  "language.files": "語言檔案",
  "language.added": "已新增的語言",
  "language.progress": "{total} 則文字中的 {done} 則",
  "language.corrections": { other: "{count} 則更正" },
  "language.toCheck": "{count} 則待檢查",
  "language.notUsed": "{count} 則未使用",
  "language.notUsed.title": "顯示無法使用的文字及原因",
  "language.detail.madeWith": "依 Safelight {version} 的文字製作。",
  "language.detail.missing": { other: "{count} 則文字尚無譯文。" },
  "language.detail.changed": { other: "{count} 則文字的英文在翻譯後已變更。" },
  "language.detail.changedOwn": { other: "{count} 則文字的英文此後已變更，因此顯示 Safelight 內建的譯文。" },
  "language.detail.extensions": { other: "其中還有 {count} 個擴充功能的文字。" },
  "language.detail.rightToLeft": "該語言由右至左書寫；Safelight 的面板位置維持不變。",
  "language.remove": "移除{name}",
  "language.removeCorrections": "移除對{name}的更正",
  "language.remove.message": "Safelight 會刪除自己保存的這些文字的副本。你新增時所用的檔案會留在原處。",
  "languageFile.notJson": "該檔案不是有效的 JSON：可能缺少引號或逗號。",
  "languageFile.notJsonLine": "該檔案不是有效的 JSON：第 {line} 行附近可能缺少引號或逗號。",
  "languageFile.notOne": "這不是 Safelight 語言檔案。",
  "languageFile.newer": "此檔案由較新版本的 Safelight 製作。請更新 Safelight 後再使用。",
  "languageFile.noCode": "該檔案沒有說明是哪種語言。其「code」必須是語言代碼，例如 pl 或 pt-BR。",
  "languageFile.english": "Safelight 本身的文字是英文，因此檔案不能變更該語言。如需其他英語，請使用 en-GB 之類的代碼。",
  "languageFile.tooLarge": "該檔案過大，不像語言檔案。",
  "languageFile.failed": "操作未成功：{reason}",
  "languageFile.problem.placeholders": "大括號中的名稱必須正好是：{names}",
  "languageFile.problem.noPlaceholders": "不能含有大括號中的名稱",
  "languageFile.problem.shape": "不是文字，或含有不存在的複數形式",
  "languageFile.problem.other": "需要複數形式「other」",
  "languageFile.problem.long": "比英文長得多",
  "languageFile.problem.characters": "含有隱藏字元",
  "languageFile.about.write": "每則文字都有英文和填寫譯文的位置。請在 \"translation\" 後面的引號之間填寫，其餘保持不變。留空的文字會顯示英文。",
  "languageFile.about.quotes": "文字中的引號請使用你的語言自己的引號，例如「 」，不要使用直引號。",
  "languageFile.about.braces": "大括號中的名稱（例如 {{name}}）請保持原樣：Safelight 會在那裡填入名稱或數字。",
  "languageFile.about.plurals": "帶數字的文字會為你的語言的每種數量形式留出位置，例如 \"one\"、\"few\" 和 \"other\"。",
  "languageFile.about.order": "未完成的內容排在最前面。\"problem\" 說明文字為何無法使用。\"was\" 是翻譯時所依據、此後已變更的英文：請檢查譯文，然後刪除 \"was\" 這一行。",
  "languageFile.about.load": "要在 Safelight 中查看效果，請在「偏好設定」的「介面」中新增此檔案。",
} satisfies Translation<typeof en>;
