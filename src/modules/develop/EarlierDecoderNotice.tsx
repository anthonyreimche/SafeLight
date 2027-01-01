// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The word that the open photo's edits were made on a version of its decoder the one
// that runs can't read as, as after going back to an earlier version: the photo is
// shown by the one that runs, so it can look a little different. Dismissed, it isn't
// said again of these two versions.

import { useState } from "react";
import { unreadVersion } from "@/catalog/decoded-as";
import { useDecoders } from "@/catalog/image-decoders";
import { officialDecoder, officialOwner } from "@/catalog/official-decoders";
import { officialExtension } from "@/extensions/official-extensions";
import { useT } from "@/i18n";
import { photoById, useCatalogStore } from "@/state/catalog-store";
import { useDevelopStore } from "@/state/develop-store";
import { CanvasNotice } from "@/ui/components/CanvasNotice";
import { openExtensionsOn } from "@/ui/components/extensions-dialog-store";

const TOLD_KEY = "sl_earlier_decoder_told";

function toldBefore(): string[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(TOLD_KEY) ?? "[]");
    return Array.isArray(saved) ? saved.filter((v): v is string => typeof v === "string") : [];
  } catch {
    return [];
  }
}

/** A decoder's name without the version its label may end in: "LibRaw 0.22.1". */
const nameOf = (label: string): string => label.replace(/\s+\d[\d.]*$/, "");

/** The two versions as people know them, without the revision of ours after the "+"
 *  unless that is all that tells them apart. */
function versionsOf(edited: string, running: string): { edited: string; running: string } {
  const [short, shortRunning] = [edited, running].map((v) => v.split("+")[0]);
  return short === shortRunning ? { edited, running } : { edited: short, running: shortRunning };
}

export function EarlierDecoderNotice() {
  const t = useT();
  useDecoders();
  const photoId = useDevelopStore((s) => s.photoId);
  const photo = useCatalogStore((s) => (photoId ? photoById(s.photos, photoId) : undefined));
  const [told, setTold] = useState(toldBefore);
  const missed = photo ? unreadVersion(photo) : null;
  if (!missed) return null;
  const { decoder, version } = missed;
  const running = officialDecoder(decoder);
  const pair = `${decoder}:${version}>${running?.version}`;
  if (!running || told.includes(pair)) return null;
  const repo = officialExtension(officialOwner(decoder))?.repo;
  const dismiss = () => {
    const next = [...told, pair];
    setTold(next);
    try {
      localStorage.setItem(TOLD_KEY, JSON.stringify(next));
    } catch {
      // Said again at the next launch then.
    }
  };
  const actions = repo
    ? [{ label: t("photos.undecoded.versions"), title: t("develop.earlierDecoder.versions"), run: () => openExtensionsOn(repo) }]
    : [];
  return (
    <CanvasNotice actions={actions} onDismiss={dismiss}>
      {t("develop.earlierDecoder", { name: nameOf(running.label), ...versionsOf(version, running.version) })}
    </CanvasNotice>
  );
}
