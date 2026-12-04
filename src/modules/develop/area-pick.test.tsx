// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// An extension's area pick: a rectangle dragged on the frame, or a click,
// handed over as 0 to 1 across the frame the canvas holds. It holds the canvas
// tool while it waits, so it takes turns with every other on-image tool, and
// each pick ends in exactly one of onPick or onCancel unless its owner lets it
// go.

import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { DevelopOverlayProvider, type DevelopOverlayState } from "@/extensions/develop-host";
import { CALLBACK_FAILURE_LIMIT, forgetCallbackFailures, useCallbackFailures } from "@/extensions/guard";
import { unregisterExtension } from "@/extensions/registry";
import { resolveCursorCss } from "@/state/cursor-store";
import type { AreaPick } from "./area-pick";
import { setAreaPick } from "./AreaPickOverlay";
import { escapeCanvasTool, setCanvasTool, useCanvasToolStore } from "./canvas-tool";
import { setPickDrag, usePickDragStore } from "./pick-drag";

// The buffer's pixels sit 25 px down a 1000 × 800 frame, 1000 × 750 px.
const SHOWN = { x: 0, y: 25, w: 1000, h: 750 };

const overlayState = (rect: DevelopOverlayState["rect"]): DevelopOverlayState => ({
  rect,
  imageRect: rect,
  nonce: 1,
  toScreen: null,
  toImage: null,
  radiusToScreen: null,
  radiusToImage: null,
  region: null,
  imageAspect: 4 / 3,
  zoomScale: 1,
});

const held = () => useCanvasToolStore.getState().held;

/** Draws the held tool's overlay as the canvas does, and hands back its
 *  surface: placed over the buffer's pixels, its own box at the client origin
 *  under jsdom, so a client point is a point on the surface. */
function drawOverlay(rect: DevelopOverlayState["rect"] = SHOWN) {
  const tool = held()?.tool;
  if (!tool) throw new Error("no canvas tool held");
  const Overlay = tool.overlay;
  const { container } = render(
    <DevelopOverlayProvider value={overlayState(rect)}>
      <Overlay rect={SHOWN} />
    </DevelopOverlayProvider>,
  );
  return container;
}

const surfaceOf = (container: HTMLElement) => {
  const el = container.querySelector<HTMLElement>("[data-area-pick]");
  if (!el) throw new Error("no area-pick surface");
  return el;
};

function dragOn(el: HTMLElement, from: [number, number], to: [number, number]) {
  fireEvent.pointerDown(el, { pointerId: 1, button: 0, clientX: from[0], clientY: from[1] });
  fireEvent.pointerMove(el, { pointerId: 1, clientX: to[0], clientY: to[1] });
  fireEvent.pointerUp(el, { pointerId: 1, button: 0, clientX: to[0], clientY: to[1] });
}

const pick = (over: Partial<AreaPick> = {}): AreaPick => ({ onPick: vi.fn(), onCancel: vi.fn(), ...over });

afterEach(() => {
  cleanup();
  setAreaPick("ext.a", null);
  setAreaPick("ext.b", null);
  useCanvasToolStore.setState({ held: null });
  usePickDragStore.setState({ held: null });
  forgetCallbackFailures("ext.a");
  vi.restoreAllMocks();
});

describe("setAreaPick", () => {
  it("holds the canvas tool for its owner, with zoom and pan left to the canvas", () => {
    setAreaPick("ext.a", pick());
    expect(held()?.owner).toBe("ext.a");
    expect(held()?.tool.zoomable).toBe(true);
  });

  it("lets an armed pick-drag tool go, as any canvas tool does", () => {
    setPickDrag("ext.b", { onPress: () => {} });
    setAreaPick("ext.a", pick());
    expect(usePickDragStore.getState().held).toBeNull();
  });

  it("hands a dragged rectangle over as 0 to 1 across the frame, its corners in order, and lets go", () => {
    const p = pick();
    setAreaPick("ext.a", p);
    const surface = surfaceOf(drawOverlay());
    act(() => dragOn(surface, [800, 600], [200, 150]));
    expect(p.onPick).toHaveBeenCalledTimes(1);
    expect(p.onPick).toHaveBeenCalledWith({ x0: 0.2, y0: 0.2, x1: 0.8, y1: 0.8 });
    expect(p.onCancel).not.toHaveBeenCalled();
    expect(held()).toBeNull();
  });

  it("hands a press that moves less than 4 px over as the point pressed", () => {
    const p = pick();
    setAreaPick("ext.a", p);
    const surface = surfaceOf(drawOverlay());
    act(() => dragOn(surface, [500, 375], [502, 377]));
    expect(p.onPick).toHaveBeenCalledWith({ x: 0.5, y: 0.5 });
  });

  it("keeps a drag past the frame's edge on the frame", () => {
    const p = pick();
    setAreaPick("ext.a", p);
    const surface = surfaceOf(drawOverlay());
    act(() => dragOn(surface, [500, 375], [1400, -100]));
    expect(p.onPick).toHaveBeenCalledWith({ x0: 0.5, y0: 0, x1: 1, y1: 0.5 });
  });

  it("measures across the pixels the canvas holds, the zoomed window included", () => {
    const p = pick();
    setAreaPick("ext.a", p);
    const surface = surfaceOf(drawOverlay({ x: 0, y: 0, w: 1000, h: 800 }));
    act(() => dragOn(surface, [250, 200], [250, 200]));
    expect(p.onPick).toHaveBeenCalledWith({ x: 0.25, y: 0.25 });
  });

  it("covers only the frame, in the pick cursor, and draws the box being dragged in the accent", () => {
    setAreaPick("ext.a", pick());
    const surface = surfaceOf(drawOverlay());
    expect(surface.style.left).toBe("0px");
    expect(surface.style.top).toBe("25px");
    expect(surface.style.width).toBe("1000px");
    expect(surface.style.height).toBe("750px");
    expect(surface.style.cursor).toBe(resolveCursorCss("pick"));
    // Pan and zoom take the pointer through it while a gesture key is held.
    expect(surface.style.pointerEvents).toBe("");
    act(() => {
      fireEvent.pointerDown(surface, { pointerId: 1, button: 0, clientX: 100, clientY: 75 });
      fireEvent.pointerMove(surface, { pointerId: 1, clientX: 600, clientY: 375 });
    });
    const box = surface.firstElementChild as HTMLElement | null;
    expect(box?.className).toContain("border-accent");
    expect(box?.style.left).toBe("100px");
    expect(box?.style.top).toBe("75px");
    expect(box?.style.width).toBe("500px");
    expect(box?.style.height).toBe("300px");
  });

  it("keeps a drag from selecting text, until it ends or the surface goes", () => {
    setAreaPick("ext.a", pick());
    const surface = surfaceOf(drawOverlay());
    const selectStart = () => {
      const e = new Event("selectstart", { bubbles: true, cancelable: true });
      document.body.dispatchEvent(e);
      return e.defaultPrevented;
    };
    act(() => {
      fireEvent.pointerDown(surface, { pointerId: 1, button: 0, clientX: 100, clientY: 75 });
    });
    expect(selectStart()).toBe(true);
    act(() => {
      fireEvent.pointerCancel(surface, { pointerId: 1 });
    });
    expect(selectStart()).toBe(false);

    act(() => {
      fireEvent.pointerDown(surface, { pointerId: 1, button: 0, clientX: 100, clientY: 75 });
    });
    cleanup();
    expect(selectStart()).toBe(false);
  });

  it("starts nothing on a button other than the first", () => {
    const p = pick();
    setAreaPick("ext.a", p);
    const surface = surfaceOf(drawOverlay());
    act(() => {
      fireEvent.pointerDown(surface, { pointerId: 1, button: 2, clientX: 100, clientY: 75 });
      fireEvent.pointerUp(surface, { pointerId: 1, button: 2, clientX: 100, clientY: 75 });
    });
    expect(p.onPick).not.toHaveBeenCalled();
    expect(held()?.owner).toBe("ext.a");
  });

  it("is cancelled by Escape", () => {
    const p = pick();
    setAreaPick("ext.a", p);
    expect(escapeCanvasTool()).toBe(true);
    expect(p.onCancel).toHaveBeenCalledTimes(1);
    expect(held()).toBeNull();
  });

  it.each([
    ["another extension's canvas tool", () => setCanvasTool("ext.b", { overlay: () => null })],
    ["a pick-drag tool", () => setPickDrag("ext.b", { onPress: () => {} })],
    ["another area pick", () => setAreaPick("ext.b", pick())],
    ["its owner's next area pick", () => setAreaPick("ext.a", pick())],
    ["its owner's own canvas tool", () => setCanvasTool("ext.a", { overlay: () => null })],
  ])("is cancelled when %s takes the canvas", (_label, take) => {
    const p = pick();
    setAreaPick("ext.a", p);
    take();
    expect(p.onCancel).toHaveBeenCalledTimes(1);
    expect(p.onPick).not.toHaveBeenCalled();
  });

  it("lets go of its owner's pick only, without cancelling it", () => {
    const p = pick();
    setAreaPick("ext.a", p);
    setAreaPick("ext.b", null);
    expect(held()?.owner).toBe("ext.a");
    setAreaPick("ext.a", null);
    expect(held()).toBeNull();
    expect(p.onCancel).not.toHaveBeenCalled();
  });

  it("leaves its owner's own canvas tool be when it has no pick waiting", () => {
    const tool = { overlay: () => null };
    setCanvasTool("ext.a", tool);
    setAreaPick("ext.a", null);
    expect(held()?.tool).toBe(tool);
  });

  it("drops the pick of an extension that stops, telling it nothing", () => {
    const p = pick();
    setAreaPick("ext.a", p);
    unregisterExtension("ext.a");
    expect(held()).toBeNull();
    expect(p.onCancel).not.toHaveBeenCalled();
  });

  it("contains an onPick that throws, and switches it off after it keeps throwing", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const onPick = () => {
      throw new Error("pick blew up");
    };
    for (let i = 0; i < CALLBACK_FAILURE_LIMIT; i++) {
      setAreaPick("ext.a", { onPick });
      const surface = surfaceOf(drawOverlay());
      act(() => dragOn(surface, [500, 375], [500, 375]));
      expect(held()).toBeNull();
      cleanup();
    }
    expect(useCallbackFailures.getState()["ext.a"]).toMatchObject({ kind: "area pick" });
  });
});
