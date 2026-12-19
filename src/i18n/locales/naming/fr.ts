// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import type { Translation } from "../../catalogue-types";
import type en from "./en";

export default {
  "naming.group.naming": "Nom",
  "naming.group.capture": "Date de prise de vue",
  "naming.group.camera": "Appareil et EXIF",
  "naming.name": "Nom d'origine",
  "naming.seq": "Numéro de séquence",
  "naming.seq4": "Séquence (4 chiffres)",
  "naming.letter": "Lettre de séquence",
  "naming.letterCaps": "Lettre de séquence (majuscule)",
  "naming.folder": "Nom du dossier",
  "naming.ext": "Extension",
  "naming.year4": "Année (4)",
  "naming.year2": "Année (2)",
  "naming.month": "Mois",
  "naming.day": "Jour",
  "naming.hour": "Heure (24 h)",
  "naming.minute": "Minute",
  "naming.second": "Seconde",
  "naming.subsec": "Fractions de seconde (ms)",
  "naming.date": "Date (aaaammjj)",
  "naming.time": "Heure (hhmmss)",
  "naming.make": "Marque de l'appareil",
  "naming.model": "Modèle de l'appareil",
  "naming.lens": "Objectif",
  "naming.iso": "ISO",
  "naming.aperture": "Ouverture",
  "naming.shutter": "Vitesse",
  "naming.focal": "Focale",
} satisfies Translation<typeof en>;
