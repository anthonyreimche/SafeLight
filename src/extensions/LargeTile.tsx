// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A featured extension's large tile: a clip or picture of what it does, with
// its name, its line and Install over it. The page's first tile plays its clip
// by itself; the others play while the pointer or the focus is on them, as
// several moving at once pull the eye from the one being read.

import { useEffect, useRef, useState, type ReactNode } from "react";
import { reducedMotion } from "@/ui/reduced-motion";
import { shownNameOf } from "./StoreCards";
import { tilePictures, type TilePicture } from "./tile-media";
import type { ExtensionSearchResult } from "./types";

const FILL = "absolute inset-0 h-full w-full object-cover";

function Picture({ picture, lead, onFail }: { picture: TilePicture; lead: boolean; onFail: () => void }) {
  const image = (className: string) => (
    <img src={picture.url} alt="" referrerPolicy="no-referrer" className={className} onError={onFail} />
  );
  if (picture.kind === "avatar")
    return image(
      lead
        ? "absolute left-1/2 top-1/2 h-24 w-24 -translate-x-1/2 -translate-y-2/3 rounded object-cover"
        : "absolute right-2.5 top-2 h-[54px] w-[54px] rounded object-cover",
    );
  // A small tile's icon stands over Install, clear of the words.
  if (picture.kind === "thumbnail" && !lead)
    return image(
      "absolute -right-5 -top-1 aspect-[2/1] w-[142px] object-cover [mask-composite:intersect] [mask-image:linear-gradient(to_right,transparent,black_30%),linear-gradient(to_top,transparent,black_25%)]",
    );
  return image(FILL);
}

/** A clip's first frame, for one that has no still: drawing an animated image
 *  that was never on the page takes its first. */
function FirstFrame({ url, onFail }: { url: string; onFail: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const failed = useRef(onFail);
  failed.current = onFail;
  useEffect(() => {
    const image = new Image();
    image.referrerPolicy = "no-referrer";
    image.onload = () => {
      const canvas = ref.current;
      if (!canvas) return;
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      canvas.getContext("2d")?.drawImage(image, 0, 0);
    };
    image.onerror = () => failed.current();
    image.src = url;
    return () => {
      image.onload = null;
      image.onerror = null;
    };
  }, [url]);
  return <canvas ref={ref} aria-hidden="true" data-clip={url} className={FILL} />;
}

export function LargeTile({
  result,
  lead,
  playing,
  action,
  onOpen,
}: {
  result: ExtensionSearchResult;
  /** The page's first and largest tile. */
  lead: boolean;
  /** Whether the first tile's clip may play. */
  playing: boolean;
  /** Install, or what stands in its place. */
  action: ReactNode;
  onOpen: () => void;
}) {
  const [near, setNear] = useState(false);
  const [failed, setFailed] = useState<readonly string[]>([]);
  const pictures = tilePictures(result).filter((p) => !failed.includes(p.url));
  const best = pictures[0];
  const clip = best?.kind === "clip" ? best : null;
  const plays = !!clip && !reducedMotion() && (lead ? playing : near);
  // What a clip that isn't playing, or is still loading, leaves in view.
  const still: TilePicture | undefined = clip?.still && !failed.includes(clip.still)
    ? { kind: "shot", url: clip.still }
    : pictures.find((p) => p.kind !== "clip");
  const fail = (url: string) => setFailed((f) => [...f, url]);
  const plain = !clip && (still?.kind === "avatar" || still?.kind === "thumbnail") && !lead;

  return (
    <div
      onPointerEnter={() => setNear(true)}
      onPointerLeave={() => setNear(false)}
      onFocus={() => setNear(true)}
      onBlur={() => setNear(false)}
      className={`relative overflow-hidden rounded border border-border ${lead ? "row-span-2" : ""} ${
        !clip && still?.kind === "avatar" ? "bg-surface-0" : "bg-black"
      }`}
    >
      {still && <Picture key={still.url} picture={still} lead={lead} onFail={() => fail(still.url)} />}
      {clip && !clip.still && !plays && <FirstFrame url={clip.url} onFail={() => fail(clip.url)} />}
      {plays && (
        <img src={clip.url} alt="" referrerPolicy="no-referrer" className={FILL} onError={() => fail(clip.url)} />
      )}
      <div
        className={`absolute inset-x-0 bottom-0 flex items-end gap-2.5 px-2.5 pb-2 pt-7 text-on-media ${
          plain ? "" : "bg-gradient-to-t from-black/80 via-black/60 to-transparent"
        }`}
      >
        <div className="min-w-0 flex-1">
          <button
            onClick={onOpen}
            className={`block max-w-full truncate text-left font-semibold after:absolute after:inset-0 after:content-[''] ${
              lead ? "text-[17px] leading-snug" : "text-[13px]"
            }`}
          >
            {shownNameOf(result)}
          </button>
          {result.description && (
            <p title={result.description} className="line-clamp-2 leading-snug text-on-media-muted">
              {result.description}
            </p>
          )}
        </div>
        <div className="relative z-10 shrink-0">{action}</div>
      </div>
    </div>
  );
}
