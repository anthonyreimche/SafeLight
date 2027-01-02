// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { describe, it, expect, vi, beforeEach } from "vitest";

// visiblePhotos reads the subfolder preference itself (so the grid, culling and
// develop navigation can't disagree); the mock lets each test drive it.
// It reads each photo's edit time the same way; `edits` holds the edited ones.
const h = vi.hoisted(() => ({
  settings: { showSubfolderPhotos: false },
  edits: new Map<string, number>(),
}));
vi.mock("@/state/settings-store", () => ({ getSettings: () => h.settings }));
vi.mock("@/catalog/edit-times", () => ({ editedAt: (id: string) => h.edits.get(id) }));

import {
  isFilterActive,
  NO_FILTER,
  orderFieldsRead,
  placeAmongShown,
  RATING_OP_SYMBOLS,
  readsEditTimes,
  visiblePhotos,
  type LibraryFilter,
} from "./visible-photos";
import type { CatalogPhoto } from "@/catalog/types";

function photo(over: Partial<CatalogPhoto> & { id: string }): CatalogPhoto {
  return {
    filename: `${over.id}.NEF`,
    relPath: over.id,
    folder: "",
    directoryHandle: null,
    fileHandle: null,
    thumbnailBlob: null,
    thumbnailUrl: null,
    width: 6000,
    height: 4000,
    fileSize: 1000,
    mimeType: "image/x-nikon-nef",
    rating: 0,
    colorLabel: "none",
    flag: "none",
    rotation: 0,
    keywords: [],
    dateCreated: 0,
    dateImported: 0,
    exif: {},
    ...over,
  };
}

const filter = (over: Partial<LibraryFilter> = {}): LibraryFilter => ({
  ...NO_FILTER,
  ...over,
});

const ids = (photos: CatalogPhoto[]) => photos.map((p) => p.id);

beforeEach(() => {
  h.settings.showSubfolderPhotos = false;
  h.edits.clear();
});

describe("isFilterActive", () => {
  it("is inert at the default '≥ 0 stars'", () => {
    expect(isFilterActive(NO_FILTER)).toBe(false);
  });

  it("counts a non-gte operator as active even at threshold 0", () => {
    // "= 0 stars" (show only unrated) is a real filter, unlike "≥ 0 stars".
    expect(isFilterActive(filter({ ratingOp: "eq" }))).toBe(true);
    expect(isFilterActive(filter({ ratingOp: "gte", rating: 1 }))).toBe(true);
  });

  it("counts flag, label and keyword criteria", () => {
    expect(isFilterActive(filter({ flag: "pick" }))).toBe(true);
    expect(isFilterActive(filter({ label: "red" }))).toBe(true);
    expect(isFilterActive(filter({ keywords: ["sky"] }))).toBe(true);
  });

  it("counts the Edited filter either way, and not at its default", () => {
    expect(NO_FILTER.edited).toBe("any");
    expect(isFilterActive(filter({ edited: "edited" }))).toBe(true);
    expect(isFilterActive(filter({ edited: "unedited" }))).toBe(true);
  });
});

describe("RATING_OP_SYMBOLS", () => {
  it("names each rating comparison by its sign", () => {
    expect(RATING_OP_SYMBOLS).toEqual({ lt: "<", lte: "≤", gt: ">", gte: "≥", eq: "=", neq: "≠" });
    expect(Object.isFrozen(RATING_OP_SYMBOLS)).toBe(true);
  });
});

describe("edits", () => {
  const photos = [
    photo({ id: "a", dateImported: 1 }),
    photo({ id: "b", dateImported: 2, flag: "pick" }),
    photo({ id: "c", dateImported: 3 }),
    photo({ id: "d", dateImported: 4, flag: "pick" }),
  ];
  beforeEach(() => {
    h.edits.set("b", 500).set("c", 900);
  });

  it("shows only the edited photos, or only the others", () => {
    expect(ids(visiblePhotos(photos, filter({ edited: "edited" }), "dateImported", "asc"))).toEqual(["b", "c"]);
    expect(ids(visiblePhotos(photos, filter({ edited: "unedited" }), "dateImported", "asc"))).toEqual(["a", "d"]);
  });

  it("combines the Edited filter with the others", () => {
    expect(ids(visiblePhotos(photos, filter({ edited: "edited", flag: "pick" }), "dateImported", "asc"))).toEqual(["b"]);
    expect(ids(visiblePhotos(photos, filter({ edited: "unedited", flag: "pick" }), "dateImported", "asc"))).toEqual(["d"]);
  });

  it("sorts by when each edit last changed, the never-edited counting as oldest", () => {
    expect(ids(visiblePhotos(photos, NO_FILTER, "dateEdited", "desc"))).toEqual(["c", "b", "d", "a"]);
    expect(ids(visiblePhotos(photos, NO_FILTER, "dateEdited", "asc"))).toEqual(["a", "d", "b", "c"]);
  });

  it("says when the order reads edit times", () => {
    expect(readsEditTimes(NO_FILTER, "dateImported")).toBe(false);
    expect(readsEditTimes(NO_FILTER, "dateEdited")).toBe(true);
    expect(readsEditTimes(filter({ edited: "unedited" }), "filename")).toBe(true);
  });

  it("places a dropped photo by its edit time", () => {
    const shown = visiblePhotos(photos, filter({ edited: "edited" }), "dateEdited", "desc");
    h.edits.set("a", 700);
    expect(placeAmongShown(photos, photos[0], shown, "dateEdited", "desc", null)).toBe(1);
  });
});

describe("filtering", () => {
  const rated = [
    photo({ id: "r0", rating: 0 }),
    photo({ id: "r2", rating: 2 }),
    photo({ id: "r5", rating: 5 }),
  ];

  it("passes everything through at '≥ 0 stars'", () => {
    expect(ids(visiblePhotos(rated, NO_FILTER, "dateImported", "asc"))).toEqual([
      "r0",
      "r2",
      "r5",
    ]);
  });

  it("compares the rating with each operator", () => {
    const keep = (over: Partial<LibraryFilter>) =>
      ids(visiblePhotos(rated, filter(over), "rating", "asc"));
    expect(keep({ ratingOp: "gte", rating: 2 })).toEqual(["r2", "r5"]);
    expect(keep({ ratingOp: "gt", rating: 2 })).toEqual(["r5"]);
    expect(keep({ ratingOp: "lte", rating: 2 })).toEqual(["r0", "r2"]);
    expect(keep({ ratingOp: "lt", rating: 2 })).toEqual(["r0"]);
    expect(keep({ ratingOp: "eq", rating: 2 })).toEqual(["r2"]);
    expect(keep({ ratingOp: "neq", rating: 2 })).toEqual(["r0", "r5"]);
  });

  it("selects only unrated photos with '= 0 stars'", () => {
    expect(
      ids(visiblePhotos(rated, filter({ ratingOp: "eq", rating: 0 }), "rating", "asc")),
    ).toEqual(["r0"]);
  });

  it("filters by flag and by colour label", () => {
    const photos = [
      photo({ id: "p", flag: "pick", colorLabel: "red" }),
      photo({ id: "r", flag: "reject", colorLabel: "green" }),
      photo({ id: "n" }),
    ];
    expect(ids(visiblePhotos(photos, filter({ flag: "pick" }), "filename", "asc"))).toEqual(["p"]);
    expect(ids(visiblePhotos(photos, filter({ flag: "reject" }), "filename", "asc"))).toEqual(["r"]);
    expect(ids(visiblePhotos(photos, filter({ label: "green" }), "filename", "asc"))).toEqual(["r"]);
    expect(ids(visiblePhotos(photos, filter({ label: "none" }), "filename", "asc"))).toEqual(["n"]);
  });

  it("requires ALL keywords, case-insensitively on both sides", () => {
    const photos = [
      photo({ id: "both", keywords: ["Sky", "Sunset"] }),
      photo({ id: "one", keywords: ["sky"] }),
      photo({ id: "none" }),
    ];
    expect(
      ids(visiblePhotos(photos, filter({ keywords: ["SKY", "sunset"] }), "filename", "asc")),
    ).toEqual(["both"]);
    expect(
      ids(visiblePhotos(photos, filter({ keywords: ["sky"] }), "filename", "asc")),
    ).toEqual(["both", "one"]);
  });

  it("ANDs extra predicates with the built-in filter", () => {
    const photos = [
      photo({ id: "a", rating: 3, fileSize: 10 }),
      photo({ id: "b", rating: 3, fileSize: 99 }),
      photo({ id: "c", rating: 1, fileSize: 99 }),
    ];
    const big = (p: CatalogPhoto) => p.fileSize > 50;
    const result = visiblePhotos(
      photos,
      filter({ rating: 2 }),
      "filename",
      "asc",
      null,
      [big],
    );
    expect(ids(result)).toEqual(["b"]);
  });

  it("requires every predicate to pass", () => {
    const photos = [photo({ id: "a" }), photo({ id: "b" })];
    const result = visiblePhotos(photos, NO_FILTER, "filename", "asc", null, [
      (p) => p.id !== "a",
      (p) => p.id !== "b",
    ]);
    expect(result).toEqual([]);
  });
});

describe("folder scoping", () => {
  const photos = [
    photo({ id: "root", folder: "" }),
    photo({ id: "trip", folder: "trip" }),
    photo({ id: "day1", folder: "trip/day1" }),
    photo({ id: "deep", folder: "trip/day1/raw" }),
    photo({ id: "sibling", folder: "trip-2" }),
  ];
  const scoped = (folder: string | null) =>
    ids(visiblePhotos(photos, NO_FILTER, "filename", "asc", folder));

  it("shows the whole catalogue for the All Photos scope, whatever the preference", () => {
    expect(scoped(null)).toHaveLength(photos.length);
    h.settings.showSubfolderPhotos = true;
    expect(scoped(null)).toHaveLength(photos.length);
  });

  it("shows only direct children while the subfolder preference is off", () => {
    expect(scoped("trip")).toEqual(["trip"]);
    expect(scoped("")).toEqual(["root"]);
  });

  it("includes descendants at any depth once the preference is on", () => {
    h.settings.showSubfolderPhotos = true;
    expect(scoped("trip")).toEqual(["day1", "deep", "trip"]);
  });

  it("never leaks a sibling folder that merely shares a name prefix", () => {
    h.settings.showSubfolderPhotos = true;
    expect(scoped("trip")).not.toContain("sibling");
  });

  it("lets the project root honour the preference too", () => {
    // "" is a prefix of every path, so the root node is special-cased: it only
    // widens to the whole catalogue when the user asked for subfolders.
    h.settings.showSubfolderPhotos = true;
    expect(scoped("")).toHaveLength(photos.length);
  });
});

describe("sorting", () => {
  it("sorts filenames case-insensitively", () => {
    const photos = [
      photo({ id: "b", filename: "banana.jpg" }),
      photo({ id: "a", filename: "Apple.jpg" }),
      photo({ id: "c", filename: "cherry.jpg" }),
    ];
    expect(ids(visiblePhotos(photos, NO_FILTER, "filename", "asc"))).toEqual(["a", "b", "c"]);
    expect(ids(visiblePhotos(photos, NO_FILTER, "filename", "desc"))).toEqual(["c", "b", "a"]);
  });

  it("sorts by the numeric fields", () => {
    const photos = [
      photo({ id: "mid", rating: 3, dateCreated: 200, dateImported: 20 }),
      photo({ id: "low", rating: 1, dateCreated: 300, dateImported: 30 }),
      photo({ id: "high", rating: 5, dateCreated: 100, dateImported: 10 }),
    ];
    expect(ids(visiblePhotos(photos, NO_FILTER, "rating", "asc"))).toEqual(["low", "mid", "high"]);
    expect(ids(visiblePhotos(photos, NO_FILTER, "dateCreated", "asc"))).toEqual([
      "high",
      "mid",
      "low",
    ]);
    expect(ids(visiblePhotos(photos, NO_FILTER, "dateImported", "asc"))).toEqual([
      "high",
      "mid",
      "low",
    ]);
  });

  it("falls back to dateImported for an unrecognized sort id", () => {
    const photos = [
      photo({ id: "second", dateImported: 20 }),
      photo({ id: "first", dateImported: 10 }),
    ];
    expect(ids(visiblePhotos(photos, NO_FILTER, "ext.someSort", "asc"))).toEqual([
      "first",
      "second",
    ]);
  });

  it("keeps photos taken in the same second in the order they were shot", () => {
    const SECOND = Date.UTC(2026, 5, 1, 10, 0, 0);
    const shot = (id: string, filename: string, sub: string | undefined, dateImported: number) =>
      photo({
        id,
        filename,
        dateImported,
        dateCreated: SECOND,
        exif: { dateTimeOriginal: "2026:06:01 10:00:00", ...(sub ? { subSecTimeOriginal: sub } : {}) },
      });
    // Imported in no order, as photos read side by side are.
    const bySubSecond = [shot("c", "DSC_0001.NEF", "80", 1), shot("a", "DSC_9998.NEF", "10", 3), shot("b", "DSC_9999.NEF", "45", 2)];
    expect(ids(visiblePhotos(bySubSecond, NO_FILTER, "dateCreated", "asc"))).toEqual(["a", "b", "c"]);
    expect(ids(visiblePhotos(bySubSecond, NO_FILTER, "dateCreated", "desc"))).toEqual(["c", "b", "a"]);

    const byName = [shot("8875", "DSC_8875.NEF", undefined, 1), shot("8873", "DSC_8873.NEF", undefined, 3), shot("8874", "DSC_8874.NEF", undefined, 2)];
    expect(ids(visiblePhotos(byName, NO_FILTER, "dateCreated", "asc"))).toEqual(["8873", "8874", "8875"]);
  });

  it("breaks ties on dateImported, following the sort direction", () => {
    const photos = [
      photo({ id: "late", rating: 3, dateImported: 30 }),
      photo({ id: "early", rating: 3, dateImported: 10 }),
    ];
    expect(ids(visiblePhotos(photos, NO_FILTER, "rating", "asc"))).toEqual(["early", "late"]);
    expect(ids(visiblePhotos(photos, NO_FILTER, "rating", "desc"))).toEqual(["late", "early"]);
  });

  it("uses a custom comparator instead of the field, keeping direction and tiebreak", () => {
    const photos = [
      photo({ id: "a", filename: "a.jpg", fileSize: 30, dateImported: 1 }),
      photo({ id: "b", filename: "b.jpg", fileSize: 10, dateImported: 2 }),
      photo({ id: "c", filename: "c.jpg", fileSize: 20, dateImported: 3 }),
    ];
    const bySize = (x: CatalogPhoto, y: CatalogPhoto) => x.fileSize - y.fileSize;
    expect(
      ids(visiblePhotos(photos, NO_FILTER, "filename", "asc", null, [], bySize)),
    ).toEqual(["b", "c", "a"]);
    expect(
      ids(visiblePhotos(photos, NO_FILTER, "filename", "desc", null, [], bySize)),
    ).toEqual(["a", "c", "b"]);
  });

  it("falls back to dateImported when the custom comparator ties", () => {
    const photos = [
      photo({ id: "late", dateImported: 30 }),
      photo({ id: "early", dateImported: 10 }),
    ];
    expect(
      ids(visiblePhotos(photos, NO_FILTER, "filename", "asc", null, [], () => 0)),
    ).toEqual(["early", "late"]);
  });

  // The filename order as first written: both names lower-cased and compared
  // with localeCompare on every comparison.
  const legacyFilenameOrder = (photos: CatalogPhoto[], dir: 1 | -1) =>
    ids(
      [...photos].sort((a, b) => {
        let c = a.filename.toLowerCase().localeCompare(b.filename.toLowerCase());
        if (c === 0) c = a.dateImported - b.dateImported;
        return c * dir;
      }),
    );

  it("keeps the filename order exact on names that are easy to get wrong", () => {
    const names = [
      "IMG_10.jpg", "IMG_2.jpg", "img_2.jpg", "IMG_1.jpg", "Img_01.jpg", "a.jpg", "A.jpg",
      "_DSC0001.NEF", "-dash.jpg", " space.jpg", "Ärger.jpg", "arger.jpg", "Zebra.jpg",
      "zebra.JPG", "éclair.jpg", "eclair.jpg", "Éclair.jpg", "ß.jpg", "ss.jpg", "İstanbul.jpg",
      "istanbul.jpg", "日本.jpg", "写真.jpg", "émoji😀.jpg", "100.jpg", "99.jpg", "1e3.jpg",
      "a.jpg", "a.jpg",
    ];
    const photos = names.map((filename, i) =>
      photo({ id: `n${i}`, filename, dateImported: (i * 7) % 5 }),
    );
    expect(ids(visiblePhotos(photos, NO_FILTER, "filename", "asc"))).toEqual(
      legacyFilenameOrder(photos, 1),
    );
    expect(ids(visiblePhotos(photos, NO_FILTER, "filename", "desc"))).toEqual(
      legacyFilenameOrder(photos, -1),
    );
  });

  it("sorts 50k filenames in the legacy order (timings logged, not asserted)", () => {
    const photos = Array.from({ length: 50_000 }, (_, i) =>
      photo({
        id: `b${i}`,
        filename: `${i % 3 ? "IMG" : "dsc"}_${String((i * 7919) % 50_000).padStart(5, "0")}.NEF`,
        dateImported: i % 97,
      }),
    );
    let t = performance.now();
    const legacy = legacyFilenameOrder(photos, 1);
    const legacyMs = performance.now() - t;
    t = performance.now();
    const current = ids(visiblePhotos(photos, NO_FILTER, "filename", "asc"));
    const currentMs = performance.now() - t;
    console.info(
      `[filename sort 50k] legacy comparator ${legacyMs.toFixed(0)} ms, visiblePhotos ${currentMs.toFixed(0)} ms`,
    );
    expect(current).toEqual(legacy);
  });

  it("leaves the caller's array untouched", () => {
    const photos = [
      photo({ id: "b", dateImported: 20 }),
      photo({ id: "a", dateImported: 10 }),
    ];
    const result = visiblePhotos(photos, NO_FILTER, "dateImported", "asc");
    expect(ids(photos)).toEqual(["b", "a"]);
    expect(result).not.toBe(photos);
  });
});

// A stack stands where its first member in the sort would, its other members
// right after it in the sort's order: no other photo comes between them.
describe("stacks in the order", () => {
  const photos = [
    photo({ id: "s1", filename: "IMG_1.NEF", rating: 5, dateCreated: 30, stackId: "S" }),
    photo({ id: "u2", filename: "IMG_2.NEF", rating: 3, dateCreated: 20 }),
    photo({ id: "s3", filename: "IMG_3.NEF", rating: 1, dateCreated: 10, stackId: "S" }),
    photo({ id: "u4", filename: "IMG_4.NEF", rating: 4, dateCreated: 40 }),
  ];

  it.each([
    ["filename", "asc", ["s1", "s3", "u2", "u4"]],
    ["filename", "desc", ["u4", "s3", "s1", "u2"]],
    ["rating", "asc", ["s3", "s1", "u2", "u4"]],
    ["rating", "desc", ["s1", "s3", "u4", "u2"]],
    ["dateCreated", "asc", ["s3", "s1", "u2", "u4"]],
    ["dateCreated", "desc", ["u4", "s1", "s3", "u2"]],
  ] as const)("keeps a stack together sorted by %s %s", (sortField, dir, expected) => {
    expect(ids(visiblePhotos(photos, NO_FILTER, sortField, dir))).toEqual(expected);
  });

  it("keeps a stack together under an extension's sort", () => {
    const byRatingDown = (a: CatalogPhoto, b: CatalogPhoto) => b.rating - a.rating;
    expect(ids(visiblePhotos(photos, NO_FILTER, "ext.rating", "asc", null, [], byRatingDown))).toEqual(
      ["s1", "s3", "u4", "u2"],
    );
  });

  it("keeps interleaved stacks apart, each where its first member sorts", () => {
    const interleaved = [
      photo({ id: "a1", filename: "1", stackId: "A" }),
      photo({ id: "b2", filename: "2", stackId: "B" }),
      photo({ id: "a3", filename: "3", stackId: "A" }),
      photo({ id: "b4", filename: "4", stackId: "B" }),
    ];
    expect(ids(visiblePhotos(interleaved, NO_FILTER, "filename", "asc"))).toEqual(["a1", "a3", "b2", "b4"]);
    expect(ids(visiblePhotos(interleaved, NO_FILTER, "filename", "desc"))).toEqual(["b4", "b2", "a3", "a1"]);
  });

  it("places a stack by the members the filter lets through", () => {
    expect(ids(visiblePhotos(photos, filter({ rating: 3 }), "filename", "desc"))).toEqual(["u4", "u2", "s1"]);
  });
});

describe("orderFieldsRead", () => {
  const shuffled = ["filename", "folder", "rating", "colorLabel", "flag", "keywords", "dateCreated", "dateImported", "stackId"] as const;
  const flags = ["none", "pick", "reject"] as const;
  const labels = ["none", "red", "green"] as const;
  const photos = Array.from({ length: 24 }, (_, i) =>
    photo({
      id: `p${i}`,
      filename: `IMG_${(i * 7) % 24}.NEF`,
      folder: ["", "a", "a/b", "c"][i % 4],
      rating: i % 6,
      flag: flags[i % 3],
      colorLabel: labels[(i >> 1) % 3],
      keywords: i % 2 ? ["trip", "sea"] : ["trip"],
      dateCreated: (i * 5) % 24,
      dateImported: (i * 11) % 24,
      stackId: ["A", undefined, "B", undefined, undefined][i % 5],
    }),
  );
  const configs: { filter: LibraryFilter; sortField: string; folder: string | null }[] = [
    { filter: NO_FILTER, sortField: "filename", folder: null },
    { filter: NO_FILTER, sortField: "rating", folder: null },
    { filter: NO_FILTER, sortField: "dateCreated", folder: "a" },
    { filter: NO_FILTER, sortField: "ext.unknown", folder: null },
    { filter: { ...NO_FILTER, rating: 2, ratingOp: "gte" }, sortField: "dateImported", folder: null },
    { filter: { ...NO_FILTER, flag: "pick" }, sortField: "filename", folder: "" },
    { filter: { ...NO_FILTER, label: "red" }, sortField: "rating", folder: null },
    { filter: { ...NO_FILTER, keywords: ["sea"] }, sortField: "dateCreated", folder: null },
  ];

  it("names every field whose change can change the order", () => {
    for (const { filter, sortField, folder } of configs) {
      const read = orderFieldsRead(filter, sortField, folder);
      const before = visiblePhotos(photos, filter, sortField, "asc", folder);
      for (const field of shuffled) {
        if (read.includes(field)) continue;
        // Each photo takes its neighbour's value: every photo changes, the set of values doesn't.
        const changed = photos.map((p, i) => ({ ...p, [field]: photos[(i + 1) % photos.length][field] }));
        expect(
          ids(visiblePhotos(changed, filter, sortField, "asc", folder)),
          `${sortField} / ${JSON.stringify(filter)} / ${folder} reads ${field}`,
        ).toEqual(ids(before));
      }
    }
  });

  it("lists what the filter, sort and folder read", () => {
    expect(orderFieldsRead(NO_FILTER, "filename", null).sort()).toEqual(["dateImported", "filename", "stackId"]);
    expect(orderFieldsRead(NO_FILTER, "dateCreated", null).sort()).toEqual(
      ["dateCreated", "dateImported", "exif", "filename", "stackId"],
    );
    expect(orderFieldsRead({ ...NO_FILTER, flag: "pick", keywords: ["a"] }, "rating", "x").sort()).toEqual(
      ["dateImported", "flag", "folder", "keywords", "rating", "stackId"],
    );
    expect(orderFieldsRead({ ...NO_FILTER, ratingOp: "eq" }, "other", null).sort()).toEqual(["dateImported", "rating", "stackId"]);
  });
});

// A photo the filter has dropped keeps a place among the shown ones: where it
// would sit were it still shown. The count must agree with sorting the whole
// catalogue and counting the shown photos ahead of it, whatever order `shown`
// is handed over in (a collapsed stack's cover stands where another member did).
describe("placeAmongShown", () => {
  function reference(
    photos: CatalogPhoto[],
    target: CatalogPhoto,
    shown: CatalogPhoto[],
    sortField: string,
    dir: "asc" | "desc",
    folder: string | null,
    compare?: (a: CatalogPhoto, b: CatalogPhoto) => number,
  ): number {
    const isShown = new Set(shown);
    let before = 0;
    for (const p of visiblePhotos(photos, NO_FILTER, sortField, dir, folder, [], compare)) {
      if (p === target) return before;
      if (isShown.has(p)) before++;
    }
    return -1;
  }

  // Small ranges on purpose: most pairs tie on the sort key, many on the date too.
  function catalogue(seed: number): CatalogPhoto[] {
    let state = seed;
    const next = (n: number) => {
      state = (state * 1103515245 + 12345) & 0x7fffffff;
      return state % n;
    };
    return Array.from({ length: 60 }, (_, i) =>
      photo({
        id: `p${i}`,
        filename: `IMG_${next(8)}.NEF`,
        rating: next(3),
        dateCreated: next(4),
        dateImported: next(3),
        folder: next(2) ? "2025" : "2026",
        stackId: [undefined, undefined, "A", "B", "C"][next(5)],
      }),
    );
  }

  const byRatingDown = (a: CatalogPhoto, b: CatalogPhoto) => b.rating - a.rating;

  it.each([
    ["filename", "asc", null, undefined],
    ["filename", "desc", null, undefined],
    ["rating", "asc", null, undefined],
    ["dateCreated", "desc", "2025", undefined],
    ["ext.rating", "asc", null, byRatingDown],
    ["ext.rating", "desc", "2026", byRatingDown],
  ] as const)("agrees with a full sort for %s %s in folder %s", (sortField, dir, folder, compare) => {
    for (let seed = 1; seed <= 20; seed++) {
      const photos = catalogue(seed);
      // Every third photo is dropped; the grid shows the rest of the folder,
      // handed over backwards.
      const shown = photos
        .filter((p, i) => i % 3 !== 0 && (folder === null || p.folder === folder))
        .reverse();
      for (const target of photos.filter((_, i) => i % 3 === 0)) {
        expect(placeAmongShown(photos, target, shown, sortField, dir, folder, compare)).toBe(
          reference(photos, target, shown, sortField, dir, folder, compare),
        );
      }
    }
  });
});

describe("missing originals", () => {
  const photos = [
    photo({ id: "a", dateImported: 1 }),
    photo({ id: "b", dateImported: 2, missing: true }),
    photo({ id: "c", dateImported: 3 }),
  ];

  it("shows every photo by default", () => {
    expect(NO_FILTER.missing).toBe(false);
    expect(ids(visiblePhotos(photos, NO_FILTER, "dateImported", "asc", null))).toEqual(["a", "b", "c"]);
  });

  it("shows only the photos whose original is missing, and counts as a filter", () => {
    const missing = filter({ missing: true });
    expect(ids(visiblePhotos(photos, missing, "dateImported", "asc", null))).toEqual(["b"]);
    expect(isFilterActive(missing)).toBe(true);
    expect(orderFieldsRead(missing, "dateImported", null)).toContain("missing");
  });
});
