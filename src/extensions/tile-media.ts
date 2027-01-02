// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// What an extension's large tile on the store's home page shows: the clip in
// its description, else the screenshot in it, else its thumbnail, else its
// developer's picture. A picture that won't load gives way to the next.

import { authorOf } from "./store-filters";
import type { ExtensionSearchResult } from "./types";

export type TilePicture =
  /** `still` stands in until the clip plays: a clip is a few megabytes, and its
   *  first frame can't be had without all of them. Null when there is none. */
  | { kind: "clip"; url: string; still: string | null }
  | { kind: "shot"; url: string }
  | { kind: "thumbnail"; url: string }
  | { kind: "avatar"; url: string };

/** A file's address without the version or branch a CDN serves it from. */
const sameFile = (a: string, b: string) => a.replace(/@[^/]+/, "") === b.replace(/@[^/]+/, "");

const stillOf = (r: ExtensionSearchResult) => r.screenshots?.find((s) => !sameFile(s, r.clip ?? "")) ?? null;

/** Every picture a tile can show for `r`, the best first; never empty. */
export function tilePictures(r: ExtensionSearchResult): [TilePicture, ...TilePicture[]] {
  const avatar: TilePicture = {
    kind: "avatar",
    url: r.avatarUrl ?? `https://github.com/${authorOf(r)}.png?size=120`,
  };
  const [best, ...rest]: TilePicture[] = [
    ...(r.clip ? [{ kind: "clip" as const, url: r.clip, still: r.shot ?? stillOf(r) }] : []),
    ...(r.shot ? [{ kind: "shot" as const, url: r.shot }] : []),
    ...(r.thumbnail?.custom ? [{ kind: "thumbnail" as const, url: r.thumbnail.url }] : []),
  ];
  return best ? [best, ...rest, avatar] : [avatar];
}
