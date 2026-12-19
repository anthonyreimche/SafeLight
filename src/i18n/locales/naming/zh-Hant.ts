// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import type { Translation } from "../../catalogue-types";
import type en from "./en";

export default {
  "naming.group.naming": "命名",
  "naming.group.capture": "拍攝日期",
  "naming.group.camera": "相機與 EXIF",
  "naming.name": "原始名稱",
  "naming.seq": "序號",
  "naming.seq4": "序號（4 位數）",
  "naming.letter": "序列字母",
  "naming.letterCaps": "序列字母（大寫）",
  "naming.folder": "資料夾名稱",
  "naming.ext": "副檔名",
  "naming.year4": "年（4 位數）",
  "naming.year2": "年（2 位數）",
  "naming.month": "月",
  "naming.day": "日",
  "naming.hour": "時（24 小時制）",
  "naming.minute": "分",
  "naming.second": "秒",
  "naming.subsec": "次秒（毫秒）",
  "naming.date": "日期 (yyyymmdd)",
  "naming.time": "時間 (hhmmss)",
  "naming.make": "相機品牌",
  "naming.model": "相機型號",
  "naming.lens": "鏡頭",
  "naming.iso": "ISO",
  "naming.aperture": "光圈",
  "naming.shutter": "快門",
  "naming.focal": "焦距",
} satisfies Translation<typeof en>;
