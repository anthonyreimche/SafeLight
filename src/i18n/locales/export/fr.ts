// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import type { Translation } from "../../catalogue-types";
import type en from "./en";

export default {
  "export.done": { one: "{count} photo exportée.", other: "{count} photos exportées." },
  "export.someFailed": "Exportées : {exported} ; échecs : {failed}.",
  "export.stopped.none": "Exportation interrompue avant la première photo : {reason}.",
  "export.stopped.after": { one: "Exportation interrompue après {count} photo : {reason}.", other: "Exportation interrompue après {count} photos : {reason}." },
  "export.cancelled.none": "Exportation annulée avant la première photo.",
  "export.cancelled.after": { one: "Exportation annulée après {count} photo.", other: "Exportation annulée après {count} photos." },
  "export.as8Bit": "Exportées en 8 bits : {count} (cet appareil ne peut pas faire de rendu en 16 bits).",
  "export.reducedPrecision": "Exportées en 16 bits avec une précision réduite : {count} (cet appareil ne peut pas faire de rendu en pleine précision).",
  "export.missing": { "=1": "{count} ignorée : son original est introuvable.", other: "{count} ignorées : leurs originaux sont introuvables." },
  "export.zipTooLarge": "Le ZIP dépassait 4 Gio ; fichiers livrés séparément.",
  "export.without.unnamed": "Exportées sans l'effet d'une extension : {count} (il n'a pas pu s'exécuter sur cette carte graphique).",
  "export.without.one.card": "Exportées sans l'effet de {effect} : {count} (il n'a pas pu s'exécuter sur cette carte graphique).",
  "export.without.one.crowded": "Exportées sans l'effet de {effect} : {count} (il n'a pas pu s'exécuter avec autant d'effets à la fois).",
  "export.without.one.size": "Exportées sans l'effet de {effect} : {count} (il n'a pas pu s'exécuter à cette taille d'exportation).",
  "export.without.many.card": "Exportées sans les effets de {effects} : {count} (ils n'ont pas pu s'exécuter sur cette carte graphique).",
  "export.without.many.crowded": "Exportées sans les effets de {effects} : {count} (ils n'ont pas pu s'exécuter avec autant d'effets à la fois).",
  "export.without.many.size": "Exportées sans les effets de {effects} : {count} (ils n'ont pas pu s'exécuter à cette taille d'exportation).",
  "export.without.mixed": "Exportées sans les effets de {effects} : {count} ({why}).",
  "export.without.why.card": { one: "{effects} n'a pas pu s'exécuter sur cette carte graphique", other: "{effects} n'ont pas pu s'exécuter sur cette carte graphique" },
  "export.without.why.crowded": { one: "{effects} n'a pas pu s'exécuter avec autant d'effets à la fois", other: "{effects} n'ont pas pu s'exécuter avec autant d'effets à la fois" },
  "export.without.why.size": { one: "{effects} n'a pas pu s'exécuter à cette taille d'exportation", other: "{effects} n'ont pas pu s'exécuter à cette taille d'exportation" },
  "export.without.whyGap": " ; ",
  "export.withoutMask.one": "Exportées sans le masque de {effect} (sa taille ne correspondait pas à la photo) : {photos}.",
  "export.withoutMask.many": "Exportées sans les masques de {effects} (leurs tailles ne correspondaient pas à la photo) : {photos}.",
  "export.photos.more": { one: "{count} autre", other: "{count} autres" },
  "export.standIn.preview": "Exportées à partir de l'aperçu de l'appareil photo (Safelight ne peut pas encore ouvrir le RAW) : {photos}.",
  "export.standIn.smaller": "Exportées en plus petit que demandé (trop grandes pour être lues ou rendues en entier sur cet ordinateur) : {photos}.",
  "export.standIn.still": "Exportés en images fixes (ces fichiers ne sont pas des photos) : {photos}.",
  "export.standIn.decoder": "Exportées avec un décodeur de secours (le décodeur habituel a échoué, les couleurs et les détails peuvent différer) : {photos}.",
  "export.standIn.incomplete": "Exportées à partir de ce qui a pu être lu (le fichier est tronqué sur le disque, une partie de la photo peut manquer) : {photos}.",
  "export.starting": "Les extensions de Safelight sont encore en cours de démarrage. Réessayez dans un instant.",
  "export.reason.graphicsReset": "le pilote graphique s'est réinitialisé",
  "export.reason.memory": "La mémoire ne suffit pas pour l'exporter à cette taille. Fermez d'autres applications ou exportez-la en plus petit.",
  "export.reason.timedOut": "La lecture a pris trop de temps. Fermez d'autres applications et réessayez.",
  "export.reason.tooLarge": "Cette carte graphique ne peut pas en faire le rendu à cette taille. Exportez-la en plus petit.",
  "export.reason.webpTooLarge": "Un fichier WebP ne peut pas dépasser {max} pixels de côté. Exportez-la en plus petit ou dans un autre format.",
  "export.cut.one": "L'exportation s'est arrêtée à {name}, car Safelight a dû se recharger.",
  "export.cut.many": "L'exportation s'est arrêtée à {name}, photo {at} sur {total}, car Safelight a dû se recharger.",
  "export.cut.why": "La mémoire de l'ordinateur était peut-être insuffisante : fermez d'autres applications ou exportez en plus petit, puis réessayez.",
  "export.reason.extension": "Échec de {extension} : {reason}",
  "export.reason.extensionPicture": "l'image renvoyée ne peut pas être enregistrée",
  "export.reason.render": "échec du rendu",
} satisfies Translation<typeof en>;
