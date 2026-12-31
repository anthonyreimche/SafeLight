// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import type { Translation } from "../../catalogue-types";
import type en from "./en";

export default {
  "language.label": "语言",
  "language.system": "跟随系统（{language}）",
  "language.tooltip": "Safelight 菜单、窗口和面板使用的语言。“跟随系统”会在 Safelight 支持时使用电脑的语言，否则使用英语。自带翻译的扩展也会随之切换。",
  "common.continue": "继续",
  "common.back": "返回",
  "common.cancel": "取消",
  "common.ok": "确定",
  "common.close": "关闭",
  "common.save": "保存",
  "common.done": "完成",
  "common.skip": "跳过",
  "common.reset": "重置",
  "common.delete": "删除",
  "common.remove": "移除",
  "common.apply": "应用",
  "common.open": "打开",
  "common.browse": "浏览…",
  "common.retry": "重试",
  "common.on": "开",
  "common.off": "关",
  "common.yes": "是",
  "common.no": "否",
  "common.loading": "正在加载…",
  "common.search": "搜索",
  "common.maximize": "最大化",
  "common.restore": "还原",
  "common.percent": "{value}%",
  "common.sentenceGap": "",
  "scaleStepper.decrease": "减小：{name}",
  "scaleStepper.increase": "增大：{name}",
  "module.library": "图库",
  "module.develop": "冲印",
  "colourWheel.disc": "{label}：色相和饱和度",
  "colourWheel.hue": "{label}：色相",
  "colourWheel.saturation": "{label}：饱和度",
  "colourWheel.level": "{label}：{level}",
  "colourWheel.gestures": "拖动以设置色相和饱和度 · 按住 Shift 精细调整 · 方向键步进（Shift：10）· 双击重置",
} satisfies Translation<typeof en>;
