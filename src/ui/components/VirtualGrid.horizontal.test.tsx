// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The grid scrolling across, for a strip of thumbnails in a bottom rail (the
// filmstrip, the Map's untagged photos). jsdom has no layout: the container's
// size is a stubbed client box and the scroll position is set by hand.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render } from "@testing-library/react";
import { VirtualGrid } from "./VirtualGrid";

class SilentObserver {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

let box = { width: 1000, height: 112 };

beforeEach(() => {
  box = { width: 1000, height: 112 };
  vi.stubGlobal("ResizeObserver", SilentObserver);
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(() => box.width);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockImplementation(() => box.height);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const items = Array.from({ length: 500 }, (_, i) => i);

function strip(extra: Partial<Parameters<typeof VirtualGrid<number>>[0]> = {}) {
  const view = render(
    <VirtualGrid
      items={items}
      direction="horizontal"
      rows={1}
      cellWidth={100}
      cellHeight={100}
      gap={4}
      padding={6}
      overscan={2}
      renderCell={(i) => <span>{i}</span>}
      getKey={String}
      {...extra}
    />,
  );
  const scroller = view.container.firstElementChild as HTMLElement;
  const cell = (n: number) => view.queryByText(String(n))?.parentElement ?? null;
  return { view, scroller, cell };
}

describe("VirtualGrid across", () => {
  it("lays the cells out in a row, inside the padding", () => {
    const { scroller, cell } = strip();
    expect(cell(0)?.style.left).toBe("6px");
    expect(cell(0)?.style.top).toBe("6px");
    expect(cell(1)?.style.left).toBe("110px");
    expect(cell(1)?.style.width).toBe("100px");
    expect(cell(1)?.style.height).toBe("100px");
    const track = scroller.firstElementChild as HTMLElement;
    expect(track.style.width).toBe(`${500 * 100 + 499 * 4 + 12}px`);
    expect(scroller.style.overflowY).toBe("hidden");
  });

  it("mounts only the columns near the viewport, following the scroll", () => {
    const { scroller, cell } = strip();
    expect(cell(0)).not.toBeNull();
    expect(cell(60)).toBeNull();
    scroller.scrollLeft = 52 * 104;
    act(() => void fireEvent.scroll(scroller));
    expect(cell(0)).toBeNull();
    expect(cell(55)).not.toBeNull();
  });

  it("fills its rows down each column before the next, as many as fit the height", () => {
    box = { width: 1000, height: 230 };
    const { cell } = strip({ rows: undefined, gap: 10, padding: 0 });
    expect(cell(1)?.style.top).toBe("110px");
    expect(cell(1)?.style.left).toBe("0px");
    expect(cell(2)?.style.top).toBe("0px");
    expect(cell(2)?.style.left).toBe("110px");
  });

  it("sizes cells from the viewport, so thumbnails follow the rail's height", () => {
    const size = (v: { width: number; height: number }) => Math.max(40, v.height - 12);
    const { cell, scroller } = strip({ cellWidth: size, cellHeight: size });
    expect(cell(0)?.style.width).toBe("100px");
    expect(cell(0)?.style.height).toBe("100px");
    expect(cell(1)?.style.left).toBe("110px");
    // The scrollbar holds its place, or showing it would shrink the cells it scrolls.
    expect(scroller.style.overflowX).toBe("scroll");
  });

  it("lays out a strip whose cells follow a rail collapsed to nothing in one row, not NaN", () => {
    box = { width: 1000, height: 0 };
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const size = (v: { width: number; height: number }) => v.height;
    const { scroller } = strip({ rows: undefined, gap: 0, padding: 0, cellWidth: size, cellHeight: size });
    const track = scroller.firstElementChild as HTMLElement;
    expect(track.style.height).toBe("0px");
    expect(error.mock.calls.flat().join(" ")).not.toContain("NaN");
  });

  it("tells each cell the size it was given, for a thumbnail drawn at that size", () => {
    const size = (v: { width: number; height: number }) => v.height - 12;
    const seen: { width: number; height: number }[] = [];
    strip({
      cellWidth: size,
      cellHeight: size,
      renderCell: (i, _index, cell) => {
        if (i === 0) seen.push(cell);
        return <span>{i}</span>;
      },
    });
    expect(seen.at(-1)).toEqual({ width: 100, height: 100 });
  });

  it("turns a vertical wheel into a scroll across, and leaves a sideways one alone", () => {
    const { scroller } = strip();
    const down = new WheelEvent("wheel", { deltaY: 120, cancelable: true, bubbles: true });
    expect(scroller.dispatchEvent(down)).toBe(false);
    expect(scroller.scrollLeft).toBe(120);

    const sideways = new WheelEvent("wheel", { deltaX: 40, deltaY: 5, cancelable: true, bubbles: true });
    expect(scroller.dispatchEvent(sideways)).toBe(true);
    expect(scroller.scrollLeft).toBe(120);
  });

  it("scrolls the column holding scrollToIndex into view", () => {
    const { scroller, view } = strip({ scrollToIndex: 0 });
    view.rerender(
      <VirtualGrid
        items={items}
        direction="horizontal"
        rows={1}
        cellWidth={100}
        cellHeight={100}
        gap={4}
        padding={6}
        renderCell={(i) => <span>{i}</span>}
        getKey={String}
        scrollToIndex={20}
      />,
    );
    // Column 20's right edge (6 + 20 * 104 + 100) lands at the viewport's right edge, plus padding.
    expect(scroller.scrollLeft).toBe(6 + 20 * 104 + 100 - 1000 + 6);
  });

  it("leaves a vertical grid's wheel to the browser", () => {
    const view = render(
      <VirtualGrid items={items} cellWidth={100} cellHeight={100} renderCell={(i) => <span>{i}</span>} getKey={String} />,
    );
    const scroller = view.container.firstElementChild as HTMLElement;
    const down = new WheelEvent("wheel", { deltaY: 120, cancelable: true, bubbles: true });
    expect(scroller.dispatchEvent(down)).toBe(true);
    expect(scroller.scrollLeft).toBe(0);
  });
});
