// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Wheel zoom on the shared image viewport. jsdom has no layout engine, so the
// frame geometry is stubbed to a fixed 800×600 with a 1600×1200 buffer — a fit
// scale of exactly 0.5 — where every expected number below is checkable by
// hand: one wheel notch is ×1.25, so the first zoom-in lands on 0.625, and a
// cursor at the frame centre (400,300) anchors the image point under it via
// offset = cursor − (cursor/0.5)·0.625 = (−100,−75). Animation frames and the
// clock are faked: frames come every 16 ms of advance().

import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render } from "@testing-library/react";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { resetAllBindings, setBinding } from "@/state/keybindings-store";
import { viewportZoomCommands } from "@/state/viewport-zoom-commands";
import { snapshotCrossfade } from "./canvas-crossfade";
import { ViewportImage, assessMatPx } from "./ViewportImage";
import type { ImageWindow } from "./viewport-view";

const FRAME = { w: 800, h: 600 };

class FixedFrameObserver {
  private readonly cb: ResizeObserverCallback;
  constructor(cb: ResizeObserverCallback) {
    this.cb = cb;
  }
  observe(): void {
    this.cb(
      [{ contentRect: { width: FRAME.w, height: FRAME.h } }] as never,
      this as never,
    );
  }
  unobserve(): void {}
  disconnect(): void {}
}

beforeAll(() => {
  vi.stubGlobal("ResizeObserver", FixedFrameObserver);
  Object.defineProperty(HTMLElement.prototype, "getBoundingClientRect", {
    configurable: true,
    value: () => ({
      x: 0,
      y: 0,
      left: 0,
      top: 0,
      right: FRAME.w,
      bottom: FRAME.h,
      width: FRAME.w,
      height: FRAME.h,
      toJSON: () => ({}),
    }),
  });
});

const FRAME_MS = 16;

beforeEach(() => {
  vi.useFakeTimers({
    toFake: ["setTimeout", "clearTimeout", "requestAnimationFrame", "cancelAnimationFrame", "performance"],
  });
});

afterEach(() => {
  vi.useRealTimers();
  document.documentElement.classList.remove("sl-reduce-motion");
});

/** Runs `ms` of animation frames, each in its own act() so the renders and effects
 *  one frame causes are done before the next. */
function advance(ms: number) {
  for (let t = 0; t < ms; t += FRAME_MS) {
    act(() => {
      vi.advanceTimersByTime(FRAME_MS);
    });
  }
}

const zoomSpy = vi.fn<(zoom: number | null) => void>();

function Host({
  start = null,
  centre,
  locked = false,
  resetKey,
  maxZoom,
}: {
  start?: number | null;
  centre?: { x: number; y: number } | null;
  locked?: boolean;
  resetKey?: string;
  maxZoom?: number;
}) {
  const [zoom, setZoom] = useState<number | null>(start);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fadeRef = useRef<HTMLCanvasElement>(null);
  return (
    <ViewportImage
      canvasRef={canvasRef}
      fadeCanvasRef={fadeRef}
      bufferWidth={1600}
      bufferHeight={1200}
      zoom={zoom}
      onZoomChange={(z) => {
        zoomSpy(z);
        setZoom(z);
      }}
      resetKey={resetKey}
      initialZoom={start}
      initialCentre={centre}
      overlay={locked ? () => <div /> : undefined}
      maxZoom={maxZoom}
    />
  );
}

/** A viewport whose zoom the parent sets, as the status bar's buttons do. */
function Controlled({ zoom }: { zoom: number | null }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fadeRef = useRef<HTMLCanvasElement>(null);
  return (
    <ViewportImage
      canvasRef={canvasRef}
      fadeCanvasRef={fadeRef}
      bufferWidth={1600}
      bufferHeight={1200}
      zoom={zoom}
      onZoomChange={() => {}}
    />
  );
}

/** The canvas's translate(x, y) scale(s), as numbers. */
function transformOf(canvas: HTMLCanvasElement) {
  const m = /^translate\((\S+)px, (\S+)px\) scale\(([^,)]+)\)$/.exec(canvas.style.transform);
  if (!m) throw new Error(`not a placement: ${canvas.style.transform}`);
  return { x: Number(m[1]), y: Number(m[2]), s: Number(m[3]) };
}

function mount(props: { start?: number | null; locked?: boolean; maxZoom?: number } = {}) {
  const utils = render(<Host {...props} />);
  zoomSpy.mockClear();
  const frame = utils.container.firstElementChild as HTMLElement;
  return { frame, ...utils };
}

function roll(
  frame: HTMLElement,
  deltaY: number,
  mods: { alt?: boolean; ctrl?: boolean } = {},
  at = { x: 400, y: 300 },
): WheelEvent {
  const e = new WheelEvent("wheel", {
    deltaY,
    clientX: at.x,
    clientY: at.y,
    altKey: !!mods.alt,
    ctrlKey: !!mods.ctrl,
    bubbles: true,
    cancelable: true,
  });
  act(() => {
    frame.dispatchEvent(e);
    vi.advanceTimersByTime(FRAME_MS);
  });
  return e;
}

beforeEach(() => zoomSpy.mockClear());
afterEach(() => resetAllBindings());

describe("a drag on the image", () => {
  // The browser starts a text selection from the press, and a pan dragged over
  // a panel would select its text.
  const selectionStarts = (): boolean => {
    const e = new Event("selectstart", { bubbles: true, cancelable: true });
    document.body.dispatchEvent(e);
    return !e.defaultPrevented;
  };
  const press = { button: 0, pointerId: 1, clientX: 400, clientY: 300 };

  it("selects no text from the press until the button is let go", () => {
    const { frame } = mount({ start: 1 });
    fireEvent.pointerDown(frame, press);
    fireEvent.pointerMove(frame, { ...press, clientX: 300 });
    expect(selectionStarts()).toBe(false);
    fireEvent.pointerUp(frame, { ...press, clientX: 300 });
    expect(selectionStarts()).toBe(true);
  });

  it("lets selection go when the drag is cancelled, or the view goes mid-drag", () => {
    const { frame, unmount } = mount({ start: 1 });
    fireEvent.pointerDown(frame, press);
    fireEvent.pointerCancel(frame, press);
    expect(selectionStarts()).toBe(true);
    fireEvent.pointerDown(frame, press);
    unmount();
    expect(selectionStarts()).toBe(true);
  });

  it("leaves selection alone for a button that doesn't pan", () => {
    const { frame } = mount({ start: 1 });
    fireEvent.pointerDown(frame, { ...press, button: 2 });
    expect(selectionStarts()).toBe(true);
  });
});

// Space: a tap toggles fit and 100%; held, it pans with a drag, as Ctrl does.
describe("the Space key", () => {
  const space = (type: "keydown" | "keyup", repeat = false) =>
    act(() => {
      window.dispatchEvent(new KeyboardEvent(type, { code: "Space", key: " ", repeat, bubbles: true }));
    });
  const press = { button: 0, pointerId: 1, clientX: 400, clientY: 300 };

  it("toggles the zoom on a tap", () => {
    mount();
    space("keydown");
    space("keyup");
    expect(zoomSpy).toHaveBeenCalledWith(1);
  });

  it("holds the zoom while held, through key repeats", () => {
    mount({ start: 1 });
    space("keydown");
    space("keydown", true);
    space("keydown", true);
    expect(zoomSpy).not.toHaveBeenCalled();
  });

  it("pans a zoomed view with a drag while held, and leaves the zoom as it was", () => {
    const { frame, container } = mount({ start: 1 });
    const canvas = container.querySelector("canvas")!;
    const before = transformOf(canvas);
    space("keydown");
    fireEvent.pointerDown(frame, press);
    fireEvent.pointerMove(frame, { ...press, clientX: 500, clientY: 350 });
    advance(FRAME_MS);
    fireEvent.pointerUp(frame, { ...press, clientX: 500, clientY: 350 });
    space("keyup");
    advance(FRAME_MS);

    expect(zoomSpy).not.toHaveBeenCalled();
    const after = transformOf(canvas);
    expect(after.s).toBeCloseTo(before.s);
    expect(after.x).toBeCloseTo(before.x + 100);
    expect(after.y).toBeCloseTo(before.y + 50);
  });
});

describe("wheel zoom", () => {
  it("zooms in from fit, anchored at the cursor", () => {
    const { frame } = mount();
    roll(frame, -100);
    expect(zoomSpy).toHaveBeenLastCalledWith(0.625);
    advance(200);
    const canvas = frame.querySelector("canvas")!;
    expect(canvas.style.transform).toBe("translate(-100px, -75px) scale(0.625)");
  });

  it("consumes a handled wheel so the page cannot scroll or zoom", () => {
    const { frame } = mount();
    expect(roll(frame, -100).defaultPrevented).toBe(true);
  });

  it("snaps back to fit when zooming out reaches the fit scale", () => {
    const { frame } = mount({ start: 0.625 });
    roll(frame, 100);
    expect(zoomSpy).toHaveBeenLastCalledWith(null);
  });

  it("does nothing from fit when zooming out, but still owns the event", () => {
    const { frame } = mount();
    const e = roll(frame, 100);
    expect(zoomSpy).not.toHaveBeenCalled();
    expect(e.defaultPrevented).toBe(true);
  });

  it("clamps at 800% by default", () => {
    const { frame } = mount({ start: 7 });
    roll(frame, -100);
    expect(zoomSpy).toHaveBeenLastCalledWith(8);
    zoomSpy.mockClear();
    roll(frame, -100);
    expect(zoomSpy).not.toHaveBeenCalled();
  });

  it("clamps at the maximum it is given", () => {
    const { frame } = mount({ start: 1.8, maxZoom: 2 });
    roll(frame, -100);
    expect(zoomSpy).toHaveBeenLastCalledWith(2);
    zoomSpy.mockClear();
    roll(frame, -100);
    expect(zoomSpy).not.toHaveBeenCalled();
  });

  it("comes back to a lowered maximum from past it", () => {
    const view = mount({ start: 8 });
    view.rerender(<Host start={8} maxZoom={4} />);
    expect(zoomSpy).toHaveBeenLastCalledWith(4);
  });
  it("goes inert on bare wheel once rebound to Alt+Wheel", () => {
    setBinding("viewport.wheelZoom", "Alt+Wheel");
    const { frame } = mount();
    const e = roll(frame, -100);
    expect(zoomSpy).not.toHaveBeenCalled();
    expect(e.defaultPrevented).toBe(false);
    roll(frame, -100, { alt: true });
    expect(zoomSpy).toHaveBeenLastCalledWith(0.625);
  });

  it("always zooms on Ctrl/⌘+wheel (the trackpad pinch encoding)", () => {
    setBinding("viewport.wheelZoom", "Alt+Wheel");
    const { frame } = mount();
    const e = roll(frame, -100, { ctrl: true });
    expect(zoomSpy).toHaveBeenLastCalledWith(0.625);
    expect(e.defaultPrevented).toBe(true);
  });

  it("ignores the wheel while the view is crop-locked", () => {
    const { frame } = mount({ locked: true });
    const e = roll(frame, -100);
    expect(zoomSpy).not.toHaveBeenCalled();
    expect(e.defaultPrevented).toBe(false);
  });
});

describe("keyboard zoom commands", () => {
  it("registers commands while mounted and clears on unmount", () => {
    const { unmount } = mount();
    expect(viewportZoomCommands()).not.toBeNull();
    unmount();
    expect(viewportZoomCommands()).toBeNull();
  });

  it("does not register while crop-locked", () => {
    mount({ locked: true });
    expect(viewportZoomCommands()).toBeNull();
  });

  it("zoomStep steps by 1.25×, anchored at the frame centre without a cursor", () => {
    const { frame } = mount();
    act(() => viewportZoomCommands()!.zoomStep(1));
    expect(zoomSpy).toHaveBeenLastCalledWith(0.625);
    advance(200);
    const canvas = frame.querySelector("canvas")!;
    expect(canvas.style.transform).toBe("translate(-100px, -75px) scale(0.625)");
    act(() => viewportZoomCommands()!.zoomStep(-1));
    expect(zoomSpy).toHaveBeenLastCalledWith(null);
  });

  it("zoom100 jumps to 100% and zoomFit returns to fit", () => {
    mount();
    act(() => viewportZoomCommands()!.zoom100());
    expect(zoomSpy).toHaveBeenLastCalledWith(1);
    act(() => viewportZoomCommands()!.zoomFit());
    expect(zoomSpy).toHaveBeenLastCalledWith(null);
  });
});

// A zoom reports its target at once (the status bar shows it) and the view drawn
// eases there over 150 ms. The in-between frames are the pixels already on the
// canvas, moved and scaled.
describe("zoom easing", () => {
  it("reports a notch's zoom at once and eases the view to it, the cursor's point held", () => {
    const { frame } = mount();
    roll(frame, -100);
    expect(zoomSpy).toHaveBeenLastCalledWith(0.625);
    const canvas = frame.querySelector("canvas")!;
    expect(canvas.style.transform).toBe("translate(0px, 0px) scale(0.5)");

    advance(64);
    const mid = transformOf(canvas);
    expect(mid.s).toBeGreaterThan(0.5);
    expect(mid.s).toBeLessThan(0.625);
    expect((400 - mid.x) / mid.s).toBeCloseTo(800, 6);
    expect((300 - mid.y) / mid.s).toBeCloseTo(600, 6);

    advance(150);
    expect(canvas.style.transform).toBe("translate(-100px, -75px) scale(0.625)");
  });

  it("starts a zoom made mid-way from the view on screen", () => {
    const { frame } = mount();
    roll(frame, -100);
    advance(64);
    const canvas = frame.querySelector("canvas")!;
    const before = canvas.style.transform;

    // The wheel's frame and the easing's land in one commit: the new zoom starts
    // from the view the last frame drew.
    roll(frame, -100);
    expect(canvas.style.transform).toBe(before);

    advance(200);
    expect(zoomSpy).toHaveBeenLastCalledWith(0.78125);
    expect(canvas.style.transform).toBe("translate(-225px, -168.75px) scale(0.78125)");
  });

  it("eases a zoom out to fit", () => {
    const { frame } = mount({ start: 0.625 });
    const canvas = frame.querySelector("canvas")!;
    roll(frame, 100);
    expect(zoomSpy).toHaveBeenLastCalledWith(null);
    expect(transformOf(canvas).s).toBe(0.625);

    advance(200);
    expect(canvas.style.transform).toBe("translate(0px, 0px) scale(0.5)");
  });

  it("zooms at once on small wheel steps, a trackpad pinch", () => {
    const { frame } = mount();
    roll(frame, -20);
    const s = 0.5 * Math.pow(1.25, 0.2);
    expect(zoomSpy).toHaveBeenLastCalledWith(s);
    expect(transformOf(frame.querySelector("canvas")!).s).toBe(s);
  });

  it("cuts under Reduce motion", () => {
    document.documentElement.classList.add("sl-reduce-motion");
    const { frame } = mount();
    roll(frame, -100);
    expect(frame.querySelector("canvas")!.style.transform).toBe(
      "translate(-100px, -75px) scale(0.625)",
    );
  });

  it("eases the keyboard's zooms", () => {
    const { frame } = mount();
    const canvas = frame.querySelector("canvas")!;
    act(() => viewportZoomCommands()!.zoom100());
    expect(canvas.style.transform).toBe("translate(0px, 0px) scale(0.5)");

    advance(200);
    expect(canvas.style.transform).toBe("translate(-400px, -300px) scale(1)");
  });

  it("eases a zoom the parent makes (the status bar)", () => {
    const view = render(<Controlled zoom={null} />);
    const canvas = view.container.querySelector("canvas")!;
    view.rerender(<Controlled zoom={1} />);
    expect(canvas.style.transform).toBe("translate(0px, 0px) scale(0.5)");

    advance(200);
    expect(canvas.style.transform).toBe("translate(-400px, -300px) scale(1)");
  });

  it("opens a photo at the zoom and centre it is handed, that image point at the frame's centre", () => {
    const view = render(<Host start={2} centre={{ x: 0.25, y: 0.75 }} />);
    advance(200);

    expect(transformOf(view.container.querySelector("canvas")!)).toEqual({ x: -400, y: -1500, s: 2 });
  });

  it("opens a photo centred when handed a zoom without a centre", () => {
    const view = render(<Host start={2} />);
    advance(200);

    expect(transformOf(view.container.querySelector("canvas")!)).toEqual({ x: -1200, y: -900, s: 2 });
  });

  it("keeps the centre it was handed inside the image", () => {
    const view = render(<Host start={2} centre={{ x: 0, y: 1 }} />);
    advance(200);

    expect(transformOf(view.container.querySelector("canvas")!)).toEqual({ x: 0, y: -1800, s: 2 });
  });

  it("opens a new photo at its zoom without easing", () => {
    const view = render(<Host />);
    const frame = view.container.firstElementChild as HTMLElement;
    roll(frame, -100);
    advance(200);

    view.rerender(<Host resetKey="next" />);
    expect(frame.querySelector("canvas")!.style.transform).toBe(
      "translate(0px, 0px) scale(0.5)",
    );
  });
});

// The develop renderer fades on the overlay the parent hands in.
describe("crossfade overlay and status", () => {
  let canvasContext: PropertyDescriptor | undefined;
  let handed: HTMLCanvasElement | null;

  function FadeHost({ status }: { status?: ReactNode }) {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const fadeRef = useRef<HTMLCanvasElement>(null);
    useEffect(() => {
      handed = fadeRef.current;
    });
    return (
      <ViewportImage
        canvasRef={canvasRef}
        fadeCanvasRef={fadeRef}
        bufferWidth={1600}
        bufferHeight={1200}
        zoom={null}
        onZoomChange={() => {}}
        status={status}
      />
    );
  }

  beforeEach(() => {
    handed = null;
    canvasContext = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, "getContext");
    Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
      configurable: true,
      value: () => ({ drawImage: () => {} }),
    });
  });

  afterEach(() => {
    if (canvasContext) {
      Object.defineProperty(HTMLCanvasElement.prototype, "getContext", canvasContext);
    }
  });

  it("lays the overlay it is handed over the canvas, hidden", () => {
    const view = render(<FadeHost />);
    const [, overlay] = view.container.querySelectorAll("canvas");
    expect(overlay).toBe(handed);
    expect(overlay.style.opacity).toBe("0");
  });

  it("shows the status it is given in the corner, and nothing without one", () => {
    const view = render(<FadeHost status="Preview" />);
    expect(view.getByText("Preview")).toBeTruthy();

    view.rerender(<FadeHost status={null} />);
    expect(view.queryByText("Preview")).toBeNull();
    expect(view.queryByText("Loading…")).toBeNull();
  });

  it("fades each new status in", () => {
    const view = render(<FadeHost status="Preview" />);
    const first = view.getByText("Preview");
    expect(first.className).toContain("sl-enter-fade");

    view.rerender(<FadeHost status="Full quality" />);
    const next = view.getByText("Full quality");
    expect(next.className).toContain("sl-enter-fade");
    expect(next).not.toBe(first);
  });

  // DevelopStage builds the viewport anew for each photo: a tool already holding the
  // canvas as it opens shows at once, or browsing with crop mode on would replay a
  // fade per photo.
  describe("a canvas tool's overlay", () => {
    function ToolHost({ tool }: { tool: string | null }) {
      const canvasRef = useRef<HTMLCanvasElement>(null);
      const fadeRef = useRef<HTMLCanvasElement>(null);
      return (
        <ViewportImage
          canvasRef={canvasRef}
          fadeCanvasRef={fadeRef}
          bufferWidth={1600}
          bufferHeight={1200}
          zoom={null}
          onZoomChange={() => {}}
          overlayKey={tool ?? undefined}
          overlay={tool ? () => <div data-testid="tool">{tool}</div> : undefined}
        />
      );
    }
    const layer = (view: ReturnType<typeof render>) => view.getByTestId("tool").parentElement;

    it("shows at once when the tool held it as the viewport came", () => {
      const view = render(<ToolHost tool="crop" />);
      expect(layer(view)?.className).not.toContain("sl-enter-fade");
    });

    it("fades in when a tool takes the canvas, and again when another does", () => {
      const view = render(<ToolHost tool={null} />);
      view.rerender(<ToolHost tool="crop" />);
      expect(layer(view)?.className).toContain("sl-enter-fade");

      const before = layer(view);
      view.rerender(<ToolHost tool="upright" />);
      expect(layer(view)?.className).toContain("sl-enter-fade");
      expect(layer(view)).not.toBe(before);
    });

    it("fades in when the tool it opened with takes the canvas again", () => {
      const view = render(<ToolHost tool="crop" />);
      view.rerender(<ToolHost tool={null} />);
      view.rerender(<ToolHost tool="crop" />);
      expect(layer(view)?.className).toContain("sl-enter-fade");
    });
  });

  it("shows a status that is more than text", () => {
    const view = render(<FadeHost status={<span data-testid="dots">Loading</span>} />);
    expect(view.getByTestId("dots").textContent).toBe("Loading");
  });
});

// The canvas is placed by the window of the image it holds, mapped through the view
// drawn, so pixels drawn for one view show where they belong in the next. Before,
// past the cover scale it filled the frame while it still held the whole fit image:
// the whole picture showed stretched over the frame until the zoomed frame came,
// which read as a zoom out before the zoom in.
describe("placement and the colour-assessment mat", () => {
  let canvasContext: PropertyDescriptor | undefined;
  let overlay: HTMLCanvasElement | null;
  let canvas: HTMLCanvasElement | null;
  const HALF: ImageWindow = { x: 0.25, y: 0.25, w: 0.5, h: 0.5 };
  const asksForWindows = () => {};

  interface PlacedProps {
    zoom: number | null;
    roi?: boolean;
    win?: ImageWindow | null;
    // The size of a buffer of the whole image, which a window buffer doesn't have.
    whole?: { w: number; h: number };
    fadeInCommit?: boolean;
    buffer?: number;
    assess?: boolean;
    onViewport?: (roi: ImageWindow | null, outW: number, outH: number) => void;
    onLayout?: (
      visible: { x: number; y: number; w: number; h: number },
      image: { x: number; y: number; w: number; h: number },
      frame: { w: number; h: number },
    ) => void;
  }

  // `fadeInCommit` starts a fade from this parent's layout effect, which runs after
  // the viewport's own in the same commit, as the develop renderer's does.
  function Placed({
    zoom,
    roi = true,
    win = null,
    whole,
    fadeInCommit = false,
    buffer = 1600,
    assess,
    onViewport,
    onLayout,
  }: PlacedProps) {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const fadeRef = useRef<HTMLCanvasElement>(null);
    useLayoutEffect(() => {
      overlay = fadeRef.current;
      canvas = canvasRef.current;
      if (fadeInCommit && canvas && overlay) snapshotCrossfade(canvas, overlay, 150);
    }, [fadeInCommit]);
    return (
      <ViewportImage
        canvasRef={canvasRef}
        fadeCanvasRef={fadeRef}
        bufferWidth={buffer}
        bufferHeight={buffer * 0.75}
        bufferWindow={win}
        imageWidth={whole?.w}
        imageHeight={whole?.h}
        zoom={zoom}
        onZoomChange={() => {}}
        onViewport={onViewport ?? (roi ? asksForWindows : undefined)}
        colorAssessment={assess}
        onLayout={onLayout}
      />
    );
  }

  beforeEach(() => {
    overlay = null;
    canvas = null;
    canvasContext = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, "getContext");
    Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
      configurable: true,
      value: () => ({ drawImage: () => {} }),
    });
    // The fade's CSS fallback, whose transition says a fade is running.
    Object.defineProperty(HTMLCanvasElement.prototype, "animate", { configurable: true, value: undefined });
  });

  afterEach(() => {
    Reflect.deleteProperty(HTMLCanvasElement.prototype, "animate");
    if (canvasContext) {
      Object.defineProperty(HTMLCanvasElement.prototype, "getContext", canvasContext);
    }
  });

  const fading = () => overlay?.style.transition === "opacity 150ms ease-out";

  function fadeNow() {
    if (!canvas || !overlay) throw new Error("not mounted");
    snapshotCrossfade(canvas, overlay, 150);
    advance(2 * FRAME_MS);
    expect(fading()).toBe(true);
  }

  it("keeps a whole-image buffer at the zoomed image rect past the cover scale", () => {
    const view = render(<Placed zoom={null} />);
    view.rerender(<Placed zoom={1} />);
    advance(200);

    expect(canvas?.style.width).toBe("1600px");
    expect(canvas?.style.transform).toBe("translate(-400px, -300px) scale(1)");
  });

  it("places a window buffer at its window under the view", () => {
    const view = render(<Placed zoom={null} />);
    view.rerender(<Placed zoom={1} win={HALF} buffer={1000} />);
    advance(200);

    // The window's 800×600 image px fill the frame from a 1000×750 buffer.
    expect(canvas?.style.transform).toBe("translate(0px, 0px) scale(0.8)");
  });

  // A crop of another shape made while zoomed in: the renderer draws only windows of
  // it, so no whole buffer brings the new shape. Placed by the shape of the last whole
  // buffer, the window showed stretched, and the next window asked for was too.
  it("takes the image's shape from the whole size a window buffer comes with", () => {
    const onLayout = vi.fn();
    const onViewport = vi.fn();
    const view = render(<Placed zoom={null} onLayout={onLayout} onViewport={onViewport} />);
    const cropped = { w: 1600, h: 1067 };
    view.rerender(
      <Placed zoom={1} win={HALF} buffer={1000} whole={cropped} onLayout={onLayout} onViewport={onViewport} />,
    );
    advance(200);

    const [visible, image] = onLayout.mock.lastCall ?? [];
    expect(image).toEqual({ x: -400, y: -233.5, w: 1600, h: 1067 });
    expect(visible).toEqual({ x: 0, y: 33.25, w: 800, h: 533.5 });
    const [roi] = onViewport.mock.lastCall ?? [];
    expect(roi.w * cropped.w).toBeCloseTo(FRAME.w);
    expect(roi.h * cropped.h).toBeCloseTo(FRAME.h);
  });

  it("shows a stale window buffer where it belongs at fit, keeping the fit scale", () => {
    const onLayout = vi.fn();
    const view = render(<Placed zoom={null} onLayout={onLayout} />);
    view.rerender(<Placed zoom={1} win={HALF} buffer={1000} onLayout={onLayout} />);
    view.rerender(<Placed zoom={null} win={HALF} buffer={1000} onLayout={onLayout} />);
    advance(200);

    expect(canvas?.style.transform).toBe("translate(200px, 150px) scale(0.4)");
    expect(onLayout).toHaveBeenLastCalledWith(
      { x: 200, y: 150, w: 400, h: 300 },
      { x: 0, y: 0, w: 800, h: 600 },
      { w: FRAME.w, h: FRAME.h },
    );
  });

  // The overlay is placed like the canvas and holds a copy of the same window, so a
  // view change moves both together; a frame of another window cuts the fade in the
  // develop renderer.
  it("keeps a fade running as the view moves, the overlay placed like the canvas", () => {
    const view = render(<Placed zoom={null} />);
    fadeNow();

    view.rerender(<Placed zoom={1} />);
    advance(FRAME_MS);

    expect(fading()).toBe(true);
    expect(overlay?.style.transform).toBe(canvas?.style.transform);
  });

  // The pixels on screen cover every view a zoom-in passes through, scaled up, so
  // the crisp window waits for the view to settle; a zoom-out's wider frame is
  // asked for at once, to cover the views it widens through.
  it("asks for a zoom-in's window only once it settles", () => {
    const onViewport = vi.fn();
    const view = render(<Placed zoom={null} onViewport={onViewport} />);
    view.rerender(<Placed zoom={1} onViewport={onViewport} />);
    expect(onViewport).toHaveBeenLastCalledWith(null, 0, 0);

    advance(200);
    expect(onViewport).toHaveBeenLastCalledWith(HALF, 800, 600);
  });

  it("asks again at the new device size when the pixel ratio changes", () => {
    const listeners = new Set<() => void>();
    vi.stubGlobal("matchMedia", () => ({
      addEventListener: (_: string, fn: () => void) => void listeners.add(fn),
      removeEventListener: (_: string, fn: () => void) => void listeners.delete(fn),
    }));
    const dpr = (value: number) =>
      Object.defineProperty(window, "devicePixelRatio", { configurable: true, value });
    try {
      dpr(1);
      const onViewport = vi.fn();
      render(<Placed zoom={1} onViewport={onViewport} />);
      advance(200);
      expect(onViewport.mock.lastCall?.slice(1)).toEqual([800, 600]);

      dpr(2);
      act(() => {
        for (const fn of [...listeners]) fn();
      });
      advance(200);
      expect(onViewport.mock.lastCall?.slice(1)).toEqual([1600, 1200]);
    } finally {
      Reflect.deleteProperty(window, "devicePixelRatio");
      vi.stubGlobal("matchMedia", undefined);
    }
  });

  it("asks for a zoom-out's whole image at once", () => {
    const onViewport = vi.fn();
    const view = render(<Placed zoom={1} onViewport={onViewport} />);
    expect(onViewport.mock.lastCall?.[0]).not.toBeNull();

    view.rerender(<Placed zoom={null} onViewport={onViewport} />);
    expect(onViewport).toHaveBeenLastCalledWith(null, 0, 0);
  });

  it("lets a fade run while the view keeps its layout", async () => {
    const view = render(<Placed zoom={null} roi={false} />);
    fadeNow();

    view.rerender(<Placed zoom={1} roi={false} />);
    expect(fading()).toBe(true);
    await act(async () => {
      view.rerender(<Placed zoom={1} roi={false} buffer={1200} fadeInCommit />);
    });
    advance(2 * FRAME_MS);

    expect(fading()).toBe(true);
  });

  it("reports the frame's size with the layout", () => {
    const onLayout = vi.fn();
    render(<Placed zoom={null} onLayout={onLayout} />);
    expect(onLayout).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.anything(),
      { w: FRAME.w, h: FRAME.h },
    );
  });

  // A canvas emptied for the next photo has no box to frame; the mat stayed at the
  // last photo's size around nothing.
  it("draws the mat only around a buffer that holds an image", () => {
    const view = render(<Placed zoom={null} assess />);
    const mat = () => view.container.querySelector<HTMLElement>("div[aria-hidden]");
    expect(mat()).not.toBeNull();

    view.rerender(<Placed zoom={null} assess buffer={0} />);
    expect(mat()).toBeNull();
  });

  it("draws the mat as wide as assessMatPx gives", () => {
    const view = render(<Placed zoom={null} assess />);
    const mat = view.container.querySelector<HTMLElement>("div[aria-hidden]");
    const border = assessMatPx(FRAME.w, FRAME.h, 0.045);
    expect(border).toBe(27);
    // Fit leaves room for the mat: 1600×1200 into 746×546 is a scale of 0.455, so
    // the image shows 728×546, 36 px in from the left.
    expect(mat?.style.left).toBe(`${36 - border}px`);
    expect(mat?.style.width).toBe(`${728 + 2 * border}px`);
  });
});
