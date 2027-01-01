// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import type { Translation } from "../../catalogue-types";
import type en from "./en";

export default {
  "language.search": "Sprache hinzufügen, Übersetzung korrigieren, Safelight übersetzen, Sprachdatei",
  "language.add": "Aus einer Datei hinzufügen…",
  "language.add.title": "Fügen Sie eine Sprache hinzu oder korrigieren Sie eine vorhandene, mit einer Datei aus „Texte zum Übersetzen sichern…“. Eine Datei für eine schon hinzugefügte Sprache ersetzt die frühere. Eine Datei ändert nur Wörter, doch falsche Wörter können täuschen: Nehmen Sie eine von jemandem, dem Sie vertrauen.",
  "language.saveTexts": "Texte zum Übersetzen sichern…",
  "language.saveTexts.title": "Wählen Sie eine Sprache, um eine Datei mit den Texten von Safelight und der eingeschalteten Erweiterungen zu sichern, jeder auf Englisch mit einem Platz für die Übersetzung. Fehlende Texte und solche, deren Englisch sich geändert hat, stehen vorn.",
  "language.files": "Sprachdateien",
  "language.added": "Hinzugefügte Sprachen",
  "language.progress": "{done} von {total} Texten",
  "language.corrections": { one: "{count} korrigierter Text", other: "{count} korrigierte Texte" },
  "language.toCheck": "{count} zu prüfen",
  "language.notUsed": "{count} nicht verwendet",
  "language.notUsed.title": "Die nicht verwendbaren Texte und den Grund zeigen",
  "language.detail.madeWith": "Mit den Texten von Safelight {version} erstellt.",
  "language.detail.missing": { one: "{count} Text ist noch nicht übersetzt.", other: "{count} Texte sind noch nicht übersetzt." },
  "language.detail.changed": { one: "Das Englisch von {count} Text hat sich seit der Übersetzung geändert.", other: "Das Englisch von {count} Texten hat sich seit der Übersetzung geändert." },
  "language.detail.changedOwn": { one: "Das Englisch von {count} Text hat sich seitdem geändert, daher erscheint die Übersetzung von Safelight.", other: "Das Englisch von {count} Texten hat sich seitdem geändert, daher erscheinen die Übersetzungen von Safelight." },
  "language.detail.extensions": { one: "Sie enthält auch Texte für {count} Erweiterung.", other: "Sie enthält auch Texte für {count} Erweiterungen." },
  "language.detail.rightToLeft": "Sie wird von rechts nach links geschrieben; die Bedienfelder von Safelight behalten ihren Platz.",
  "language.remove": "{name} entfernen",
  "language.removeCorrections": "Korrekturen zu {name} entfernen",
  "language.remove.message": "Safelight löscht seine eigene Kopie dieser Texte. Die Datei, aus der sie stammen, bleibt, wo sie ist.",
  "languageFile.notJson": "Die Datei ist kein gültiges JSON: Vielleicht fehlt ein Anführungszeichen oder ein Komma.",
  "languageFile.notJsonLine": "Die Datei ist kein gültiges JSON: Vielleicht fehlt bei Zeile {line} ein Anführungszeichen oder ein Komma.",
  "languageFile.notOne": "Das ist keine Sprachdatei von Safelight.",
  "languageFile.newer": "Diese Datei wurde mit einem neueren Safelight erstellt. Aktualisieren Sie Safelight, um sie zu verwenden.",
  "languageFile.noCode": "Die Datei sagt nicht, welche Sprache sie enthält. Ihr „code“ muss ein Sprachcode sein, etwa pl oder pt-BR.",
  "languageFile.english": "Die Texte von Safelight sind auf Englisch, daher kann eine Datei diese Sprache nicht ändern. Für ein anderes Englisch verwenden Sie einen Code wie en-GB.",
  "languageFile.tooLarge": "Die Datei ist zu groß für eine Sprachdatei.",
  "languageFile.failed": "Das hat nicht geklappt: {reason}",
  "languageFile.problem.placeholders": "muss genau diese Namen in geschweiften Klammern enthalten: {names}",
  "languageFile.problem.noPlaceholders": "darf keinen Namen in geschweiften Klammern enthalten",
  "languageFile.problem.shape": "ist kein Text oder hat eine Pluralform, die es nicht gibt",
  "languageFile.problem.other": "braucht die Pluralform „other“",
  "languageFile.problem.long": "ist viel länger als das Englische",
  "languageFile.problem.characters": "enthält versteckte Zeichen",
  "languageFile.about.write": "Jeder Text steht auf Englisch da, mit einem Platz für die Übersetzung. Schreiben Sie zwischen die Anführungszeichen nach \"translation\" und lassen Sie den Rest, wie er ist. Ein leer gelassener Text erscheint auf Englisch.",
  "languageFile.about.quotes": "Verwenden Sie für Anführungszeichen in einem Text die Ihrer Sprache, etwa „ “, nicht die geraden.",
  "languageFile.about.braces": "Lassen Sie die Namen in geschweiften Klammern, etwa {{name}}, wie sie sind: Dort setzt Safelight einen Namen oder eine Zahl ein.",
  "languageFile.about.plurals": "Ein Text mit einer Zahl hat einen Platz für jede Form, mit der Ihre Sprache zählt, etwa \"one\", \"few\" und \"other\".",
  "languageFile.about.order": "Was noch zu tun ist, steht vorn. \"problem\" sagt, warum ein Text nicht verwendbar ist. \"was\" ist das Englisch, aus dem ein Text übersetzt wurde, wenn es sich seitdem geändert hat: Prüfen Sie die Übersetzung und entfernen Sie dann die Zeile \"was\".",
  "languageFile.about.load": "Um es in Safelight zu sehen, fügen Sie die Datei in den Einstellungen unter „Oberfläche“ hinzu.",
} satisfies Translation<typeof en>;
