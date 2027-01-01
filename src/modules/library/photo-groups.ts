// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The Library's groups: an extension's grouping says which group a photo belongs
// to, and the visible list is gathered by it. The list carries its groups, so a
// VirtualGrid handed that list draws their headings.

import type { CatalogPhoto, SortDirection } from "@/catalog/types";
import type { StackView } from "@/catalog/stacks";
import type { LibraryPhotoGroup } from "@/extensions/api/contributions";
import { guardCallback } from "@/extensions/guard";
import type { RegisteredLibraryGrouping } from "@/extensions/registry";

/** A run of a grouped list: `count` photos from `start` on. */
export interface PhotoGroup {
  /** Tells it from every other group, other groupings' included. */
  key: string;
  /** Its id in the grouping; null for the photos the grouping has no group for. */
  id: string | null;
  /** Null when the heading reads Unknown: with a null id, unless the grouping
   *  names the photos it has no group for. */
  label: string | null;
  start: number;
  count: number;
}

/** A registered grouping, ready to gather a list by. */
export interface PhotoGrouping {
  registered: RegisteredLibraryGrouping;
  direction: SortDirection;
  /** `stacked`: whether the photo shows as part of a stack, which its stackId
   *  alone doesn't say (catalog/stacks). */
  groupOf(photo: CatalogPhoto, stacked: boolean): LibraryPhotoGroup | null;
  /** The order two group ids are shown in, 0 where their photos' order decides;
   *  null is always last. */
  compare(a: string | null, b: string | null): number;
}

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

// What an extension hands over isn't checked by the compiler.
function checked(group: LibraryPhotoGroup | null | undefined): LibraryPhotoGroup | null {
  return typeof group?.id === "string" && typeof group.label === "string" ? group : null;
}

// A photo record is replaced when anything about it changes, so the group read
// from one holds as long as the record does: a preview or a rating landing asks
// again for that photo alone. A filter makes or breaks a stack without touching
// the records, so the answers in and out of one are kept apart.
const readers = new WeakMap<RegisteredLibraryGrouping, PhotoGrouping["groupOf"]>();

function groupReader(registered: RegisteredLibraryGrouping): PhotoGrouping["groupOf"] {
  const existing = readers.get(registered);
  if (existing) return existing;
  const read = guardCallback(registered.extensionId, "library grouping", registered.groupOf, null, registered);
  type Known = WeakMap<CatalogPhoto, { group: LibraryPhotoGroup | null }>;
  const knownStacked: Known = new WeakMap();
  const knownAlone: Known = new WeakMap();
  const groupOf = (photo: CatalogPhoto, stacked: boolean) => {
    const known = stacked ? knownStacked : knownAlone;
    let entry = known.get(photo);
    if (!entry) {
      entry = { group: checked(read(photo, stacked)) };
      known.set(photo, entry);
    }
    return entry.group;
  };
  readers.set(registered, groupOf);
  return groupOf;
}

export function photoGrouping(registered: RegisteredLibraryGrouping, direction: SortDirection): PhotoGrouping {
  const sign = direction === "desc" && !registered.alwaysAscending ? -1 : 1;
  return {
    registered,
    direction,
    groupOf: groupReader(registered),
    compare: (a, b) => {
      if (a === null || b === null) return Number(a === null) - Number(b === null);
      if (registered.inPhotoOrder) return 0;
      return sign * (collator.compare(a, b) || (a < b ? -1 : a > b ? 1 : 0));
    },
  };
}

const groupsByList = new WeakMap<readonly unknown[], readonly PhotoGroup[]>();

/** The groups `list` was gathered into; undefined for any list groupPhotos didn't make. */
export function groupsOf(list: readonly unknown[]): readonly PhotoGroup[] | undefined {
  return groupsByList.get(list);
}

/** `list` with each group's photos together, in the order they had. An expanded
 *  stack stays whole, in its cover's group: where it stands collapsed. */
export function groupPhotos(
  list: readonly CatalogPhoto[],
  stacks: ReadonlyMap<string, StackView>,
  grouping: PhotoGrouping,
): CatalogPhoto[] {
  const covers = new Map<string, CatalogPhoto>();
  if (stacks.size > 0) for (const p of list) if (stacks.get(p.id)?.coverId === p.id) covers.set(p.id, p);

  const gathered = new Map<string | null, { label: string | null; photos: CatalogPhoto[] }>();
  for (const p of list) {
    const stack = stacks.get(p.id);
    const group = grouping.groupOf(covers.get(stack?.coverId ?? "") ?? p, stack !== undefined);
    const id = group?.id ?? null;
    const entry = gathered.get(id);
    if (entry) entry.photos.push(p);
    else gathered.set(id, { label: group?.label ?? grouping.registered.ungroupedLabel ?? null, photos: [p] });
  }

  const shown: CatalogPhoto[] = [];
  const groups: PhotoGroup[] = [];
  for (const [id, { label, photos }] of [...gathered].sort(([a], [b]) => grouping.compare(a, b))) {
    groups.push({
      key: JSON.stringify([grouping.registered.id, id]),
      id,
      label,
      start: shown.length,
      count: photos.length,
    });
    for (const p of photos) shown.push(p);
  }
  groupsByList.set(shown, groups);
  return shown;
}
