// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Develop's word that the open photo shows the camera's preview because no decoder
// read it, with the ways out. Dismissed, it stays away for the session.

import { useMemo, useState } from "react";
import { formatOf, useDecoders } from "@/catalog/image-decoders";
import { undecodedBy, useUndecoded, type UndecodedPhotos } from "@/catalog/undecoded";
import { useT } from "@/i18n";
import { CanvasNotice } from "@/ui/components/CanvasNotice";
import { offerActions, useDecoderOffers } from "@/ui/components/UndecodedNotice";

export function UndecodedPhotoNotice() {
  const t = useT();
  useDecoders();
  const open = useUndecoded((s) => s.open);
  const [dismissed, setDismissed] = useState<readonly string[]>([]);
  const photos = useMemo((): UndecodedPhotos | null => {
    const format = open && formatOf(open.filename);
    if (!open || !format) return null;
    return {
      decoder: undecodedBy(format, open.cause),
      cause: open.cause,
      label: format.raw ? "RAW" : format.label,
      formats: [format.id],
      files: new Set([open.filename]),
    };
  }, [open]);
  const offers = useDecoderOffers(photos);
  if (!photos || !offers || dismissed.includes(photos.cause)) return null;
  return (
    <CanvasNotice actions={offerActions(t, offers)} onDismiss={() => setDismissed([...dismissed, photos.cause])}>
      {photos.cause === "off" && offers.turnOn
        ? t("photos.undecoded.open.off", { name: offers.turnOn.name })
        : t("photos.undecoded.open.failed")}
    </CanvasNotice>
  );
}
