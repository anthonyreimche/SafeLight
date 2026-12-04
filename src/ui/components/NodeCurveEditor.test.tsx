// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The node-curve editor's one gesture set: drag a point to move it, drag
// elsewhere to add one, Ctrl+click to add one on the curve, right-click to
// remove one, Ctrl+right-click to put it back on the line, double-click to
// reset, and the keyboard layer behind Keyboard canvas editing.

import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import type { CurvePoint } from "@/catalog/types";
import { activateAccessibility, deactivateAccessibility } from "@/state/accessibility";
import { updateSettings } from "@/state/settings-store";
import { NodeCurveEditor, type NodeCurveEdit, type NodeCurvePlot } from "./NodeCurveEditor";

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
// jsdom has no 2D canvas; drawing only has to not throw.
const noopContext = new Proxy({}, { get: () => () => {}, set: () => true });
const realGetContext = HTMLCanvasElement.prototype.getContext;
const realRect = HTMLCanvasElement.prototype.getBoundingClientRect;

beforeAll(() => {
  vi.stubGlobal("ResizeObserver", FixedWidthObserver);
  Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
    configurable: true,
    value: () => noopContext,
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
