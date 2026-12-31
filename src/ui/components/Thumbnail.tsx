// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { CropRect } from "@/catalog/types";
import type { CatalogPhoto } from "@/catalog/types";
import { photoDisplayName } from "@/catalog/copy-name";
import { shownReason } from "@/catalog/decode-reason";
import { missingOriginalTip } from "@/catalog/missing-original";
import { useEditedAt } from "@/catalog/edit-times";
import { boundaryKey } from "@/extensions/guard";
import { useT } from "@/i18n";
import { useThumbnailBadges } from "@/extensions/registry";
import { useCatalogStore } from "@/state/catalog-store";
import { previewFrameCrop } from "@/state/framed-preview";
import { revokePreviewUrl } from "@/state/preview-urls";
import { useSettings } from "@/state/settings-store";
import { isRecentStandIn } from "@/project/recent-edits";
import { ErrorBoundary } from "./ErrorBoundary";
import { Rating } from "./Rating";
import { StackBadge, StackTray } from "./StackBadge";
import { BadgeRowShortLabels, ThumbnailBadge, useBadgeRowShortLabels } from "./ThumbnailBadge";
import { usePhotoOption } from "./use-photo-option";
import { usePreviewFade } from "./use-preview-fade";
import { usePreviewRequest } from "./use-preview-request";
import { useRecentPlace } from "./use-recent-place";
import { TagIcon } from "./TagIcon";

// Callbacks take the photo id so the parent can pass ONE stable function to every
// cell (instead of a fresh per-cell closure). Combined with the memo() below, a
// selection change only re-renders the two cells whose selected/active flipped —
// not all (potentially hundreds of) visible cells.
interface ThumbnailProps {
  photo: CatalogPhoto;
  selected: boolean;
  active: boolean;
  size: number;
  onClick: (id: string, e: React.MouseEvent) => void;
  onDoubleClick?: (id: string) => void;
  onContextMenu?: (id: string, e: React.MouseEvent) => void;
  onRatingChange?: (id: string, rating: number) => void;
  onDragStart?: (id: string, e: React.DragEvent) => void;
}

// Cells on the thumbnailBlob fallback mint a new URL per mount and still fade in
// (see state/preview-urls for the previews that do not).

function ThumbnailImpl({
  photo,
  selected,
  active,
  size,
  onClick,
  onDoubleClick,
  onContextMenu,
  onRatingChange,
  onDragStart,
}: ThumbnailProps) {
  // Active (the photo open in Develop) gets the brightest ring; other
  // members of a multi-selection get a clearly visible accent ring too.
  // Light-grey selection border. Uses `border` (not `ring`) so it relies on the
  // same colour tokens the rest of the UI does and isn't clipped by the cell's
  // overflow-hidden. box-border keeps the cell size constant across states.
  const borderClass = active
    ? "border-2 border-text-secondary"
    : selected
      ? "border-2 border-text-secondary/60"
      : "border-2 border-transparent hover:border-surface-4";

  // Colour label drives a solid bottom bar + a faint cell tint so a labelled photo
  // reads at a glance while scanning, instead of a single 2px corner dot.
  const labelBar = photo.colorLabel !== "none" ? colorLabelClasses[photo.colorLabel] : null;
  const labelTint =
    photo.colorLabel !== "none" ? colorLabelTints[photo.colorLabel] : "bg-surface-1";

  // Rejected photos recede: dim only the image so they read as rejected while
  // the flag/rating badges stay crisp. No desaturation — dimming, not B&W.
  // Folded into the inline opacity below: the load-in fade sets opacity inline,
  // and an inline opacity overrides a Tailwind opacity-* class, so a class here
  // would never take effect on the grid tile.
  const isReject = photo.flag === "reject";
  // A photo whose original is missing recedes the same way, beside its badge.
  const dimmed = isReject || photo.missing === true;
  const t = useT();
  const missingTip = photo.missing ? missingOriginalTip(t, photo) : null;

  // Virtual copies show "base_<copyName>.ext" so they read distinctly from the
  // master they share a file with.
  const displayName = photoDisplayName(photo);

  // The grid shows the stored compressed preview: the one built at import, or the
  // one drawn again after an edit (state/edited-thumbnail.ts). Cheap and
  // space-light; quality is intentionally modest.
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
    return () => revokePreviewUrl(url);
  }, [photo.thumbnailUrl, photo.thumbnailBlob]);
  const thumbUrl = photo.thumbnailUrl ?? blobUrl;
  const { src, loaded, onLoad } = usePreviewFade(thumbUrl, photo.id);
  // A turn is shown, eased, the moment it is asked for. The turned preview lands later
  // and is decoded before it is shown; until then the picture on screen keeps the turn
  // it had, and the swap takes the new picture and its turn in one frame without
  // easing, so the picture neither unturns nor spins back on the way.
  const turning = useCatalogStore((s) => s.pendingRotation[photo.id]);
  const swapping = src !== thumbUrl;
  const [heldTurn, setHeldTurn] = useState(turning);
  if (!swapping && heldTurn !== turning) setHeldTurn(turning);
  const shownTurn = swapping ? heldTurn : turning;
  const badgeRow = useBadgeRowShortLabels();
  const paintedSrc = useRef(src);
  useLayoutEffect(() => {
    paintedSrc.current = src;
  });
  const easeTurn = shownTurn !== undefined && paintedSrc.current === src;
  const turnStyle = {
    rotate: shownTurn === undefined ? undefined : `${shownTurn}deg`,
    transition: easeTurn
      ? "opacity 150ms ease-out, filter 150ms ease-out, rotate 150ms ease-out"
      : "opacity 150ms ease-out, filter 150ms ease-out",
  };

  // A whole-frame preview of a cropped photo (Preferences ▸ Library ▸ Cropped
  // photos) marks its crop, drawn over the picture once its size is known.
  const frameCrop = useMemo(() => previewFrameCrop(photo.previewEdit), [photo.previewEdit]);
  const [natural, setNatural] = useState<{ src: string; width: number; height: number } | null>(null);

  // Lazily pull the cached preview when this cell nears the viewport, so a freshly
  // opened folder loads on-screen thumbnails first instead of all of them up front.
  // Another folder's photo has no preview in this one's catalogue to ask for.
  const cellRef = usePreviewRequest<HTMLDivElement>(photo.id, !thumbUrl && !isRecentStandIn(photo.id));
  const optionProps = usePhotoOption(cellRef, photo.id, selected, active, onDoubleClick);
  const fileType = useSettings((s) => s.thumbnailFileType) ? fileTypeOf(photo.filename) : null;
  const showEdited = useSettings((s) => s.thumbnailEdited);
  // Another folder's photo is among the recent edits for having one.
  const isEdited = useEditedAt(photo.id) !== undefined || isRecentStandIn(photo.id);
  const badges = useThumbnailBadges();
  // The Recent scope shows photos from every folder, so each says which it is in.
  const place = useRecentPlace(photo.id);

  // The cell clips what it draws to its rounded corners; an expanded stack's
  // tray sits behind it, in a wrapper that doesn't, so it can reach into the gap.
  return (
    <div className="relative" style={{ width: size, height: size }}>
      {photo.stackId && <StackTray photoId={photo.id} />}
      <div
        ref={cellRef}
        {...optionProps}
        data-photo-id={photo.id}
        className={`group relative cursor-pointer overflow-hidden rounded ${labelTint} ${borderClass}`}
        style={{ width: size, height: size }}
        draggable={!!onDragStart}
        onDragStart={onDragStart ? (e) => onDragStart(photo.id, e) : undefined}
        onClick={(e) => onClick(photo.id, e)}
        onDoubleClick={onDoubleClick ? () => onDoubleClick(photo.id) : undefined}
        onContextMenu={onContextMenu ? (e) => onContextMenu(photo.id, e) : undefined}
      >
        {src ? (
          <img
            src={src}
            alt={displayName}
            className="h-full w-full object-contain group-hover:brightness-50 group-focus-visible:brightness-50"
            style={{ opacity: loaded ? (dimmed ? 0.4 : 1) : 0, ...turnStyle }}
            loading="lazy"
            onLoad={(e) => {
              const img = e.currentTarget;
              setNatural({ src, width: img.naturalWidth, height: img.naturalHeight });
              onLoad();
            }}
          />
        ) : photo.decodeError ? (
          // Decode failed — show a static warning + reason on hover, not an endless
          // pulsing skeleton that reads as "still loading".
          <div
            className="flex h-full w-full flex-col items-center justify-center gap-1 bg-surface-2 text-text-secondary"
            title={t("photos.fileReason", { file: photo.filename, reason: shownReason(t, photo.decodeError) })}
          >
            <span aria-hidden="true" className="text-lg leading-none">{"⚠"}</span>
            <span className="line-clamp-3 px-1 text-center text-[10px] leading-tight">{shownReason(t, photo.decodeError)}</span>
          </div>
        ) : missingTip ? (
          // No stored preview, and no original to build one from: a still mark.
          <div
            className="flex h-full w-full items-center justify-center bg-surface-2 text-text-secondary"
            title={missingTip}
          >
            <span aria-hidden="true" className="text-lg leading-none">{"⚠"}</span>
          </div>
        ) : (
          // Skeleton while the cached preview is still loading.
          <div className="sl-breathe h-full w-full bg-surface-2" />
        )}

        {src && frameCrop && loaded && natural?.src === src && natural.width > 0 && natural.height > 0 && (
          <CropFrame crop={frameCrop} width={natural.width} height={natural.height} style={turnStyle} />
        )}

        {/* Extension badges by order, then edited, the file type and the flag in the
            corner. The row is held inside the cell: in a small one the extension
            badges narrow first, so nothing spills past the cell's left edge. */}
        <div ref={badgeRow.ref} data-thumbnail-badges="" className="absolute top-1 right-1 left-1 flex items-start justify-end gap-0.5 overflow-hidden">
          <BadgeRowShortLabels value={badgeRow.short}>
          {place && <ThumbnailBadge title={t("library.recentPlace", { place: place.place })}>{place.folder}</ThumbnailBadge>}
          {badges.map(({ id, component: Badge }) => (
            <div key={boundaryKey(id, Badge)} className="flex min-w-0 shrink">
              <ErrorBoundary
                part="thumbnailBadge"
                id={id}
                compact
                className="rounded bg-black/50 px-1 text-[10px] leading-tight text-danger"
              >
                <Badge photo={photo} />
              </ErrorBoundary>
            </div>
          ))}
          {showEdited && isEdited && (
            <ThumbnailBadge title={t("badge.edited")} fixed>
              <span aria-hidden="true">✎</span>
            </ThumbnailBadge>
          )}
          {fileType && <ThumbnailBadge title={t("badge.fileType", { type: fileType })} fixed>{fileType}</ThumbnailBadge>}
          {missingTip && (
            <ThumbnailBadge title={missingTip} fixed>
              <span aria-hidden="true">{"⚠"}</span>
            </ThumbnailBadge>
          )}
          {(photo.flag === "pick" || photo.flag === "reject") && (
            <div
              role="img"
              aria-label={t(isReject ? "photos.flag.rejected" : "photos.flag.pick")}
              className={`shrink-0 rounded bg-black/50 px-1 text-[10px] leading-tight ${
                isReject ? "text-label-red" : "text-flag-pick"
              }`}
            >
              {isReject ? "✕" : "⚑"}
            </div>
          )}
          </BadgeRowShortLabels>
        </div>

        {photo.keywords.length > 0 && (
          <div
            className="absolute top-1 left-1 flex items-center gap-0.5 rounded bg-black/50 px-1 text-[10px] leading-tight text-on-media-muted transition-opacity group-hover:opacity-0 group-focus-visible:opacity-0"
            title={photo.keywords.join(", ")}
          >
            <TagIcon />
            {photo.keywords.length > 1 && <span>{photo.keywords.length}</span>}
          </div>
        )}

        {photo.rating > 0 && (
          <div className="absolute bottom-1 left-1 rounded bg-black/50 px-1 text-[10px] leading-tight tracking-tight text-rating transition-opacity group-hover:opacity-0 group-focus-visible:opacity-0">
            {"★".repeat(photo.rating)}
          </div>
        )}

        {photo.stackId && <StackBadge photoId={photo.id} />}

        {labelBar && (
          <div className={`pointer-events-none absolute inset-x-0 bottom-0 h-[3px] ${labelBar}`} />
        )}

        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent p-1.5 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
          <Rating
            value={photo.rating}
            onChange={onRatingChange ? (r) => onRatingChange(photo.id, r) : undefined}
            size="sm"
          />
          {/* The scrim is black in every theme, so the name takes the on-media
              colour; the theme's text colour is dark in a light theme. */}
          <p className="truncate text-[10px] leading-normal text-on-media">{displayName}</p>
        </div>
      </div>
    </div>
  );
}

export const Thumbnail = memo(ThumbnailImpl);

/** The crop bright and what lies outside it darkened, over a `width`×`height`
 *  picture fitted in the cell as the <img> is (object-contain). */
function CropFrame({
  crop,
  width,
  height,
  style,
}: {
  crop: CropRect;
  width: number;
  height: number;
  style: React.CSSProperties;
}) {
  const r = (n: number) => Math.round(n * 100) / 100;
  const x = r(crop.x * width);
  const y = r(crop.y * height);
  const w = r(crop.width * width);
  const h = r(crop.height * height);
  return (
    <svg
      data-crop-frame=""
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 h-full w-full"
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="xMidYMid meet"
      style={style}
    >
      <path
        fill="black"
        fillOpacity={0.6}
        fillRule="evenodd"
        d={`M0 0H${width}V${height}H0Z M${x} ${y}h${w}v${h}h${-w}Z`}
      />
      <rect
        x={x}
        y={y}
        width={w}
        height={h}
        fill="none"
        stroke="white"
        strokeOpacity={0.7}
        strokeWidth={1}
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

/** A file name's extension in capitals ("NEF", "JPG"), or null when it has none. */
function fileTypeOf(filename: string): string | null {
  const dot = filename.lastIndexOf(".");
  return dot > 0 && dot < filename.length - 1 ? filename.slice(dot + 1).toUpperCase() : null;
}

const colorLabelClasses: Record<string, string> = {
  red: "bg-label-red",
  yellow: "bg-label-yellow",
  green: "bg-label-green",
  blue: "bg-label-blue",
  purple: "bg-label-purple",
};

// Faint wash behind the (object-contain) thumbnail so the label colour reads in
// the letterbox margins as well as on the bottom bar.
const colorLabelTints: Record<string, string> = {
  red: "bg-label-red/20",
  yellow: "bg-label-yellow/20",
  green: "bg-label-green/20",
  blue: "bg-label-blue/20",
  purple: "bg-label-purple/20",
};
