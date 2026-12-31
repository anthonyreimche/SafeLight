// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import type { Translation } from "../../catalogue-types";
import type en from "./en";

export default {
  "dock.missing": "Das Bedienfeld „{id}“ ist deaktiviert oder nicht installiert.",
  "dock.header.click": "Klicken zum Ein- oder Ausklappen · Alt+Klick klappt nur dieses Bedienfeld aus",
  "dock.header.clickSolo": "Klicken zum Einklappen oder zum Ausklappen, wobei die anderen eingeklappt werden · Alt+Klick klappt nur dieses ein oder aus",
  "dock.header.return": "Strg+Klick setzt es an seinen Platz zurück",
  "dock.header.returnMac": "Cmd+Klick setzt es an seinen Platz zurück",
  "dock.header.drag": "Ziehen zum Verschieben",
  "dock.header.menuPin": "Rechtsklick zum Anheften",
  "dock.header.menuReset": "Rechtsklick zum Zurücksetzen",
  "dock.header.menuPinOrReset": "Rechtsklick zum Anheften oder Zurücksetzen",
  "dock.returnToPlace": "An seinen Platz zurücksetzen",
  "dock.pin": "Oben anheften",
  "dock.unpin": "Lösen",
  "dock.resetDefaults": "Auf Standardwerte zurücksetzen",
  "dock.pinned.tooltip": "Beim Scrollen oben in der Spalte angeheftet · Klicken zum Lösen",
  "dock.unpinPanel": "{title} lösen",
  "dock.close.tooltip": "Bedienfeld schließen",
  "dock.closePanel": "Bedienfeld {title} schließen",
  "dock.fitHeight": "Ziehen zum Ändern der Größe · Doppelklick passt die Höhe an das Bedienfeld an",
  "dock.effectDot.photo": "{title} ändert dieses Foto",
  "dock.effectDot.selection": "{title} ändert mindestens eines der ausgewählten Fotos",
} satisfies Translation<typeof en>;
