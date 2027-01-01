// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The word that photos couldn't be decoded, whatever found it out: opening them, an
// import, an export or a background pass. One bar per cause, with the ways out
// (extensions/decoder-offers.ts); a dismissed one stays away (catalog/undecoded.ts).

import { useEffect, useState } from "react";
import { untold, dismissUndecoded, useUndecoded, type UndecodedPhotos } from "@/catalog/undecoded";
import { useDecoders } from "@/catalog/image-decoders";
import { currentDecoderOffers, type DecoderOffers } from "@/extensions/decoder-offers";
import { useDisabledExtensions } from "@/extensions/loader";
import { useT, type Translate } from "@/i18n";
import { retryUndecoded } from "@/modules/library/retry-undecoded";
import { detachedModule } from "@/state/detach";
import type { CanvasNoticeAction } from "./CanvasNotice";
import { DismissButton } from "./DismissButton";

/** The ways out of `photos`, once they are known. */
export function useDecoderOffers(photos: UndecodedPhotos | null): DecoderOffers | null {
  const disabled = useDisabledExtensions((s) => s.ids);
  const [offers, setOffers] = useState<DecoderOffers | null>(null);
  const wanted = photos && `${photos.decoder}:${photos.cause}:${photos.formats.join()}`;
  useEffect(() => {
    let current = true;
    if (!photos) setOffers(null);
    else void currentDecoderOffers(photos).then((found) => current && setOffers(found));
    return () => {
      current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wanted, disabled]);
  return offers;
}

export function offerActions(t: Translate, offers: DecoderOffers | null): CanvasNoticeAction[] {
  if (!offers) return [];
  const { turnOn, versions, find } = offers;
  if (turnOn) {
    const run = () =>
      void turnOn.run().then(retryUndecoded, (e: unknown) => console.warn(`[extensions] ${turnOn.name} didn't start:`, e));
    return [{ label: t("photos.undecoded.turnOn", { name: turnOn.name }), run }];
  }
  return [
    ...(versions ? [{ label: t("photos.undecoded.versions"), title: t("photos.undecoded.versions.title"), run: versions }] : []),
    { label: t("photos.undecoded.find"), title: t("photos.undecoded.find.title"), run: find },
  ];
}

function UndecodedBar({ photos }: { photos: UndecodedPhotos }) {
  const t = useT();
  const offers = useDecoderOffers(photos);
  const count = photos.files.size;
  const name = offers?.turnOn?.name;
  return (
    <div
      role="status"
      className="sl-enter-rise mx-4 mb-2 flex max-w-xl self-center items-center gap-3 rounded border border-border bg-surface-2 px-4 py-3 text-[11px] text-text-secondary shadow-(--shadow-overlay)"
    >
      <span className="text-danger" aria-hidden="true">
        ⚠
      </span>
      <p className="min-w-0 flex-1 break-words text-text-primary">
        {photos.cause === "off" && name
          ? t("photos.undecoded.off", { count, format: photos.label, name })
          : t("photos.undecoded.failed", { count, format: photos.label })}
      </p>
      {offerActions(t, offers).map((action) => (
        <button
          key={action.label}
          onClick={action.run}
          title={action.title}
          className="shrink-0 rounded border border-border px-2.5 py-1 text-[11px] text-text-primary hover:bg-surface-3"
        >
          {action.label}
        </button>
      ))}
      <DismissButton onClick={() => dismissUndecoded(photos)} />
    </div>
  );
}

export function UndecodedNotice() {
  // One turned on or off changes what is still so.
  useDecoders();
  const state = useUndecoded();
  // The main window tells it for every window.
  if (detachedModule() !== null) return null;
  // Develop says it of the photo open there itself.
  const telling = untold(state).filter((p) => !(state.open && p.files.size === 1 && p.files.has(state.open.filename)));
  return telling.map((photos) => <UndecodedBar key={`${photos.decoder}:${photos.cause}`} photos={photos} />);
}
