// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { memo, useEffect, useState } from "react";
import type { CatalogPhoto } from "@/catalog/types";
import { photoDisplayName } from "@/catalog/copy-name";
import { shownReason } from "@/catalog/decode-reason";
import { missingOriginalTip } from "@/catalog/missing-original";
import { Skeleton } from "@/ui/components/Skeleton";
import { useColourLabel } from "@/ui/components/colour-label";
import { StackBadge } from "@/ui/components/StackBadge";
import { TagIcon } from "@/ui/components/TagIcon";
import { usePhotoOption } from "@/ui/components/use-photo-option";
import { usePreviewFade } from "@/ui/components/use-preview-fade";
import { usePreviewRequest } from "@/ui/components/use-preview-request";
import { useRecentPlace } from "@/ui/components/use-recent-place";
import { isRecentStandIn } from "@/project/recent-edits";
import { useT } from "@/i18n";

interface LibraryListRowProps {
  photo: CatalogPhoto;
  selected: boolean;
  active: boolean;
  /** Drop the dimension and camera columns, for rows in a narrow container
   *  (a filmstrip rail) where the filename would otherwise be crushed. */
  compact?: boolean;
  // Id-based callbacks so the parent passes one stable function to every row;
  // with memo() below, a selection re-renders only the rows that changed.
  onClick: (id: string, e: React.MouseEvent) => void;
  onDoubleClick: (id: string) => void;
  onContextMenu?: (id: string, e: React.MouseEvent) => void;
  onDragStart?: (id: string, e: React.DragEvent) => void;
}

function LibraryListRowImpl({
  photo,
  selected,
  active,
  compact = false,
  onClick,
  onDoubleClick,
  onContextMenu,
  onDragStart,
}: LibraryListRowProps) {
  // photo.thumbnailUrl is owned and revoked by the catalogue store, so it is used
  // as-is. The thumbnailBlob fallback is created (and revoked) here: without the
  // effect cleanup below, every virtualized remount would leak an object URL.
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  useEffect(() => {
    if (photo.thumbnailUrl || !photo.thumbnailBlob) {
      setBlobUrl(null);
      return;
    }
    const url = URL.createObjectURL(photo.thumbnailBlob);
    setBlobUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [photo.thumbnailUrl, photo.thumbnailBlob]);
  const thumbUrl = photo.thumbnailUrl ?? blobUrl;
  const { src, loaded, onLoad } = usePreviewFade(thumbUrl, photo.id);
  const rowRef = usePreviewRequest<HTMLDivElement>(photo.id, !thumbUrl && !isRecentStandIn(photo.id));
  const optionProps = usePhotoOption(rowRef, photo.id, selected, active, onDoubleClick);
  const t = useT();
  const missingTip = photo.missing ? missingOriginalTip(t, photo) : null;
  const place = useRecentPlace(photo.id);
  const label = useColourLabel(photo.colorLabel);

  const rowClass = active
    ? "bg-surface-4 text-text-primary"
    : selected
      ? "bg-surface-3 text-text-primary"
      : "text-text-secondary hover:bg-surface-2";

  return (
    <div
      ref={rowRef}
      {...optionProps}
      data-photo-id={photo.id}
      draggable={!!onDragStart}
      onDragStart={onDragStart ? (e) => onDragStart(photo.id, e) : undefined}
      onClick={(e) => onClick(photo.id, e)}
      onDoubleClick={() => onDoubleClick(photo.id)}
      onContextMenu={onContextMenu ? (e) => onContextMenu(photo.id, e) : undefined}
      className={`relative flex cursor-pointer items-center gap-3 border-b border-border-subtle px-3 py-1.5 ${rowClass}`}
    >
      {src ? (
        <img
          src={src}
          alt={photoDisplayName(photo)}
          className="h-10 w-14 shrink-0 rounded object-contain"
          // A reject dims its preview only, as in the grid: dimming the whole row
          // left its name unreadable.
          style={{
            opacity: loaded ? (photo.flag === "reject" || missingTip ? 0.4 : 1) : 0,
            transition: "opacity 150ms ease-out",
          }}
          loading="lazy"
          onLoad={onLoad}
        />
      ) : photo.decodeError ? (
        // A failed decode never brings a preview: a still mark, not a skeleton that
        // reads as loading.
        <span
          className="flex h-10 w-14 shrink-0 items-center justify-center rounded bg-surface-2 text-text-secondary"
          title={t("photos.fileReason", { file: photo.filename, reason: shownReason(t, photo.decodeError) })}
        >
          <span aria-hidden="true">{"⚠"}</span>
        </span>
      ) : missingTip ? (
        <span
          className="flex h-10 w-14 shrink-0 items-center justify-center rounded bg-surface-2 text-text-secondary"
          title={missingTip}
        >
          <span aria-hidden="true">{"⚠"}</span>
        </span>
      ) : (
        <Skeleton className="h-10 w-14 shrink-0" />
      )}

      <span className="flex-1 truncate text-xs">{photoDisplayName(photo)}</span>

      {/* As wide as the row's padding, so the thin strip's tooltip is easy to reach. */}
      {label && (
        <span
          {...(label.name ? { "aria-hidden": true } : { role: "img", "aria-label": label.title })}
          title={label.title}
          className="absolute inset-y-0 left-0 w-3"
        >
          <span className={`block h-full w-1 ${label.strip}`} />
        </span>
      )}

      {place && (
        <span className="max-w-[40%] shrink truncate text-[10px] text-text-muted" title={t("library.recentPlace", { place: place.place })}>
          {place.folder}
        </span>
      )}

      {photo.keywords.length > 0 && (
        <span
          className="flex shrink-0 items-center gap-0.5 text-[10px] text-text-muted"
          title={photo.keywords.join(", ")}
        >
          <TagIcon />
          {photo.keywords.length > 1 && <span>{photo.keywords.length}</span>}
        </span>
      )}

      {photo.stackId && <StackBadge photoId={photo.id} inline />}

      {label?.name && (
        <span role="img" aria-label={label.title} title={label.title} className="shrink-0 text-[10px]">
          {label.name.full}
        </span>
      )}

      {photo.flag === "pick" && (
        <span
          role="img"
          aria-label={t("photos.flag.pick")}
          title={t("photos.flag.pick")}
          className="shrink-0 rounded bg-black/40 px-1 text-[10px] text-flag-pick"
        >
          {"⚑"}
        </span>
      )}
      {missingTip && (
        <span
          role="img"
          aria-label={missingTip}
          title={missingTip}
          className="shrink-0 rounded bg-black/40 px-1 text-[10px] text-text-secondary"
        >
          {"⚠"}
        </span>
      )}
      {photo.flag === "reject" && (
        <span
          role="img"
          aria-label={t("photos.flag.rejected")}
          title={t("photos.flag.rejected")}
          className="shrink-0 rounded bg-black/40 px-1 text-[10px] text-label-red"
        >
          {"✕"}
        </span>
      )}

      <span
        className={`shrink-0 text-right text-[10px] text-rating ${compact ? "" : "w-16"}`}
      >
        {photo.rating > 0 ? "★".repeat(photo.rating) : ""}
      </span>

      {!compact && (
        <>
          <span className="w-24 shrink-0 text-right text-[10px] tabular-nums text-text-muted">
            {photo.width}×{photo.height}
          </span>

          <span className="hidden w-36 shrink-0 truncate text-right text-[10px] text-text-muted md:block">
            {photo.exif.cameraModel ?? ""}
          </span>
        </>
      )}
    </div>
  );
}

export const LibraryListRow = memo(LibraryListRowImpl);
