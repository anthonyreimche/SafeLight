// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import type { Translation } from "../../catalogue-types";
import type en from "./en";

export default {
  "export.done": { other: "已导出 {count} 张照片。" },
  "export.someFailed": "已导出 {exported} 张；{failed} 张无法导出。",
  "export.stopped.none": "已停止：{reason}，尚未导出任何照片。",
  "export.stopped.after": { other: "已停止：{reason}，此前已导出 {count} 张照片。" },
  "export.cancelled.none": "已取消，尚未导出任何照片。",
  "export.cancelled.after": { other: "已取消，此前已导出 {count} 张照片。" },
  "export.as8Bit": "{count} 张以 8 位导出（此设备无法以 16 位渲染）。",
  "export.reducedPrecision": "{count} 张以降低的 16 位精度导出（此设备无法以全精度渲染）。",
  "export.missing": { other: "已跳过 {count} 张：原片缺失。" },
  "export.zipTooLarge": "ZIP 超过 4 GiB；已改为单独的文件。",
  "export.without.unnamed": "{count} 张导出时缺少某个扩展的效果（它无法在此显卡上运行）。",
  "export.without.one.card": "{count} 张导出时缺少 {effect} 的效果（它无法在此显卡上运行）。",
  "export.without.one.crowded": "{count} 张导出时缺少 {effect} 的效果（同时使用的效果过多，它无法运行）。",
  "export.without.one.size": "{count} 张导出时缺少 {effect} 的效果（它无法以此导出尺寸运行）。",
  "export.without.many.card": "{count} 张导出时缺少 {effects} 的效果（它们无法在此显卡上运行）。",
  "export.without.many.crowded": "{count} 张导出时缺少 {effects} 的效果（同时使用的效果过多，它们无法运行）。",
  "export.without.many.size": "{count} 张导出时缺少 {effects} 的效果（它们无法以此导出尺寸运行）。",
  "export.without.mixed": "{count} 张导出时缺少 {effects} 的效果（{why}）。",
  "export.without.why.card": { other: "{effects} 无法在此显卡上运行" },
  "export.without.why.crowded": { other: "同时使用的效果过多，{effects} 无法运行" },
  "export.without.why.size": { other: "{effects} 无法以此导出尺寸运行" },
  "export.without.whyGap": "；",
  "export.withoutMask.one": "导出时缺少 {effect} 的蒙版（其尺寸与照片不符）：{photos}。",
  "export.withoutMask.many": "导出时缺少 {effects} 的蒙版（其尺寸与照片不符）：{photos}。",
  "export.photos.more": { other: "另外 {count} 张" },
  "export.standIn.preview": "使用相机预览导出（Safelight 尚无法打开该 RAW）：{photos}。",
  "export.standIn.smaller": "导出尺寸小于所要求的尺寸（照片过大，这台电脑无法完整读取或渲染）：{photos}。",
  "export.standIn.still": "已导出为静态图片（这些文件不是照片）：{photos}。",
  "export.standIn.decoder": "使用备用解码器导出（常用解码器失败，颜色和细节可能有所不同）：{photos}。",
  "export.standIn.incomplete": "使用可读取的部分导出（磁盘上的文件不完整，照片可能缺少一部分）：{photos}。",
  "export.starting": "Safelight 的扩展仍在启动。请稍后重试。",
  "export.reason.graphicsReset": "显卡驱动程序已重置",
  "export.reason.memory": "内存不足，无法以此尺寸导出。请关闭其他应用，或以较小的尺寸导出。",
  "export.reason.timedOut": "读取时间过长。请关闭其他应用后重试。",
  "export.reason.tooLarge": "此显卡无法以该尺寸渲染照片。请以较小的尺寸导出。",
  "export.reason.webpTooLarge": "WebP 文件每边最多 {max} 像素。请以较小的尺寸或其他格式导出。",
  "export.cut.one": "导出在 {name} 处停止，因为 Safelight 不得不重新加载。",
  "export.cut.many": "导出在 {name}（第 {at} 张，共 {total} 张）处停止，因为 Safelight 不得不重新加载。",
  "export.cut.why": "电脑可能内存不足：请关闭其他应用或以较小的尺寸导出，然后重试。",
  "export.reason.extension": "{extension} 失败：{reason}",
  "export.reason.extensionPicture": "它返回的图像无法保存",
  "export.reason.render": "渲染失败",
} satisfies Translation<typeof en>;
