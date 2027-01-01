// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { useEffect, type ReactNode } from "react";
import { DevelopCanvas } from "./DevelopCanvas";
import { MissingAdjustmentsNotice } from "./MissingAdjustmentsNotice";
import { MissingOriginalNotice } from "./MissingOriginalNotice";
import { EarlierDecoderNotice } from "./EarlierDecoderNotice";
import { UndecodedPhotoNotice } from "./UndecodedPhotoNotice";
import { Slot } from "@/extensions/Slot";
import { CanvasNoticeCard, CanvasNoticeStack } from "@/ui/components/CanvasNotice";
import { useCatalogStore } from "@/state/catalog-store";
import { flushPendingThumbnails, holdsEdit, useDevelopStore } from "@/state/develop-store";
import { useActivePhoto } from "@/state/use-active-photo";
import { useDisplaySpace } from "@/rendering/display-space";
import { unended } from "@/project/fs-errors";
import { isRecentStandIn } from "@/project/recent-edits";
import { useT } from "@/i18n";

// The Develop module's main area as core draws it: the surround behind the
// image and the canvas of the active photo, with its overlays. The Develop
// extension supplies the zoom it shares with its status bar, and what shows
// with no photo open.
// ISO 12646 colour-assessment surround: a fixed middle grey that pairs with the
// white image mat (ViewportImage). Slightly darker than the default surround so
// the white frame reads clearly and the mode is unmistakable.
const ASSESSMENT_SURROUND = "#666666";

export interface DevelopStageProps {
  /** The view's zoom: null fits the photo, 1 is 100%. */
  zoom: number | null;
  onZoomChange(zoom: number | null): void;
  /** Shown in the surround while no photo is open. */
  empty?: ReactNode;
}

export function DevelopStage({ zoom, onZoomChange, empty }: DevelopStageProps) {
  const t = useT();
  const activePhotoId = useCatalogStore((s) => s.activePhotoId);
  const activePhoto = useActivePhoto();
  const loadEdit = useDevelopStore((s) => s.loadEdit);
  const editError = useDevelopStore((s) => (s.photoId === activePhotoId ? s.editError : null));
  const colorAssessment = useDevelopStore((s) => s.colorAssessment);
  // A 2D context's colour space is fixed by its first getContext, so the canvases are
  // built again when the window moves to a screen of another space.
  const displaySpace = useDisplaySpace();

  // Runs after the canvas's own effects, as the renderer expects of a new photo.
  // Another folder's photo in the Recent scope opens once its folder has.
  useEffect(() => {
    if (activePhotoId && !isRecentStandIn(activePhotoId)) {
      const p = useCatalogStore.getState().photos.find((ph) => ph.id === activePhotoId);
      // Other writers (host putEditState, stored-edit, catalog-sync) reload the
      // open photo themselves, so what is held is current.
      if (holdsEdit(activePhotoId, p?.exif.colorTemperature)) return;
      loadEdit(activePhotoId, p?.exif.colorTemperature).catch((error: unknown) =>
        console.error("Couldn't save the edit left on the previous photo", error),
      );
    }
  }, [activePhotoId, loadEdit]);

  // Leaving Develop draws the thumbnail still waiting for the edits to go quiet.
  useEffect(() => flushPendingThumbnails, []);

  return (
    <div
      data-canvas-surround
      className="relative flex flex-1 items-center justify-center overflow-hidden p-4"
      style={{
        // Neutral surround behind the image. Colour assessment forces the ISO
        // middle grey; otherwise it follows the theme unless the user
        // overrides it (Preferences ▸ Interface ▸ Canvas surround). The
        // renderer reads it back for the crop-mode margin. Its alpha is
        // dropped: a window-material theme's translucent surface would show
        // the desktop behind the image.
        background: colorAssessment
          ? ASSESSMENT_SURROUND
          : "rgb(from var(--color-canvas-surround, var(--color-surface-0)) r g b / 1)",
      }}
    >
      {activePhoto ? (
        <>
          <CanvasNoticeStack>
            <div data-canvas-split className="flex h-full w-full min-h-0 min-w-0">
              <Slot name="develop-canvas-beside" />
              <div data-canvas-area className="relative flex min-h-0 min-w-0 flex-1 items-center justify-center">
                <DevelopCanvas
                  key={`${activePhoto.id}:${displaySpace}`}
                  photo={activePhoto}
                  zoom={zoom}
                  onZoomChange={onZoomChange}
                />
              </div>
            </div>
            <MissingOriginalNotice />
            <UndecodedPhotoNotice />
            <EarlierDecoderNotice />
            <MissingAdjustmentsNotice />
          </CanvasNoticeStack>
          {editError !== null && (
            <div className="pointer-events-none absolute inset-x-0 bottom-3 z-10 flex justify-center">
              <CanvasNoticeCard
                role="alert"
                actions={[
                  {
                    label: t("common.retry"),
                    run: () => void loadEdit(activePhoto.id, activePhoto.exif.colorTemperature),
                  },
                ]}
              >
                {t("project.editUnopened", { reason: unended(editError) })}
              </CanvasNoticeCard>
            </div>
          )}
        </>
      ) : (
        empty
      )}
    </div>
  );
}
