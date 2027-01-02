// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import type { Translation } from "../../catalogue-types";
import type en from "./en";

export default {
  "export.done": { other: "已匯出 {count} 張相片。" },
  "export.someFailed": "已匯出 {exported} 張；{failed} 張無法匯出。",
  "export.stopped.none": "已停止：{reason}，尚未匯出任何相片。",
  "export.stopped.after": { other: "已停止：{reason}，此前已匯出 {count} 張相片。" },
  "export.cancelled.none": "已取消，尚未匯出任何相片。",
  "export.cancelled.after": { other: "已取消，此前已匯出 {count} 張相片。" },
  "export.as8Bit": "{count} 張以 8 位元匯出（此裝置無法以 16 位元算繪）。",
  "export.reducedPrecision": "{count} 張以降低的 16 位元精確度匯出（此裝置無法以完整精確度算繪）。",
  "export.missing": { other: "已略過 {count} 張：原始檔遺失。" },
  "export.zipTooLarge": "ZIP 超過 4 GiB；已改為個別檔案。",
  "export.without.unnamed": "{count} 張匯出時缺少某個擴充功能的效果（它無法在此顯示卡上執行）。",
  "export.without.one.card": "{count} 張匯出時缺少 {effect} 的效果（它無法在此顯示卡上執行）。",
  "export.without.one.crowded": "{count} 張匯出時缺少 {effect} 的效果（同時使用的效果過多，它無法執行）。",
  "export.without.one.size": "{count} 張匯出時缺少 {effect} 的效果（它無法以此匯出尺寸執行）。",
  "export.without.many.card": "{count} 張匯出時缺少 {effects} 的效果（它們無法在此顯示卡上執行）。",
  "export.without.many.crowded": "{count} 張匯出時缺少 {effects} 的效果（同時使用的效果過多，它們無法執行）。",
  "export.without.many.size": "{count} 張匯出時缺少 {effects} 的效果（它們無法以此匯出尺寸執行）。",
  "export.without.mixed": "{count} 張匯出時缺少 {effects} 的效果（{why}）。",
  "export.without.why.card": { other: "{effects} 無法在此顯示卡上執行" },
  "export.without.why.crowded": { other: "同時使用的效果過多，{effects} 無法執行" },
  "export.without.why.size": { other: "{effects} 無法以此匯出尺寸執行" },
  "export.without.whyGap": "；",
  "export.withoutMask.one": "匯出時缺少 {effect} 的遮色片（其尺寸與相片不符）：{photos}。",
  "export.withoutMask.many": "匯出時缺少 {effects} 的遮色片（其尺寸與相片不符）：{photos}。",
  "export.photos.more": { other: "另外 {count} 張" },
  "export.standIn.preview": "使用相機預覽匯出（Safelight 尚無法開啟該 RAW）：{photos}。",
  "export.standIn.smaller": "匯出尺寸小於所要求的尺寸（相片過大，這台電腦無法完整讀取或算繪）：{photos}。",
  "export.standIn.still": "已匯出為靜態圖片（這些檔案不是相片）：{photos}。",
  "export.standIn.decoder": "使用備用解碼器匯出（慣用的解碼器失敗，色彩和細節可能有所不同）：{photos}。",
  "export.standIn.incomplete": "使用可讀取的部分匯出（磁碟上的檔案不完整，相片可能缺少一部分）：{photos}。",
  "export.starting": "Safelight 的擴充功能仍在啟動。請稍後重試。",
  "export.reason.graphicsReset": "顯示卡驅動程式已重設",
  "export.reason.memory": "記憶體不足，無法以此尺寸匯出。請關閉其他應用程式，或以較小的尺寸匯出。",
  "export.reason.timedOut": "讀取時間過長。請關閉其他應用程式後重試。",
  "export.reason.tooLarge": "此顯示卡無法以該尺寸算繪相片。請以較小的尺寸匯出。",
  "export.reason.webpTooLarge": "WebP 檔案每邊最多 {max} 像素。請以較小的尺寸或其他格式匯出。",
  "export.cut.one": "匯出在 {name} 處停止，因為 Safelight 必須重新載入。",
  "export.cut.many": "匯出在 {name}（第 {at} 張，共 {total} 張）處停止，因為 Safelight 必須重新載入。",
  "export.cut.why": "電腦可能記憶體不足：請關閉其他應用程式或以較小的尺寸匯出，然後重試。",
  "export.reason.extension": "{extension} 失敗：{reason}",
  "export.reason.extensionPicture": "它傳回的影像無法儲存",
  "export.reason.render": "算繪失敗",
} satisfies Translation<typeof en>;
