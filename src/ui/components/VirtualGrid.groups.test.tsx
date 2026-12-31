// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A vertical VirtualGrid given the Library's list draws the headings of its
// groups between the cells, and mounts only what is in view, headings included.
// jsdom has no layout, so the container's size comes from a stubbed observer.

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { CatalogPhoto } from "@/catalog/types";
import { registerLibraryGrouping, useRegistry } from "@/extensions/registry";
import { useVisiblePhotos } from "@/modules/library/photo-navigation";
import { NO_FILTER } from "@/modules/library/visible-photos";
import { useCatalogStore } from "@/state/catalog-store";
import { ownsKey } from "@/state/keybindings-store";
import { useUIStore } from "@/state/ui-store";
import { GROUP_HEADING_HEIGHT } from "./grid-layout";
import { VirtualGrid, type VirtualGridProps } from "./VirtualGrid";

const VIEW = { w: 400, h: 400 };
const CELL = 100;
const COLUMNS = 4;
const MOST_CELLS = (VIEW.h / CELL + 1) * COLUMNS;

class FixedObserver {
  private readonly cb: ResizeObserverCallback;
  constructor(cb: ResizeObserverCallback) {
    this.cb = cb;
  }
  observe(): void {
    this.cb([{ contentRect: { width: VIEW.w, height: VIEW.h } }] as never, this as never);
  }
  unobserve(): void {}
  disconnect(): void {}
}

beforeAll(() => {
  vi.stubGlobal("ResizeObserver", FixedObserver);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(VIEW.h);
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(VIEW.w);
});
afterAll(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const photo = (id: string, cameraModel?: string): CatalogPhoto => ({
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
  exif: { cameraModel },
});

const many = (prefix: string, n: number, camera?: string) =>
  Array.from({ length: n }, (_, i) => photo(`${prefix}${String(i).padStart(4, "0")}`, camera));

const renderCell = vi.fn((p: CatalogPhoto) => <span data-testid="cell">{p.id}</span>);

function Grid(props: Partial<VirtualGridProps<CatalogPhoto>>) {
  return (
    <VirtualGrid
      items={useVisiblePhotos()}
      cellWidth={CELL}
      cellHeight={CELL}
      overscan={0}
      renderCell={renderCell}
      getKey={(p) => p.id}
      {...props}
    />
  );
}

const cells = () => screen.queryAllByTestId("cell").map((c) => c.textContent);
const topOf = (el: HTMLElement) => parseFloat(el.parentElement?.style.top ?? "");
const heading = (name: RegExp) => screen.getByRole("button", { name });

beforeEach(() => {
  renderCell.mockClear();
  useRegistry.setState({ gridFilters: {}, librarySorts: {}, libraryGroupings: {} });
  registerLibraryGrouping("ext", {
    id: "ext.camera",
    label: "Camera",
    groupOf: (p) => (p.exif.cameraModel ? { id: p.exif.cameraModel, label: p.exif.cameraModel } : null),
  });
  useUIStore.setState({
    activeModule: "library",
    sortField: "filename",
    sortDirection: "asc",
    filter: NO_FILTER,
    activeFolder: null,
    expandedStacks: new Set(),
    groupBy: "ext.camera",
    closedGroups: new Set(),
  });
  useCatalogStore.setState({
    photos: [...many("a", 5, "Alpha"), ...many("b", 2, "Beta"), photo("c0")],
    selectedIds: new Set(),
    activePhotoId: null,
  });
});

describe("group headings", () => {
  it("name each group and its count, each above its own rows", () => {
    render(<Grid />);
    expect(screen.getAllByRole("button").map((b) => b.getAttribute("aria-label"))).toEqual([
      "Alpha, 5 photos",
      "Beta, 2 photos",
      "Unknown, 1 photo",
    ]);
    expect(topOf(heading(/Alpha/))).toBe(0);
    expect(topOf(screen.getByText("a0000"))).toBe(GROUP_HEADING_HEIGHT);
    expect(topOf(screen.getByText("a0004"))).toBe(GROUP_HEADING_HEIGHT + CELL);
    expect(topOf(heading(/Beta/))).toBe(GROUP_HEADING_HEIGHT + 2 * CELL);
    expect(topOf(screen.getByText("b0000"))).toBe(2 * GROUP_HEADING_HEIGHT + 2 * CELL);
  });

  it("are absent with no grouping, and the cells take their place", () => {
    useUIStore.setState({ groupBy: null });
    render(<Grid />);
    expect(screen.queryByRole("button")).toBeNull();
    expect(topOf(screen.getByText("a0000"))).toBe(0);
    expect(topOf(screen.getByText("b0000"))).toBe(CELL);
  });

  it("are not drawn across a horizontal strip", () => {
    render(<Grid direction="horizontal" rows={1} />);
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("are not drawn over a list of the surface's own", () => {
    render(<Grid items={[photo("x"), photo("y")]} />);
    expect(screen.queryByRole("button")).toBeNull();
    expect(cells()).toEqual(["x", "y"]);
  });

  it("close and open their group", async () => {
    render(<Grid />);
    await userEvent.click(heading(/Alpha/));
    expect(heading(/Alpha/).getAttribute("aria-expanded")).toBe("false");
    expect(cells()).toEqual(["b0000", "b0001", "c0"]);
    expect(topOf(heading(/Beta/))).toBe(GROUP_HEADING_HEIGHT);
    await userEvent.click(heading(/Alpha/));
    expect(cells()).toHaveLength(8);
  });

  it("don't clear the selection the grid's empty space clears", async () => {
    const onClick = vi.fn();
    render(<Grid onClick={onClick} />);
    await userEvent.click(heading(/Alpha/));
    expect(onClick).not.toHaveBeenCalled();
  });
});

describe("scrolling a grouped grid", () => {
  beforeEach(() => {
    useCatalogStore.setState({ photos: [...many("a", 4000, "Alpha"), ...many("b", 6000, "Beta")] });
  });

  it("mounts only the rows in view, wherever it is scrolled to", () => {
    const view = render(<Grid />);
    const scroller = view.container.firstElementChild as HTMLElement;
    expect(cells().length).toBeLessThanOrEqual(MOST_CELLS);
    scroller.scrollTop = 2 * GROUP_HEADING_HEIGHT + 1000 * CELL + 500 * CELL;
    act(() => void fireEvent.scroll(scroller));
    expect(cells()[0]).toBe("b2000");
    expect(cells().length).toBeLessThanOrEqual(MOST_CELLS);
  });

  it("scrolls to a photo past the headings above it", () => {
    const view = render(<Grid scrollToIndex={0} />);
    const scroller = view.container.firstElementChild as HTMLElement;
    view.rerender(<Grid scrollToIndex={4000} />);
    expect(scroller.scrollTop).toBe(2 * GROUP_HEADING_HEIGHT + 1000 * CELL + CELL - VIEW.h);
  });

  it("brings the heading back with a group's first row on the way up", () => {
    const view = render(<Grid scrollToIndex={4400} />);
    const scroller = view.container.firstElementChild as HTMLElement;
    view.rerender(<Grid scrollToIndex={4000} />);
    expect(scroller.scrollTop).toBe(GROUP_HEADING_HEIGHT + 1000 * CELL);
  });

  it("stays put as a group closes, and for a photo inside a closed one", () => {
    const view = render(<Grid scrollToIndex={4000} />);
    const scroller = view.container.firstElementChild as HTMLElement;
    scroller.scrollTop = 0;
    act(() => void fireEvent.scroll(scroller));
    fireEvent.click(heading(/Alpha/));
    expect(scroller.scrollTop).toBe(0);
    view.rerender(<Grid scrollToIndex={12} />);
    expect(scroller.scrollTop).toBe(0);
  });
});

// A listbox keeps the arrows and paging keys for itself, but a photo grid's are
// the app's shortcuts, which move the active photo.
describe("a grid that is a listbox of photos", () => {
  const keeps = (target: HTMLElement, key: string) => {
    const e = new KeyboardEvent("keydown", { key, bubbles: true });
    target.dispatchEvent(e);
    return ownsKey(e);
  };

  it.each(["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End", "PageUp", "PageDown"])(
    "leaves %s to the app, from the grid itself and from a group's heading",
    (key) => {
      render(<Grid role="listbox" aria-label="Photos" />);
      expect(keeps(screen.getByRole("listbox", { name: "Photos" }), key)).toBe(false);
      expect(keeps(heading(/Alpha/), key)).toBe(false);
    },
  );
});
