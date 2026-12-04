// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The handles an overlay draws on the photo (api.develop.HandleDot,
// HandleLine, HandleRing): one look and one grab size for every on-image
// tool, lit under the pointer, giving way to a held pick-drag tool.

import { act, fireEvent, render } from "@testing-library/react";
import type { ReactElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { clearExtensionCursors, registerCursor, resolveCursorCss } from "@/state/cursor-store";
import { usePickDragStore } from "./pick-drag";
import { HANDLE_GRAB, HANDLE_RING_GRAB, HandleDot, HandleLine, HandleRing } from "./OverlayHandles";

const draw = (handle: ReactElement) => render(<svg>{handle}</svg>).container;

const grabOf = (container: HTMLElement) => container.querySelector("[data-handle-grab]");
const marks = (container: HTMLElement, tag: string) =>
  [...container.querySelectorAll(`${tag}:not([data-handle-grab])`)];

afterEach(() => {
  usePickDragStore.setState({ held: null });
  clearExtensionCursors("acme.cursors");
});

describe("HandleDot", () => {
  it("draws a light dot on a dark halo at the point, dimmed at rest", () => {
    const [halo, dot] = marks(draw(<HandleDot at={{ x: 40, y: 30 }} />), "circle");
    expect(halo.getAttribute("cx")).toBe("40");
    expect(halo.getAttribute("cy")).toBe("30");
    expect(Number(halo.getAttribute("r"))).toBeGreaterThan(Number(dot.getAttribute("r")));
    expect(halo.getAttribute("fill")).toBe("rgba(0,0,0,0.75)");
    expect(dot.getAttribute("fill")).toBe("rgba(255,255,255,0.6)");
  });

  it("is full white while hot or selected", () => {
    expect(marks(draw(<HandleDot at={{ x: 0, y: 0 }} hot />), "circle")[1].getAttribute("fill")).toBe("#fff");
    expect(marks(draw(<HandleDot at={{ x: 0, y: 0 }} selected />), "circle")[1].getAttribute("fill")).toBe("#fff");
  });

  it("is only a mark, taking no pointer, without onPointerDown", () => {
    const container = draw(<HandleDot at={{ x: 0, y: 0 }} />);
    expect(grabOf(container)).toBeNull();
    for (const mark of marks(container, "circle")) expect(mark.getAttribute("pointer-events")).toBe("none");
  });

  it("takes a press within the standard grab radius, with the move cursor by default", () => {
    const onPointerDown = vi.fn();
    const grab = grabOf(draw(<HandleDot at={{ x: 40, y: 30 }} onPointerDown={onPointerDown} />))!;
    expect(grab.getAttribute("r")).toBe(String(HANDLE_GRAB));
    expect(grab.getAttribute("pointer-events")).toBe("all");
    expect((grab as SVGElement).style.cursor).toBe(resolveCursorCss("crop-move"));
    fireEvent.pointerDown(grab);
    expect(onPointerDown).toHaveBeenCalledTimes(1);
  });

  it("hands the rest of a drag's events and extra attributes to the grab", () => {
    const onPointerMove = vi.fn();
    const onPointerUp = vi.fn();
    const grab = grabOf(
      draw(<HandleDot at={{ x: 0, y: 0 }} onPointerDown={() => {}} onPointerMove={onPointerMove} onPointerUp={onPointerUp} data-cp-point={2} />),
    )!;
    expect(grab.getAttribute("data-cp-point")).toBe("2");
    fireEvent.pointerMove(grab);
    fireEvent.pointerUp(grab);
    expect(onPointerMove).toHaveBeenCalledTimes(1);
    expect(onPointerUp).toHaveBeenCalledTimes(1);
  });

  it("lights itself under the pointer, and still tells you", () => {
    const onPointerEnter = vi.fn();
    const onPointerLeave = vi.fn();
    const container = draw(<HandleDot at={{ x: 0, y: 0 }} onPointerDown={() => {}} onPointerEnter={onPointerEnter} onPointerLeave={onPointerLeave} />);
    const grab = grabOf(container)!;
    fireEvent.pointerEnter(grab);
    expect(marks(container, "circle")[1].getAttribute("fill")).toBe("#fff");
    fireEvent.pointerLeave(grab);
    expect(marks(container, "circle")[1].getAttribute("fill")).toBe("rgba(255,255,255,0.6)");
    expect(onPointerEnter).toHaveBeenCalledTimes(1);
    expect(onPointerLeave).toHaveBeenCalledTimes(1);
  });

  it("lights under the pointer whether or not it is being dragged, as hot={dragging} passes", () => {
    const container = draw(<HandleDot at={{ x: 0, y: 0 }} hot={false} onPointerDown={() => {}} />);
    fireEvent.pointerEnter(grabOf(container)!);
    expect(marks(container, "circle")[1].getAttribute("fill")).toBe("#fff");
  });

  it("stays lit while hot with the pointer elsewhere", () => {
    const container = draw(<HandleDot at={{ x: 0, y: 0 }} hot onPointerDown={() => {}} />);
    fireEvent.pointerEnter(grabOf(container)!);
    fireEvent.pointerLeave(grabOf(container)!);
    expect(marks(container, "circle")[1].getAttribute("fill")).toBe("#fff");
  });

  it("carries a tooltip on the grab", () => {
    const grab = grabOf(draw(<HandleDot at={{ x: 0, y: 0 }} onPointerDown={() => {}} title="Drag to move the point" />))!;
    expect(grab.querySelector("title")?.textContent).toBe("Drag to move the point");
  });

  it("takes a cursor token, following a cursor theme that restyles it", () => {
    const container = draw(<HandleDot at={{ x: 0, y: 0 }} onPointerDown={() => {}} cursor="crop-rotate" />);
    expect((grabOf(container) as SVGElement).style.cursor).toBe(resolveCursorCss("crop-rotate"));
    act(() => registerCursor("acme.cursors", { id: "crop-rotate", css: "alias" }));
    expect((grabOf(container) as SVGElement).style.cursor).toBe("alias");
  });

  it("gives way to a held pick-drag tool, so a press there picks", () => {
    const container = draw(<HandleDot at={{ x: 0, y: 0 }} onPointerDown={() => {}} />);
    act(() => usePickDragStore.setState({ held: { owner: "acme.wb", tool: {} } }));
    expect(grabOf(container)!.getAttribute("pointer-events")).toBe("none");
  });
});

describe("HandleLine", () => {
  it("draws a light line on a dark one between its ends, rounded", () => {
    const [halo, line] = marks(draw(<HandleLine from={{ x: 1, y: 2 }} to={{ x: 30, y: 40 }} />), "line");
    for (const l of [halo, line]) {
      expect([l.getAttribute("x1"), l.getAttribute("y1"), l.getAttribute("x2"), l.getAttribute("y2")]).toEqual(["1", "2", "30", "40"]);
      expect(l.getAttribute("stroke-linecap")).toBe("round");
      expect(l.getAttribute("pointer-events")).toBe("none");
    }
    expect(halo.getAttribute("stroke")).toBe("rgba(0,0,0,0.75)");
    expect(halo.getAttribute("stroke-width")).toBe("3");
    expect(line.getAttribute("stroke")).toBe("rgba(255,255,255,0.85)");
    expect(line.getAttribute("stroke-width")).toBe("1");
  });

  it("thickens while hot and is full white while selected", () => {
    const [halo, line] = marks(draw(<HandleLine from={{ x: 0, y: 0 }} to={{ x: 9, y: 9 }} hot />), "line");
    expect(halo.getAttribute("stroke-width")).toBe("4");
    expect(line.getAttribute("stroke-width")).toBe("2");
    expect(line.getAttribute("stroke")).toBe("#fff");
    const [, chosen] = marks(draw(<HandleLine from={{ x: 0, y: 0 }} to={{ x: 9, y: 9 }} selected />), "line");
    expect(chosen.getAttribute("stroke")).toBe("#fff");
    expect(chosen.getAttribute("stroke-width")).toBe("1");
  });

  it("takes a press along its length within the grab radius", () => {
    const onPointerDown = vi.fn();
    const grab = grabOf(draw(<HandleLine from={{ x: 0, y: 0 }} to={{ x: 9, y: 9 }} onPointerDown={onPointerDown} />))!;
    expect(grab.tagName).toBe("line");
    expect(grab.getAttribute("stroke-width")).toBe(String(2 * HANDLE_GRAB));
    expect(grab.getAttribute("pointer-events")).toBe("stroke");
    expect((grab as SVGElement).style.cursor).toBe(resolveCursorCss("crop-move"));
    fireEvent.pointerDown(grab);
    expect(onPointerDown).toHaveBeenCalledTimes(1);
  });
});

describe("HandleRing", () => {
  it("draws a light ring on a dark one around the point", () => {
    const [halo, ring] = marks(draw(<HandleRing at={{ x: 50, y: 60 }} radius={25} />), "circle");
    for (const c of [halo, ring]) {
      expect([c.getAttribute("cx"), c.getAttribute("cy"), c.getAttribute("r")]).toEqual(["50", "60", "25"]);
      expect(c.getAttribute("fill")).toBe("none");
    }
    expect(halo.getAttribute("stroke")).toBe("rgba(0,0,0,0.75)");
    expect(ring.getAttribute("stroke")).toBe("rgba(255,255,255,0.85)");
  });

  it("draws a radius below zero as none rather than an invalid ring", () => {
    const container = draw(<HandleRing at={{ x: 5, y: 5 }} radius={-3} onPointerDown={() => {}} />);
    for (const c of container.querySelectorAll("circle")) expect(c.getAttribute("r")).toBe("0");
  });

  it("takes a press on the ring only, not inside it, with the resize cursor by default", () => {
    const grab = grabOf(draw(<HandleRing at={{ x: 50, y: 60 }} radius={25} onPointerDown={() => {}} />))!;
    expect(grab.getAttribute("fill")).toBe("none");
    expect(grab.getAttribute("pointer-events")).toBe("stroke");
    expect(grab.getAttribute("stroke-width")).toBe(String(2 * HANDLE_RING_GRAB));
    expect((grab as SVGElement).style.cursor).toBe(resolveCursorCss("crop-resize-ew"));
  });
});
