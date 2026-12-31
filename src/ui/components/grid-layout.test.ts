// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { describe, expect, it } from "vitest";
import { GROUP_HEADING_HEIGHT, flatLayout, groupedLayout, type GridLayout } from "./grid-layout";

const SIZES = { lines: 4, stride: 108, gap: 8, padding: 12 };
// 6 photos in two rows, one closed, 4 in exactly one row, one closed, 1 alone.
const GROUPS = [
  { start: 0, count: 6, open: true },
  { start: 6, count: 9, open: false },
  { start: 15, count: 4, open: true },
  { start: 19, count: 3, open: false },
  { start: 22, count: 1, open: true },
];

const tracks = (layout: GridLayout) => Array.from({ length: layout.tracks }, (_, t) => t);

describe("groupedLayout", () => {
  const layout = groupedLayout(GROUPS, SIZES);

  it("gives each group a heading, then the rows of an open one", () => {
    expect(tracks(layout).map((t) => layout.at(t))).toEqual([
      { heading: 0 },
      { from: 0, to: 4 },
      { from: 4, to: 6 },
      { heading: 1 },
      { heading: 2 },
      { from: 15, to: 19 },
      { heading: 3 },
      { heading: 4 },
      { from: 22, to: 23 },
    ]);
  });

  it("finds each track at its own start, and none past the last", () => {
    for (const t of tracks(layout)) expect(layout.touched(layout.startOf(t), 0)).toEqual({ first: t, last: t });
    expect(layout.touched(0, 1e6)).toEqual({ first: 0, last: layout.tracks - 1 });
  });

  it("places an item in the track that draws it, and one in a closed group nowhere", () => {
    expect([0, 5, 15, 22].map(layout.trackOf)).toEqual([1, 2, 5, 8]);
    expect([6, 14, 19].map(layout.trackOf)).toEqual([null, null, null]);
  });

  it("ends one padding below the last row, or the last heading", () => {
    expect(layout.extent).toBe(layout.startOf(8) + 100 + 12);
    const closed = groupedLayout([{ start: 0, count: 5, open: false }], SIZES);
    expect(closed.extent).toBe(12 + GROUP_HEADING_HEIGHT + 12);
  });
});

describe("flatLayout", () => {
  it("is empty for no items, without its padding", () => {
    expect(flatLayout(0, SIZES).extent).toBe(0);
  });

  it("touches nothing while its cells have no size", () => {
    expect(flatLayout(9, { ...SIZES, stride: 0 }).touched(0, 500)).toEqual({ first: 0, last: -1 });
  });
});
