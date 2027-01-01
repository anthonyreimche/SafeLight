// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

export default {
  "shortcuts.space": "Space",
  "shortcuts.none": "None",
  "shortcuts.field": "Shortcut for {action}",
  "shortcuts.ofExtension": "{action} ({extension})",
  "shortcuts.conflict": "Conflicts with {actions}. Click to choose other keys.",
  "shortcuts.conflict.holder": "Conflicts with {actions}. {holder} has these keys. Click to choose other keys.",
  "shortcuts.rollWheel": "Roll wheel…",
  "shortcuts.pressKeys": "Press keys…",
  "shortcuts.resetTo": "Reset to {keys}",
  "shortcuts.choose": "Choose keys",
  "shortcuts.clash.core": { one: "{extensions} uses {keys}, one of Safelight's own shortcuts; Safelight keeps it.", other: "{extensions} use {keys}, one of Safelight's own shortcuts; Safelight keeps it." },
  "shortcuts.clash.twice": "{extension} uses {keys} twice; {action} has it.",
  "shortcuts.clash.extensions": { "=2": "{extensions} both use {keys}; {holder} has it.", other: "{extensions} all use {keys}; {holder} has it." },
  "shortcuts.clash.many": "{count} extension shortcuts share keys with other actions.",
  "cursors.pick": "Colour picker",
  "cursors.pan": "Pan",
  "cursors.panning": "Pan (dragging)",
  "cursors.crosshair": "Crosshair",
  "cursors.crop-move": "Move",
  "cursors.crop-resize-nwse": "Resize (↖↘)",
  "cursors.crop-resize-nesw": "Resize (↗↙)",
  "cursors.crop-resize-ns": "Resize (↕)",
  "cursors.crop-resize-ew": "Resize (↔)",
  "cursors.crop-rotate": "Rotate",
  "shortcuts.wheel": "Wheel",
  "shortcuts.click": "Click",
  "shortcuts.drag": "Drag",
} as const;
