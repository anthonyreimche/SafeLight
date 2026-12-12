// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// What Safelight's built-in core extension registers (its layout, its display
// transform and its own description), translated the way an extension's
// locale files would be: keyed by the English it registers. Theme names are
// names and stay as they are.

import type { Message } from "./format";

export const CORE_EXTENSION_MESSAGES: Readonly<Record<string, Readonly<Record<string, Message>>>> = {
  fr: {
    "Extension manager, the stock themes and the Classic layout.":
      "Gestionnaire d'extensions, thèmes de base et disposition Classique.",
    Classic: "Classique",
    "Stacked tool rails on the left and right of the main view — the traditional darkroom arrangement.":
      "Colonnes d'outils empilées à gauche et à droite de la vue principale : la disposition traditionnelle d'une chambre noire.",
    "Built-in": "Intégré",
    "Safelight's stock pipeline: unclamped sRGB encode with HDR highlight handling and the default RAW base curve.":
      "Le pipeline de base de Safelight : encodage sRGB non écrêté avec gestion des hautes lumières HDR et la courbe de base RAW par défaut.",
  },
  de: {
    "Extension manager, the stock themes and the Classic layout.":
      "Erweiterungsverwaltung, die Standarddesigns und das Layout „Klassisch“.",
    Classic: "Klassisch",
    "Stacked tool rails on the left and right of the main view — the traditional darkroom arrangement.":
      "Gestapelte Werkzeugspalten links und rechts der Hauptansicht – die klassische Dunkelkammer-Anordnung.",
    "Built-in": "Integriert",
    "Safelight's stock pipeline: unclamped sRGB encode with HDR highlight handling and the default RAW base curve.":
      "Die Standard-Pipeline von Safelight: sRGB-Kodierung ohne Begrenzung, mit HDR-Lichterbehandlung und der Standard-RAW-Basiskurve.",
  },
  "zh-Hans": {
    "Extension manager, the stock themes and the Classic layout.": "扩展管理器、内置主题和“经典”布局。",
    Classic: "经典",
    "Stacked tool rails on the left and right of the main view — the traditional darkroom arrangement.":
      "主视图左右两侧堆叠的工具栏——传统的暗房布局。",
    "Built-in": "内置",
    "Safelight's stock pipeline: unclamped sRGB encode with HDR highlight handling and the default RAW base curve.":
      "Safelight 的标准管线：不截断的 sRGB 编码，带 HDR 高光处理和默认 RAW 基础曲线。",
  },
  "zh-Hant": {
    "Extension manager, the stock themes and the Classic layout.": "擴充功能管理員、內建主題和「經典」版面配置。",
    Classic: "經典",
    "Stacked tool rails on the left and right of the main view — the traditional darkroom arrangement.":
      "主檢視左右兩側堆疊的工具列——傳統的暗房配置。",
    "Built-in": "內建",
    "Safelight's stock pipeline: unclamped sRGB encode with HDR highlight handling and the default RAW base curve.":
      "Safelight 的標準管線：不截斷的 sRGB 編碼，含 HDR 亮部處理和預設 RAW 基礎曲線。",
  },
};
