// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import type { Translation } from "../../catalogue-types";
import type en from "./en";

export default {
  "dialogs.window.restore.tooltip": "Restaurer en fenêtre",
  "dialogs.report.titleLabel": "Titre",
  "dialogs.report.titlePlaceholder": "Un court résumé, p. ex. Les curseurs ne répondent plus après un export",
  "dialogs.report.descriptionLabel": "Que s'est-il passé ?",
  "dialogs.report.descriptionPlaceholder": "Que s'est-il passé, et que faisiez-vous juste avant ? Si vous pouvez reproduire le problème, indiquez les étapes.",
  "dialogs.report.attach": "Joindre une capture d'écran de la fenêtre",
  "dialogs.report.screenshotAlt": "Capture d'écran de la fenêtre",
  "dialogs.report.screenshotNote": "Elle montre tout le contenu de cette fenêtre, y compris votre photo. Ouvrir sur GitHub la copie dans votre presse-papiers, en remplaçant son contenu ; appuyez sur {key} dans le ticket pour la joindre.",
  "dialogs.report.copyImage": "Copier l'image",
  "dialogs.report.included": "Inclus dans votre rapport",
  "dialogs.report.collecting": "Collecte…",
  "dialogs.report.privacy": "Les positions GPS et les numéros de série ne sont jamais inclus, et les noms de dossiers et de fichiers photo sont masqués partout où Safelight les reconnaît. Vérifiez tout de même le texte : ce que vous voyez est exactement ce qui figurera dans le ticket, et les tickets sont publics.",
  "dialogs.report.nothingSent": "Safelight n'envoie rien. GitHub s'ouvre dans votre navigateur avec ces informations déjà remplies, et vous pouvez encore les modifier avant de soumettre. Pas de compte GitHub ? Copiez le rapport et envoyez-le par courriel à {email}.",
  "dialogs.report.security": "Problème de sécurité ? Signalez-le en privé",
  "dialogs.report.copied": "Copié",
  "dialogs.report.copyReport": "Copier le rapport",
  "dialogs.report.openOnGitHub": "Ouvrir sur GitHub",
  "dialogs.report.collectFailed": "Impossible de collecter les diagnostics ({error}). Vous pouvez tout de même décrire le problème.",
  "dialogs.report.browserUnconfirmed": "Safelight n'a pas pu confirmer l'ouverture de votre navigateur. Si aucune page GitHub n'est apparue, utilisez Copier le rapport et collez-le dans un nouveau ticket sur GitHub.",
  "dialogs.report.screenshotNotAttached": "Impossible de copier la capture d'écran. GitHub s'est ouvert sans elle : utilisez Copier l'image, puis collez-la dans le ticket.",
  "dialogs.report.clipboardFailed": "Impossible de copier dans le presse-papiers ({error}).",
  "dialogs.report.screenshotNotCopied": "Impossible de copier la capture d'écran.",
  "dialogs.report.tooLong": "Trop long pour un lien : raccourcissez la description ou utilisez Copier le rapport.",
  "dialogs.report.listSeparator": ", ",
  "dialogs.report.link.errors": {
    one: "Le lien omet l'erreur la plus ancienne. Copier le rapport inclut tout.",
    other: "Le lien omet les {count} erreurs les plus anciennes. Copier le rapport inclut tout.",
  },
  "dialogs.report.link.sections": "Le lien raccourcit {sections}. Copier le rapport inclut tout.",
  "dialogs.report.link.description": "Le lien coupe la fin de votre description. Copier le rapport inclut tout.",
  "dialogs.report.link.errorsSections": {
    one: "Le lien omet l'erreur la plus ancienne et raccourcit {sections}. Copier le rapport inclut tout.",
    other: "Le lien omet les {count} erreurs les plus anciennes et raccourcit {sections}. Copier le rapport inclut tout.",
  },
  "dialogs.report.link.errorsDescription": {
    one: "Le lien omet l'erreur la plus ancienne et coupe la fin de votre description. Copier le rapport inclut tout.",
    other: "Le lien omet les {count} erreurs les plus anciennes et coupe la fin de votre description. Copier le rapport inclut tout.",
  },
  "dialogs.report.link.sectionsDescription": "Le lien raccourcit {sections} et coupe la fin de votre description. Copier le rapport inclut tout.",
  "dialogs.report.link.all": {
    one: "Le lien omet l'erreur la plus ancienne, raccourcit {sections} et coupe la fin de votre description. Copier le rapport inclut tout.",
    other: "Le lien omet les {count} erreurs les plus anciennes, raccourcit {sections} et coupe la fin de votre description. Copier le rapport inclut tout.",
  },
  "dialogs.report.section.include": "Inclure {section}",
  "dialogs.report.section.edited": "modifié",
  "dialogs.report.section.show": "Afficher",
  "dialogs.report.section.hide": "Masquer",
  "dialogs.report.section.showNamed": "Afficher {section}",
  "dialogs.report.section.hideNamed": "Masquer {section}",
  "dialogs.report.section.text": "Texte : {section}",
  "dialogs.report.section.clear": "Effacer",
  "dialogs.report.section.clearNamed": "Effacer {section}",
  "dialogs.report.deleteLog": "Supprimer le journal enregistré",
} satisfies Translation<typeof en>;
