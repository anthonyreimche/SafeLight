// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Tone curve editor point handling. End points move freely in both axes (like
// Photoshop/ACR): the black point slides right along the bottom to clip
// shadows or up the left edge to lift them, the white point mirrors that, and
// neither can pass its neighbour or be removed.

import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { defaultToneCurves } from "@/catalog/types";
import type { CurvePoint, ToneCurveChannel, ToneCurves } from "@/catalog/types";
import type { HistogramData } from "@/rendering/histogram";
import { activateAccessibility, deactivateAccessibility } from "@/state/accessibility";
import { updateSettings } from "@/state/settings-store";
import { CurveEditor } from "./CurveEditor";

// The editor's 8px padding around a 200px plot.
const PAD = 8;
const PLOT = 200;
const SIZE = PLOT + 2 * PAD;

class FixedWidthObserver {
  private readonly cb: ResizeObserverCallback;
  constructor(cb: ResizeObserverCallback) {
    this.cb = cb;
  }
  observe(): void {
    this.cb([{ contentRect: { width: SIZE } }] as never, this as never);
  }
  unobserve(): void {}
  disconnect(): void {}
}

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
      right: SIZE,
      bottom: SIZE,
      width: SIZE,
      height: SIZE,
      toJSON: () => ({}),
    }),
  });
});

afterAll(() => {
  vi.unstubAllGlobals();
  Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
    configurable: true,
    value: realGetContext,
  });
  Object.defineProperty(HTMLCanvasElement.prototype, "getBoundingClientRect", {
    configurable: true,
    value: realRect,
  });
});

// Canvas-space coordinates of a curve-space point.
const at = (x: number, y: number) => ({
  clientX: PAD + x * PLOT,
  clientY: PAD + (1 - y) * PLOT,
});

function Harness({
  rgb,
  onChange,
  onCommit = () => {},
  showPointValues,
  histogram,
}: {
  rgb: CurvePoint[];
  onChange: (channel: ToneCurveChannel, points: CurvePoint[]) => void;
  onCommit?: () => void;
  showPointValues?: boolean;
  histogram?: HistogramData | null;
}) {
  const [curves, setCurves] = useState<ToneCurves>({ ...defaultToneCurves(), rgb });
  return (
    <CurveEditor
      curves={curves}
      onChange={(channel, points) => {
        onChange(channel, points);
        setCurves((c) => ({ ...c, [channel]: points }));
      }}
      onCommit={onCommit}
      showPointValues={showPointValues}
      histogram={histogram}
    />
  );
}

function setup(rgb: CurvePoint[], showPointValues?: boolean, histogram?: HistogramData | null) {
  const onChange = vi.fn<(channel: ToneCurveChannel, points: CurvePoint[]) => void>();
  render(<Harness rgb={rgb} onChange={onChange} showPointValues={showPointValues} histogram={histogram} />);
  const canvas = screen.getByLabelText(/^Tone curve,/);
  const lastPoints = () => onChange.mock.lastCall?.[1];
  return { user: userEvent.setup(), onChange, canvas, lastPoints };
}

const IDENTITY: CurvePoint[] = [
  { x: 0, y: 0 },
  { x: 1, y: 1 },
];

describe("CurveEditor help", () => {
  it("explains its gestures in a tooltip on the graph, not in text under it", () => {
    const { canvas } = setup(IDENTITY);
    expect(canvas.getAttribute("title")).toMatch(/Click to add/);
    expect(screen.queryByText(/Click to add/)).toBeNull();
  });
});

describe("CurveEditor channels", () => {
  it("are a radio group the arrows move through, showing each channel's curve", () => {
    const { canvas } = setup(IDENTITY);
    const rgb = screen.getByRole("radio", { name: "RGB" });
    expect(screen.getByRole("radiogroup", { name: "Curve channel" })).toBeTruthy();
    expect(rgb.getAttribute("aria-checked")).toBe("true");
    rgb.focus();
    fireEvent.keyDown(rgb, { key: "ArrowRight" });
    const red = screen.getByRole("radio", { name: "R" });
    expect(document.activeElement).toBe(red);
    expect(red.getAttribute("aria-checked")).toBe("true");
    expect(canvas.getAttribute("aria-label")).toMatch(/^Tone curve, R channel/);
    fireEvent.keyDown(red, { key: "End" });
    expect(screen.getByRole("radio", { name: "B" }).getAttribute("aria-checked")).toBe("true");
    expect(screen.getAllByRole("radio").map((r) => r.tabIndex)).toEqual([-1, -1, -1, 0]);
  });
});

describe("CurveEditor end points", () => {
  const drag = (
    user: ReturnType<typeof userEvent.setup>,
    target: Element,
    from: { clientX: number; clientY: number },
    to: { clientX: number; clientY: number },
  ) =>
    user.pointer([
      { keys: "[MouseLeft>]", target, coords: from },
      { target, coords: to },
      { keys: "[/MouseLeft]", target, coords: to },
    ]);

  it("drags the black point right along the bottom edge", async () => {
    const { user, canvas, lastPoints } = setup(IDENTITY);
    await drag(user, canvas, at(0, 0), at(0.25, 0));
    expect(lastPoints()?.[0]).toEqual({ x: 0.25, y: 0 });
  });

  it("drags the white point left along the top edge", async () => {
    const { user, canvas, lastPoints } = setup(IDENTITY);
    await drag(user, canvas, at(1, 1), at(0.8, 1));
    expect(lastPoints()?.[1]).toEqual({ x: 0.8, y: 1 });
  });

  it("moves an end point in both axes at once", async () => {
    const { user, canvas, lastPoints } = setup(IDENTITY);
    await drag(user, canvas, at(0, 0), at(0.2, 0.15));
    const black = lastPoints()?.[0];
    expect(black?.x).toBeCloseTo(0.2, 9);
    expect(black?.y).toBeCloseTo(0.15, 9);
  });

  it("stops an end point just short of its neighbour", async () => {
    const { user, canvas, lastPoints } = setup([
      { x: 0, y: 0 },
      { x: 0.5, y: 0.5 },
      { x: 1, y: 1 },
    ]);
    await drag(user, canvas, at(0, 0), at(0.9, 0));
    expect(lastPoints()?.[0].x).toBeCloseTo(0.499, 9);
    await drag(user, canvas, at(1, 1), at(0.1, 1));
    expect(lastPoints()?.[2].x).toBeCloseTo(0.501, 9);
  });

  it("keeps a moved end point on double-click", () => {
    const { canvas, onChange } = setup([
      { x: 0.25, y: 0 },
      { x: 1, y: 1 },
    ]);
    fireEvent.doubleClick(canvas, at(0.25, 0));
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe("CurveEditor end points with keyboard canvas editing", () => {
  beforeAll(() => {
    updateSettings({ keyboardCanvasEditing: true });
    activateAccessibility();
  });
  afterAll(() => {
    deactivateAccessibility();
    updateSettings({ keyboardCanvasEditing: false });
  });
  afterEach(() => vi.clearAllMocks());

  // sr-only text is absolutely placed: with no positioned box of the editor's own
  // around it, it lands in whichever scroll box is positioned far above, and
  // gives that box overflow to scroll.
  it("keeps its screen-reader text inside a positioned box of its own", () => {
    const { container } = render(<Harness rgb={IDENTITY} onChange={() => {}} />);
    const hidden = container.querySelectorAll(".sr-only");
    expect(hidden.length).toBe(2);
    for (const el of hidden) expect(container.contains(el.parentElement!.closest(".relative"))).toBe(true);
  });

  it("nudges the selected black point right with the arrow key", async () => {
    const { user, canvas, lastPoints } = setup(IDENTITY);
    canvas.focus();
    await user.keyboard("{ArrowRight}");
    expect(lastPoints()?.[0].x).toBeCloseTo(0.01, 9);
  });

  it("sets an end point's input level from the In field", async () => {
    const { user, lastPoints } = setup(IDENTITY);
    const input = screen.getByLabelText<HTMLInputElement>(
      "Selected point input level (0–255)",
    );
    expect(input.disabled).toBe(false);
    await user.clear(input);
    await user.type(input, "77");
    expect(lastPoints()?.[0]).toEqual({ x: 77 / 255, y: 0 });
  });

  it("commits one history step when a typed level is finished, not per keystroke", async () => {
    const onCommit = vi.fn();
    render(<Harness rgb={IDENTITY} onChange={vi.fn()} onCommit={onCommit} />);
    const input = screen.getByLabelText<HTMLInputElement>(
      "Selected point output level (0–255)",
    );
    await userEvent.clear(input);
    await userEvent.type(input, "200");
    expect(onCommit).not.toHaveBeenCalled();
    fireEvent.blur(input);
    expect(onCommit).toHaveBeenCalledTimes(1);
  });

  it("takes a decimal comma in a level field", () => {
    const { lastPoints } = setup(IDENTITY);
    const input = screen.getByLabelText<HTMLInputElement>(
      "Selected point output level (0–255)",
    );
    fireEvent.change(input, { target: { value: "127,5" } });
    expect(lastPoints()?.[0].y).toBeCloseTo(127.5 / 255, 9);
  });
});

// Lightroom shows and takes curve points as 0–255 levels, so a preset's points
// can be read off one app and typed into the other without rounding.
describe("CurveEditor point values", () => {
  const inField = () =>
    screen.queryByLabelText<HTMLInputElement>("Selected point input level (0–255)");
  const outField = () =>
    screen.queryByLabelText<HTMLInputElement>("Selected point output level (0–255)");

  it("hides the point boxes unless asked for", () => {
    setup(IDENTITY);
    expect(inField()).toBeNull();
    expect(outField()).toBeNull();
  });

  it("shows the selected point as 0–255 levels", async () => {
    const { user } = setup(
      [
        { x: 0, y: 0 },
        { x: 32 / 255, y: 22 / 255 },
        { x: 1, y: 1 },
      ],
      true,
    );
    await user.click(screen.getByRole("button", { name: "Select next point" }));
    expect(inField()?.value).toBe("32");
    expect(outField()?.value).toBe("22");
  });

  it("sets the selected point from typed 0–255 levels", async () => {
    const { user, canvas, lastPoints } = setup(IDENTITY, true);
    await user.clear(inField()!);
    await user.type(inField()!, "32");
    await user.clear(outField()!);
    await user.type(outField()!, "22");
    expect(lastPoints()?.[0]).toEqual({ x: 32 / 255, y: 22 / 255 });
    expect(canvas.getAttribute("aria-label")).toContain("input 32, output 22");
  });
});

describe("CurveEditor canvas palette", () => {
  const strokes: string[] = [];
  const recorder = new Proxy(
    {},
    {
      get: () => () => {},
      set: (_t, key, value) => {
        if (key === "strokeStyle") strokes.push(String(value));
        return true;
      },
    },
  );

  const useRecorder = () => {
    strokes.length = 0;
    Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
      configurable: true,
      value: () => recorder,
    });
  };

  afterEach(() => {
    document.documentElement.style.removeProperty("--curve-grid");
    document.documentElement.style.removeProperty("--curve-rgb");
    Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
      configurable: true,
      value: () => noopContext,
    });
  });

  it("draws with the theme's curve colours", () => {
    document.documentElement.style.setProperty("--curve-grid", "#123456");
    document.documentElement.style.setProperty("--curve-rgb", "#654321");
    useRecorder();
    setup(IDENTITY);
    expect(strokes).toContain("#123456");
    expect(strokes).toContain("#654321");
    expect(strokes).not.toContain("#2a2a2a");
    expect(strokes).not.toContain("#c8c8c8");
  });

  it("keeps the shipped colours when a theme sets none", () => {
    useRecorder();
    setup(IDENTITY);
    expect(strokes).toContain("#2a2a2a");
    expect(strokes).toContain("#c8c8c8");
  });
});

describe("CurveEditor histogram backdrop", () => {
  interface Paint {
    op: "fill" | "stroke";
    style: string;
    alpha: number;
    width: number;
  }
  const paints: Paint[] = [];
  const state = { fillStyle: "", strokeStyle: "", globalAlpha: 1, lineWidth: 1 };
  const recorder = new Proxy(state, {
    get: (target, key) => {
      if (key === "fill") return () => paints.push({ op: "fill", style: target.fillStyle, alpha: target.globalAlpha, width: target.lineWidth });
      if (key === "stroke") return () => paints.push({ op: "stroke", style: target.strokeStyle, alpha: target.globalAlpha, width: target.lineWidth });
      return () => {};
    },
    set: (target, key, value) => {
      if (key in target) Object.assign(target, { [key]: value });
      return true;
    },
  });

  const useRecorder = () => {
    paints.length = 0;
    Object.assign(state, { fillStyle: "", strokeStyle: "", globalAlpha: 1, lineWidth: 1 });
    Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
      configurable: true,
      value: () => recorder,
    });
  };

  afterEach(() => {
    Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
      configurable: true,
      value: () => noopContext,
    });
  });

  const bins = (peak: number) => {
    const b = new Uint32Array(256);
    b[peak] = 100;
    return b;
  };
  const HISTOGRAM: HistogramData = { r: bins(200), g: bins(128), b: bins(60), luma: bins(128) };

  it("lies faintly under the grid, the luma under the RGB curve", () => {
    useRecorder();
    setup(IDENTITY, false, HISTOGRAM);
    const first = paints[0];
    expect(first.op).toBe("fill");
    expect(first.style).toBe("rgba(208,208,208,0.85)");
    expect(first.alpha).toBeLessThan(0.5);
  });

  it("follows the channel, in its colour", async () => {
    useRecorder();
    const { user } = setup(IDENTITY, false, HISTOGRAM);
    paints.length = 0;
    await user.click(screen.getByRole("radio", { name: "R" }));
    expect(paints[0]).toMatchObject({ op: "fill", style: "rgba(231,76,60,0.85)" });
  });

  it("puts a halo round the curve while it shows", () => {
    useRecorder();
    setup(IDENTITY, false, HISTOGRAM);
    expect(paints.some((p) => p.op === "stroke" && p.width === 3)).toBe(true);
  });

  it("draws nothing behind the curve without a histogram", () => {
    useRecorder();
    setup(IDENTITY);
    expect(paints[0].op).toBe("stroke");
    expect(paints.some((p) => p.op === "stroke" && p.width === 3)).toBe(false);
  });
});

describe("CurveEditor interrupted drags", () => {
  const start = async () => {
    const onCommit = vi.fn();
    const onChange = vi.fn<(channel: ToneCurveChannel, points: CurvePoint[]) => void>();
    render(<Harness rgb={IDENTITY} onChange={onChange} onCommit={onCommit} />);
    const canvas = screen.getByLabelText(/^Tone curve,/);
    const user = userEvent.setup();
    await user.pointer([
      { keys: "[MouseLeft>]", target: canvas, coords: at(0, 0) },
      { target: canvas, coords: at(0.25, 0) },
    ]);
    return { canvas, onChange, onCommit };
  };

  it("commits once and stops dragging when the pointer is cancelled", async () => {
    const { canvas, onChange, onCommit } = await start();
    fireEvent.pointerCancel(canvas, { pointerId: 1 });
    expect(onCommit).toHaveBeenCalledTimes(1);
    const calls = onChange.mock.calls.length;
    fireEvent.pointerMove(canvas, { pointerId: 1, ...at(0.5, 0) });
    expect(onChange.mock.calls.length).toBe(calls);
  });

  it("commits once when capture is lost after the pointer is released", async () => {
    const { canvas, onCommit } = await start();
    fireEvent.pointerUp(canvas, { pointerId: 1 });
    fireEvent.lostPointerCapture(canvas, { pointerId: 1 });
    expect(onCommit).toHaveBeenCalledTimes(1);
  });
});
