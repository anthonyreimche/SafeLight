// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import type { Translation } from "../../catalogue-types";
import type en from "./en";

export default {
  "naming.group.naming": "命名",
  "naming.group.capture": "拍摄日期",
  "naming.group.camera": "相机和 EXIF",
  "naming.name": "原始名称",
  "naming.seq": "序号",
  "naming.seq4": "序号（4 位）",
  "naming.letter": "序列字母",
  "naming.letterCaps": "序列字母（大写）",
  "naming.folder": "文件夹名称",
  "naming.ext": "扩展名",
  "naming.year4": "年（4 位）",
  "naming.year2": "年（2 位）",
  "naming.month": "月",
  "naming.day": "日",
  "naming.hour": "时（24 小时制）",
  "naming.minute": "分",
  "naming.second": "秒",
  "naming.subsec": "亚秒（毫秒）",
  "naming.date": "日期 (yyyymmdd)",
  "naming.time": "时间 (hhmmss)",
  "naming.make": "相机品牌",
  "naming.model": "相机型号",
  "naming.lens": "镜头",
  "naming.iso": "ISO",
  "naming.aperture": "光圈",
  "naming.shutter": "快门",
  "naming.focal": "焦距",
} satisfies Translation<typeof en>;
