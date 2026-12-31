// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import type { Translation } from "../../catalogue-types";
import type en from "./en";

export default {
  "shortcuts.space": "Leertaste",
  "shortcuts.none": "Keine",
  "shortcuts.field": "Kurzbefehl für {action}",
  "shortcuts.ofExtension": "{action} ({extension})",
  "shortcuts.conflict": "Kollidiert mit {actions}. Klicken Sie, um andere Tasten zu wählen.",
  "shortcuts.conflict.holder": "Kollidiert mit {actions}. Diese Tasten gehören {holder}. Klicken Sie, um andere Tasten zu wählen.",
  "shortcuts.rollWheel": "Mausrad drehen…",
  "shortcuts.pressKeys": "Tasten drücken…",
  "shortcuts.resetTo": "Auf {keys} zurücksetzen",
  "shortcuts.choose": "Tasten wählen",
  "shortcuts.clash.core": { one: "{extensions} verwendet {keys}, einen eigenen Kurzbefehl von Safelight; Safelight behält ihn.", other: "{extensions} verwenden {keys}, einen eigenen Kurzbefehl von Safelight; Safelight behält ihn." },
  "shortcuts.clash.twice": "{extension} verwendet {keys} zweimal; die Kombination gehört {action}.",
  "shortcuts.clash.extensions": { "=2": "{extensions} verwenden beide {keys}; die Kombination gehört {holder}.", other: "{extensions} verwenden alle {keys}; die Kombination gehört {holder}." },
  "shortcuts.clash.many": "{count} Kurzbefehle von Erweiterungen teilen sich Tasten mit anderen Aktionen.",
  "cursors.pick": "Farbpipette",
  "cursors.pan": "Schwenken",
  "cursors.panning": "Schwenken (beim Ziehen)",
  "cursors.crosshair": "Fadenkreuz",
  "cursors.crop-move": "Verschieben",
  "cursors.crop-resize-nwse": "Größe ändern (↖↘)",
  "cursors.crop-resize-nesw": "Größe ändern (↗↙)",
  "cursors.crop-resize-ns": "Größe ändern (↕)",
  "cursors.crop-resize-ew": "Größe ändern (↔)",
  "cursors.crop-rotate": "Drehen",
  "shortcuts.wheel": "Mausrad",
  "shortcuts.click": "Klicken",
  "shortcuts.drag": "Ziehen",
} satisfies Translation<typeof en>;
