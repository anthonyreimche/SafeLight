// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { groupsOf } from "@/modules/library/photo-groups";
import { useUIStore } from "@/state/ui-store";
import { GROUP_HEADING_HEIGHT, flatLayout, groupedLayout } from "./grid-layout";
import { PhotoGroupHeading } from "./PhotoGroupHeading";

/** The grid's client box: its size inside the scrollbar. */
export interface VirtualGridViewport {
  width: number;
  height: number;
}

/** A cell's extent in pixels, or one worked out from the viewport, such as a
 *  square thumbnail as tall as a strip. */
export type VirtualGridCellSize = number | ((viewport: VirtualGridViewport) => number);

export interface VirtualGridProps<T> {
  /** What the cells draw. A vertical grid given the list useVisiblePhotos
   *  returned draws a heading over each of the Library's groups; a copy of the
   *  list has none. Headings need Safelight 3.3.1. */
  items: T[];
  /** "vertical" (the default) fills rows across and scrolls down. "horizontal"
   *  fills columns downward and scrolls across, for a strip in a bottom rail,
   *  and a vertical wheel scrolls it across. Needs Safelight 3.2.9. */
  direction?: "vertical" | "horizontal";
  /** Cell width in pixels (ignored when a vertical grid has columns=1 — cells
   *  stretch to fill). A function needs Safelight 3.2.9. */
  cellWidth?: VirtualGridCellSize;
  /** Cell height in pixels. A function needs Safelight 3.2.9. */
  cellHeight: VirtualGridCellSize;
  /** Gap between cells in pixels. */
  gap?: number;
  /** Padding around the grid in pixels. */
  padding?: number;
  /** Fixed column count of a vertical grid. When omitted, columns are calculated from container width. */
  columns?: number;
  /** Fixed row count of a horizontal grid. When omitted, as many rows as fit
   *  the container's height. Needs Safelight 3.2.9. */
  rows?: number;
  /** Rows (columns, in a horizontal grid) of extra cells to render either side of the viewport. */
  overscan?: number;
  /** Render a single cell. The wrapper handles positioning. `cell` is its size
   *  in pixels, for a cell drawn at a size, such as a Thumbnail (3.2.9). */
  renderCell: (item: T, index: number, cell: { width: number; height: number }) => React.ReactNode;
  /** Stable key extractor. */
  getKey: (item: T) => string;
  /** Index to keep visible (keyboard navigation). Scrolls into view when it changes. */
  scrollToIndex?: number;
  /** Notified whenever a vertical grid's computed column count changes (for row-wise nav). */
  onColumnsChange?: (columns: number) => void;
  /** Click on the scroll container (e.g. empty space between/around cells). */
  onClick?: (e: React.MouseEvent) => void;
  className?: string;
  /** ARIA role of the scroll container: "listbox" when the cells are photos, each
   *  an option. Its arrow and paging keys stay the app's, which move the active
   *  photo, from the grid and its group headings too (3.3.1). */
  role?: "listbox";
  "aria-label"?: string;
}

const resolve = (size: VirtualGridCellSize, viewport: VirtualGridViewport) =>
  typeof size === "function" ? size(viewport) : size;

export function VirtualGrid<T>({
  items,
  direction = "vertical",
  cellWidth: cellWidthProp = 0,
  cellHeight: cellHeightProp,
  gap = 0,
  padding = 0,
  columns: fixedColumns,
  rows: fixedRows,
  overscan = 2,
  renderCell,
  getKey,
  scrollToIndex,
  onColumnsChange,
  onClick,
  className,
  role,
  "aria-label": ariaLabel,
}: VirtualGridProps<T>) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [viewport, setViewport] = useState<VirtualGridViewport>({ width: 0, height: 0 });

  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const measure = (width: number, height: number) =>
      setViewport((prev) => (prev.width === width && prev.height === height ? prev : { width, height }));
    // Read the size now so the first paint is already laid out; the observer
    // only reports once a frame later.
    measure(el.clientWidth, el.clientHeight);
    const ro = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry) measure(entry.contentRect.width, entry.contentRect.height);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const horizontal = direction === "horizontal";
  const cellWidth = resolve(cellWidthProp, viewport);
  const cellHeight = resolve(cellHeightProp, viewport);

  // The main axis is the one the grid scrolls along. A track is a row of a
  // vertical grid or a column of a horizontal one (see grid-layout); a line is a
  // cell's place across it.
  const mainCell = horizontal ? cellWidth : cellHeight;
  const crossCell = horizontal ? cellHeight : cellWidth;
  const crossExtent = horizontal ? viewport.height : viewport.width;
  const mainExtent = horizontal ? viewport.width : viewport.height;
  const fixedLines = horizontal ? fixedRows : fixedColumns;
  // A cell that works out to no size across (a rail collapsed to nothing) gets
  // one line, where the fit would divide by zero.
  const lines =
    fixedLines ??
    (crossCell + gap > 0
      ? Math.max(1, Math.floor((crossExtent - 2 * padding + gap) / (crossCell + gap)))
      : 1);

  const isSingleColumn = !horizontal && lines === 1;
  const effectiveCellWidth = isSingleColumn ? viewport.width : cellWidth;

  // Publish the column count so row-wise keyboard nav (↑/↓) knows the stride.
  const unmeasured = fixedColumns == null && viewport.width === 0;
  useEffect(() => {
    if (!horizontal && !unmeasured) onColumnsChange?.(lines);
  }, [horizontal, lines, onColumnsChange, unmeasured]);

  const stride = mainCell + gap;
  const count = items.length;
  const groups = horizontal ? undefined : groupsOf(items);
  const closedGroups = useUIStore((s) => s.closedGroups);
  const layout = useMemo(() => {
    const sizes = { lines, stride, gap, padding };
    return groups
      ? groupedLayout(groups.map((g) => ({ ...g, open: !closedGroups.has(g.key) })), sizes)
      : flatLayout(count, sizes);
  }, [groups, closedGroups, count, lines, stride, gap, padding]);

  // The tracks the viewport touches. Held as state in place of the scroll offset
  // so a scroll event that stays within the same tracks renders nothing.
  const [visible, setVisible] = useState(() => layout.touched(0, 0));
  const syncVisible = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    const next = layout.touched(horizontal ? el.scrollLeft : el.scrollTop, mainExtent);
    setVisible((prev) => (prev.first === next.first && prev.last === next.last ? prev : next));
  }, [horizontal, mainExtent, layout]);

  useEffect(syncVisible, [syncVisible]);

  // A horizontal grid has nothing to scroll down, so a plain vertical wheel
  // scrolls it across. Non-passive, so the consumed event can't scroll the page.
  useEffect(() => {
    const el = containerRef.current;
    if (!el || !horizontal) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.deltaY || e.deltaX) return;
      el.scrollLeft += e.deltaY;
      e.preventDefault();
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [horizontal]);

  const startTrack = Math.max(0, visible.first - overscan);
  const endTrack = Math.min(layout.tracks - 1, visible.last + overscan);

  // Read through a ref, so closing a group above the active item doesn't pull the
  // grid back to it.
  const layoutRef = useRef(layout);
  layoutRef.current = layout;

  // Scroll active item into view.
  useEffect(() => {
    const el = containerRef.current;
    if (scrollToIndex == null || scrollToIndex < 0 || !el) return;
    const { trackOf, startOf, at } = layoutRef.current;
    const track = trackOf(scrollToIndex);
    if (track == null) return;
    const start = startOf(track);
    const end = start + mainCell;
    const scroll = horizontal ? el.scrollLeft : el.scrollTop;
    const extent = horizontal ? el.clientWidth : el.clientHeight;
    let next: number | null = null;
    // A group's first row comes back with the heading over it.
    const top = track > 0 && "heading" in at(track - 1) ? startOf(track - 1) : start;
    if (top < scroll) next = top - padding;
    else if (end > scroll + extent) next = end - extent + padding;
    if (next == null) return;
    if (horizontal) el.scrollLeft = next;
    else el.scrollTop = next;
  }, [scrollToIndex, horizontal, lines, stride, mainCell, padding]);

  // Build visible cells.
  const cellSize = { width: horizontal ? cellWidth : effectiveCellWidth, height: cellHeight };
  const cells: React.ReactNode[] = [];
  for (let track = startTrack; track <= endTrack; track++) {
    const along = layout.startOf(track);
    const drawn = layout.at(track);
    if ("heading" in drawn) {
      const group = groups?.[drawn.heading];
      if (!group) continue;
      cells.push(
        <div
          key={`group ${group.key}`}
          role="presentation"
          style={{ position: "absolute", top: along, left: padding, right: padding, height: GROUP_HEADING_HEIGHT }}
        >
          <PhotoGroupHeading group={group} open={!closedGroups.has(group.key)} />
        </div>,
      );
      continue;
    }
    for (let index = drawn.from; index < drawn.to; index++) {
      const line = index - drawn.from;
      const item = items[index];
      const across = isSingleColumn ? 0 : line * (crossCell + gap) + padding;

      cells.push(
        <div
          key={getKey(item)}
          role="presentation"
          style={
            horizontal
              ? { position: "absolute", left: along, top: across, ...cellSize }
              : { position: "absolute", top: along, left: across, ...cellSize }
          }
        >
          {renderCell(item, index, cellSize)}
        </div>,
      );
    }
  }

  // A scrollbar that came and went would change the size the cells are worked
  // out from, so a grid whose cells follow its cross axis keeps its scrollbar.
  const crossSized = typeof (horizontal ? cellHeightProp : cellWidthProp) === "function";
  const overflow: React.CSSProperties = horizontal
    ? { overflowX: crossSized ? "scroll" : "auto", overflowY: "hidden" }
    : crossSized
      ? { overflowX: "hidden", overflowY: "scroll" }
      : { overflow: "auto" };

  // How far an expanded stack's tray reaches toward the next cell (StackTray):
  // half the gap, along the way consecutive cells run. They run across a line
  // when there are several lines down the page, or one along a strip.
  const rowFlow = horizontal ? lines === 1 : lines > 1;
  const stackReach = `${gap / 2}px`;
  const trayVars: React.CSSProperties & Record<`--sl-stack-${"x" | "y"}`, string | undefined> = rowFlow
    ? { "--sl-stack-x": stackReach, "--sl-stack-y": undefined }
    : { "--sl-stack-x": "3px", "--sl-stack-y": stackReach };

  return (
    <div
      ref={containerRef}
      className={className}
      role={role}
      aria-label={ariaLabel}
      aria-multiselectable={role === "listbox" ? true : undefined}
      data-app-keys={role === "listbox" ? "" : undefined}
      style={{ ...overflow, position: "relative" }}
      onScroll={syncVisible}
      onClick={onClick}
    >
      <div
        style={
          horizontal
            ? { width: layout.extent, height: lines * (crossCell + gap) - gap + 2 * padding, position: "relative", ...trayVars }
            : { height: layout.extent, position: "relative", ...trayVars }
        }
      >
        {cells}
      </div>
    </div>
  );
}
