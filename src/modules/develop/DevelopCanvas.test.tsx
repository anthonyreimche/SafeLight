// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// What an extension draws over the Develop canvas: an overlay in the
// develop-canvas-overlay slot draws again only when what it reads changes, not
// on every slider tick, and a canvas tool's overlay that throws is contained
// to its own notice. The renderer is a stand-in that re-renders the canvas on
// every params change, as a parent drawing it again for its own reasons does.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import type { CatalogPhoto } from "@/catalog/types";
import { DEFAULT_DEVELOP_PARAMS } from "@/catalog/types";
import { useDevelopOverlay } from "@/extensions/develop-host";
import { CALLBACK_FAILURE_LIMIT, forgetCallbackFailures, useCallbackFailures } from "@/extensions/guard";
import { registerPanel, registerProcessingStage, registerSlot, unregisterExtension } from "@/extensions/registry";
import { DockHost } from "@/extensions/dock";
import type { RenderBridge } from "@/rendering/render-bridge";
import { essentialStages } from "@/rendering/webgl/essential-stages.fixtures";
import { useDevelopStore } from "@/state/develop-store";
import { useSettings } from "@/state/settings-store";
import { useDevicePixelRatio } from "@/ui/use-device-pixel-ratio";
import { setCanvasTool, useCanvasToolStore } from "./canvas-tool";
import { DevelopCanvas } from "./DevelopCanvas";
import { developView, heldDevelopView, holdDevelopView } from "./develop-view";
import { switchPanelsOff } from "./panel-bypass";
import { setPickDrag, usePickDragStore } from "./pick-drag";
import { shownColour } from "./canvas-probe";


const probe = vi.hoisted(() => vi.fn<RenderBridge["probe"]>());
vi.mock("@/rendering/render-bridge", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/rendering/render-bridge")>();
  return { ...real, getRenderBridge: () => ({ probe }) };
});

// The viewport reads the pixel ratio once a render, and nothing else on the canvas
// does: its calls count the viewport's renders.
vi.mock("@/ui/use-device-pixel-ratio", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/ui/use-device-pixel-ratio")>();
  return { ...real, useDevicePixelRatio: vi.fn(real.useDevicePixelRatio) };
});

// What the stand-in renderer says of the load, set by a test before it draws the canvas.
const said = vi.hoisted(() => ({
  status: null as string | null,
  statusLoading: false,
  fullPending: false,
  renderStalled: false,
  adjustmentPending: false,
}));

vi.mock("@/hooks/use-develop-renderer", async () => {
  const { useDevelopStore: store } = await import("@/state/develop-store");
  // The same functions on every render, as the real renderer's are.
  const setViewport = () => {};
  const pictureCanvas = () => null;
  return {
    useDevelopRenderer: () => {
      store((s) => s.params);
      return {
        supported: true,
        availability: "ready",
        availabilityReason: null,
        ...said,
        overflowedStages: [],
        width: 1000,
        height: 750,
        bufferWindow: null,
        wholeWidth: 1000,
        wholeHeight: 750,
        bufferCrop: null,
        sourceWidth: 4000,
        sourceHeight: 3000,
        tier: "full",
        setViewport,
        pictureCanvas,
      };
    },
  };
});

const CROP_STAGE = essentialStages().find((s) => s.id === "safelight.crop.geometry")!;

const PHOTO = {
  id: "p",
  filename: "p.orf",
  relPath: "p.orf",
  folder: "",
  width: 4000,
  height: 3000,
  keywords: [],
  exif: {},
} as unknown as CatalogPhoto;

class FixedFrameObserver {
  private readonly cb: ResizeObserverCallback;
  constructor(cb: ResizeObserverCallback) {
    this.cb = cb;
  }
  observe(): void {
    this.cb([{ contentRect: { width: 1000, height: 800 } }] as never, this as never);
  }
  unobserve(): void {}
  disconnect(): void {}
}

let overlayRenders = 0;
function CountingOverlay() {
  useDevelopOverlay();
  overlayRenders++;
  return null;
}

const drag = () => {
  for (let i = 1; i <= 100; i++) act(() => useDevelopStore.getState().setParam("exposure", i / 100));
};

beforeEach(() => {
  Object.assign(said, { status: null, statusLoading: false, fullPending: false, renderStalled: false, adjustmentPending: false });
  vi.stubGlobal("ResizeObserver", FixedFrameObserver);
  useDevelopStore.setState({ photoId: PHOTO.id, params: DEFAULT_DEVELOP_PARAMS, paramBag: {} });
  overlayRenders = 0;
});

afterEach(() => {
  cleanup();
  useCanvasToolStore.setState({ held: null });
  unregisterExtension("acme.overlay");
  unregisterExtension("safelight.crop");
  vi.unstubAllGlobals();
});

describe("DevelopCanvas overlays", () => {
  it.each([
    ["without a geometry stage", false],
    ["with Crop & Straighten's geometry stage", true],
  ])("doesn't draw a canvas-overlay extension again on an Exposure drag, %s", (_label, geometry) => {
    if (geometry) registerProcessingStage("safelight.crop", CROP_STAGE);
    registerSlot("acme.overlay", { id: "acme.overlay.count", slot: "develop-canvas-overlay", component: CountingOverlay });
    render(<DevelopCanvas photo={PHOTO} zoom={null} onZoomChange={() => {}} />);
    const before = overlayRenders;
    expect(before).toBeGreaterThan(0);
    drag();
    expect(overlayRenders - before).toBe(0);
  });

  it("draws it again when the crop it maps through changes", () => {
    registerProcessingStage("safelight.crop", CROP_STAGE);
    registerSlot("acme.overlay", { id: "acme.overlay.count", slot: "develop-canvas-overlay", component: CountingOverlay });
    render(<DevelopCanvas photo={PHOTO} zoom={null} onZoomChange={() => {}} />);
    const before = overlayRenders;
    act(() => useDevelopStore.getState().setParam("crop", { x: 0.1, y: 0.1, width: 0.5, height: 0.5 }));
    expect(overlayRenders).toBeGreaterThan(before);
  });

  it("contains a canvas tool's overlay that throws to its own notice", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const Broken = (): null => {
      throw new Error("tool overlay blew up");
    };
    render(<DevelopCanvas photo={PHOTO} zoom={null} onZoomChange={() => {}} />);
    act(() => setCanvasTool("acme.tool", { overlay: Broken }));
    expect(screen.getByText('Canvas tool "acme.tool" crashed: tool overlay blew up')).toBeTruthy();
    error.mockRestore();
  });
});

// A held canvas tool has the canvas: an extension's overlay may not cover the
// tool's own (a crop box under another extension's picture of the photo), nor
// take the pointer from it.
describe("DevelopCanvas's canvas tool among canvas-overlay extensions", () => {
  const ExtOverlay = () => <div data-testid="ext-overlay" />;
  const ToolOverlay = () => <div data-testid="tool-overlay" />;

  /** The z-index `el` stacks at among the canvas's layers: that of its
   *  outermost ancestor carrying one, 0 without. */
  const stackLevel = (el: HTMLElement, root: HTMLElement): number => {
    let level = 0;
    for (let p: HTMLElement | null = el; p && p !== root; p = p.parentElement) {
      if (p.style.zIndex !== "") level = Number(p.style.zIndex);
    }
    return level;
  };

  beforeEach(() => {
    registerSlot("acme.overlay", { id: "acme.overlay.cover", slot: "develop-canvas-overlay", component: ExtOverlay });
  });

  it.each([
    ["that locks the view (crop mode)", false],
    ["that leaves zoom and pan (a brush)", true],
  ])("stacks the overlay of a tool %s above the canvas-overlay extensions", (_label, zoomable) => {
    const { container } = render(<DevelopCanvas photo={PHOTO} zoom={null} onZoomChange={() => {}} />);
    act(() => setCanvasTool("acme.tool", { overlay: ToolOverlay, zoomable }));
    const tool = screen.getByTestId("tool-overlay");
    const ext = screen.getByTestId("ext-overlay");
    expect(stackLevel(tool, container)).toBeGreaterThan(stackLevel(ext, container));
  });
});

// The viewport draws again only when what it is handed changes, not each time the
// canvas around it does.
describe("DevelopCanvas's viewport", () => {
  const viewportRenders = () => vi.mocked(useDevicePixelRatio).mock.calls.length;

  afterEach(() => {
    setPickDrag("acme.pick", null);
  });

  it("doesn't draw a canvas tool's overlay again on an Exposure drag", () => {
    let toolRenders = 0;
    const Tool = (): null => {
      toolRenders++;
      return null;
    };
    render(<DevelopCanvas photo={PHOTO} zoom={null} onZoomChange={() => {}} />);
    act(() => setCanvasTool("acme.tool", { overlay: Tool, zoomable: true }));
    const before = toolRenders;
    expect(before).toBeGreaterThan(0);
    drag();
    expect(toolRenders - before).toBe(0);
  });

  // #345: the brush's size changes mid-stroke from the mouse, without zooming.
  it("hands a Shift+wheel roll over the photo to the held brush instead of zooming", () => {
    const taken: string[] = [];
    const zoomed = vi.fn();
    const { container } = render(<DevelopCanvas photo={PHOTO} zoom={null} onZoomChange={zoomed} />);
    act(() =>
      setCanvasTool("acme.brush", {
        overlay: () => null,
        zoomable: true,
        wants: (action) => action.startsWith("brush."),
        onAction: (action) => {
          taken.push(action);
          return true;
        },
      }),
    );
    const canvas = container.querySelector("canvas");
    if (!canvas) throw new Error("no canvas");
    const roll = new WheelEvent("wheel", { deltaY: -100, shiftKey: true, bubbles: true, cancelable: true });
    zoomed.mockClear();
    act(() => {
      canvas.dispatchEvent(roll);
    });
    expect(taken).toEqual(["brush.larger"]);
    expect(roll.defaultPrevented).toBe(true);
    expect(zoomed).not.toHaveBeenCalled();
  });

  it("isn't drawn again on an Exposure drag while a pick-drag tool is held", () => {
    render(<DevelopCanvas photo={PHOTO} zoom={null} onZoomChange={() => {}} />);
    act(() => setPickDrag("acme.pick", { onPress: () => {} }));
    const before = viewportRenders();
    expect(before).toBeGreaterThan(0);
    drag();
    expect(viewportRenders() - before).toBe(0);
  });
});

// Dynamic mode measures the zoom in the photo's own pixels: the source the
// buffer is drawn from is a capped copy, `fullWidth` the decoded photo's width.
// The canvas buffer here is 1000 px wide, so at zoom 1 its scale on screen is the
// number of photo pixels each of its pixels stands for.
describe("DevelopCanvas's zoom in Dynamic mode", () => {
  const SOURCE = { width: 3072, height: 2048, fullWidth: 6000, fullHeight: 4000, native: true };
  const NO_SIZE = { width: 0, height: 0, fullWidth: 0, fullHeight: 0, native: false };
  const settingsBefore = useSettings.getState();

  function Host() {
    const [zoom, setZoom] = useState<number | null>(null);
    return <DevelopCanvas photo={PHOTO} zoom={zoom} onZoomChange={setZoom} />;
  }

  const shownScale = () => {
    const m = /scale\(([^,)]+)\)/.exec(document.querySelector("canvas")?.style.transform ?? "");
    if (!m) throw new Error("canvas not placed");
    return Number(m[1]);
  };

  afterEach(() => {
    useSettings.setState({
      developDynamicDetail: settingsBefore.developDynamicDetail,
      developOpenZoom: settingsBefore.developOpenZoom,
    });
    useDevelopStore.setState({ sourceSize: NO_SIZE });
  });

  it.each([
    ["off, whatever the sizes", false, SOURCE, 1],
    ["on, the photo larger than its source", true, SOURCE, 6000 / 3072],
    ["on, the source the photo's own size", true, { ...SOURCE, fullWidth: 3072, fullHeight: 2048 }, 1],
  ])("scales zoom 1 by the photo's pixels with Dynamic %s", (_label, dynamic, size, factor) => {
    useSettings.setState({ developDynamicDetail: dynamic });
    useDevelopStore.setState({ sourceSize: size });
    render(<DevelopCanvas photo={PHOTO} zoom={1} onZoomChange={() => {}} />);
    expect(shownScale()).toBeCloseTo(factor, 12);
  });

  // Only a photo native detail can reach is measured in its own pixels: anything
  // else would show 100% as an upscale of the source.
  it.each([
    ["a JPEG whose file is larger than its source", { ...PHOTO, filename: "p.jpg", relPath: "p.jpg" }, SOURCE],
    ["a RAW shown from its camera preview", PHOTO, { ...SOURCE, native: false }],
  ])("keeps the source's scale for %s", (_label, shown, size) => {
    useSettings.setState({ developDynamicDetail: true });
    useDevelopStore.setState({ sourceSize: size });
    render(<DevelopCanvas photo={shown} zoom={1} onZoomChange={() => {}} />);
    expect(shownScale()).toBe(1);
  });

  it("measures a RAW from its own decode in its own pixels", () => {
    useSettings.setState({ developDynamicDetail: true });
    useDevelopStore.setState({ sourceSize: SOURCE });
    render(<DevelopCanvas photo={PHOTO} zoom={1} onZoomChange={() => {}} />);
    expect(shownScale()).toBeCloseTo(6000 / 3072, 12);
  });

  // A magnifier draws the frame's pixels (captureRegion) and scales them by
  // zoomScale to match the zoom's 100%.
  it.each([
    ["the photo's pixels over the frame's in Dynamic mode", true, 6000 / 3072],
    ["1 at a fixed size", false, 1],
  ])("tells canvas overlays the zoom's scale: %s", (_label, dynamic, scale) => {
    let seen = 0;
    function ScaleOverlay() {
      seen = useDevelopOverlay().zoomScale;
      return null;
    }
    useSettings.setState({ developDynamicDetail: dynamic });
    useDevelopStore.setState({ sourceSize: SOURCE });
    registerSlot("acme.overlay", { id: "acme.overlay.scale", slot: "develop-canvas-overlay", component: ScaleOverlay });
    render(<DevelopCanvas photo={PHOTO} zoom={1} onZoomChange={() => {}} />);
    expect(seen).toBeCloseTo(scale, 12);
  });

  // 100% is one pixel per device pixel, as in other editors: on a screen scaled
  // 2x that is half a CSS pixel, of the photo in Dynamic mode and of the buffer
  // otherwise.
  it.each([
    ["the photo's pixels in Dynamic mode", true, 6000 / 3072 / 2],
    ["the buffer's pixels at a fixed size", false, 1 / 2],
  ])("measures %s against device pixels on a scaled screen", (_label, dynamic, factor) => {
    const before = Object.getOwnPropertyDescriptor(window, "devicePixelRatio");
    Object.defineProperty(window, "devicePixelRatio", { value: 2, configurable: true });
    try {
      useSettings.setState({ developDynamicDetail: dynamic });
      useDevelopStore.setState({ sourceSize: SOURCE });
      render(<DevelopCanvas photo={PHOTO} zoom={1} onZoomChange={() => {}} />);
      expect(shownScale()).toBeCloseTo(factor, 12);
    } finally {
      if (before) Object.defineProperty(window, "devicePixelRatio", before);
      else Reflect.deleteProperty(window, "devicePixelRatio");
    }
  });

  it("opens a photo at one photo pixel per CSS px when set to open at 100%", () => {
    useSettings.setState({ developDynamicDetail: true, developOpenZoom: "100" });
    useDevelopStore.setState({ sourceSize: SOURCE });
    render(<Host />);
    expect(shownScale()).toBeCloseTo(6000 / 3072, 12);
  });

  it("still does when the photo's full size comes after its first picture", () => {
    useSettings.setState({ developDynamicDetail: true, developOpenZoom: "100" });
    render(<Host />);
    expect(shownScale()).toBe(1);
    act(() => useDevelopStore.setState({ sourceSize: SOURCE }));
    expect(shownScale()).toBeCloseTo(6000 / 3072, 12);
  });
});

// An extension's pick-drag tool is called where nothing else would catch it, as a
// canvas tool is: a throw is contained to its own call, and a tool that keeps
// throwing is switched off and listed.
describe("DevelopCanvas's pick-drag tool", () => {
  const GREEN: [number, number, number] = [0.1, 0.7, 0.1];
  const frame = () => {
    const parent = document.querySelector("canvas")?.parentElement;
    if (!parent) throw new Error("no viewport frame");
    return parent;
  };
  const press = async () => {
    await act(async () => {
      fireEvent.pointerDown(frame(), { pointerId: 1, button: 0, clientX: 500, clientY: 400 });
    });
    await act(async () => {
      fireEvent.pointerUp(frame(), { pointerId: 1, button: 0, clientX: 500, clientY: 400 });
    });
  };

  beforeEach(() => {
    probe.mockReset();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    setPickDrag("ext.x", null);
    forgetCallbackFailures("ext.x");
    vi.restoreAllMocks();
  });

  it("still probes and hands on the colour when the tool's press throws, and switches that off", async () => {
    probe.mockResolvedValue(GREEN);
    const onDown = vi.fn();
    render(<DevelopCanvas photo={PHOTO} zoom={null} onZoomChange={() => {}} />);
    act(() =>
      setPickDrag("ext.x", {
        onPress: () => {
          throw new Error("press blew up");
        },
        onDown,
      }),
    );

    await press();
    expect(probe).toHaveBeenCalledTimes(1);
    expect(onDown).toHaveBeenCalledWith(shownColour(GREEN), expect.anything(), expect.anything());

    for (let i = 1; i < CALLBACK_FAILURE_LIMIT; i++) await press();
    expect(useCallbackFailures.getState()["ext.x"]).toMatchObject({ kind: "pick-drag press" });
  });

  // The frame's 1000 × 750 buffer sits 25 px down the 1000 × 800 view.
  it("hands each call the point as 0 to 1 across the frame the canvas holds too", async () => {
    probe.mockResolvedValue(GREEN);
    const onPress = vi.fn();
    const onDown = vi.fn();
    const onMove = vi.fn();
    render(<DevelopCanvas photo={PHOTO} zoom={null} onZoomChange={() => {}} />);
    act(() => setPickDrag("ext.x", { onPress, onDown, onMove }));

    await act(async () => {
      fireEvent.pointerDown(frame(), { pointerId: 1, button: 0, clientX: 250, clientY: 400 });
    });
    await act(async () => {
      fireEvent.pointerMove(frame(), { pointerId: 1, clientX: 750, clientY: 625 });
    });
    expect(onPress).toHaveBeenCalledWith({ x: 250, y: 375 }, { x: 0.25, y: 0.5 });
    expect(onDown).toHaveBeenCalledWith(shownColour(GREEN), { x: 250, y: 375 }, { x: 0.25, y: 0.5 });
    expect(onMove).toHaveBeenCalledWith({ x: 750, y: 600 }, { x: 0.75, y: 0.8 });
  });

  it("hands on nothing when the probe fails", async () => {
    probe.mockRejectedValue(new Error("worker gone"));
    const onDown = vi.fn();
    render(<DevelopCanvas photo={PHOTO} zoom={null} onZoomChange={() => {}} />);
    act(() => setPickDrag("ext.x", { onDown }));

    await press();
    expect(probe).toHaveBeenCalledTimes(1);
    expect(onDown).not.toHaveBeenCalled();
  });
});

// #366: HSL switched off by Panel Switches, its Target left armed. Working in
// Relight's panel lets the Target go, so a drag on the photo for Relight's
// lights writes nothing to HSL and it stays off.
describe("DevelopCanvas's pick-drag tool once another extension's panel is used", () => {
  const OFF_KEY = "panel-switches.off.core.hsl";
  const RelightPanel = () => (
    <button type="button" aria-label="Add light">
      +
    </button>
  );

  beforeEach(() => {
    probe.mockReset();
    probe.mockResolvedValue([0.1, 0.7, 0.1]);
    registerPanel("relight", {
      id: "relight.panel",
      title: "Relight",
      component: RelightPanel,
      defaultDock: { module: "develop", direction: "right" },
    });
    useDevelopStore.setState({ paramBag: { [OFF_KEY]: { params: { hsl: DEFAULT_DEVELOP_PARAMS.hsl }, paramBag: {} } } });
  });

  afterEach(() => {
    usePickDragStore.setState({ held: null });
    unregisterExtension("relight");
  });

  it("never reaches the armed tool, so HSL stays off", async () => {
    const onMove = vi.fn((_: unknown) => {
      const { hsl } = useDevelopStore.getState().params;
      useDevelopStore.getState().setParam("hsl", { ...hsl, saturation: { ...hsl.saturation, red: 40 } });
    });
    render(
      <DockHost module="develop">
        <DevelopCanvas photo={PHOTO} zoom={null} onZoomChange={() => {}} />
      </DockHost>,
    );
    act(() => setPickDrag("hsl", { onDown: () => {}, onMove, onUp: () => {} }));

    fireEvent.pointerDown(screen.getByRole("button", { name: "Add light" }));
    const frame = document.querySelector("canvas")!.parentElement!;
    await act(async () => {
      fireEvent.pointerDown(frame, { pointerId: 1, button: 0, clientX: 300, clientY: 400 });
    });
    await act(async () => {
      fireEvent.pointerMove(frame, { pointerId: 1, clientX: 600, clientY: 400 });
    });
    await act(async () => {
      fireEvent.pointerUp(frame, { pointerId: 1, button: 0, clientX: 600, clientY: 400 });
    });

    expect(onMove).not.toHaveBeenCalled();
    const { params, paramBag } = useDevelopStore.getState();
    expect(params.hsl).toEqual(DEFAULT_DEVELOP_PARAMS.hsl);
    expect(switchPanelsOff({ params, paramBag }, ["core.hsl"], 5000).taken).toEqual({ params: {}, paramBag: {} });
    expect(paramBag[OFF_KEY]).toBeDefined();
  });
});

// A RAW's full decode takes seconds after its preview shows, and a stage's program can
// take as long to build: a thin bar along the top of the frame says the picture is
// still coming, once the wait has lasted long enough to matter.
describe("DevelopCanvas's loading bar", () => {
  const bar = () => screen.queryByRole("progressbar", { name: "Loading the full image" });
  /** Draws the canvas again, as the renderer does when what it says changes. */
  const redraw = () => act(() => useDevelopStore.getState().setParam("exposure", Math.random()));

  afterEach(() => {
    vi.useRealTimers();
  });

  it("shows once the full image has been coming for 300 ms, fading in, and goes when it lands", () => {
    vi.useFakeTimers();
    said.fullPending = true;
    render(<DevelopCanvas photo={PHOTO} zoom={null} onZoomChange={() => {}} />);
    act(() => vi.advanceTimersByTime(299));
    expect(bar()).toBeNull();
    act(() => vi.advanceTimersByTime(1));
    expect(bar()).not.toBeNull();
    expect(bar()?.className).toContain("sl-enter-fade");

    said.fullPending = false;
    redraw();
    expect(bar()).toBeNull();
  });

  it("shows at once for a render that has stalled, which has waited already", () => {
    said.renderStalled = true;
    render(<DevelopCanvas photo={PHOTO} zoom={null} onZoomChange={() => {}} />);
    expect(bar()).not.toBeNull();

    said.renderStalled = false;
    redraw();
    expect(bar()).toBeNull();
  });

  it("says an adjustment is getting ready once that has lasted 300 ms, and goes when it shows", () => {
    const ready = () => screen.queryByRole("progressbar", { name: "Getting the adjustment ready" });
    vi.useFakeTimers();
    said.adjustmentPending = true;
    render(<DevelopCanvas photo={PHOTO} zoom={null} onZoomChange={() => {}} />);
    act(() => vi.advanceTimersByTime(299));
    expect(ready()).toBeNull();
    act(() => vi.advanceTimersByTime(1));
    expect(ready()).not.toBeNull();

    said.adjustmentPending = false;
    redraw();
    expect(screen.queryByRole("progressbar")).toBeNull();
  });

  it("shows nothing while nothing is coming", () => {
    vi.useFakeTimers();
    render(<DevelopCanvas photo={PHOTO} zoom={null} onZoomChange={() => {}} />);
    act(() => vi.advanceTimersByTime(5000));
    expect(bar()).toBeNull();
  });

  it("says Loading with stepping dots", () => {
    said.status = "Loading…";
    said.statusLoading = true;
    const { container } = render(<DevelopCanvas photo={PHOTO} zoom={null} onZoomChange={() => {}} />);
    expect(container.querySelector(".sl-dots")).not.toBeNull();
    expect(screen.getByText("Loading")).toBeTruthy();
  });
});

// The canvas is built anew per photo, so a tool held while browsing shows at once on
// each; one taken up on this photo fades in.
describe("DevelopCanvas's canvas tool overlay", () => {
  const ToolOverlay = () => <div data-testid="tool-overlay" />;
  const layer = () => screen.getByTestId("tool-overlay").closest(".absolute.inset-0");

  it("fades in a tool taken up on the open photo", () => {
    render(<DevelopCanvas photo={PHOTO} zoom={null} onZoomChange={() => {}} />);
    act(() => setCanvasTool("acme.tool", { overlay: ToolOverlay }));
    expect(layer()?.className).toContain("sl-enter-fade");
  });

  it("shows a tool already held as the photo opens at once", () => {
    act(() => setCanvasTool("acme.tool", { overlay: ToolOverlay }));
    render(<DevelopCanvas photo={PHOTO} zoom={null} onZoomChange={() => {}} />);
    expect(layer()?.className).not.toContain("sl-enter-fade");
  });
});

// Keeping a catalogue on this computer opens the project again, and with it the photo
// open in Develop: it comes back at the zoom and position it showed.
describe("DevelopCanvas's view held over a reopen", () => {
  function Zoomed({ start }: { start: number | null }) {
    const [zoom, setZoom] = useState<number | null>(start);
    return <DevelopCanvas photo={PHOTO} zoom={zoom} onZoomChange={setZoom} />;
  }

  afterEach(() => holdDevelopView(null));

  it("reports a fitted view without a centre", () => {
    render(<Zoomed start={null} />);

    expect(developView()).toEqual({ photoId: "p", zoom: null, centre: null });
  });

  it("reports nothing once the canvas is gone", () => {
    const view = render(<Zoomed start={null} />);
    view.unmount();

    expect(developView()).toBeNull();
  });

  it("opens the photo at the view held for it, which is then let go", () => {
    holdDevelopView({ photoId: "p", zoom: 2, centre: { x: 0.3, y: 0.4 } });

    render(<Zoomed start={null} />);

    const view = developView();
    expect(view?.zoom).toBe(2);
    expect(view?.centre?.x).toBeCloseTo(0.3, 3);
    expect(view?.centre?.y).toBeCloseTo(0.4, 3);
    expect(heldDevelopView("p")).toBeNull();
  });

  it("lets a view held for another photo go unused", () => {
    holdDevelopView({ photoId: "q", zoom: 2, centre: { x: 0.3, y: 0.4 } });

    render(<Zoomed start={null} />);

    expect(developView()?.zoom).toBeNull();
    expect(heldDevelopView("q")).toBeNull();
  });
});
