// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import type { Translation } from "../../catalogue-types";
import type en from "./en";

export default {
  "naming.group.naming": "Benennung",
  "naming.group.capture": "Aufnahmedatum",
  "naming.group.camera": "Kamera und EXIF",
  "naming.name": "Originalname",
  "naming.seq": "Laufende Nummer",
  "naming.seq4": "Laufnummer (4 Stellen)",
  "naming.letter": "Laufbuchstabe",
  "naming.letterCaps": "Laufbuchstabe (groß)",
  "naming.folder": "Ordnername",
  "naming.ext": "Dateiendung",
  "naming.year4": "Jahr (4)",
  "naming.year2": "Jahr (2)",
  "naming.month": "Monat",
  "naming.day": "Tag",
  "naming.hour": "Stunde (24 h)",
  "naming.minute": "Minute",
  "naming.second": "Sekunde",
  "naming.subsec": "Sekundenbruchteile (ms)",
  "naming.date": "Datum (JJJJMMTT)",
  "naming.time": "Uhrzeit (hhmmss)",
  "naming.make": "Kamerahersteller",
  "naming.model": "Kameramodell",
  "naming.lens": "Objektiv",
  "naming.iso": "ISO",
  "naming.aperture": "Blende",
  "naming.shutter": "Verschlusszeit",
  "naming.focal": "Brennweite",
} satisfies Translation<typeof en>;
