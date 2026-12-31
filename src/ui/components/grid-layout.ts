// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Where VirtualGrid's cells stand along the axis it scrolls. A track is a row of
// a vertical grid or a column of a horizontal one; in a grouped grid each group's
// heading is a track of its own, above its rows.

/** A group heading's height in px, in every grid. */
export const GROUP_HEADING_HEIGHT = 28;

export interface GridGroup {
  /** The group's first item, and how many follow from it. */
  start: number;
  count: number;
  open: boolean;
}

/** What a track draws: the heading of group `heading`, or the items from `from`
 *  up to `to`. */
export type GridTrack = { heading: number } | { from: number; to: number };

export interface GridLayout {
  tracks: number;
  /** The content's whole length in px, padding included. */
  extent: number;
  startOf(track: number): number;
  at(track: number): GridTrack;
  /** The tracks a viewport of `length` px at `scroll` touches; they may run past
   *  either end. */
  touched(scroll: number, length: number): { first: number; last: number };
  /** The item's track, or null inside a closed group. */
  trackOf(index: number): number | null;
}

interface TrackSizes {
  /** Cells side by side in a track. */
  lines: number;
  /** From one track's start to the next, the gap included. */
  stride: number;
  gap: number;
  padding: number;
}

export function flatLayout(count: number, { lines, stride, gap, padding }: TrackSizes): GridLayout {
  const tracks = Math.ceil(count / lines);
  return {
    tracks,
    extent: tracks > 0 ? tracks * stride - gap + 2 * padding : 0,
    startOf: (track) => track * stride + padding,
    at: (track) => ({ from: track * lines, to: Math.min(count, (track + 1) * lines) }),
    touched: (scroll, length) =>
      stride <= 0
        ? { first: 0, last: -1 }
        : {
            first: Math.floor((scroll - padding) / stride),
            last: Math.floor((scroll + length - padding) / stride),
          },
    trackOf: (index) => Math.floor(index / lines),
  };
}

/** The last of `count` sections whose `startAt` is at or before `value`; the first
 *  when none is. */
function sectionAt(count: number, startAt: (section: number) => number, value: number): number {
  let low = 0;
  let high = count - 1;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (startAt(middle) <= value) low = middle;
    else high = middle - 1;
  }
  return low;
}

export function groupedLayout(
  groups: readonly GridGroup[],
  { lines, stride, gap, padding }: TrackSizes,
): GridLayout {
  const sections: { start: number; track: number; rows: number }[] = [];
  let start = padding;
  let tracks = 0;
  for (const group of groups) {
    const rows = group.open ? Math.ceil(group.count / lines) : 0;
    sections.push({ start, track: tracks, rows });
    start += GROUP_HEADING_HEIGHT + rows * stride;
    tracks += 1 + rows;
  }
  const trailingGap = (sections.at(-1)?.rows ?? 0) > 0 ? gap : 0;

  const ofTrack = (track: number) => sectionAt(sections.length, (s) => sections[s].track, track);
  const trackAt = (offset: number) => {
    const section = sections[sectionAt(sections.length, (s) => sections[s].start, offset)];
    const intoRows = offset - section.start - GROUP_HEADING_HEIGHT;
    if (intoRows < 0 || stride <= 0) return section.track;
    return section.track + Math.min(section.rows, 1 + Math.floor(intoRows / stride));
  };

  return {
    tracks,
    extent: start - trailingGap + padding,
    startOf: (track) => {
      const section = sections[ofTrack(track)];
      const row = track - section.track - 1;
      return row < 0 ? section.start : section.start + GROUP_HEADING_HEIGHT + row * stride;
    },
    at: (track) => {
      const heading = ofTrack(track);
      const row = track - sections[heading].track - 1;
      if (row < 0) return { heading };
      const group = groups[heading];
      const from = group.start + row * lines;
      return { from, to: Math.min(group.start + group.count, from + lines) };
    },
    touched: (scroll, length) => ({ first: trackAt(scroll), last: trackAt(scroll + length) }),
    trackOf: (index) => {
      const section = sectionAt(groups.length, (s) => groups[s].start, index);
      const group = groups[section];
      if (!group.open) return null;
      return sections[section].track + 1 + Math.floor((index - group.start) / lines);
    },
  };
}
