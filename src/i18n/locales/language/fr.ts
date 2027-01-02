// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import type { Translation } from "../../catalogue-types";
import type en from "./en";

export default {
  "language.search": "ajouter une langue, corriger une traduction, traduire Safelight, fichier de langue",
  "language.add": "Ajouter depuis un fichier…",
  "language.add.title": "Ajoutez une langue, ou corrigez-en une que Safelight propose, avec un fichier créé par « Enregistrer les textes à traduire… ». Un fichier pour une langue déjà ajoutée remplace le précédent. Un fichier ne change que des mots, mais des mots faux peuvent tromper : n'utilisez que celui d'une personne de confiance.",
  "language.saveTexts": "Enregistrer les textes à traduire…",
  "language.saveTexts.title": "Choisissez une langue pour enregistrer un fichier avec les textes de Safelight et des extensions activées, chacun en anglais avec une place pour sa traduction. Les textes manquants, ou dont l'anglais a changé, viennent en premier.",
  "language.files": "Fichiers de langue",
  "language.added": "Langues ajoutées",
  "language.progress": "{done} textes sur {total}",
  "language.corrections": { one: "{count} texte corrigé", other: "{count} textes corrigés" },
  "language.toCheck": "{count} à vérifier",
  "language.notUsed": "{count} non utilisés",
  "language.notUsed.title": "Afficher les textes inutilisables et pourquoi",
  "language.detail.madeWith": "Créé avec les textes de Safelight {version}.",
  "language.detail.missing": { one: "{count} texte n'a pas encore de traduction.", other: "{count} textes n'ont pas encore de traduction." },
  "language.detail.changed": { one: "L'anglais de {count} texte a changé depuis sa traduction.", other: "L'anglais de {count} textes a changé depuis leur traduction." },
  "language.detail.changedOwn": { one: "L'anglais de {count} texte a changé depuis : la traduction de Safelight s'affiche.", other: "L'anglais de {count} textes a changé depuis : les traductions de Safelight s'affichent." },
  "language.detail.extensions": { one: "Il contient aussi des textes pour {count} extension.", other: "Il contient aussi des textes pour {count} extensions." },
  "language.detail.rightToLeft": "Elle s'écrit de droite à gauche ; les panneaux de Safelight gardent leur place.",
  "language.remove": "Retirer {name}",
  "language.removeCorrections": "Retirer les corrections de {name}",
  "language.remove.message": "Safelight supprime sa propre copie de ces textes. Le fichier d'où ils viennent reste où il est.",
  "languageFile.notJson": "Le fichier n'est pas du JSON valide : il manque peut-être un guillemet ou une virgule.",
  "languageFile.notJsonLine": "Le fichier n'est pas du JSON valide : il manque peut-être un guillemet ou une virgule vers la ligne {line}.",
  "languageFile.notOne": "Ce n'est pas un fichier de langue de Safelight.",
  "languageFile.newer": "Ce fichier a été créé avec une version plus récente de Safelight. Mettez Safelight à jour pour l'utiliser.",
  "languageFile.noCode": "Le fichier ne dit pas de quelle langue il s'agit. Son « code » doit être un code de langue, comme pl ou pt-BR.",
  "languageFile.english": "Les textes de Safelight sont en anglais : un fichier ne peut pas changer cette langue. Pour un autre anglais, utilisez un code comme en-GB.",
  "languageFile.tooLarge": "Le fichier est trop gros pour un fichier de langue.",
  "languageFile.failed": "Cela n'a pas fonctionné : {reason}",
  "languageFile.problem.placeholders": "doit contenir exactement ces noms entre accolades : {names}",
  "languageFile.problem.noPlaceholders": "ne doit contenir aucun nom entre accolades",
  "languageFile.problem.shape": "n'est pas du texte, ou a une forme de pluriel qui n'existe pas",
  "languageFile.problem.other": "doit avoir la forme de pluriel « other »",
  "languageFile.problem.long": "est beaucoup plus long que l'anglais",
  "languageFile.problem.characters": "contient des caractères cachés",
  "languageFile.about.write": "Chaque texte est en anglais, avec une place pour sa traduction. Écrivez entre les guillemets après \"translation\" et laissez le reste tel quel. Un texte laissé vide s'affiche en anglais.",
  "languageFile.about.quotes": "Pour des guillemets dans un texte, utilisez ceux de votre langue, comme « », pas les guillemets droits.",
  "languageFile.about.braces": "Gardez les noms entre accolades, comme {{name}}, tels quels : Safelight y met un nom ou un nombre.",
  "languageFile.about.plurals": "Un texte avec un nombre a une place pour chaque forme de votre langue, comme \"one\", \"few\" et \"other\".",
  "languageFile.about.order": "Ce qui reste à faire vient en premier. \"problem\" dit pourquoi un texte est inutilisable. \"was\" est l'anglais d'où un texte a été traduit, quand il a changé depuis : vérifiez la traduction, puis retirez la ligne \"was\".",
  "languageFile.about.load": "Pour le voir dans Safelight, ajoutez le fichier dans les Préférences, sous Interface.",
} satisfies Translation<typeof en>;
