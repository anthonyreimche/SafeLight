// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Markers over a graph strip, in the curve editors' look rather than a
// slider's (no slider classes, so input styles leave it alone): a marker line
// with a grip under it per handle, a press that takes the nearest handle to the
// pointer, an optional span between two handles that drags both, an optional
// gap that keeps the handles in order, keys on each focused handle, and one
// commit per gesture.

import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { useDevelopStore } from "@/state/develop-store";
import { resetSettings, updateSettings } from "@/state/settings-store";
import { MarkerStrip, type MarkerStripProps } from "./MarkerStrip";

afterEach(cleanup);

const WIDTH = 200;
const box = (left: number, width: number): DOMRect => ({
  left,
  top: 0,
  width,
  height: 16,
  right: left + width,
  bottom: 16,
  x: left,
  y: 0,
  toJSON: () => ({}),
});

type Moved = Parameters<MarkerStripProps["onChange"]>[1];

/** A marker strip over real state, 200 px wide at the origin, so a
 *  clientX of 2 is one unit on a 0–100 track. */
function mount(props: Partial<MarkerStripProps> & { values: number[] }) {
  const changes: { values: number[]; moved: Moved }[] = [];
  const onCommit = vi.fn();
  function Harness() {
    const [values, setValues] = useState(props.values);
    return (
      <MarkerStrip
        label="Levels"
        min={0}
        max={100}
        {...props}
        values={values}
        onChange={(next, moved) => {
          changes.push({ values: next, moved });
          setValues(next);
        }}
        onCommit={onCommit}
      />
    );
  }
  const { container } = render(<Harness />);
  const group = screen.getByRole("group", { name: "Levels" });
  const track = group.querySelector<HTMLElement>("[data-strip-area]")!;
  track.getBoundingClientRect = () => box(0, WIDTH);
  const handles = () => screen.getAllByRole("slider").filter((el) => el.hasAttribute("data-handle"));
  const press = (x: number) => fireEvent.pointerDown(group, { button: 0, clientX: x, pointerId: 1 });
  const move = (x: number) => fireEvent.pointerMove(group, { clientX: x, pointerId: 1 });
  const release = () => fireEvent.pointerUp(group, { pointerId: 1 });
  return { container, group, track, handles, press, move, release, changes, onCommit };
}

describe("MarkerStrip look", () => {
  const classes = (root: Element) => [root, ...root.querySelectorAll("*")].flatMap((el) => [...el.classList]);

  it("is a graph strip, not a slider: no slider class reaches it, so input styles leave it alone", () => {
    const { container } = mount({ values: [20, 50, 80], span: [0, 2], gradient: "linear-gradient(red, blue)", backdrop: <div /> });
    expect(classes(container).filter((k) => k.startsWith("sl-slider") || k.startsWith("sl-range"))).toEqual([]);
    expect(container.querySelector(".sl-marker-strip")).not.toBeNull();
  });

  it("draws a marker line with a grip per handle, at its value", () => {
    const { handles } = mount({ values: [20, 50, 80] });
    expect(handles()).toHaveLength(3);
    for (const handle of handles()) expect(handle.classList).toContain("sl-marker-strip-handle");
    expect(handles().map((h) => h.style.left)).toEqual(["20%", "50%", "80%"]);
  });

  it("fills the strip with the backdrop, in the curve editor's frame, the gradient as a band at its foot", () => {
    const { container } = mount({
      values: [20, 70],
      backdrop: <div data-testid="histogram" />,
      gradient: "linear-gradient(to right, black, white)",
    });
    const graph = screen.getByTestId("histogram").parentElement!;
    expect(graph.classList).toContain("sl-marker-strip-graph");
    expect(graph.classList).toContain("bg-surface-0");
    const band = graph.querySelector<HTMLElement>(".sl-marker-strip-band")!;
    expect(screen.getByTestId("histogram").compareDocumentPosition(band) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(container.querySelector("[data-strip-area]")!.contains(graph)).toBe(true);
  });

  it("draws the band's colour only with Colour in controls on, leaving it plain by default", () => {
    mount({ values: [20, 70], backdrop: <div data-testid="histogram" />, gradient: "linear-gradient(to right, black, red)" });
    const band = () => document.querySelector<HTMLElement>(".sl-marker-strip-band")!;
    expect(band().style.background).toBe("");
    act(() => updateSettings({ colourInControls: true }));
    expect(band().style.background).toContain("linear-gradient");
    act(() => resetSettings());
  });

  it("tints the span between its two handles lightly", () => {
    const { container } = mount({ values: [20, 70], span: [0, 1], backdrop: <div /> });
    const tint = container.querySelector<HTMLElement>(".sl-marker-strip-graph [data-strip-span-tint]")!;
    expect(tint.style.left).toBe("20%");
    expect(tint.style.width).toBe("50%");
    expect(tint.className).toMatch(/\bopacity-/);
  });

  it("lights the handle a press would take, and the one being dragged", () => {
    const { group, handles, press, release } = mount({ values: [20, 80] });
    const lit = () => handles().filter((h) => h.hasAttribute("data-hot")).map((h) => h.dataset.handle);
    expect(lit()).toEqual([]);
    fireEvent.pointerMove(group, { clientX: 150, pointerId: 1 }); // 75
    expect(lit()).toEqual(["1"]);
    press(30); // 15
    fireEvent.pointerMove(group, { clientX: 120, pointerId: 1 }); // 60, still the first
    expect(lit()).toEqual(["0"]);
    release();
    fireEvent.pointerLeave(group, { pointerId: 1 });
    expect(lit()).toEqual([]);
  });

  it("names each handle and reads its value out", () => {
    const { handles } = mount({
      values: [20, 80],
      handleLabels: ["Black point", "White point"],
      formatValue: (v) => `${v} units`,
    });
    const [black, white] = handles();
    expect(black.getAttribute("aria-label")).toBe("Black point");
    expect(white.getAttribute("aria-label")).toBe("White point");
    expect(black.getAttribute("aria-valuemin")).toBe("0");
    expect(black.getAttribute("aria-valuemax")).toBe("100");
    expect(black.getAttribute("aria-valuenow")).toBe("20");
    expect(white.getAttribute("aria-valuetext")).toBe("80 units");
    expect(black.tabIndex).toBe(0);
  });

  it("puts a drag hint on the control, or the caller's tooltip", () => {
    expect(mount({ values: [20, 80] }).group.title).toMatch(/Drag/);
    cleanup();
    expect(mount({ values: [20, 80], title: "Where the focus falls" }).group.title).toBe("Where the focus falls");
  });

  it("keeps the arrow keys from the app's shortcuts while a handle has focus", () => {
    const { handles } = mount({ values: [20, 80] });
    const owned = handles()[0].getAttribute("data-own-keys")?.split(" ") ?? [];
    expect(owned).toEqual(expect.arrayContaining(["ArrowLeft", "ArrowRight", "Shift+ArrowLeft", "Shift+ArrowRight", "Home", "End"]));
  });
});

describe("MarkerStrip pointer", () => {
  it("moves the nearest handle to a press, follows the drag and commits once on release", () => {
    const { press, move, release, changes, onCommit, handles } = mount({ values: [20, 80] });
    press(60); // 30
    expect(changes).toEqual([{ values: [30, 80], moved: 0 }]);
    move(100); // 50
    expect(changes.at(-1)).toEqual({ values: [50, 80], moved: 0 });
    expect(onCommit).not.toHaveBeenCalled();
    release();
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(handles()[0].style.left).toBe("50%");
  });

  it("reads the press along the track, clamped to its ends", () => {
    const { press, move, release, changes } = mount({ values: [20, 80] });
    press(-10);
    expect(changes.at(-1)).toEqual({ values: [0, 80], moved: 0 });
    move(260);
    expect(changes.at(-1)).toEqual({ values: [100, 80], moved: 0 });
    release();
  });

  it("takes the later of stacked handles when the press is right of them, the earlier when left", () => {
    const right = mount({ values: [50, 50, 50] });
    right.press(102);
    expect(right.changes.at(-1)?.moved).toBe(2);
    right.release();
    cleanup();
    const left = mount({ values: [50, 50, 50] });
    left.press(98);
    expect(left.changes.at(-1)?.moved).toBe(0);
    left.release();
  });

  it("lets handles pass each other without a gap, leaving the rules to the caller", () => {
    const { press, move, release, changes } = mount({ values: [20, 80] });
    press(80);
    move(180); // 90
    release();
    expect(changes.at(-1)).toEqual({ values: [90, 80], moved: 0 });
  });

  it("keeps the handles in order, a gap apart, with minGap", () => {
    const { press, move, release, changes } = mount({ values: [20, 50, 80], minGap: 5 });
    press(40); // 20 → takes the first
    move(180); // 90
    release();
    expect(changes.at(-1)).toEqual({ values: [45, 50, 80], moved: 0 });
  });

  it("lands values on the step", () => {
    const { press, release, changes } = mount({ values: [0, 100], step: 5 });
    press(47); // 23.5
    release();
    expect(changes.at(-1)?.values).toEqual([25, 100]);
  });

  it("drags the span between two handles as one, keeping its width inside the track", () => {
    const { press, move, release, changes, onCommit } = mount({ values: [20, 50], span: [0, 1] });
    press(70); // 35, inside
    expect(changes).toEqual([]);
    move(90); // +10
    expect(changes.at(-1)).toEqual({ values: [30, 60], moved: "span" });
    move(200); // +65, held at the end
    expect(changes.at(-1)).toEqual({ values: [70, 100], moved: "span" });
    release();
    expect(onCommit).toHaveBeenCalledTimes(1);
  });

  it("takes an edge, not the span, for a press close to it", () => {
    const { press, release, changes } = mount({ values: [20, 50], span: [0, 1] });
    press(44); // 22, 4 px inside the left edge
    release();
    expect(changes.at(-1)).toEqual({ values: [22, 50], moved: 0 });
  });

  it("moves the nearest edge to a press outside the span", () => {
    const { press, release, changes } = mount({ values: [20, 50], span: [0, 1] });
    press(160); // 80
    release();
    expect(changes.at(-1)).toEqual({ values: [20, 80], moved: 1 });
  });

  it("centres the span on a press outside it with spanJumps, then drags it", () => {
    const { press, move, release, changes } = mount({ values: [20, 50], span: [0, 1], spanJumps: true });
    press(160); // 80
    expect(changes.at(-1)).toEqual({ values: [65, 95], moved: "span" });
    move(180); // +10, held at the end
    expect(changes.at(-1)).toEqual({ values: [70, 100], moved: "span" });
    release();
  });

  it("gives the part a press takes the focus, so the keys go on from there", () => {
    const { press, release, handles } = mount({ values: [20, 50, 80], span: [0, 2], spanLabel: "Range" });
    press(162); // 81, nearest the last handle
    release();
    expect(document.activeElement).toBe(handles()[2]);
    press(140); // 70, inside the span
    release();
    expect(document.activeElement).toBe(screen.getByRole("slider", { name: "Range" }));
  });

  it("ignores a press other than the main button", () => {
    const { group, changes } = mount({ values: [20, 80] });
    fireEvent.pointerDown(group, { button: 2, clientX: 60, pointerId: 1 });
    expect(changes).toEqual([]);
  });

  it("commits nothing for a gesture whose photo was left mid-drag", () => {
    act(() => useDevelopStore.setState({ photoId: "a" }));
    const { press, release, onCommit } = mount({ values: [20, 80] });
    press(60);
    act(() => useDevelopStore.setState({ photoId: "b" }));
    release();
    expect(onCommit).not.toHaveBeenCalled();
    act(() => useDevelopStore.setState({ photoId: null }));
  });
});

describe("MarkerStrip keys", () => {
  it("steps a focused handle by keyStep, ten times with Shift, and commits on release of the key", () => {
    const { handles, changes, onCommit } = mount({ values: [20, 80], keyStep: 2 });
    const [low] = handles();
    fireEvent.keyDown(low, { key: "ArrowRight" });
    expect(changes.at(-1)).toEqual({ values: [22, 80], moved: 0 });
    fireEvent.keyDown(low, { key: "ArrowLeft", shiftKey: true });
    expect(changes.at(-1)).toEqual({ values: [2, 80], moved: 0 });
    expect(onCommit).not.toHaveBeenCalled();
    fireEvent.keyUp(low, { key: "ArrowLeft" });
    expect(onCommit).toHaveBeenCalledTimes(1);
  });

  it("sends Home and End to the handle's bounds, minGap included", () => {
    const { handles, changes } = mount({ values: [20, 50, 80], minGap: 5 });
    fireEvent.keyDown(handles()[1], { key: "End" });
    expect(changes.at(-1)).toEqual({ values: [20, 75, 80], moved: 1 });
    fireEvent.keyDown(handles()[1], { key: "Home" });
    expect(changes.at(-1)).toEqual({ values: [20, 25, 80], moved: 1 });
  });

  it("steps by the step when there is no keyStep, and by a hundredth of the track with neither", () => {
    const stepped = mount({ values: [20, 80], step: 5 });
    fireEvent.keyDown(stepped.handles()[1], { key: "ArrowDown" });
    expect(stepped.changes.at(-1)?.values).toEqual([20, 75]);
    cleanup();
    const free = mount({ values: [20, 80] });
    fireEvent.keyDown(free.handles()[1], { key: "ArrowUp" });
    expect(free.changes.at(-1)?.values).toEqual([20, 81]);
  });

  it("moves the whole span with the keys while it has focus", () => {
    const { changes, onCommit } = mount({ values: [20, 50], span: [0, 1], spanLabel: "Focal range", keyStep: 1 });
    const span = screen.getByRole("slider", { name: "Focal range" });
    expect(span.getAttribute("data-own-keys")?.split(" ")).toEqual(expect.arrayContaining(["ArrowLeft", "ArrowRight"]));
    fireEvent.keyDown(span, { key: "ArrowRight" });
    expect(changes.at(-1)).toEqual({ values: [21, 51], moved: "span" });
    fireEvent.keyDown(span, { key: "End" });
    expect(changes.at(-1)).toEqual({ values: [70, 100], moved: "span" });
    fireEvent.keyUp(span, { key: "End" });
    expect(onCommit).toHaveBeenCalledTimes(1);
  });

  it("leaves other keys alone", () => {
    const { handles, changes, onCommit } = mount({ values: [20, 80] });
    fireEvent.keyDown(handles()[0], { key: "a" });
    fireEvent.keyUp(handles()[0], { key: "z", ctrlKey: true });
    expect(changes).toEqual([]);
    expect(onCommit).not.toHaveBeenCalled();
  });
});

describe("MarkerStrip disabled", () => {
  it("dims the control and takes no pointer or keys", () => {
    const { group, handles, press, changes } = mount({ values: [20, 80], disabled: true });
    expect(group.classList).toContain("opacity-45");
    press(60);
    fireEvent.keyDown(handles()[0], { key: "ArrowRight" });
    expect(changes).toEqual([]);
    expect(handles()[0].tabIndex).toBe(-1);
    expect(handles()[0].getAttribute("aria-disabled")).toBe("true");
  });
});

// Seams for a bar whose handles a caller places and removes, as Zones' borders.
describe("MarkerStrip for placed handles", () => {
  it("lets the caller pick the handle a press takes, or none", () => {
    const pick = (v: number) => (v < 10 ? null : v < 50 ? 1 : 0);
    const { press, release, changes, onCommit } = mount({ values: [20, 80], pick });
    press(10); // 5: none
    release();
    expect(changes).toEqual([]);
    expect(onCommit).not.toHaveBeenCalled();
    press(60); // 30: the caller says the second
    release();
    expect(changes.at(-1)).toEqual({ values: [20, 30], moved: 1 });
  });

  it("with pressMoves off, takes the handle where it is and moves it only once dragged", () => {
    const onGrab = vi.fn();
    const { press, move, release, changes, onCommit } = mount({ values: [20, 80], pressMoves: false, onGrab });
    press(60); // 30
    expect(onGrab).toHaveBeenCalledWith(0);
    expect(changes).toEqual([]);
    move(70); // 35
    expect(changes.at(-1)).toEqual({ values: [35, 80], moved: 0 });
    release();
    expect(onCommit).toHaveBeenCalledTimes(1);
  });

  it("draws only the handles the caller shows, and with revealOnHover the one a press would take", () => {
    const { group, handles } = mount({ values: [20, 50, 80], handleShown: (i) => i === 1, revealOnHover: true });
    expect(handles().map((h) => h.dataset.handle)).toEqual(["1"]);
    fireEvent.pointerMove(group, { clientX: 150, pointerId: 1 }); // 75, nearest the last
    expect(handles().map((h) => h.dataset.handle)).toEqual(["1", "2"]);
    fireEvent.pointerLeave(group, { pointerId: 1 });
    expect(handles().map((h) => h.dataset.handle)).toEqual(["1"]);
  });

  it("hands a right-click over with the value under the pointer", () => {
    const onContextMenu = vi.fn((_: number, e: React.MouseEvent) => e.preventDefault());
    const { group } = mount({ values: [20, 80], onContextMenu });
    const shown = fireEvent.contextMenu(group, { clientX: 100 });
    expect(onContextMenu).toHaveBeenCalledWith(50, expect.anything());
    expect(shown).toBe(false);
  });

  it("hands the wheel over, able to keep the panel from scrolling", () => {
    const onWheel = vi.fn((e: WheelEvent) => e.preventDefault());
    const { group } = mount({ values: [20, 80], onWheel });
    const scrolled = fireEvent.wheel(group, { deltaY: -100 });
    expect(onWheel).toHaveBeenCalledTimes(1);
    expect(scrolled).toBe(false);
  });

  it("hands a focused handle's keys over first, its own keys kept from the app's shortcuts", () => {
    const onHandleKeyDown = vi.fn((_: number, e: React.KeyboardEvent) => {
      if (e.key === "Delete" || e.key === "ArrowRight") e.preventDefault();
    });
    const { handles, changes } = mount({ values: [20, 80], onHandleKeyDown, ownKeys: "Delete Backspace" });
    fireEvent.keyDown(handles()[1], { key: "Delete" });
    expect(onHandleKeyDown).toHaveBeenCalledWith(1, expect.anything());
    fireEvent.keyDown(handles()[1], { key: "ArrowRight" });
    expect(changes).toEqual([]);
    expect(handles()[1].getAttribute("data-own-keys")?.split(" ")).toEqual(expect.arrayContaining(["ArrowLeft", "Delete", "Backspace"]));
  });
});
