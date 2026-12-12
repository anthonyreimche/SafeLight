// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import type { Translation } from "../../catalogue-types";
import type en from "./en";

export default {
  "dialogs.window.restore.tooltip": "還原為視窗",
  "dialogs.report.titleLabel": "標題",
  "dialogs.report.titlePlaceholder": "簡短摘要，例如：輸出後滑桿不再回應",
  "dialogs.report.descriptionLabel": "發生了什麼事？",
  "dialogs.report.descriptionPlaceholder": "發生了什麼事？在那之前你正在做什麼？如果能再次重現，請列出步驟。",
  "dialogs.report.attach": "附加視窗截圖",
  "dialogs.report.screenshotAlt": "視窗截圖",
  "dialogs.report.screenshotNote": "截圖會顯示此視窗中的所有內容，包括你的照片。「在 GitHub 上開啟」會將它複製到剪貼簿，取代其中原有的內容；在問題中按 {key} 即可附加。",
  "dialogs.report.copyImage": "複製影像",
  "dialogs.report.included": "隨報告附上",
  "dialogs.report.collecting": "正在收集…",
  "dialogs.report.privacy": "GPS 位置和序號一律不會包含在內，Safelight 辨識出的資料夾名稱和照片檔名也會隱藏。但仍請檢查文字：你看到的內容會原樣寫入問題，而問題是公開的。",
  "dialogs.report.nothingSent": "Safelight 不會傳送任何內容。GitHub 會在瀏覽器中開啟並填好這些內容，送出前你仍可在那裡修改。沒有 GitHub 帳號？請複製報告並以電子郵件寄到 {email}。",
  "dialogs.report.security": "安全性問題？請私下回報",
  "dialogs.report.copied": "已複製",
  "dialogs.report.copyReport": "複製報告",
  "dialogs.report.openOnGitHub": "在 GitHub 上開啟",
  "dialogs.report.collectFailed": "無法收集診斷資訊（{error}）。你仍然可以描述問題。",
  "dialogs.report.browserUnconfirmed": "Safelight 無法確認瀏覽器已開啟。如果沒有出現 GitHub 頁面，請使用「複製報告」，再將它貼到 GitHub 上的新問題中。",
  "dialogs.report.screenshotNotAttached": "無法複製截圖。GitHub 已在未附截圖的情況下開啟：請使用「複製影像」，再將它貼到問題中。",
  "dialogs.report.clipboardFailed": "無法複製到剪貼簿（{error}）。",
  "dialogs.report.screenshotNotCopied": "無法複製截圖。",
  "dialogs.report.tooLong": "內容太長，無法放入連結：請縮短描述，或使用「複製報告」。",
  "dialogs.report.listSeparator": "、",
  "dialogs.report.link.errors": {
    other: "連結省略了最早的 {count} 筆錯誤。「複製報告」包含全部內容。",
  },
  "dialogs.report.link.sections": "連結縮短了{sections}。「複製報告」包含全部內容。",
  "dialogs.report.link.description": "連結截掉了描述的結尾。「複製報告」包含全部內容。",
  "dialogs.report.link.errorsSections": {
    other: "連結省略了最早的 {count} 筆錯誤，並縮短了{sections}。「複製報告」包含全部內容。",
  },
  "dialogs.report.link.errorsDescription": {
    other: "連結省略了最早的 {count} 筆錯誤，並截掉了描述的結尾。「複製報告」包含全部內容。",
  },
  "dialogs.report.link.sectionsDescription": "連結縮短了{sections}，並截掉了描述的結尾。「複製報告」包含全部內容。",
  "dialogs.report.link.all": {
    other: "連結省略了最早的 {count} 筆錯誤，縮短了{sections}，並截掉了描述的結尾。「複製報告」包含全部內容。",
  },
  "dialogs.report.section.include": "包含{section}",
  "dialogs.report.section.edited": "已編輯",
  "dialogs.report.section.show": "顯示",
  "dialogs.report.section.hide": "隱藏",
  "dialogs.report.section.showNamed": "顯示{section}",
  "dialogs.report.section.hideNamed": "隱藏{section}",
  "dialogs.report.section.text": "{section}文字",
  "dialogs.report.section.clear": "清除",
  "dialogs.report.section.clearNamed": "清除{section}",
  "dialogs.report.deleteLog": "刪除已儲存的記錄",
} satisfies Translation<typeof en>;
