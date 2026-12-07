// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The handles an overlay draws on the photo (api.develop.HandleDot,
// HandleLine, HandleRing): one look and one grab size for every on-image
// tool, drawn in the theme's colours, lit under the pointer, giving way to a
// held pick-drag tool.

import { act, fireEvent, render } from "@testing-library/react";
import type { ReactElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { clearExtensionCursors, registerCursor, resolveCursorCss } from "@/state/cursor-store";
import { ownsKey } from "@/state/keybindings-store";
import { usePickDragStore } from "./pick-drag";
import { HANDLE_GRAB, HANDLE_RING_GRAB, HandleDot, HandleLabel, HandleLine, HandleRing, HandleShape } from "./OverlayHandles";

const draw = (handle: ReactElement) => render(<svg>{handle}</svg>).container;

const grabOf = (container: HTMLElement) => container.querySelector("[data-handle-grab]");
const marks = (container: HTMLElement, tag: string) =>
  [...container.querySelectorAll(`${tag}:not([data-handle-grab])`)];

// The theme's text colour on its base surface: the pair every theme keeps far
// apart, so the mark reads over any photo and follows the theme.
const MARK = "var(--color-text-primary)";
const HALO = "var(--color-surface-0)";
const paint = (el: Element) => (el as SVGElement).style;
const LITERAL_COLOUR = /#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(|\bwhite\b|\bblack\b/i;

afterEach(() => {
  usePickDragStore.setState({ held: null });
  clearExtensionCursors("acme.cursors");
});

describe("HandleDot", () => {
  it("draws the theme's text colour on a halo of its base surface at the point, dimmed at rest", () => {
    const [halo, dot] = marks(draw(<HandleDot at={{ x: 40, y: 30 }} />), "circle");
    expect(halo.getAttribute("cx")).toBe("40");
    expect(halo.getAttribute("cy")).toBe("30");
    expect(Number(halo.getAttribute("r"))).toBeGreaterThan(Number(dot.getAttribute("r")));
    expect(paint(halo).fill).toBe(HALO);
    expect(paint(dot).fill).toBe(MARK);
    expect(paint(dot).fillOpacity).toBe("0.6");
  });

  it("is at full strength while hot or selected", () => {
    expect(paint(marks(draw(<HandleDot at={{ x: 0, y: 0 }} hot />), "circle")[1]).fillOpacity).toBe("1");
    expect(paint(marks(draw(<HandleDot at={{ x: 0, y: 0 }} selected />), "circle")[1]).fillOpacity).toBe("1");
  });

  it("draws with no colour of its own, only the theme's", () => {
    for (const props of [{}, { hot: true }, { selected: true }]) {
      const container = draw(<HandleDot at={{ x: 0, y: 0 }} onPointerDown={() => {}} {...props} />);
      expect(container.innerHTML).not.toMatch(LITERAL_COLOUR);
    }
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
    expect(paint(marks(container, "circle")[1]).fillOpacity).toBe("1");
    fireEvent.pointerLeave(grab);
    expect(paint(marks(container, "circle")[1]).fillOpacity).toBe("0.6");
    expect(onPointerEnter).toHaveBeenCalledTimes(1);
    expect(onPointerLeave).toHaveBeenCalledTimes(1);
  });

  it("lights under the pointer whether or not it is being dragged, as hot={dragging} passes", () => {
    const container = draw(<HandleDot at={{ x: 0, y: 0 }} hot={false} onPointerDown={() => {}} />);
    fireEvent.pointerEnter(grabOf(container)!);
    expect(paint(marks(container, "circle")[1]).fillOpacity).toBe("1");
  });

  it("stays lit while hot with the pointer elsewhere", () => {
    const container = draw(<HandleDot at={{ x: 0, y: 0 }} hot onPointerDown={() => {}} />);
    fireEvent.pointerEnter(grabOf(container)!);
    fireEvent.pointerLeave(grabOf(container)!);
    expect(paint(marks(container, "circle")[1]).fillOpacity).toBe("1");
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

  it("shows a swatch's colour inside a ring of the mark on the halo, the ring dimmed at rest", () => {
    const [halo, swatch] = marks(draw(<HandleDot at={{ x: 40, y: 30 }} swatch="rgb(255, 200, 120)" />), "circle");
    expect(paint(halo).fill).toBe(HALO);
    expect(Number(halo.getAttribute("r"))).toBeGreaterThan(Number(swatch.getAttribute("r")));
    expect([swatch.getAttribute("cx"), swatch.getAttribute("cy")]).toEqual(["40", "30"]);
    expect(paint(swatch).fill).toBe("rgb(255, 200, 120)");
    expect(paint(swatch).stroke).toBe(MARK);
    expect(paint(swatch).strokeOpacity).toBe("0.6");
    const [, chosen] = marks(draw(<HandleDot at={{ x: 0, y: 0 }} swatch="red" selected />), "circle");
    expect(paint(chosen).strokeOpacity).toBe("1");
  });

  it("draws a remove glyph as a cross of the mark on a halo disc, not a dot", () => {
    const container = draw(<HandleDot at={{ x: 40, y: 30 }} glyph="remove" onPointerDown={() => {}} />);
    const [disc] = marks(container, "circle");
    expect(paint(disc).fill).toBe(HALO);
    expect(marks(container, "circle")).toHaveLength(1);
    const cross = marks(container, "path")[0];
    expect(paint(cross).stroke).toBe(MARK);
    expect(cross.getAttribute("d")).toMatch(/^M ?37/);
    expect(container.innerHTML).not.toMatch(LITERAL_COLOUR);
    expect(grabOf(container)!.getAttribute("r")).toBe(String(HANDLE_GRAB));
  });

  it("draws a split glyph, a two-headed arrow of the mark on a halo disc, for a divider's knob", () => {
    const container = draw(<HandleDot at={{ x: 40, y: 30 }} glyph="split" onPointerDown={() => {}} />);
    const discs = marks(container, "circle");
    expect(discs).toHaveLength(1);
    expect(paint(discs[0]).fill).toBe(HALO);
    const arrow = marks(container, "path")[0];
    expect(paint(arrow).stroke).toBe(MARK);
    expect(paint(arrow).strokeOpacity).toBe("0.6");
    const xs = (arrow.getAttribute("d")!.match(/-?[\d.]+/g) ?? []).map(Number).filter((_, i) => i % 2 === 0);
    expect(Math.min(...xs)).toBeLessThan(40);
    expect(Math.max(...xs)).toBeGreaterThan(40);
    expect(Number(discs[0].getAttribute("r"))).toBeGreaterThan(40 - Math.min(...xs));
    expect(container.innerHTML).not.toMatch(LITERAL_COLOUR);
  });
});

describe("a handle's keyboard name", () => {
  it("lets the grab take the focus and hands it its keys, read out by its name", () => {
    const onKeyDown = vi.fn();
    const grab = grabOf(draw(<HandleDot at={{ x: 0, y: 0 }} onPointerDown={() => {}} label="Light 1" onKeyDown={onKeyDown} />))! as SVGElement;
    expect(grab.getAttribute("tabindex")).toBe("0");
    expect(grab.getAttribute("role")).toBe("button");
    expect(grab.getAttribute("aria-label")).toBe("Light 1");
    grab.focus();
    expect(document.activeElement).toBe(grab);
    fireEvent.keyDown(grab, { key: "Delete" });
    expect(onKeyDown).toHaveBeenCalledTimes(1);
  });

  it("can be read as a slider, its value spoken, its arrow keys still the tool's", () => {
    const onKeyDown = vi.fn();
    const grab = grabOf(
      draw(<HandleDot at={{ x: 0, y: 0 }} onPointerDown={() => {}} label="Centre" role="slider" valueText="40 %, 60 %" onKeyDown={onKeyDown} />),
    )! as SVGElement;
    expect(grab.getAttribute("role")).toBe("slider");
    expect(grab.getAttribute("aria-valuetext")).toBe("40 %, 60 %");
    expect(grab.getAttribute("tabindex")).toBe("0");
    fireEvent.keyDown(grab, { key: "ArrowLeft" });
    expect(onKeyDown).toHaveBeenCalledTimes(1);
    const button = grabOf(draw(<HandleDot at={{ x: 0, y: 0 }} onPointerDown={() => {}} label="Light 1" />))!;
    expect(button.hasAttribute("aria-valuetext")).toBe(false);
  });

  it("leaves a grab without a name out of the tab order", () => {
    const grab = grabOf(draw(<HandleDot at={{ x: 0, y: 0 }} onPointerDown={() => {}} />))!;
    expect(grab.hasAttribute("tabindex")).toBe(false);
    expect(grab.hasAttribute("role")).toBe(false);
    expect(grab.hasAttribute("data-own-keys")).toBe(false);
  });

  it("keeps the arrow keys from the app's shortcuts while it has the focus, so they never switch the photo", () => {
    const grab = grabOf(draw(<HandleDot at={{ x: 0, y: 0 }} onPointerDown={() => {}} label="Light 1" />))! as SVGElement;
    grab.focus();
    for (const key of ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"]) {
      const e = new KeyboardEvent("keydown", { key });
      Object.defineProperty(e, "target", { value: grab });
      expect(ownsKey(e)).toBe(true);
    }
  });

  it("keeps the keys the tool lists for itself as well as the arrows", () => {
    const grab = grabOf(
      draw(<HandleDot at={{ x: 0, y: 0 }} onPointerDown={() => {}} label="Light 1" data-own-keys="Delete Backspace" />),
    )!;
    expect(grab.getAttribute("data-own-keys")?.split(" ").sort()).toEqual(
      ["ArrowDown", "ArrowLeft", "ArrowRight", "ArrowUp", "Backspace", "Delete"],
    );
  });

  it("keeps the focus a press gave it, so the extension's own keys such as Delete still reach it", () => {
    for (const end of ["pointerUp", "pointerCancel"] as const) {
      const onPointerUp = vi.fn();
      const onPointerCancel = vi.fn();
      const grab = grabOf(
        draw(
          <HandleDot
            at={{ x: 0, y: 0 }}
            label="Light 1"
            onPointerDown={(e) => e.currentTarget.focus()}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerCancel}
          />,
        ),
      )! as SVGElement;
      fireEvent.pointerDown(grab, { button: 0, pointerId: 1 });
      expect(document.activeElement).toBe(grab);
      fireEvent[end](grab, { pointerId: 1 });
      expect(document.activeElement).toBe(grab);
      expect(grab.closest("[data-own-keys]")?.getAttribute("data-own-keys")).toContain("ArrowRight");
      expect(onPointerUp.mock.calls.length + onPointerCancel.mock.calls.length).toBe(1);
    }
  });

  it("keeps the focus the keyboard gave it", () => {
    const grab = grabOf(draw(<HandleDot at={{ x: 0, y: 0 }} onPointerDown={() => {}} label="Light 1" />))! as SVGElement;
    grab.focus();
    fireEvent.keyDown(grab, { key: "ArrowRight" });
    expect(document.activeElement).toBe(grab);
  });
});

describe("HandleLine", () => {
  it("draws the theme's text colour on a line of its base surface between its ends, rounded", () => {
    const [halo, line] = marks(draw(<HandleLine from={{ x: 1, y: 2 }} to={{ x: 30, y: 40 }} />), "line");
    for (const l of [halo, line]) {
      expect([l.getAttribute("x1"), l.getAttribute("y1"), l.getAttribute("x2"), l.getAttribute("y2")]).toEqual(["1", "2", "30", "40"]);
      expect(l.getAttribute("stroke-linecap")).toBe("round");
      expect(l.getAttribute("pointer-events")).toBe("none");
    }
    expect(paint(halo).stroke).toBe(HALO);
    expect(halo.getAttribute("stroke-width")).toBe("3");
    expect(paint(line).stroke).toBe(MARK);
    expect(paint(line).strokeOpacity).toBe("0.85");
    expect(line.getAttribute("stroke-width")).toBe("1");
  });

  it("thickens while hot and is at full strength while selected", () => {
    const [halo, line] = marks(draw(<HandleLine from={{ x: 0, y: 0 }} to={{ x: 9, y: 9 }} hot />), "line");
    expect(halo.getAttribute("stroke-width")).toBe("4");
    expect(line.getAttribute("stroke-width")).toBe("2");
    expect(paint(line).strokeOpacity).toBe("1");
    const [, chosen] = marks(draw(<HandleLine from={{ x: 0, y: 0 }} to={{ x: 9, y: 9 }} selected />), "line");
    expect(paint(chosen).strokeOpacity).toBe("1");
    expect(chosen.getAttribute("stroke-width")).toBe("1");
  });

  it("draws with no colour of its own, only the theme's", () => {
    for (const props of [{}, { hot: true }, { selected: true }]) {
      const container = draw(<HandleLine from={{ x: 0, y: 0 }} to={{ x: 9, y: 9 }} onPointerDown={() => {}} {...props} />);
      expect(container.innerHTML).not.toMatch(LITERAL_COLOUR);
    }
  });

  it("draws dashed, halo and mark dashed alike with square ends, when asked", () => {
    const [halo, line] = marks(draw(<HandleLine from={{ x: 0, y: 0 }} to={{ x: 90, y: 0 }} dashed />), "line");
    expect(line.getAttribute("stroke-dasharray")).toBeTruthy();
    expect(halo.getAttribute("stroke-dasharray")).toBe(line.getAttribute("stroke-dasharray"));
    for (const l of [halo, line]) expect(l.getAttribute("stroke-linecap")).toBe("butt");
    const [solid] = marks(draw(<HandleLine from={{ x: 0, y: 0 }} to={{ x: 90, y: 0 }} />), "line");
    expect(solid.hasAttribute("stroke-dasharray")).toBe(false);
  });

  it("takes a press as far either side as `grab` says, when given", () => {
    const grab = grabOf(draw(<HandleLine from={{ x: 0, y: 0 }} to={{ x: 0, y: 90 }} grab={11} onPointerDown={() => {}} />))!;
    expect(grab.getAttribute("stroke-width")).toBe("22");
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
  it("draws the theme's text colour on a ring of its base surface around the point", () => {
    const [halo, ring] = marks(draw(<HandleRing at={{ x: 50, y: 60 }} radius={25} />), "circle");
    for (const c of [halo, ring]) {
      expect([c.getAttribute("cx"), c.getAttribute("cy"), c.getAttribute("r")]).toEqual(["50", "60", "25"]);
      expect(c.getAttribute("fill")).toBe("none");
    }
    expect(paint(halo).stroke).toBe(HALO);
    expect(paint(ring).stroke).toBe(MARK);
    expect(paint(ring).strokeOpacity).toBe("0.85");
  });

  it("draws with no colour of its own, only the theme's", () => {
    for (const props of [{}, { hot: true }, { selected: true }]) {
      const container = draw(<HandleRing at={{ x: 5, y: 5 }} radius={20} onPointerDown={() => {}} {...props} />);
      expect(container.innerHTML).not.toMatch(LITERAL_COLOUR);
    }
  });

  it("draws a radius below zero as none rather than an invalid ring", () => {
    const container = draw(<HandleRing at={{ x: 5, y: 5 }} radius={-3} onPointerDown={() => {}} />);
    for (const c of container.querySelectorAll("circle")) expect(c.getAttribute("r")).toBe("0");
  });

  it("draws dashed, halo and mark dashed alike, when asked", () => {
    const [halo, ring] = marks(draw(<HandleRing at={{ x: 50, y: 60 }} radius={25} dashed />), "circle");
    expect(ring.getAttribute("stroke-dasharray")).toBeTruthy();
    expect(halo.getAttribute("stroke-dasharray")).toBe(ring.getAttribute("stroke-dasharray"));
  });

  it("takes a press on the ring only, not inside it, with the resize cursor by default", () => {
    const grab = grabOf(draw(<HandleRing at={{ x: 50, y: 60 }} radius={25} onPointerDown={() => {}} />))!;
    expect(grab.getAttribute("fill")).toBe("none");
    expect(grab.getAttribute("pointer-events")).toBe("stroke");
    expect(grab.getAttribute("stroke-width")).toBe(String(2 * HANDLE_RING_GRAB));
    expect((grab as SVGElement).style.cursor).toBe(resolveCursorCss("crop-resize-ew"));
  });
});

describe("HandleShape", () => {
  const box = [
    { x: 10, y: 10 },
    { x: 50, y: 10 },
    { x: 50, y: 40 },
    { x: 10, y: 40 },
  ];

  it("draws an outline through its points, the theme's text colour on its base surface, closed when asked", () => {
    const [halo, outline] = marks(draw(<HandleShape points={box} closed />), "path");
    for (const p of [halo, outline]) {
      expect(p.getAttribute("d")).toBe("M10 10 L50 10 L50 40 L10 40 Z");
      expect(p.getAttribute("fill")).toBe("none");
      expect(p.getAttribute("stroke-linejoin")).toBe("round");
      expect(p.getAttribute("pointer-events")).toBe("none");
    }
    expect(paint(halo).stroke).toBe(HALO);
    expect(paint(outline).stroke).toBe(MARK);
    expect(paint(outline).strokeOpacity).toBe("0.85");
    const [open] = marks(draw(<HandleShape points={box} />), "path");
    expect(open.getAttribute("d")).toBe("M10 10 L50 10 L50 40 L10 40");
  });

  it("fills with the mark when filled, dimmed as a dot is until lit", () => {
    const tri = [
      { x: 0, y: 0 },
      { x: 9, y: 0 },
      { x: 4.5, y: 9 },
    ];
    const [halo, shape] = marks(draw(<HandleShape points={tri} closed filled />), "path");
    expect(paint(halo).stroke).toBe(HALO);
    expect(paint(shape).fill).toBe(MARK);
    expect(paint(shape).fillOpacity).toBe("0.6");
    const [, lit] = marks(draw(<HandleShape points={tri} closed filled hot />), "path");
    expect(paint(lit).fillOpacity).toBe("1");
  });

  it("draws with no colour of its own, only the theme's", () => {
    for (const props of [{}, { hot: true }, { selected: true }, { filled: true }, { dashed: true }]) {
      const container = draw(<HandleShape points={box} closed onPointerDown={() => {}} {...props} />);
      expect(container.innerHTML).not.toMatch(LITERAL_COLOUR);
    }
  });

  it("is only a mark without onPointerDown, and takes a press along its outline with one", () => {
    expect(grabOf(draw(<HandleShape points={box} closed />))).toBeNull();
    const onPointerDown = vi.fn();
    const grab = grabOf(draw(<HandleShape points={box} closed onPointerDown={onPointerDown} />))!;
    expect(grab.getAttribute("stroke-width")).toBe(String(2 * HANDLE_GRAB));
    expect(grab.getAttribute("pointer-events")).toBe("stroke");
    expect((grab as SVGElement).style.cursor).toBe(resolveCursorCss("crop-move"));
    fireEvent.pointerDown(grab);
    expect(onPointerDown).toHaveBeenCalledTimes(1);
  });

  it("draws dashed when asked", () => {
    const [halo, outline] = marks(draw(<HandleShape points={box} closed dashed />), "path");
    expect(outline.getAttribute("stroke-dasharray")).toBeTruthy();
    expect(halo.getAttribute("stroke-dasharray")).toBe(outline.getAttribute("stroke-dasharray"));
  });

  it("draws nothing for fewer than two points", () => {
    expect(draw(<HandleShape points={[{ x: 1, y: 1 }]} />).querySelector("path")).toBeNull();
  });
});

describe("HandleLabel", () => {
  it("writes its text at the point in the theme's text colour, haloed in its base surface, taking no pointer", () => {
    const text = draw(<HandleLabel at={{ x: 120, y: 80 }} text="Drag to draw a line" />).querySelector("text")!;
    expect(text.textContent).toBe("Drag to draw a line");
    expect([text.getAttribute("x"), text.getAttribute("y")]).toEqual(["120", "80"]);
    expect(text.getAttribute("text-anchor")).toBe("middle");
    expect(text.getAttribute("pointer-events")).toBe("none");
    expect(paint(text).fill).toBe(MARK);
    expect(paint(text).stroke).toBe(HALO);
    expect(paint(text).paintOrder).toBe("stroke");
  });

  it("anchors at its start or end when asked, with no colour of its own", () => {
    const container = draw(<HandleLabel at={{ x: 0, y: 0 }} text="A" anchor="start" />);
    expect(container.querySelector("text")!.getAttribute("text-anchor")).toBe("start");
    expect(container.innerHTML).not.toMatch(LITERAL_COLOUR);
  });
});
