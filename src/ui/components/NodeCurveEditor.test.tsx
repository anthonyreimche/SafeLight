// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The node-curve editor's one gesture set: drag a point to move it, drag
// elsewhere to add one, Ctrl+click to add one on the curve, right-click to
// remove one, Ctrl+right-click to put it back on the line, double-click to
// reset, and the keyboard layer behind Keyboard canvas editing.

import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import type { CurvePoint } from "@/catalog/types";
import { activateAccessibility, deactivateAccessibility } from "@/state/accessibility";
import { useDevelopStore } from "@/state/develop-store";
import { resetSettings, updateSettings } from "@/state/settings-store";
import { NodeCurveEditor, type NodeCurveEdit, type NodeCurveEditorProps, type NodeCurvePlot } from "./NodeCurveEditor";

// An 8 px inset around a 200 × 100 plot (aspect 0.5).
const INSET = 8;
const PLOT_W = 200;
const PLOT_H = 100;
const WIDTH = PLOT_W + 2 * INSET;
const HEIGHT = PLOT_H + 2 * INSET;

let rectScale = 1;

class FixedWidthObserver {
  private readonly cb: ResizeObserverCallback;
  constructor(cb: ResizeObserverCallback) {
    this.cb = cb;
  }
  observe(): void {
    this.cb([{ contentRect: { width: WIDTH } }] as never, this as never);
  }
  unobserve(): void {}
  disconnect(): void {}
}

const painted: { background: NodeCurvePlot[]; overlay: NodeCurvePlot[] } = { background: [], overlay: [] };
// jsdom has no 2D canvas; drawing only has to not throw, unless a test swaps
// in a recorder to read what was drawn.
const noopContext = new Proxy({}, { get: () => () => {}, set: () => true });
let context: unknown = noopContext;
const realGetContext = HTMLCanvasElement.prototype.getContext;
const realRect = HTMLCanvasElement.prototype.getBoundingClientRect;

beforeAll(() => {
  vi.stubGlobal("ResizeObserver", FixedWidthObserver);
  Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
    configurable: true,
    value: () => context,
  });
  Object.defineProperty(HTMLCanvasElement.prototype, "getBoundingClientRect", {
    configurable: true,
    value: () => ({
      x: 0,
      y: 0,
      left: 0,
      top: 0,
      right: WIDTH * rectScale,
      bottom: HEIGHT * rectScale,
      width: WIDTH * rectScale,
      height: HEIGHT * rectScale,
      toJSON: () => ({}),
    }),
  });
});

afterAll(() => {
  vi.unstubAllGlobals();
  Object.defineProperty(HTMLCanvasElement.prototype, "getContext", { configurable: true, value: realGetContext });
  Object.defineProperty(HTMLCanvasElement.prototype, "getBoundingClientRect", { configurable: true, value: realRect });
});

afterEach(() => {
  rectScale = 1;
  context = noopContext;
  painted.background.length = 0;
  painted.overlay.length = 0;
});

const at = (x: number, y: number) => ({
  clientX: (INSET + x * PLOT_W) * rectScale,
  clientY: (INSET + (1 - y) * PLOT_H) * rectScale,
});

const FLAT: CurvePoint[] = [
  { x: 0.1, y: 0.5 },
  { x: 0.5, y: 0.5 },
  { x: 0.9, y: 0.5 },
];

function Harness({
  initial,
  onChange,
  onCommit,
  onReset,
  follow = true,
  baseline,
}: {
  initial: CurvePoint[];
  onChange: (nodes: CurvePoint[]) => void;
  onCommit: (edit: NodeCurveEdit) => void;
  onReset?: () => void;
  follow?: boolean;
  baseline?: number;
}) {
  const [nodes, setNodes] = useState(initial);
  return (
    <NodeCurveEditor
      label="Test curve"
      nodes={nodes}
      aspect={0.5}
      baseline={baseline}
      evaluate={() => 0.5}
      onChange={(next) => {
        onChange(next);
        if (follow) setNodes(next);
      }}
      onCommit={onCommit}
      onReset={onReset}
      paintBackground={(_ctx, plot) => painted.background.push(plot)}
      paintOverlay={(_ctx, plot) => painted.overlay.push(plot)}
    />
  );
}

function setup(opts: { initial?: CurvePoint[]; onReset?: () => void; follow?: boolean; baseline?: number } = {}) {
  const onChange = vi.fn<(nodes: CurvePoint[]) => void>();
  const onCommit = vi.fn<(edit: NodeCurveEdit) => void>();
  render(
    <Harness
      initial={opts.initial ?? FLAT}
      onChange={onChange}
      onCommit={onCommit}
      onReset={opts.onReset}
      follow={opts.follow}
      baseline={opts.baseline ?? 0.5}
    />,
  );
  const canvas = screen.getByLabelText("Test curve");
  const last = () => onChange.mock.lastCall?.[0];
  return { user: userEvent.setup(), onChange, onCommit, canvas, last };
}

const drag = (
  user: ReturnType<typeof userEvent.setup>,
  target: Element,
  path: { clientX: number; clientY: number }[],
) =>
  user.pointer([
    { keys: "[MouseLeft>]", target, coords: path[0] },
    ...path.slice(1).map((coords) => ({ target, coords })),
    { keys: "[/MouseLeft]", target, coords: path[path.length - 1] },
  ]);

describe("NodeCurveEditor gestures", () => {
  it("explains its gestures in a tooltip, double-click only with a reset", () => {
    const { canvas } = setup();
    expect(canvas.getAttribute("title")).toMatch(/drag elsewhere to add one/i);
    expect(canvas.getAttribute("title")).not.toMatch(/double-click/i);
  });

  it("names the reset in the tooltip when there is one", () => {
    const { canvas } = setup({ onReset: () => {} });
    expect(canvas.getAttribute("title")).toMatch(/double-click to reset/i);
  });

  it("moves a dragged point from where it was grabbed and commits once on release", async () => {
    const { user, canvas, onCommit, last } = setup();
    await drag(user, canvas, [at(0.52, 0.5), at(0.62, 0.8), at(0.72, 0.7)]);
    expect(last()?.[1].x).toBeCloseTo(0.7, 6);
    expect(last()?.[1].y).toBeCloseTo(0.7, 6);
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onCommit).toHaveBeenCalledWith("move");
  });

  it("adds a point where a drag from empty space goes, and drags it", async () => {
    const { user, canvas, onCommit, last } = setup();
    await drag(user, canvas, [at(0.3, 0.2), at(0.3, 0.25), at(0.32, 0.9)]);
    expect(last()).toHaveLength(4);
    expect(last()?.[1].x).toBeCloseTo(0.32, 6);
    expect(last()?.[1].y).toBeCloseTo(0.9, 6);
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onCommit).toHaveBeenCalledWith("add");
  });

  it("adds nothing for a plain click away from every point", async () => {
    const { user, canvas, onChange, onCommit } = setup();
    await user.pointer({ keys: "[MouseLeft]", target: canvas, coords: at(0.3, 0.2) });
    expect(onChange).not.toHaveBeenCalled();
    expect(onCommit).not.toHaveBeenCalled();
  });

  it("works from the nodes it last handed out before the caller renders them", async () => {
    const { user, canvas, last } = setup({ follow: false });
    await drag(user, canvas, [at(0.3, 0.2), at(0.3, 0.25), at(0.32, 0.9)]);
    expect(last()).toHaveLength(4);
    expect(last()?.[1]).toEqual({ x: expect.closeTo(0.32, 6), y: expect.closeTo(0.9, 6) });
  });

  it("adds a point on the curve with Ctrl+click, and none on a point", async () => {
    const { user, canvas, onCommit, last } = setup();
    await user.keyboard("{Control>}");
    await user.pointer({ keys: "[MouseLeft]", target: canvas, coords: at(0.3, 0.9) });
    await user.pointer({ keys: "[MouseLeft]", target: canvas, coords: at(0.5, 0.5) });
    await user.keyboard("{/Control}");
    expect(last()).toHaveLength(4);
    expect(last()?.[1]).toEqual({ x: expect.closeTo(0.3, 6), y: 0.5 });
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onCommit).toHaveBeenCalledWith("add");
  });

  it("lets a Mac's Ctrl+click add a point without its right-click also flattening one", () => {
    const { canvas, onCommit } = setup();
    fireEvent.pointerDown(canvas, { ...at(0.3, 0.9), button: 0, ctrlKey: true, pointerId: 1 });
    fireEvent.contextMenu(canvas, { ...at(0.3, 0.5), ctrlKey: true });
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onCommit).toHaveBeenCalledWith("add");
  });

  it("drops a drag whose point the caller took away mid-drag", () => {
    const onChange = vi.fn<(nodes: CurvePoint[]) => void>();
    const onCommit = vi.fn<(edit: NodeCurveEdit) => void>();
    const props = { label: "Test curve", aspect: 0.5, evaluate: () => 0.5, onChange, onCommit };
    const { rerender } = render(<NodeCurveEditor {...props} nodes={FLAT} />);
    const canvas = screen.getByLabelText("Test curve");
    fireEvent.pointerDown(canvas, { ...at(0.9, 0.5), button: 0, pointerId: 1 });
    rerender(<NodeCurveEditor {...props} nodes={[FLAT[0], FLAT[1]]} />);
    expect(() => fireEvent.pointerMove(canvas, { ...at(0.8, 0.6), pointerId: 1 })).not.toThrow();
    fireEvent.pointerUp(canvas, { ...at(0.8, 0.6), pointerId: 1 });
    expect(onChange).not.toHaveBeenCalled();
    expect(onCommit).not.toHaveBeenCalled();
  });

  it("removes a point with a right-click", () => {
    const { canvas, onCommit, last } = setup();
    fireEvent.contextMenu(canvas, at(0.5, 0.5));
    expect(last()).toEqual([FLAT[0], FLAT[2]]);
    expect(onCommit).toHaveBeenCalledWith("remove");
  });

  it("keeps the fewest points a right-click can leave", () => {
    const { canvas, onChange } = setup({ initial: [FLAT[0], FLAT[2]] });
    fireEvent.contextMenu(canvas, at(0.1, 0.5));
    expect(onChange).not.toHaveBeenCalled();
  });

  it("puts a point back on the line with Ctrl+right-click", () => {
    const raised = FLAT.map((n) => ({ ...n, y: 0.9 }));
    const { canvas, onCommit, last } = setup({ initial: raised });
    fireEvent.contextMenu(canvas, { ...at(0.5, 0.9), ctrlKey: true });
    expect(last()?.[1]).toEqual({ x: 0.5, y: 0.5 });
    expect(onCommit).toHaveBeenCalledWith("flatten");
  });

  it("resets on a double-click", () => {
    const onReset = vi.fn();
    const { canvas, onChange } = setup({ onReset });
    fireEvent.doubleClick(canvas, at(0.3, 0.2));
    expect(onReset).toHaveBeenCalledTimes(1);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("maps the pointer through a scaled element, as under Interface scale", async () => {
    rectScale = 1.5;
    const { user, canvas, last } = setup();
    await drag(user, canvas, [at(0.5, 0.5), at(0.6, 0.6)]);
    expect(last()?.[1].x).toBeCloseTo(0.6, 6);
    expect(last()?.[1].y).toBeCloseTo(0.6, 6);
  });

  it("paints the caller's background and overlay with the plot's box", () => {
    setup();
    const plot = painted.background[painted.background.length - 1];
    expect(plot).toMatchObject({ left: INSET, top: INSET, width: PLOT_W, height: PLOT_H });
    expect(plot.x(0.5)).toBe(INSET + PLOT_W / 2);
    expect(plot.y(1)).toBe(INSET);
    expect(painted.overlay.length).toBeGreaterThan(0);
  });

  it("is no tab stop and captures no keys without Keyboard canvas editing", () => {
    const { canvas } = setup();
    expect(canvas.getAttribute("tabindex")).toBeNull();
    expect(canvas.hasAttribute("data-keyboard-capture")).toBe(false);
  });
});

describe("NodeCurveEditor's own node fields", () => {
  interface Tangent {
    x: number;
    y: number;
    left: number;
    right: number;
  }

  it("makes a new node with createNode and keeps a node's fields through a move", async () => {
    const onChange = vi.fn<(nodes: Tangent[]) => void>();
    const nodes: Tangent[] = [
      { x: 0.1, y: 0.5, left: 0.2, right: 0.3 },
      { x: 0.9, y: 0.5, left: 0.2, right: 0.3 },
    ];
    render(
      <NodeCurveEditor
        label="Tangent curve"
        nodes={nodes}
        aspect={0.5}
        evaluate={() => 0.5}
        createNode={(x, y) => ({ x, y, left: 0.35, right: 0.35 })}
        onChange={onChange}
        onCommit={() => {}}
      />,
    );
    const canvas = screen.getByLabelText("Tangent curve");
    const user = userEvent.setup();
    await drag(user, canvas, [at(0.5, 0.2), at(0.5, 0.3)]);
    expect(onChange.mock.lastCall?.[0][1]).toMatchObject({ left: 0.35, right: 0.35 });
    await drag(user, canvas, [at(0.9, 0.5), at(0.8, 0.6)]);
    expect(onChange.mock.lastCall?.[0][2]).toEqual({ x: expect.closeTo(0.8, 6), y: expect.closeTo(0.6, 6), left: 0.2, right: 0.3 });
  });
});

describe("NodeCurveEditor with Keyboard canvas editing", () => {
  beforeAll(() => {
    updateSettings({ keyboardCanvasEditing: true });
    activateAccessibility();
  });
  afterAll(() => {
    deactivateAccessibility();
    updateSettings({ keyboardCanvasEditing: false });
  });

  // sr-only text is absolutely placed: with no positioned box of the editor's own
  // around it, it lands in whichever scroll box is positioned far above, and
  // gives that box overflow to scroll.
  it("keeps its screen-reader text inside a positioned box of its own", () => {
    const { canvas } = setup();
    const editor = canvas.closest(".relative");
    expect(editor).not.toBeNull();
    const hidden = document.querySelectorAll(".sr-only");
    expect(hidden.length).toBe(2);
    for (const el of hidden) expect(editor!.contains(el)).toBe(true);
  });

  it("is a tab stop that owns its bare keys", () => {
    const { canvas } = setup();
    expect(canvas.getAttribute("tabindex")).toBe("0");
    expect(canvas.hasAttribute("data-keyboard-capture")).toBe(true);
  });

  it("nudges the selected point and commits a run of nudges once, on key-up", async () => {
    const { user, canvas, onCommit, last } = setup();
    canvas.focus();
    await user.keyboard("{PageUp}");
    await user.keyboard("{ArrowUp>3/}");
    expect(last()?.[1].y).toBeCloseTo(0.53, 6);
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onCommit).toHaveBeenCalledWith("move");
  });

  it("commits a run of nudges once when focus leaves before the key comes up", () => {
    const { canvas, onCommit, last } = setup();
    canvas.focus();
    fireEvent.keyDown(canvas, { key: "ArrowUp" });
    fireEvent.keyDown(canvas, { key: "ArrowUp" });
    fireEvent.blur(canvas);
    expect(last()?.[0].y).toBeCloseTo(0.52, 6);
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onCommit).toHaveBeenCalledWith("move");
  });

  it("removes the selected point with Delete and adds one after it with Enter", async () => {
    const { user, canvas, onCommit, last } = setup();
    canvas.focus();
    await user.keyboard("{Enter}");
    expect(last()).toHaveLength(4);
    expect(last()?.[1]).toEqual({ x: expect.closeTo(0.3, 6), y: 0.5 });
    expect(onCommit).toHaveBeenLastCalledWith("add");
    await user.keyboard("{Delete}");
    expect(last()).toEqual(FLAT);
    expect(onCommit).toHaveBeenLastCalledWith("remove");
  });
});

// The options a graph with a log axis and a selection shared with its panel
// needs, such as Base Curve's.

/** A canvas context that logs each call and each style set as `set:<name>`. */
function recorder() {
  const calls: [string, ...unknown[]][] = [];
  const target: Record<string, unknown> = {};
  context = new Proxy(target, {
    get: (t, name) => {
      if (typeof name !== "string") return undefined;
      if (name in t) return t[name];
      return (...args: unknown[]) => void calls.push([name, ...args]);
    },
    set: (t, name, value) => {
      if (typeof name === "string") {
        t[name] = value;
        calls.push([`set:${name}`, value]);
      }
      return true;
    },
  });
  return calls;
}

const SQRT = { toPlot: Math.sqrt, fromPlot: (p: number) => p * p };

type Options = Partial<NodeCurveEditorProps<CurvePoint>>;

function Shared({
  initial,
  options,
  initialSelected,
  onChange,
  onCommit,
  onSelect,
}: {
  initial: CurvePoint[];
  options: Options;
  initialSelected: number | undefined;
  onChange: (nodes: CurvePoint[]) => void;
  onCommit: (edit: NodeCurveEdit) => void;
  onSelect: (index: number) => void;
}) {
  const [nodes, setNodes] = useState(initial);
  const [selected, setSelected] = useState(initialSelected);
  return (
    <NodeCurveEditor
      label="Test curve"
      nodes={nodes}
      aspect={0.5}
      evaluate={() => 0.5}
      selected={selected}
      onSelect={(k) => {
        onSelect(k);
        if (selected !== undefined) setSelected(k);
      }}
      onChange={(next) => {
        onChange(next);
        setNodes(next);
      }}
      onCommit={onCommit}
      {...options}
    />
  );
}

function mount(options: Options = {}, opts: { initial?: CurvePoint[]; selected?: number } = {}) {
  const onChange = vi.fn<(nodes: CurvePoint[]) => void>();
  const onCommit = vi.fn<(edit: NodeCurveEdit) => void>();
  const onSelect = vi.fn<(index: number) => void>();
  render(
    <Shared
      initial={opts.initial ?? FLAT}
      options={options}
      initialSelected={opts.selected}
      onChange={onChange}
      onCommit={onCommit}
      onSelect={onSelect}
    />,
  );
  const canvas = screen.getByLabelText("Test curve");
  const last = () => onChange.mock.lastCall?.[0];
  const selected = () => onSelect.mock.lastCall?.[0];
  return { user: userEvent.setup(), canvas, onChange, onCommit, onSelect, last, selected };
}

const hover = (canvas: Element, x: number, y: number) => fireEvent.pointerMove(canvas, { ...at(x, y), pointerId: 1 });

/** A wheel event as the browser makes it, to read whether the panel's scroll was taken. */
function wheel(canvas: Element, x: number, y: number, init: WheelEventInit = {}) {
  const ev = new WheelEvent("wheel", { cancelable: true, bubbles: true, deltaY: -100, ...at(x, y), ...init });
  act(() => void canvas.dispatchEvent(ev));
  return ev;
}

describe("NodeCurveEditor's axis", () => {
  // Points at 0.04, 0.25 and 0.81 sit at a fifth, a half and nine tenths of the plot.
  const ROOTS: CurvePoint[] = [
    { x: 0.04, y: 0.25 },
    { x: 0.25, y: 0.25 },
    { x: 0.81, y: 0.25 },
  ];

  it("maps plot.x and plot.y through the axis", () => {
    const plots: NodeCurvePlot[] = [];
    mount({ axis: SQRT, paintOverlay: (_ctx, plot) => void plots.push(plot) });
    const plot = plots[plots.length - 1];
    expect(plot.x(0.25)).toBeCloseTo(INSET + PLOT_W / 2, 9);
    expect(plot.y(0.25)).toBeCloseTo(INSET + PLOT_H / 2, 9);
  });

  it("draws the grid where the quarters fall on the axis", () => {
    const calls = recorder();
    mount({ axis: SQRT });
    const xs = calls.filter((c) => c[0] === "moveTo").map((c) => Number(c[1]));
    expect(xs).toContainEqual(INSET + Math.sqrt(0.25) * PLOT_W);
    expect(xs).not.toContainEqual(INSET + 0.25 * PLOT_W);
  });

  it("picks a point where the axis puts it and keeps it under the pointer through a drag", async () => {
    const { user, canvas, last } = mount({ axis: SQRT }, { initial: ROOTS });
    await drag(user, canvas, [at(0.5, 0.5), at(0.6, 0.7)]);
    expect(last()?.[1].x).toBeCloseTo(0.36, 9);
    expect(last()?.[1].y).toBeCloseTo(0.49, 9);
  });

  it("adds what an empty-space drag or a Ctrl+click adds at the axis's values", async () => {
    const { user, canvas, last } = mount({ axis: SQRT }, { initial: ROOTS });
    await drag(user, canvas, [at(0.3, 0.9), at(0.3, 0.8)]);
    expect(last()?.[1]).toEqual({ x: expect.closeTo(0.09, 9), y: expect.closeTo(0.64, 9) });
    fireEvent.pointerDown(canvas, { ...at(0.7, 0.1), button: 0, ctrlKey: true, pointerId: 1 });
    expect(last()?.[3]).toEqual({ x: expect.closeTo(0.49, 9), y: 0.5 });
  });
});

describe("NodeCurveEditor's shared selection", () => {
  it("shows the caller's selection and asks for a change through onSelect", () => {
    const { canvas, selected } = mount({}, { selected: -1 });
    fireEvent.pointerDown(canvas, { ...at(0.5, 0.5), button: 0, pointerId: 1 });
    expect(selected()).toBe(1);
  });

  it("selects the point under the pointer as it moves with selectOnHover, none off the points or once it leaves", () => {
    const { canvas, onSelect, selected } = mount({ selectOnHover: true }, { selected: -1 });
    hover(canvas, 0.5, 0.5);
    hover(canvas, 0.51, 0.5);
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(selected()).toBe(1);
    hover(canvas, 0.3, 0.9);
    expect(selected()).toBe(-1);
    hover(canvas, 0.9, 0.5);
    expect(selected()).toBe(2);
    fireEvent.pointerLeave(canvas, { pointerId: 1 });
    expect(selected()).toBe(-1);
  });

  it("selects none for a press away from the points with selectOnHover, whatever the last hover chose", () => {
    const { canvas, selected } = mount({ selectOnHover: true }, { selected: -1 });
    hover(canvas, 0.5, 0.5);
    fireEvent.pointerDown(canvas, { ...at(0.3, 0.9), button: 0, pointerId: 1 });
    expect(selected()).toBe(-1);
  });

  it("shows the selected point's readout in the plot, and none with nothing selected", () => {
    const readout = (n: CurvePoint) => `${(n.x * 100).toFixed(1)} / ${(n.y * 100).toFixed(1)}`;
    mount({ readout }, { selected: 1 });
    expect(screen.getByText("50.0 / 50.0")).toBeTruthy();
    cleanup();
    mount({ readout }, { selected: -1 });
    expect(screen.queryByText(/\//)).toBeNull();
  });
});

describe("NodeCurveEditor's dragPastRemoves", () => {
  it("takes out a middle point dragged past a neighbour as one remove, and the drag does nothing more", async () => {
    const { user, canvas, onChange, onCommit, last } = mount({ dragPastRemoves: true });
    await drag(user, canvas, [at(0.5, 0.5), at(0.95, 0.5), at(0.7, 0.6)]);
    expect(last()).toEqual([FLAT[0], FLAT[2]]);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onCommit.mock.calls).toEqual([["remove"]]);
  });

  it("stops an end point short of its neighbour instead", async () => {
    const { user, canvas, last } = mount({ dragPastRemoves: true });
    await drag(user, canvas, [at(0.1, 0.5), at(0.8, 0.5)]);
    expect(last()).toHaveLength(3);
    expect(last()?.[0].x).toBeLessThan(0.5);
  });

  it("selects none after the removal when the selection is shared", async () => {
    const { user, canvas, selected } = mount({ dragPastRemoves: true }, { selected: -1 });
    await drag(user, canvas, [at(0.5, 0.5), at(0.05, 0.5)]);
    expect(selected()).toBe(-1);
  });
});

describe("NodeCurveEditor's endsToCorners", () => {
  it("puts an end point back in its corner on a right-click, as a flatten, and still removes a middle one", () => {
    const { canvas, onCommit, last } = mount({ endsToCorners: true });
    fireEvent.contextMenu(canvas, at(0.1, 0.5));
    expect(last()?.[0]).toEqual({ x: 0, y: 0 });
    fireEvent.contextMenu(canvas, at(0.9, 0.5));
    expect(last()?.[2]).toEqual({ x: 1, y: 1 });
    fireEvent.contextMenu(canvas, at(0.5, 0.5));
    expect(last()).toEqual([
      { x: 0, y: 0 },
      { x: 1, y: 1 },
    ]);
    expect(onCommit.mock.calls).toEqual([["flatten"], ["flatten"], ["remove"]]);
  });
});

describe("NodeCurveEditor's addGap", () => {
  it("refuses a Ctrl+click within addGap of a neighbour", () => {
    const { canvas, onChange, last } = mount({ addGap: 0.025 });
    fireEvent.pointerDown(canvas, { ...at(0.52, 0.9), button: 0, ctrlKey: true, pointerId: 1 });
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.pointerDown(canvas, { ...at(0.3, 0.9), button: 0, ctrlKey: true, pointerId: 1 });
    expect(last()).toHaveLength(4);
  });
});

describe("NodeCurveEditor's markers", () => {
  it("draws a line across the plot at each marker in its colour, with a ring on the curve for onCurve", () => {
    const calls = recorder();
    mount({ markers: [{ x: 0.3, color: "red" }, { x: 0.6, onCurve: true }] });
    const xs = calls.filter((c) => c[0] === "moveTo").map((c) => Number(c[1]));
    expect(xs).toContainEqual(INSET + 0.3 * PLOT_W);
    expect(xs).toContainEqual(INSET + 0.6 * PLOT_W);
    expect(calls).toContainEqual(["set:strokeStyle", "red"]);
    const ring = calls.findLast((c) => c[0] === "arc" && c[3] === 4);
    expect(ring?.slice(1, 3)).toEqual([INSET + 0.6 * PLOT_W, INSET + 0.5 * PLOT_H]);
  });
});

describe("NodeCurveEditor's Shift+wheel", () => {
  afterEach(() => {
    vi.useRealTimers();
    act(() => useDevelopStore.setState({ photoId: null }));
  });

  it("moves the point under the pointer by wheelStep a notch, takes the panel's scroll and commits one move once the notches stop", () => {
    vi.useFakeTimers();
    const { canvas, onCommit, last } = mount({ wheelStep: 0.001 });
    const ev = wheel(canvas, 0.5, 0.5, { shiftKey: true });
    wheel(canvas, 0.5, 0.5, { shiftKey: true });
    wheel(canvas, 0.5, 0.5, { shiftKey: true, deltaY: 100 });
    expect(ev.defaultPrevented).toBe(true);
    expect(last()?.[1]).toEqual({ x: 0.5, y: expect.closeTo(0.501, 9) });
    act(() => void vi.advanceTimersByTime(399));
    expect(onCommit).not.toHaveBeenCalled();
    act(() => void vi.advanceTimersByTime(2));
    expect(onCommit.mock.calls).toEqual([["move"]]);
  });

  it("reads deltaX, as Shift turns the wheel horizontal on some systems", () => {
    const { canvas, last } = mount({ wheelStep: 0.001 });
    wheel(canvas, 0.5, 0.5, { shiftKey: true, deltaX: -100, deltaY: 0 });
    expect(last()?.[1].y).toBeCloseTo(0.501, 9);
  });

  it("leaves a plain wheel, a modified Shift+wheel and one off the points to the panel", () => {
    const { canvas, onChange } = mount({ wheelStep: 0.001 });
    for (const init of [{}, { shiftKey: true, ctrlKey: true }, { shiftKey: true, altKey: true }, { shiftKey: true, metaKey: true }]) {
      expect(wheel(canvas, 0.5, 0.5, init).defaultPrevented).toBe(false);
    }
    expect(wheel(canvas, 0.3, 0.9, { shiftKey: true }).defaultPrevented).toBe(false);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("is the panel's wheel without wheelStep", () => {
    const { canvas, onChange } = mount();
    expect(wheel(canvas, 0.5, 0.5, { shiftKey: true }).defaultPrevented).toBe(false);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("selects the point it moves", () => {
    const { canvas, selected } = mount({ wheelStep: 0.001 }, { selected: -1 });
    wheel(canvas, 0.9, 0.5, { shiftKey: true });
    expect(selected()).toBe(2);
  });

  it("commits nothing once another photo is open", () => {
    vi.useFakeTimers();
    act(() => useDevelopStore.setState({ photoId: "a" }));
    const { canvas, onCommit } = mount({ wheelStep: 0.001 });
    wheel(canvas, 0.5, 0.5, { shiftKey: true });
    act(() => useDevelopStore.setState({ photoId: "b" }));
    act(() => void vi.advanceTimersByTime(1000));
    expect(onCommit).not.toHaveBeenCalled();
  });

  it("names Shift+wheel, the drag past a neighbour and the corners in its tooltip when they work", () => {
    const { canvas } = mount({ wheelStep: 0.001, dragPastRemoves: true, endsToCorners: true });
    const title = canvas.getAttribute("title") ?? "";
    expect(title).toMatch(/Shift\+wheel to move one/);
    expect(title).toMatch(/past a neighbour to remove it/);
    expect(title).toMatch(/back in its corner/);
    cleanup();
    const plain = mount().canvas.getAttribute("title") ?? "";
    expect(plain).not.toMatch(/Shift\+wheel|neighbour|corner/);
  });
});

describe("NodeCurveEditor's options with Keyboard canvas editing", () => {
  beforeAll(() => {
    updateSettings({ keyboardCanvasEditing: true });
    activateAccessibility();
  });
  afterAll(() => {
    deactivateAccessibility();
    updateSettings({ keyboardCanvasEditing: false });
  });

  it("selects the middle point when focus arrives with none selected, or the one selected last", () => {
    const { canvas, selected } = mount({ selectOnHover: true }, { selected: -1 });
    act(() => canvas.focus());
    expect(selected()).toBe(1);
    act(() => canvas.blur());
    hover(canvas, 0.9, 0.5);
    fireEvent.pointerLeave(canvas, { pointerId: 1 });
    expect(selected()).toBe(-1);
    act(() => canvas.focus());
    expect(selected()).toBe(2);
  });

  it("keeps the keyboard's point when the pointer leaves, and lets go of it when focus goes", () => {
    const { canvas, selected } = mount({ selectOnHover: true }, { selected: -1 });
    act(() => canvas.focus());
    fireEvent.pointerLeave(canvas, { pointerId: 1 });
    expect(selected()).toBe(1);
    act(() => canvas.blur());
    expect(selected()).toBe(-1);
  });

  it("leaves the arrows to the app with no point selected", () => {
    const { canvas, onChange } = mount({}, { selected: -1 });
    const ev = new KeyboardEvent("keydown", { key: "ArrowUp", cancelable: true, bubbles: true });
    act(() => void canvas.dispatchEvent(ev));
    expect(ev.defaultPrevented).toBe(false);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("selects the last point with Page Down from none", () => {
    const { canvas, selected } = mount({}, { selected: -1 });
    fireEvent.keyDown(canvas, { key: "PageDown" });
    expect(selected()).toBe(2);
  });

  it("nudges by keyStep, Shift ten times as far and Ctrl a tenth", () => {
    const { canvas, last } = mount({ keyStep: 0.001 });
    act(() => canvas.focus());
    fireEvent.keyDown(canvas, { key: "ArrowUp" });
    fireEvent.keyDown(canvas, { key: "ArrowUp", shiftKey: true });
    fireEvent.keyDown(canvas, { key: "ArrowDown", ctrlKey: true });
    expect(last()?.[0].y).toBeCloseTo(0.5 + 0.001 + 0.01 - 0.0001, 9);
  });

  it("puts an end point back in its corner with Delete when endsToCorners", () => {
    const { canvas, onCommit, last } = mount({ endsToCorners: true });
    act(() => canvas.focus());
    fireEvent.keyDown(canvas, { key: "End" });
    fireEvent.keyDown(canvas, { key: "Delete" });
    expect(last()?.[2]).toEqual({ x: 1, y: 1 });
    expect(onCommit).toHaveBeenLastCalledWith("flatten");
  });

  it("moves the selected point of a focused editor with Shift+wheel off the points", () => {
    const { canvas, last } = mount({ wheelStep: 0.001 }, { selected: 2 });
    act(() => canvas.focus());
    const ev = wheel(canvas, 0.3, 0.9, { shiftKey: true });
    expect(ev.defaultPrevented).toBe(true);
    expect(last()?.[2].y).toBeCloseTo(0.501, 9);
  });
});

describe("the axis strip", () => {
  const strip = () => document.querySelector<HTMLElement>(".sl-curve-axis");
  afterEach(() => act(() => resetSettings()));

  it("names the axis in colour only while Colour in controls is on, keeping its place either way", () => {
    render(<NodeCurveEditor label="Hue curve" nodes={FLAT} onChange={() => {}} onCommit={() => {}} axisGradient="linear-gradient(to right, red, blue)" />);
    expect(strip()).not.toBeNull();
    expect(strip()!.style.background).toBe("");
    act(() => updateSettings({ colourInControls: true }));
    expect(strip()!.style.background).toContain("linear-gradient");
  });
});

describe("decorative colour for painters", () => {
  afterEach(() => act(() => resetSettings()));

  it("tells both painters whether Colour in controls is on, and repaints when it changes", () => {
    const seen: boolean[] = [];
    render(
      <NodeCurveEditor
        label="Hue curve"
        nodes={FLAT}
        onChange={() => {}}
        onCommit={() => {}}
        paintBackground={(_ctx, plot) => void seen.push(plot.decorativeColour)}
        paintOverlay={(_ctx, plot) => void seen.push(plot.decorativeColour)}
      />,
    );
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.every((v) => v === false)).toBe(true);
    seen.length = 0;
    act(() => updateSettings({ colourInControls: true }));
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.every((v) => v === true)).toBe(true);
  });
});
