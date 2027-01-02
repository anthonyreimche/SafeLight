// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import type { Translation } from "../../catalogue-types";
import type en from "./en";

export default {
  "export.done": { one: "{count} Foto exportiert.", other: "{count} Fotos exportiert." },
  "export.someFailed": "{exported} exportiert, {failed} fehlgeschlagen.",
  "export.stopped.none": "Angehalten, bevor ein Foto exportiert wurde: {reason}.",
  "export.stopped.after": { one: "Nach {count} exportierten Foto angehalten: {reason}.", other: "Nach {count} exportierten Fotos angehalten: {reason}." },
  "export.cancelled.none": "Abgebrochen, bevor ein Foto exportiert wurde.",
  "export.cancelled.after": { one: "Nach {count} exportierten Foto abgebrochen.", other: "Nach {count} exportierten Fotos abgebrochen." },
  "export.as8Bit": "{count} mit 8 Bit exportiert (das Gerät kann nicht mit 16 Bit rendern).",
  "export.reducedPrecision": "{count} mit verringerter 16-Bit-Genauigkeit exportiert (das Gerät kann nicht mit voller Genauigkeit rendern).",
  "export.missing": { "=1": "{count} übersprungen: Das Original fehlt.", other: "{count} übersprungen: Die Originale fehlen." },
  "export.zipTooLarge": "Die ZIP-Datei überschritt 4 GiB; als einzelne Dateien geliefert.",
  "export.without.unnamed": "{count} ohne den Effekt einer Erweiterung exportiert (er konnte auf dieser Grafikkarte nicht ausgeführt werden).",
  "export.without.one.card": "{count} ohne den Effekt von {effect} exportiert (er konnte auf dieser Grafikkarte nicht ausgeführt werden).",
  "export.without.one.crowded": "{count} ohne den Effekt von {effect} exportiert (er konnte mit so vielen Effekten gleichzeitig nicht ausgeführt werden).",
  "export.without.one.size": "{count} ohne den Effekt von {effect} exportiert (er konnte bei dieser Exportgröße nicht ausgeführt werden).",
  "export.without.many.card": "{count} ohne die Effekte von {effects} exportiert (sie konnten auf dieser Grafikkarte nicht ausgeführt werden).",
  "export.without.many.crowded": "{count} ohne die Effekte von {effects} exportiert (sie konnten mit so vielen Effekten gleichzeitig nicht ausgeführt werden).",
  "export.without.many.size": "{count} ohne die Effekte von {effects} exportiert (sie konnten bei dieser Exportgröße nicht ausgeführt werden).",
  "export.without.mixed": "{count} ohne die Effekte von {effects} exportiert ({why}).",
  "export.without.why.card": { one: "{effects} konnte auf dieser Grafikkarte nicht ausgeführt werden", other: "{effects} konnten auf dieser Grafikkarte nicht ausgeführt werden" },
  "export.without.why.crowded": { one: "{effects} konnte mit so vielen Effekten gleichzeitig nicht ausgeführt werden", other: "{effects} konnten mit so vielen Effekten gleichzeitig nicht ausgeführt werden" },
  "export.without.why.size": { one: "{effects} konnte bei dieser Exportgröße nicht ausgeführt werden", other: "{effects} konnten bei dieser Exportgröße nicht ausgeführt werden" },
  "export.without.whyGap": "; ",
  "export.withoutMask.one": "Ohne die Maske von {effect} exportiert (ihre Größe passte nicht zum Foto): {photos}.",
  "export.withoutMask.many": "Ohne die Masken von {effects} exportiert (ihre Größen passten nicht zum Foto): {photos}.",
  "export.photos.more": { one: "{count} weiteres", other: "{count} weitere" },
  "export.standIn.preview": "Aus der Kameravorschau exportiert (Safelight kann das RAW noch nicht öffnen): {photos}.",
  "export.standIn.smaller": "Kleiner als gewünscht exportiert (zu groß, um auf diesem Computer vollständig gelesen oder gerendert zu werden): {photos}.",
  "export.standIn.still": "Als Standbilder exportiert (diese Dateien sind keine Fotos): {photos}.",
  "export.standIn.decoder": "Mit einem Ersatzdecoder exportiert (der übliche ist fehlgeschlagen, Farben und Details können abweichen): {photos}.",
  "export.standIn.incomplete": "Aus dem lesbaren Teil exportiert (die Datei ist auf dem Datenträger abgeschnitten, ein Teil des Fotos kann fehlen): {photos}.",
  "export.starting": "Die Erweiterungen von Safelight werden noch gestartet. Versuchen Sie es gleich noch einmal.",
  "export.reason.graphicsReset": "der Grafiktreiber wurde zurückgesetzt",
  "export.reason.memory": "Für den Export in dieser Größe reicht der Arbeitsspeicher nicht aus. Schließen Sie andere Programme, oder exportieren Sie kleiner.",
  "export.reason.timedOut": "Das Lesen hat zu lange gedauert. Schließen Sie andere Programme und versuchen Sie es noch einmal.",
  "export.reason.tooLarge": "Diese Grafikkarte kann es in dieser Größe nicht rendern. Exportieren Sie es kleiner.",
  "export.reason.webpTooLarge": "Eine WebP-Datei kann höchstens {max} Pixel pro Seite haben. Exportieren Sie es kleiner oder in einem anderen Format.",
  "export.cut.one": "Der Export wurde bei {name} angehalten, weil Safelight neu laden musste.",
  "export.cut.many": "Der Export wurde bei {name}, Foto {at} von {total}, angehalten, weil Safelight neu laden musste.",
  "export.cut.why": "Möglicherweise reichte der Arbeitsspeicher nicht aus: Schließen Sie andere Programme, oder exportieren Sie kleiner, und versuchen Sie es noch einmal.",
  "export.reason.extension": "{extension} ist fehlgeschlagen: {reason}",
  "export.reason.extensionPicture": "das zurückgegebene Bild kann nicht gespeichert werden",
  "export.reason.render": "Rendern fehlgeschlagen",
} satisfies Translation<typeof en>;
