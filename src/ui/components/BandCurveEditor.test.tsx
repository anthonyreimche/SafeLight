// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The band curve editor: curves over fixed bands, shaped by a pull that
// reaches as far as the wheel says, with an optional strip that moves the
// bands, a readout of one band, and the keyboard layer behind Keyboard canvas
// editing.

import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { activateAccessibility, deactivateAccessibility } from "@/state/accessibility";
import { updateSettings } from "@/state/settings-store";
import { moveBandPosition, nudgeBands, pullBands } from "./band-curve-edit";
import { BandCurveEditor, type BandCurve, type BandCurveEditorProps, type BandCurvePlot } from "./BandCurveEditor";

// An 8 px inset around a 200 × 100 plot (aspect 0.5), and a 13 px strip under
// it when the bands move.
const INSET = 8;
const PLOT_W = 200;
const PLOT_H = 100;
const WIDTH = PLOT_W + 2 * INSET;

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

/** Every drawing call, in order, with the context's colours at the time. */
let calls: { op: string; args: unknown[]; strokeStyle: unknown; fillStyle: unknown; globalAlpha: unknown }[] = [];
const recordingContext = () => {
  const state: Record<string, unknown> = { globalAlpha: 1 };
  return new Proxy(state, {
    get: (target, key) =>
      typeof key === "string" && key in target
        ? target[key]
        : (...args: unknown[]) => {
            calls.push({ op: String(key), args, strokeStyle: target.strokeStyle, fillStyle: target.fillStyle, globalAlpha: target.globalAlpha });
          },
    set: (target, key, value) => {
      target[key as string] = value;
      return true;
    },
  });
};
const realGetContext = HTMLCanvasElement.prototype.getContext;
const realRect = HTMLCanvasElement.prototype.getBoundingClientRect;

beforeAll(() => {
  vi.stubGlobal("ResizeObserver", FixedWidthObserver);
  Object.defineProperty(HTMLCanvasElement.prototype, "getContext", { configurable: true, value: () => recordingContext() });
  Object.defineProperty(HTMLCanvasElement.prototype, "getBoundingClientRect", {
    configurable: true,
    value(this: HTMLCanvasElement) {
      const width = Number.parseFloat(this.style.width) || WIDTH;
      const height = Number.parseFloat(this.style.height) || 0;
      return { x: 0, y: 0, left: 0, top: 0, right: width, bottom: height, width, height, toJSON: () => ({}) };
    },
  });
});

afterAll(() => {
  vi.unstubAllGlobals();
  Object.defineProperty(HTMLCanvasElement.prototype, "getContext", { configurable: true, value: realGetContext });
  Object.defineProperty(HTMLCanvasElement.prototype, "getBoundingClientRect", { configurable: true, value: realRect });
});

afterEach(() => {
  calls = [];
});

/** A client point at plot fraction (fx, fy): fy 1 is the top. */
const at = (fx: number, fy: number) => ({ clientX: INSET + fx * PLOT_W, clientY: INSET + (1 - fy) * PLOT_H });
/** The plot fractions the editor reads from those points. */
const xOf = (fx: number) => (at(fx, 0).clientX - INSET) / PLOT_W;
const yOf = (fy: number) => 1 - (at(0, fy).clientY - INSET) / PLOT_H;
/** The drawing calls since the last frame was cleared. */
const lastFrame = () => calls.slice(calls.map((c) => c.op).lastIndexOf("clearRect"));
/** A client point in the strip under the plot. */
const inStrip = (fx: number) => ({ clientX: INSET + fx * PLOT_W, clientY: INSET + PLOT_H + 9 });

const POSITIONS = [0, 0.25, 0.5, 0.75, 1];
const lerp = (x: number, ys: readonly number[]) => {
  const k = Math.min(POSITIONS.length - 2, Math.floor(x * 4));
  const t = (x - POSITIONS[k]) / 0.25;
  return ys[k] + (ys[k + 1] - ys[k]) * t;
};

type Props = Partial<BandCurveEditorProps> & { initial?: number[][] };

function Harness({ initial = [[0.5, 0.5, 0.5, 0.5, 0.5]], ...props }: Props) {
  const [curves, setCurves] = useState(initial);
  const [active, setActive] = useState(props.active ?? 0);
  const shown: BandCurve[] = curves.map((values, i) => ({ values, label: `Curve ${i + 1}`, pickable: true, evaluate: (x, ys) => lerp(x, ys) }));
  return (
    <BandCurveEditor
      label="Test bands"
      positions={POSITIONS}
      curves={shown}
      aspect={0.5}
      radius={0.2}
      {...props}
      active={active}
      onActiveChange={props.onActiveChange ? (i) => {
        props.onActiveChange?.(i);
        setActive(i);
      } : undefined}
      onChange={(values, curve) => {
        props.onChange?.(values, curve);
        setCurves((c) => c.map((v, i) => (i === curve ? values : v)));
      }}
      onCommit={props.onCommit ?? (() => {})}
    />
  );
}

function setup(props: Props = {}) {
  const onChange = vi.fn<(values: number[], curve: number) => void>();
  const onCommit = vi.fn<BandCurveEditorProps["onCommit"]>();
  render(<Harness onChange={onChange} onCommit={onCommit} {...props} />);
  const canvas = screen.getByLabelText("Test bands") as HTMLCanvasElement;
  const last = () => onChange.mock.lastCall?.[0];
  return { onChange, onCommit, canvas, last };
}

const press = (canvas: Element, p: { clientX: number; clientY: number }) => fireEvent.pointerDown(canvas, { ...p, button: 0, pointerId: 1 });
const move = (canvas: Element, p: { clientX: number; clientY: number }) => fireEvent.pointerMove(canvas, { ...p, pointerId: 1 });
const release = (canvas: Element) => fireEvent.pointerUp(canvas, { pointerId: 1 });

describe("BandCurveEditor pull", () => {
  it("pulls the bands toward the pointer from where the drag began, keeping the grab's distance from the curve", () => {
    const start = [0.2, 0.4, 0.6, 0.4, 0.2];
    const { canvas, last, onCommit } = setup({ initial: [start] });
    press(canvas, at(0.4, 0.3));
    move(canvas, at(0.45, 0.5));
    move(canvas, at(0.6, 0.8));
    const pick = lerp(xOf(0.4), start) - yOf(0.3);
    expect(last()).toEqual(pullBands(start, POSITIONS, xOf(0.4), yOf(0.8) + pick, 0.2));
    release(canvas);
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onCommit).toHaveBeenCalledWith("pull", 0);
  });

  it("takes a weight of your own", () => {
    const weight = (d: number, r: number) => (Math.abs(d) < r ? 1 : 0);
    const { canvas, last } = setup({ pull: { kind: "toward", weight } });
    press(canvas, at(0.5, 0.5));
    move(canvas, at(0.5, 0.9));
    expect(last()).toEqual(pullBands([0.5, 0.5, 0.5, 0.5, 0.5], POSITIONS, 0.5, yOf(0.9), 0.2, weight));
  });

  it("maps the plot onto its range", () => {
    const { canvas, last } = setup({ initial: [[0, 0, 0, 0, 0]], range: [-2, 2] });
    press(canvas, at(0.5, 0.5));
    move(canvas, at(0.5, 0.75));
    expect(last()).toEqual(pullBands([0, 0, 0, 0, 0], POSITIONS, 0.5, 1, 0.2, undefined, [-2, 2]));
  });

  it("commits nothing for a press without a drag", () => {
    const { canvas, onChange, onCommit } = setup();
    press(canvas, at(0.5, 0.5));
    release(canvas);
    expect(onChange).not.toHaveBeenCalled();
    expect(onCommit).not.toHaveBeenCalled();
  });

  it("edits the active curve and draws the others faintly", () => {
    const { canvas, onChange } = setup({ initial: [[0.5, 0.5, 0.5, 0.5, 0.5], [0.1, 0.1, 0.1, 0.1, 0.1]], active: 1 });
    expect(calls.some((c) => c.op === "stroke" && c.globalAlpha === 0.3)).toBe(true);
    press(canvas, at(0.5, 0.2));
    move(canvas, at(0.5, 0.4));
    expect(onChange.mock.lastCall?.[1]).toBe(1);
  });
});

describe("BandCurveEditor step", () => {
  it("adds each move's rise at the previous pointer's x to the values last handed out", () => {
    const step = vi.fn((values: readonly number[], centre: number, delta: number) => values.map((v, k) => v + (k === 2 ? delta : 0) + centre * 0));
    const { canvas, last, onCommit } = setup({ initial: [[0, 0, 0, 0, 0]], range: [-2, 2], pull: { kind: "step", step } });
    press(canvas, at(0.5, 0.5));
    move(canvas, at(0.6, 0.75));
    expect(step).toHaveBeenLastCalledWith([0, 0, 0, 0, 0], 0.5, 1);
    move(canvas, at(0.7, 0.5));
    expect(step.mock.lastCall?.[0]).toEqual([0, 0, 1, 0, 0]);
    expect(step.mock.lastCall?.[1]).toBeCloseTo(0.6, 12);
    expect(step.mock.lastCall?.[2]).toBe(-1);
    expect(last()).toEqual([0, 0, 0, 0, 0]);
    release(canvas);
    expect(onCommit).toHaveBeenCalledWith("pull", 0);
  });

  it("skips a step the model can't make, and commits only a drag that changed something", () => {
    const { canvas, onChange, onCommit } = setup({ pull: { kind: "step", step: () => null } });
    press(canvas, at(0.5, 0.5));
    move(canvas, at(0.5, 0.8));
    release(canvas);
    expect(onChange).not.toHaveBeenCalled();
    expect(onCommit).not.toHaveBeenCalled();
  });
});

describe("BandCurveEditor reach", () => {
  const wheel = (canvas: Element, deltaY: number) => {
    const e = new WheelEvent("wheel", { deltaY, cancelable: true, bubbles: true });
    canvas.dispatchEvent(e);
    return e;
  };

  it("grows the reach a tenth a notch up and shrinks it a tenth a notch down, inside its bounds", () => {
    const onRadiusChange = vi.fn();
    const { canvas } = setup({ radius: 0.2, radiusBounds: [0.05, 0.21], onRadiusChange });
    expect(wheel(canvas, -100).defaultPrevented).toBe(true);
    expect(onRadiusChange).toHaveBeenLastCalledWith(0.21);
    wheel(canvas, 100);
    expect(onRadiusChange.mock.lastCall?.[0]).toBeCloseTo(0.18, 12);
  });

  it("leaves the wheel to scroll the panel without onRadiusChange", () => {
    const { canvas } = setup();
    expect(wheel(canvas, 100).defaultPrevented).toBe(false);
  });

  it("rings the curve under the pointer as wide as the reach", () => {
    const { canvas } = setup({ radius: 0.2 });
    calls = [];
    move(canvas, at(0.5, 0.5));
    expect(calls.some((c) => c.op === "arc" && c.args[2] === 0.2 * PLOT_W)).toBe(true);
  });
});

describe("BandCurveEditor gestures", () => {
  it("resets the active curve on double-click", () => {
    const onReset = vi.fn();
    const { canvas } = setup({ onReset, initial: [[0.5, 0.5, 0.5, 0.5, 0.5], [0, 0, 0, 0, 0]], active: 1 });
    fireEvent.doubleClick(canvas);
    expect(onReset).toHaveBeenCalledWith(1);
  });

  it("makes the pickable curve nearest the pointer active while hovering", () => {
    const onActiveChange = vi.fn();
    const { canvas } = setup({ initial: [[0.6, 0.6, 0.6, 0.6, 0.6], [0.1, 0.1, 0.1, 0.1, 0.1]], onActiveChange });
    move(canvas, at(0.5, 0.2));
    expect(onActiveChange).toHaveBeenLastCalledWith(1);
    move(canvas, at(0.5, 0.5));
    expect(onActiveChange).toHaveBeenLastCalledWith(0);
  });

  it("explains its gestures in a tooltip, or takes yours", () => {
    const { canvas } = setup({ onRadiusChange: () => {}, onReset: () => {} });
    expect(canvas.title).toMatch(/wheel/i);
    expect(canvas.title).toMatch(/double-click to reset/i);
  });

  it("is dimmed and deaf to gestures, the wheel and its tooltip while disabled", () => {
    const onReset = vi.fn();
    const onRadiusChange = vi.fn();
    const { canvas, onChange, onCommit } = setup({ disabled: true, onReset, onRadiusChange, title: "How to" });
    press(canvas, at(0.5, 0.5));
    move(canvas, at(0.5, 0.9));
    release(canvas);
    fireEvent.doubleClick(canvas);
    const e = new WheelEvent("wheel", { deltaY: 100, cancelable: true });
    canvas.dispatchEvent(e);
    expect(onChange).not.toHaveBeenCalled();
    expect(onCommit).not.toHaveBeenCalled();
    expect(onReset).not.toHaveBeenCalled();
    expect(e.defaultPrevented).toBe(false);
    expect(canvas.getAttribute("aria-disabled")).toBe("true");
    expect(canvas.getAttribute("title")).toBeNull();
    expect(canvas.closest(".opacity-45")).not.toBeNull();
  });
});

describe("BandCurveEditor positions", () => {
  it("moves the inner band nearest a press in the strip and commits it once", () => {
    const onPositionsChange = vi.fn();
    const { canvas, onCommit } = setup({ onPositionsChange });
    press(canvas, inStrip(0.27));
    move(canvas, inStrip(0.4));
    expect(onPositionsChange).toHaveBeenLastCalledWith(moveBandPosition(POSITIONS, 1, xOf(0.4), 0.001));
    release(canvas);
    expect(onCommit).toHaveBeenCalledWith("position", 0);
  });

  it("keeps the end bands in place", () => {
    const onPositionsChange = vi.fn();
    const { canvas, onCommit } = setup({ onPositionsChange });
    press(canvas, inStrip(0.02));
    move(canvas, inStrip(0.1));
    release(canvas);
    expect(onPositionsChange).not.toHaveBeenCalled();
    expect(onCommit).not.toHaveBeenCalled();
  });

  it("has no strip without onPositionsChange", () => {
    const { canvas } = setup();
    expect(Number.parseFloat(canvas.style.height)).toBe(PLOT_H + 2 * INSET);
  });
});

describe("BandCurveEditor readout", () => {
  it("shows the selected band's name and value, and the band under the pointer while hovering", () => {
    const { canvas } = setup({
      initial: [[0.1, 0.2, 0.3, 0.4, 0.5]],
      readout: true,
      bandLabels: ["A", "B", "C", "D", "E"],
      formatValue: (v) => `${v.toFixed(1)} u`,
    });
    expect(screen.getByText("C")).toBeTruthy();
    expect((screen.getByLabelText("C value") as HTMLInputElement).value).toBe("0.3 u");
    move(canvas, at(0.74, 0.5));
    expect((screen.getByLabelText("D value") as HTMLInputElement).value).toBe("0.4 u");
  });

  it("sets the band to a typed value, inside the range, and commits it", () => {
    const { last, onCommit } = setup({ readout: true, bandLabels: ["A", "B", "C", "D", "E"] });
    const field = screen.getByLabelText("C value") as HTMLInputElement;
    fireEvent.focus(field);
    fireEvent.change(field, { target: { value: "1,5" } });
    fireEvent.blur(field);
    expect(last()).toEqual([0.5, 0.5, 1, 0.5, 0.5]);
    expect(onCommit).toHaveBeenCalledWith("type", 0);
  });
});

describe("BandCurveEditor drawing", () => {
  it("hands its painters the plot, with y in the range's units", () => {
    const plots: BandCurvePlot[] = [];
    setup({ range: [-2, 2], paintBackground: (_ctx, plot) => plots.push(plot), paintOverlay: (_ctx, plot) => plots.push(plot) });
    const plot = plots.at(-1);
    expect(plot).toMatchObject({ left: INSET, top: INSET, width: PLOT_W, height: PLOT_H });
    expect(plot?.y(2)).toBe(INSET);
    expect(plot?.y(-2)).toBe(INSET + PLOT_H);
    expect(plot?.x(1)).toBe(INSET + PLOT_W);
  });

  it("names the plot's edges", () => {
    setup({ labels: { top: "smooth", bottom: "noisy", left: "coarse", right: "fine" } });
    const texts = calls.filter((c) => c.op === "fillText").map((c) => c.args[0]);
    expect(texts).toEqual(expect.arrayContaining(["smooth", "noisy", "coarse", "fine"]));
  });

  it("stands Chinese side labels upright, one character under the next, where Latin ones are turned", () => {
    setup({ labels: { left: "粗糙", right: "fine" } });
    const frame = lastFrame();
    const drawn = (glyph: string) => frame.findIndex((c) => c.op === "fillText" && c.args[0] === glyph);
    const placed = (at: number) => {
      const before = frame.slice(0, at).reverse();
      const t = before.find((c) => c.op === "translate");
      const turned = before.slice(0, before.indexOf(t!)).some((c) => c.op === "rotate");
      return { x: Number(t?.args[0]), y: Number(t?.args[1]), turned };
    };
    expect(drawn("粗糙")).toBe(-1);
    const first = placed(drawn("粗"));
    const second = placed(drawn("糙"));
    expect(first.turned || second.turned).toBe(false);
    expect(second.x).toBe(first.x);
    expect(second.y).toBeGreaterThan(first.y);
    expect(placed(drawn("fine")).turned).toBe(true);
  });

  it("sets every edge label outside the plot, where no curve, node or shading can reach it", () => {
    const plots: BandCurvePlot[] = [];
    setup({
      labels: { top: "smooth", bottom: "noisy", left: "coarse", right: "fine" },
      ticks: { x: [{ at: 0.5, label: "−4" }], y: [{ at: 0, label: "0" }] },
      onPositionsChange: () => {},
      paintOverlay: (_ctx, plot) => plots.push(plot),
    });
    const plot = plots.at(-1);
    if (!plot) throw new Error("no plot");
    const frame = lastFrame();
    const centre = (label: string) => {
      const at = frame.findIndex((c) => c.op === "fillText" && c.args[0] === label);
      const t = frame.slice(0, at).reverse().find((c) => c.op === "translate");
      return { x: Number(t?.args[0]), y: Number(t?.args[1]) };
    };
    const size = 10;
    expect(centre("coarse").x + size / 2).toBeLessThanOrEqual(plot.left);
    expect(centre("fine").x - size / 2).toBeGreaterThanOrEqual(plot.left + plot.width);
    expect(centre("smooth").y + size / 2).toBeLessThanOrEqual(plot.top);
    expect(centre("noisy").y - size / 2).toBeGreaterThanOrEqual(plot.top + plot.height);
    expect(centre("fine").x + size / 2).toBeLessThanOrEqual(WIDTH);
    expect(centre("coarse").x - size / 2).toBeGreaterThanOrEqual(0);
  });

  it("keeps the ticks off the edge labels", () => {
    const plots: BandCurvePlot[] = [];
    setup({
      labels: { top: "smooth", right: "fine" },
      ticks: { x: [{ at: 0.5, label: "−4" }], y: [{ at: 0, label: "0" }] },
      paintOverlay: (_ctx, plot) => plots.push(plot),
    });
    const frame = lastFrame();
    const texts = frame.filter((c) => c.op === "fillText");
    const tickY = Number(texts.find((c) => c.args[0] === "−4")?.args[2]);
    const at = frame.findIndex((c) => c.op === "fillText" && c.args[0] === "smooth");
    const topLabel = frame.slice(0, at).reverse().find((c) => c.op === "translate");
    expect(Number(topLabel?.args[1]) + 5).toBeLessThanOrEqual(tickY - 10);
  });

  it("draws the labels in the ticks' colour, with no halo", () => {
    setup({ labels: { left: "coarse" }, ticks: { x: [{ at: 0.5, label: "−4" }] } });
    const frame = lastFrame();
    const fill = (label: string) => frame.find((c) => c.op === "fillText" && c.args[0] === label)?.fillStyle;
    expect(fill("coarse")).toBe(fill("−4"));
    expect(frame.some((c) => c.op === "strokeText")).toBe(false);
  });

  it("sets tick labels along the top and down the right, outside the plot it shrinks to make room", () => {
    const plots: BandCurvePlot[] = [];
    setup({
      range: [-2, 2],
      ticks: {
        x: [{ at: 0, label: "−8" }, { at: 0.5, label: "−4" }, { at: 1, label: "+0" }],
        y: [{ at: 2, label: "+2" }, { at: 0, label: "0" }, { at: -2, label: "−2" }],
      },
      paintOverlay: (_ctx, plot) => plots.push(plot),
    });
    const plot = plots.at(-1);
    if (!plot) throw new Error("no plot");
    expect(plot.top).toBeGreaterThan(INSET);
    expect(plot.left + plot.width).toBeLessThan(WIDTH - INSET);
    const texts = lastFrame().filter((c) => c.op === "fillText");
    const tick = (label: string) => texts.find((c) => c.args[0] === label);
    expect(tick("−4")?.args[1]).toBe(plot.x(0.5));
    expect(Number(tick("−4")?.args[2])).toBeLessThan(plot.top);
    expect(Number(tick("0")?.args[1])).toBeGreaterThan(plot.left + plot.width);
    expect(tick("0")?.args[2]).toBe(plot.y(0));
    for (const label of ["+2", "−2"]) {
      const y = Number(tick(label)?.args[2]);
      expect(y).toBeGreaterThanOrEqual(plot.top);
      expect(y).toBeLessThanOrEqual(plot.top + plot.height);
    }
  });

  it("reads the pointer on the plot it shrank for its ticks", () => {
    const plots: BandCurvePlot[] = [];
    const onChange = vi.fn();
    render(
      <BandCurveEditor
        label="Ticked"
        positions={POSITIONS}
        aspect={0.5}
        radius={0.2}
        curves={[{ values: [0.5, 0.5, 0.5, 0.5, 0.5], label: "A" }]}
        ticks={{ x: [{ at: 0, label: "0" }], y: [{ at: 1, label: "1" }] }}
        paintOverlay={(_ctx, plot) => plots.push(plot)}
        onChange={onChange}
        onCommit={() => {}}
      />,
    );
    const plot = plots.at(-1);
    if (!plot) throw new Error("no plot");
    const canvas = screen.getByLabelText("Ticked");
    press(canvas, { clientX: plot.x(0.5), clientY: plot.y(0.5) });
    move(canvas, { clientX: plot.x(0.5), clientY: plot.y(0.75) });
    const centre = (plot.x(0.5) - plot.left) / plot.width;
    const target = 1 - (plot.y(0.75) - plot.top) / plot.height;
    const pick = 0.5 - (1 - (plot.y(0.5) - plot.top) / plot.height);
    expect(onChange.mock.lastCall?.[0]).toEqual(pullBands([0.5, 0.5, 0.5, 0.5, 0.5], POSITIONS, centre, target + pick, 0.2));
  });

  it("rings the band you highlight in the hot ring", () => {
    setup({ highlight: 4 });
    const hot = lastFrame().filter((c) => c.op === "arc" && c.args[2] === 6 && c.strokeStyle === "#ffffff");
    expect(hot.map((c) => c.args[0])).toEqual([INSET + PLOT_W]);
  });

  it("shades a filled curve to its baseline, faintly in its colour, the inactive ones fainter", () => {
    function Filled() {
      return (
        <BandCurveEditor
          label="Filled"
          positions={POSITIONS}
          aspect={0.5}
          active={0}
          curves={[
            { values: [0.8, 0.8, 0.8, 0.8, 0.8], label: "A", color: "red", baseline: 0.5, fill: true },
            { values: [0.2, 0.2, 0.2, 0.2, 0.2], label: "B", color: "blue", fill: 0 },
            { values: [0.6, 0.6, 0.6, 0.6, 0.6], label: "C", color: "green", fill: { curve: 1 } },
          ]}
          onChange={() => {}}
          onCommit={() => {}}
        />
      );
    }
    render(<Filled />);
    const frame = lastFrame();
    const fills = frame.filter((c) => c.op === "fill" && ["red", "blue", "green"].includes(String(c.fillStyle)));
    expect(fills.map((c) => [c.fillStyle, c.globalAlpha])).toEqual([
      ["blue", 0.12],
      ["green", 0.12],
      ["red", 0.25],
    ]);
    const closes = (colour: string) => {
      const at = frame.findIndex((c) => c.op === "fill" && c.fillStyle === colour);
      const begin = frame.slice(0, at).map((c) => c.op).lastIndexOf("beginPath");
      return frame.slice(begin, at).filter((c) => c.op === "lineTo").map((c) => c.args[1] as number);
    };
    const y = (v: number) => INSET + (1 - v) * PLOT_H;
    expect(closes("red")).toContain(y(0.5));
    expect(closes("blue")).toContain(y(0));
    expect(closes("green")).toContain(y(0.2));
    expect(closes("green")).not.toContain(y(0));
  });

  it("draws a curve as it applies at rest, and as edited while the pointer is on the graph", () => {
    function AtRest() {
      return (
        <BandCurveEditor
          label="At rest"
          positions={POSITIONS}
          aspect={0.5}
          curves={[{ values: [0.5, 0.5, 0.5, 0.5, 0.5], label: "A", evaluateAtRest: () => 0.9 }]}
          onChange={() => {}}
          onCommit={() => {}}
        />
      );
    }
    render(<AtRest />);
    const canvas = screen.getByLabelText("At rest");
    const traced = () => lastFrame().filter((c) => c.op === "lineTo").map((c) => c.args[1]);
    expect(traced()).toContain(INSET + (1 - 0.9) * PLOT_H);
    expect(lastFrame().filter((c) => c.op === "arc" && c.args[2] === 3.5)).toHaveLength(0);
    move(canvas, at(0.5, 0.5));
    expect(traced()).not.toContain(INSET + (1 - 0.9) * PLOT_H);
    expect(lastFrame().filter((c) => c.op === "arc" && c.args[2] === 3.5)).toHaveLength(5);
  });

  it("marks every band of the active curve", () => {
    setup();
    expect(lastFrame().filter((c) => c.op === "arc" && c.args[2] === 3.5)).toHaveLength(5);
  });
});

describe("BandCurveEditor with Keyboard canvas editing", () => {
  beforeAll(() => {
    updateSettings({ keyboardCanvasEditing: true });
    activateAccessibility();
  });
  afterAll(() => {
    deactivateAccessibility();
    updateSettings({ keyboardCanvasEditing: false });
  });

  it("is a slider tab stop that owns its bare keys and reads out the selected band", () => {
    const { canvas } = setup({ initial: [[0.1, 0.2, 0.3, 0.4, 0.5]], bandLabels: ["A", "B", "C", "D", "E"] });
    expect(canvas.getAttribute("tabindex")).toBe("0");
    expect(canvas.hasAttribute("data-keyboard-capture")).toBe(true);
    expect(canvas.getAttribute("role")).toBe("slider");
    expect(canvas.getAttribute("aria-valuenow")).toBe("0.3");
    expect(canvas.getAttribute("aria-valuetext")).toMatch(/C/);
  });

  it("nudges the selected band, its neighbours by their weight, and commits a run once on key-up", () => {
    const { canvas, last, onCommit } = setup();
    canvas.focus();
    fireEvent.keyDown(canvas, { key: "ArrowUp" });
    fireEvent.keyDown(canvas, { key: "ArrowUp", shiftKey: true });
    const once = nudgeBands([0.5, 0.5, 0.5, 0.5, 0.5], POSITIONS, 2, 0.01, 0.2);
    expect(last()).toEqual(nudgeBands(once, POSITIONS, 2, 0.05, 0.2));
    expect(onCommit).not.toHaveBeenCalled();
    fireEvent.keyUp(canvas, { key: "ArrowUp" });
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onCommit).toHaveBeenCalledWith("nudge", 0);
  });

  it("selects bands with Left and Right, Page Up and Down, Home and End", () => {
    const { canvas } = setup({ initial: [[0.1, 0.2, 0.3, 0.4, 0.5]] });
    canvas.focus();
    fireEvent.keyDown(canvas, { key: "ArrowRight" });
    expect(canvas.getAttribute("aria-valuenow")).toBe("0.4");
    fireEvent.keyDown(canvas, { key: "Home" });
    expect(canvas.getAttribute("aria-valuenow")).toBe("0.1");
    fireEvent.keyDown(canvas, { key: "PageUp" });
    expect(canvas.getAttribute("aria-valuenow")).toBe("0.2");
    fireEvent.keyDown(canvas, { key: "End" });
    fireEvent.keyDown(canvas, { key: "ArrowLeft" });
    expect(canvas.getAttribute("aria-valuenow")).toBe("0.4");
  });

  it("moves the selected band's position with Left and Right when the bands move", () => {
    const onPositionsChange = vi.fn();
    const { canvas, onCommit } = setup({ onPositionsChange });
    canvas.focus();
    fireEvent.keyDown(canvas, { key: "ArrowRight" });
    expect(onPositionsChange).toHaveBeenLastCalledWith(moveBandPosition(POSITIONS, 2, 0.5 + 0.01, 0.001));
    fireEvent.keyUp(canvas, { key: "ArrowRight" });
    expect(onCommit).toHaveBeenCalledWith("position", 0);
  });

  it("switches to the next pickable curve with T", () => {
    const onActiveChange = vi.fn();
    const { canvas } = setup({ initial: [[0.5, 0.5, 0.5, 0.5, 0.5], [0, 0, 0, 0, 0]], onActiveChange });
    canvas.focus();
    act(() => {
      fireEvent.keyDown(canvas, { key: "t" });
    });
    expect(onActiveChange).toHaveBeenLastCalledWith(1);
    fireEvent.keyDown(canvas, { key: "T" });
    expect(onActiveChange).toHaveBeenLastCalledWith(0);
  });
});

describe("BandCurveEditor decorative colour", () => {
  afterEach(() => act(() => updateSettings({ colourInControls: false })));

  it("tells both painters whether Colour in controls is on, and repaints when it changes", () => {
    const seen: boolean[] = [];
    setup({ paintBackground: (_ctx, plot) => void seen.push(plot.decorativeColour), paintOverlay: (_ctx, plot) => void seen.push(plot.decorativeColour) });
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.every((v) => v === false)).toBe(true);
    seen.length = 0;
    act(() => updateSettings({ colourInControls: true }));
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.every((v) => v === true)).toBe(true);
  });
});
