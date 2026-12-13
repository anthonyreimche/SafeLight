// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import type { Translation } from "../../catalogue-types";
import type en from "./en";

export default {
  "dialogs.window.restore.tooltip": "Als Fenster wiederherstellen",
  "dialogs.report.titleLabel": "Titel",
  "dialogs.report.titlePlaceholder": "Eine kurze Zusammenfassung, z. B. Schieberegler reagieren nach einem Export nicht mehr",
  "dialogs.report.descriptionLabel": "Was ist passiert?",
  "dialogs.report.descriptionPlaceholder": "Was ist passiert, und was haben Sie unmittelbar davor getan? Wenn Sie es erneut auslösen können, nennen Sie die Schritte.",
  "dialogs.report.attach": "Bildschirmfoto des Fensters anhängen",
  "dialogs.report.screenshotAlt": "Bildschirmfoto des Fensters",
  "dialogs.report.screenshotNote": "Es zeigt alles in diesem Fenster, auch Ihr Foto. „Auf GitHub öffnen“ kopiert es in Ihre Zwischenablage und ersetzt deren Inhalt; drücken Sie {key} im Issue, um es anzuhängen.",
  "dialogs.report.copyImage": "Bild kopieren",
  "dialogs.report.included": "In Ihrem Bericht enthalten",
  "dialogs.report.collecting": "Wird gesammelt…",
  "dialogs.report.privacy": "GPS-Positionen und Seriennummern werden nie übernommen, und Ordner- und Fotodateinamen werden überall ausgeblendet, wo Safelight sie erkennt. Prüfen Sie den Text trotzdem: Was Sie sehen, landet genau so im Issue, und Issues sind öffentlich.",
  "dialogs.report.nothingSent": "Safelight sendet nichts. GitHub öffnet sich in Ihrem Browser mit diesen Angaben, und Sie können sie dort vor dem Absenden noch ändern. Kein GitHub-Konto? Kopieren Sie den Bericht und senden Sie ihn per E-Mail an {email}.",
  "dialogs.report.security": "Sicherheitsproblem? Vertraulich melden",
  "dialogs.report.copied": "Kopiert",
  "dialogs.report.copyReport": "Bericht kopieren",
  "dialogs.report.openOnGitHub": "Auf GitHub öffnen",
  "dialogs.report.collectFailed": "Die Diagnosedaten konnten nicht gesammelt werden ({error}). Sie können das Problem trotzdem beschreiben.",
  "dialogs.report.browserUnconfirmed": "Safelight konnte nicht bestätigen, dass sich Ihr Browser geöffnet hat. Wenn keine GitHub-Seite erschienen ist, verwenden Sie „Bericht kopieren“ und fügen Sie ihn in ein neues Issue auf GitHub ein.",
  "dialogs.report.screenshotNotAttached": "Das Bildschirmfoto konnte nicht kopiert werden. GitHub wurde ohne es geöffnet: Verwenden Sie „Bild kopieren“ und fügen Sie es dann in das Issue ein.",
  "dialogs.report.clipboardFailed": "Kopieren in die Zwischenablage fehlgeschlagen ({error}).",
  "dialogs.report.screenshotNotCopied": "Das Bildschirmfoto konnte nicht kopiert werden.",
  "dialogs.report.tooLong": "Zu lang für einen Link: Kürzen Sie die Beschreibung oder verwenden Sie „Bericht kopieren“.",
  "dialogs.report.listSeparator": ", ",
  "dialogs.report.link.errors": {
    one: "Der Link lässt den ältesten Fehler weg. „Bericht kopieren“ enthält alles.",
    other: "Der Link lässt die {count} ältesten Fehler weg. „Bericht kopieren“ enthält alles.",
  },
  "dialogs.report.link.sections": "Der Link kürzt {sections}. „Bericht kopieren“ enthält alles.",
  "dialogs.report.link.description": "Der Link schneidet das Ende Ihrer Beschreibung ab. „Bericht kopieren“ enthält alles.",
  "dialogs.report.link.errorsSections": {
    one: "Der Link lässt den ältesten Fehler weg und kürzt {sections}. „Bericht kopieren“ enthält alles.",
    other: "Der Link lässt die {count} ältesten Fehler weg und kürzt {sections}. „Bericht kopieren“ enthält alles.",
  },
  "dialogs.report.link.errorsDescription": {
    one: "Der Link lässt den ältesten Fehler weg und schneidet das Ende Ihrer Beschreibung ab. „Bericht kopieren“ enthält alles.",
    other: "Der Link lässt die {count} ältesten Fehler weg und schneidet das Ende Ihrer Beschreibung ab. „Bericht kopieren“ enthält alles.",
  },
  "dialogs.report.link.sectionsDescription": "Der Link kürzt {sections} und schneidet das Ende Ihrer Beschreibung ab. „Bericht kopieren“ enthält alles.",
  "dialogs.report.link.all": {
    one: "Der Link lässt den ältesten Fehler weg, kürzt {sections} und schneidet das Ende Ihrer Beschreibung ab. „Bericht kopieren“ enthält alles.",
    other: "Der Link lässt die {count} ältesten Fehler weg, kürzt {sections} und schneidet das Ende Ihrer Beschreibung ab. „Bericht kopieren“ enthält alles.",
  },
  "dialogs.report.section.include": "{section} einbeziehen",
  "dialogs.report.section.edited": "bearbeitet",
  "dialogs.report.section.show": "Anzeigen",
  "dialogs.report.section.hide": "Ausblenden",
  "dialogs.report.section.showNamed": "{section} anzeigen",
  "dialogs.report.section.hideNamed": "{section} ausblenden",
  "dialogs.report.section.text": "Text: {section}",
  "dialogs.report.section.clear": "Leeren",
  "dialogs.report.section.clearNamed": "{section} leeren",
  "dialogs.report.deleteLog": "Gespeichertes Protokoll löschen",
} satisfies Translation<typeof en>;
