// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Grouping the Library: the visible list keeps every photo, in the groups' order,
// and the grid's own keys (arrows, Select all, a Shift-range) pass over the groups
// closed there. A photo surface elsewhere, such as the filmstrip, shows them all.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import type { CatalogPhoto } from "@/catalog/types";
import type { LibraryGroupingContribution } from "@/extensions/api/contributions";
import { useCatalogStore } from "@/state/catalog-store";
import { useUIStore } from "@/state/ui-store";
import { registerGridFilter, registerLibraryGrouping, useRegistry } from "@/extensions/registry";
import { gridList, moveActivePhoto, moveActiveRow, useVisiblePhotos, visibleList } from "./photo-navigation";
import { groupsOf } from "./photo-groups";
import { NO_FILTER } from "./visible-photos";

function photo(id: string, camera?: string, over: Partial<CatalogPhoto> = {}): CatalogPhoto {
  return {
    id,
    filename: `${id}.NEF`,
    relPath: id,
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
    exif: camera ? { cameraModel: camera } : {},
    ...over,
  };
}

const GROUPING = "ext.camera";
const ids = (list: readonly CatalogPhoto[]) => list.map((p) => p.id);
const active = () => useCatalogStore.getState().activePhotoId;
const selected = () => [...useCatalogStore.getState().selectedIds].sort();
const groups = () => groupsOf(visibleList())?.map((g) => [g.label, g.count]);
const keyOf = (label: string | null) => {
  const group = groupsOf(visibleList())?.find((g) => g.label === label);
  if (!group) throw new Error(`no group ${label}`);
  return group.key;
};
const close = (label: string | null) => useUIStore.getState().toggleGroup(keyOf(label));

function groupByCamera(over: Partial<LibraryGroupingContribution> = {}) {
  registerLibraryGrouping("ext", {
    id: GROUPING,
    label: "Camera",
    groupOf: (p) => (p.exif.cameraModel ? { id: p.exif.cameraModel, label: `The ${p.exif.cameraModel}` } : null),
    ...over,
  });
  useUIStore.setState({ groupBy: GROUPING });
}

// By name: a A, b B, c -, d A, e B, f A.
const PHOTOS = [photo("a", "A"), photo("b", "B"), photo("c"), photo("d", "A"), photo("e", "B"), photo("f", "A")];

beforeEach(() => {
  useRegistry.setState({ gridFilters: {}, librarySorts: {}, libraryGroupings: {} });
  useUIStore.setState({
    activeModule: "library",
    sortField: "filename",
    sortDirection: "asc",
    filter: NO_FILTER,
    activeFolder: null,
    expandedStacks: new Set(),
    groupBy: null,
    closedGroups: new Set(),
  });
  useCatalogStore.setState({ photos: PHOTOS, selectedIds: new Set(), activePhotoId: null });
});
afterEach(() => vi.restoreAllMocks());

describe("no grouping", () => {
  it("leaves the list as it was, with no groups", () => {
    registerLibraryGrouping("ext", { id: GROUPING, label: "Camera", groupOf: () => null });
    expect(ids(visibleList())).toEqual(["a", "b", "c", "d", "e", "f"]);
    expect(groupsOf(visibleList())).toBeUndefined();
    expect(gridList()).toBe(visibleList());
  });

  it("holds while the chosen grouping's extension is away, and groups once it is back", () => {
    const { result } = renderHook(() => useVisiblePhotos());
    act(() => useUIStore.setState({ groupBy: GROUPING }));
    expect(ids(result.current)).toEqual(["a", "b", "c", "d", "e", "f"]);
    act(() => groupByCamera());
    expect(ids(result.current)).toEqual(["a", "d", "f", "b", "e", "c"]);
  });
});

describe("a grouped list", () => {
  it("gathers each group in the sort's order, photos without one last under Unknown", () => {
    groupByCamera();
    expect(ids(visibleList())).toEqual(["a", "d", "f", "b", "e", "c"]);
    expect(groups()).toEqual([["The A", 3], ["The B", 2], [null, 1]]);
  });

  it("turns the groups with the sort's direction, Unknown still last", () => {
    groupByCamera();
    useUIStore.setState({ sortDirection: "desc" });
    expect(ids(visibleList())).toEqual(["e", "b", "f", "d", "a", "c"]);
  });

  it("keeps the groups ascending when the grouping says so", () => {
    groupByCamera({ alwaysAscending: true });
    useUIStore.setState({ sortDirection: "desc" });
    expect(ids(visibleList())).toEqual(["f", "d", "a", "e", "b", "c"]);
  });

  it("orders the numbers in ids as numbers", () => {
    const days = ["10", "9", "2"];
    useCatalogStore.setState({ photos: days.map((d) => photo(d, d)) });
    groupByCamera();
    expect(groups()?.map(([label]) => label)).toEqual(["The 2", "The 9", "The 10"]);
  });

  it("counts what the filters let through", () => {
    groupByCamera();
    registerGridFilter("ext", { id: "ext.f", test: (p) => p.id !== "b" && p.id !== "c" });
    expect(groups()).toEqual([["The A", 3], ["The B", 1]]);
  });

  it("puts every photo under Unknown when the grouping throws", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    groupByCamera({
      groupOf: () => {
        throw new Error("broken");
      },
    });
    expect(ids(visibleList())).toEqual(["a", "b", "c", "d", "e", "f"]);
    expect(groups()).toEqual([[null, 6]]);
  });

  it("keeps an expanded stack whole, under its cover's group", () => {
    useCatalogStore.setState({
      photos: [
        photo("a", "A"),
        photo("s1", "A", { stackId: "S" }),
        photo("s2", "B", { stackId: "S", stackCover: true }),
        photo("z", "B"),
      ],
    });
    groupByCamera();
    expect(ids(visibleList())).toEqual(["a", "s2", "z"]);
    useUIStore.getState().toggleStack("S");
    expect(ids(visibleList())).toEqual(["a", "s1", "s2", "z"]);
    expect(groups()).toEqual([["The A", 1], ["The B", 3]]);
  });

  it("leaves the Recent scope in its own order", () => {
    groupByCamera();
    useUIStore.setState({ filter: { ...NO_FILTER, recent: true } });
    expect(groupsOf(visibleList())).toBeUndefined();
  });

  it("asks for a photo's group once, however often other photos change", () => {
    const groupOf = vi.fn((p: CatalogPhoto) => ({ id: p.exif.cameraModel ?? "none", label: "x" }));
    groupByCamera({ groupOf });
    visibleList();
    expect(groupOf).toHaveBeenCalledTimes(PHOTOS.length);
    useCatalogStore.getState().updatePhoto({ ...PHOTOS[0], thumbnailUrl: "blob:a" });
    expect(visibleList().find((p) => p.id === "a")?.thumbnailUrl).toBe("blob:a");
    expect(groupOf).toHaveBeenCalledTimes(PHOTOS.length + 1);
  });

  it("hands the same list back while nothing changes", () => {
    groupByCamera();
    expect(visibleList()).toBe(visibleList());
  });
});

describe("a grouping by stack", () => {
  const stacked = (id: string, stackId: string, over: Partial<CatalogPhoto> = {}) => photo(id, undefined, { stackId, ...over });
  const UNSTACKED = "Not stacked";
  const keep = (...kept: string[]) => registerGridFilter("ext", { id: "ext.f", test: (p) => kept.includes(p.id) });

  function groupByStack() {
    groupByCamera({
      groupOf: (p, inStack) => (inStack && p.stackId ? { id: p.stackId, label: p.filename } : null),
      inPhotoOrder: true,
      ungroupedLabel: UNSTACKED,
    });
  }

  // By name: a, stack Z (b d, covered by d), c, stack Y (e f), g.
  beforeEach(() => {
    useCatalogStore.setState({
      photos: [
        photo("a"),
        stacked("b", "Z"),
        photo("c"),
        stacked("d", "Z", { stackCover: true }),
        stacked("e", "Y"),
        stacked("f", "Y"),
        photo("g"),
      ],
    });
    groupByStack();
  });

  it("puts each collapsed stack under its own heading, the other photos last under the grouping's words", () => {
    expect(ids(visibleList())).toEqual(["d", "e", "a", "c", "g"]);
    expect(groups()).toEqual([["d.NEF", 1], ["e.NEF", 1], [UNSTACKED, 3]]);
  });

  it("keeps an expanded stack's heading, over all its photos", () => {
    const collapsed = keyOf("d.NEF");
    useUIStore.getState().toggleStack("Z");
    expect(ids(visibleList())).toEqual(["b", "d", "e", "a", "c", "g"]);
    expect(groups()).toEqual([["d.NEF", 2], ["e.NEF", 1], [UNSTACKED, 3]]);
    expect(keyOf("d.NEF")).toBe(collapsed);
  });

  it("orders the stacks as the photos are sorted, whichever way", () => {
    useUIStore.setState({ sortDirection: "desc" });
    expect(ids(visibleList())).toEqual(["f", "d", "g", "c", "a"]);
  });

  it("takes a stack the filter left one photo of for no stack, and back", () => {
    expect(groups()).toHaveLength(3);
    keep("a", "b", "e", "f");
    expect(groups()).toEqual([["e.NEF", 1], [UNSTACKED, 2]]);
    keep("a", "b", "d", "e", "f");
    expect(groups()).toEqual([["d.NEF", 1], ["e.NEF", 1], [UNSTACKED, 1]]);
  });

  it("steps on inside the stack from a member the filter dropped", () => {
    useCatalogStore.setState((s) => ({ photos: [...s.photos, stacked("h", "Y")] }));
    useUIStore.setState({ expandedStacks: new Set(["Y", "Z"]) });
    useCatalogStore.getState().select("f");
    keep("a", "b", "d", "e", "h");
    moveActivePhoto(1);
    expect(active()).toBe("h");
  });

  it("steps on to the next stack from one the filter dropped whole", () => {
    const byOwnId = (p: CatalogPhoto) => (p.stackId ? { id: p.stackId, label: p.stackId } : null);
    groupByCamera({ groupOf: byOwnId, inPhotoOrder: true });
    useCatalogStore.getState().select("d");
    keep("a", "c", "e", "f", "g");
    moveActivePhoto(1);
    expect(active()).toBe("e");
  });

  it("steps on among the photos in no stack from one the filter dropped", () => {
    useCatalogStore.getState().select("c");
    keep("a", "b", "d", "e", "f", "g");
    moveActivePhoto(1);
    expect(active()).toBe("g");
  });
});

describe("a closed group", () => {
  beforeEach(() => {
    groupByCamera();
    close("The B");
  });

  it("stays in the visible list and leaves the grid's", () => {
    expect(ids(visibleList())).toEqual(["a", "d", "f", "b", "e", "c"]);
    expect(ids(gridList())).toEqual(["a", "d", "f", "c"]);
  });

  it("is stepped over in the Library, both ways", () => {
    useCatalogStore.getState().select("f");
    moveActivePhoto(1);
    expect(active()).toBe("c");
    moveActivePhoto(-1);
    expect(active()).toBe("f");
  });

  it("is walked through in Develop, whose filmstrip shows it", () => {
    useUIStore.setState({ activeModule: "develop" });
    useCatalogStore.getState().select("f");
    moveActivePhoto(1);
    expect(active()).toBe("b");
    expect(ids(gridList())).toEqual(ids(visibleList()));
  });

  it("with the active photo in it, steps to the neighbour outside", () => {
    useCatalogStore.getState().select("e");
    moveActivePhoto(1);
    expect(active()).toBe("c");
    useCatalogStore.getState().select("b");
    moveActivePhoto(-1);
    expect(active()).toBe("f");
  });

  it("adds none of its photos to a Shift-range across it", () => {
    const { select, selectRange } = useCatalogStore.getState();
    select("f");
    selectRange("c", ids(visibleList()));
    expect(selected()).toEqual(["c", "f"]);
  });

  it("opens again", () => {
    close("The B");
    expect(gridList()).toBe(visibleList());
  });

  it("leaves nothing to step to once every group is closed", () => {
    close("The A");
    close(null);
    useCatalogStore.getState().select("a");
    moveActivePhoto(1);
    expect(active()).toBe("a");
  });
});

describe("a photo the filter dropped", () => {
  const drop = (...dropped: string[]) =>
    registerGridFilter("ext", { id: "ext.f", test: (p) => !dropped.includes(p.id) });

  it("steps on to the one that took its place in its group", () => {
    groupByCamera();
    useCatalogStore.getState().select("d");
    drop("d");
    moveActivePhoto(1);
    expect(active()).toBe("f");
  });

  it("steps into the next group when its own went with it", () => {
    groupByCamera();
    useCatalogStore.getState().select("b");
    drop("b", "e");
    moveActivePhoto(1);
    expect(active()).toBe("c");
  });
});

describe("moving a grid row", () => {
  // Four columns: A fills a row and a half (a0…a5), B holds one photo, C five.
  const names = ["a0", "a1", "a2", "a3", "a4", "a5", "b0", "c0", "c1", "c2", "c3", "c4"];
  const COLUMNS = 4;
  const from = (id: string, direction: 1 | -1) => {
    useCatalogStore.getState().select(id);
    moveActiveRow(direction, COLUMNS);
    return active();
  };

  beforeEach(() => {
    useCatalogStore.setState({ photos: names.map((n) => photo(n, n[0].toUpperCase())) });
  });

  it("steps by the column count where no headings are drawn", () => {
    groupByCamera();
    useUIStore.setState({ activeModule: "develop" });
    expect(from("a3", 1)).toBe("c0");
  });

  it("steps by the column count without groups", () => {
    expect(from("a1", 1)).toBe("a5");
    expect(from("a5", 1)).toBe("c2");
    expect(from("a1", -1)).toBe("a0");
  });

  it("lands on the row drawn below or above, at its last photo when it is shorter", () => {
    groupByCamera();
    expect(from("a1", 1)).toBe("a5");
    expect(from("a3", 1)).toBe("a5");
    expect(from("a5", 1)).toBe("b0");
    expect(from("b0", 1)).toBe("c0");
    expect(from("c1", -1)).toBe("b0");
    expect(from("b0", -1)).toBe("a4");
    expect(from("c4", -1)).toBe("c0");
  });

  it("stops at the first and last photo", () => {
    groupByCamera();
    expect(from("a2", -1)).toBe("a0");
    expect(from("c4", 1)).toBe("c4");
  });

  it("passes over a closed group", () => {
    groupByCamera();
    close("The B");
    expect(from("a5", 1)).toBe("c1");
    expect(from("c2", -1)).toBe("a5");
  });
});
