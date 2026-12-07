// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The shared colour plane: a square board of colour cells with points on it,
// such as a split-tone's shadow and highlight tints. Its picking, pointer
// maths and keys are Colour Correction 1.1.3's colour board's, so a drag or a
// nudge stores what it stored there.

import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { ColourPlane, type ColourPlanePoint, type ColourPlaneProps } from "./ColourPlane";

/** Colour Correction's board: ±40 a/b in a 240 px square, 5 px inset. */
const EXTENT = 40;
const SIZE = 240;
const INSET = 5;
const EDGE = SIZE - 2 * INSET;
/** Colour Correction 1.1.3's boardPoint: board px → a/b, clamped. */
const fromBoard = (px: number) => ((2 * Math.min(Math.max(px, 0), EDGE) - EDGE) * EXTENT) / EDGE;
const toPx = (v: number) => INSET + 0.5 * (EDGE + (EDGE * v) / EXTENT);
const toPy = (v: number) => INSET + EDGE - 0.5 * (EDGE + (EDGE * v) / EXTENT);

const POINTS: ColourPlanePoint[] = [
  { label: "Shadows", x: -10, y: 5, tone: "dark" },
  { label: "Highlights", x: 12, y: -8, tone: "light" },
];

function setup(props: Partial<ColourPlaneProps> = {}) {
  const onChange = vi.fn<(index: number, point: { x: number; y: number }) => void>();
  const onCommit = vi.fn();
  const onReset = vi.fn<(index: number | null) => void>();
  const utils = render(
    <ColourPlane
      label="Colour board"
      points={POINTS}
      extent={EXTENT}
      colour={(u, v) => [u, v, 0.5]}
      joined
      onChange={onChange}
      onCommit={onCommit}
      onReset={onReset}
      {...props}
    />,
  );
  const board = screen.getByRole("application", { name: "Colour board" });
  board.getBoundingClientRect = () => new DOMRect(0, 0, SIZE, SIZE);
  return { ...utils, board, onChange, onCommit, onReset };
}

const pucks = (board: HTMLElement) => [...board.querySelectorAll<HTMLElement>(".sl-colour-wheel-puck")];
const hover = (board: HTMLElement, x: number, y: number) =>
  fireEvent.pointerMove(board, { clientX: x, clientY: y, pointerId: 1 });

describe("ColourPlane", () => {
  it("draws the board as cells of the model's colours, left to right and bottom to top, ends included", () => {
    const { board } = setup({ cells: 4 });
    const cells = [...board.querySelectorAll<HTMLElement>(".sl-colour-plane-cell")];
    expect(cells).toHaveLength(16);
    expect(cells[0].style.backgroundColor).toBe("rgb(0, 255, 128)");
    expect(cells[3].style.backgroundColor).toBe("rgb(255, 255, 128)");
    expect(cells[12].style.backgroundColor).toBe("rgb(0, 0, 128)");
    expect(cells[13].style.backgroundColor).toBe("rgb(85, 0, 128)");
  });

  it("draws eight by eight cells by default, on the panel's base surface", () => {
    const { board } = setup();
    expect(board.querySelectorAll(".sl-colour-plane-cell")).toHaveLength(64);
    expect(board.className.split(" ")).toContain("bg-surface-0");
  });

  it("marks each point with the colour wheel's puck, in the tone it asks for", () => {
    const { board } = setup();
    const [lo, hi] = pucks(board);
    expect(lo.classList.contains("sl-slider-marker")).toBe(true);
    expect(lo.dataset.tone).toBe("dark");
    expect(hi.dataset.tone).toBe("light");
    expect(lo.style.left).toBe("37.5%");
    expect(lo.style.top).toBe("43.75%");
    expect(hi.style.left).toBe("65%");
    expect(hi.style.top).toBe("60%");
  });

  it("joins the points with a line when asked", () => {
    const { board, unmount } = setup();
    const line = board.querySelector("polyline")!;
    expect(line.getAttribute("points")).toBe("37.5,43.75 65,60");
    unmount();
    expect(setup({ joined: false }).board.querySelector("polyline")).toBeNull();
  });

  describe("picking, as Colour Correction 1.1.3's board", () => {
    it("picks the point under the pointer within the pick radius, and none away from both", () => {
      const { board } = setup();
      hover(board, toPx(-10 + 4), toPy(5));
      expect(pucks(board)[0].dataset.picked).toBe("");
      expect(pucks(board)[1].dataset.picked).toBeUndefined();
      hover(board, toPx(-10 + 6), toPy(5));
      expect(pucks(board).some((p) => p.dataset.picked !== undefined)).toBe(false);
    });

    it("picks the later point on a tie, the one drawn on top", () => {
      const { board } = setup({ points: [{ label: "A", x: 0, y: 0 }, { label: "B", x: 2, y: 0 }] });
      hover(board, toPx(1), toPy(0));
      expect(pucks(board)[1].dataset.picked).toBe("");
    });
  });

  describe("dragging", () => {
    it("moves the picked point to the pointer once a press has travelled 3 px, committing on release", () => {
      const { board, onChange, onCommit } = setup();
      const x0 = toPx(12);
      const y0 = toPy(-8);
      hover(board, x0, y0);
      fireEvent.pointerDown(board, { clientX: x0, clientY: y0, pointerId: 1, button: 0 });
      fireEvent.pointerMove(board, { clientX: x0 + 2, clientY: y0, pointerId: 1 });
      expect(onChange).not.toHaveBeenCalled();
      fireEvent.pointerMove(board, { clientX: 200.3, clientY: 31.7, pointerId: 1 });
      expect(onChange).toHaveBeenLastCalledWith(1, { x: fromBoard(200.3 - INSET), y: fromBoard(EDGE - (31.7 - INSET)) });
      fireEvent.pointerMove(board, { clientX: 400, clientY: -50, pointerId: 1 });
      expect(onChange).toHaveBeenLastCalledWith(1, { x: 40, y: 40 });
      fireEvent.pointerUp(board, { pointerId: 1 });
      expect(onCommit).toHaveBeenCalledTimes(1);
    });

    it("moves nothing on a press with no point picked, and commits nothing for a press that stays", () => {
      const { board, onChange, onCommit } = setup();
      hover(board, 10, 10);
      fireEvent.pointerDown(board, { clientX: 10, clientY: 10, pointerId: 1, button: 0 });
      fireEvent.pointerMove(board, { clientX: 100, clientY: 100, pointerId: 1 });
      fireEvent.pointerUp(board, { pointerId: 1 });
      hover(board, toPx(12), toPy(-8));
      fireEvent.pointerDown(board, { clientX: toPx(12), clientY: toPy(-8), pointerId: 1, button: 0 });
      fireEvent.pointerUp(board, { pointerId: 1 });
      expect(onChange).not.toHaveBeenCalled();
      expect(onCommit).not.toHaveBeenCalled();
    });

    it("moves a quarter as far with Shift held, from where the point was", () => {
      const { board, onChange } = setup();
      const x0 = toPx(12);
      const y0 = toPy(-8);
      hover(board, x0, y0);
      fireEvent.pointerDown(board, { clientX: x0, clientY: y0, pointerId: 1, button: 0, shiftKey: true });
      fireEvent.pointerMove(board, { clientX: x0 + 46, clientY: y0, pointerId: 1, shiftKey: true });
      const [, p] = onChange.mock.lastCall!;
      expect(p.x).toBeCloseTo(12 + (46 * 0.25 * 2 * EXTENT) / EDGE, 10);
      expect(p.y).toBeCloseTo(-8, 10);
    });

    it("shows a grab cursor over a picked point and grabbing while it is held", () => {
      const { board } = setup();
      expect(board.style.cursor).toBe("default");
      hover(board, toPx(12), toPy(-8));
      expect(board.style.cursor).toBe("grab");
      fireEvent.pointerDown(board, { clientX: toPx(12), clientY: toPy(-8), pointerId: 1, button: 0 });
      expect(board.style.cursor).toBe("grabbing");
    });
  });

  describe("double-click", () => {
    it("resets the picked point", () => {
      const { board, onReset } = setup();
      hover(board, toPx(-10), toPy(5));
      fireEvent.doubleClick(board);
      expect(onReset).toHaveBeenCalledWith(0);
    });

    it("resets everything with no point picked", () => {
      const { board, onReset } = setup();
      fireEvent.doubleClick(board);
      expect(onReset).toHaveBeenCalledWith(null);
    });
  });

  describe("keys", () => {
    it("nudges the picked point by the key step, 10 times with Shift and a tenth with Ctrl, held in the plane", () => {
      const { board, onChange } = setup({ points: [{ label: "A", x: 39.8, y: 0 }] });
      fireEvent.focus(board);
      const e = fireEvent.keyDown(board, { key: "ArrowUp" });
      expect(e).toBe(false);
      expect(onChange).toHaveBeenLastCalledWith(0, { x: 39.8, y: 0.5 });
      fireEvent.keyDown(board, { key: "ArrowDown", shiftKey: true });
      expect(onChange).toHaveBeenLastCalledWith(0, { x: 39.8, y: -5 });
      fireEvent.keyDown(board, { key: "ArrowLeft", ctrlKey: true });
      expect(onChange.mock.lastCall![1].x).toBeCloseTo(39.75, 10);
      fireEvent.keyDown(board, { key: "ArrowRight" });
      expect(onChange).toHaveBeenLastCalledWith(0, { x: 40, y: 0 });
    });

    it("commits a run of nudges on key-up, or when the focus leaves first", () => {
      const { board, onCommit } = setup();
      fireEvent.focus(board);
      fireEvent.keyDown(board, { key: "ArrowUp" });
      fireEvent.keyDown(board, { key: "ArrowUp" });
      expect(onCommit).not.toHaveBeenCalled();
      fireEvent.keyUp(board, { key: "ArrowUp" });
      expect(onCommit).toHaveBeenCalledTimes(1);
      fireEvent.keyDown(board, { key: "ArrowLeft" });
      fireEvent.blur(board);
      expect(onCommit).toHaveBeenCalledTimes(2);
    });

    it("picks the top point when the keyboard brings the focus, so the arrows have one to move", () => {
      const { board } = setup();
      fireEvent.focus(board);
      expect(pucks(board)[1].dataset.picked).toBe("");
    });

    it("picks the next point with Page Up and the one before with Page Down", () => {
      const { board, onChange } = setup();
      fireEvent.keyDown(board, { key: "PageDown" });
      expect(pucks(board)[0].dataset.picked).toBe("");
      fireEvent.keyDown(board, { key: "PageDown" });
      expect(pucks(board)[0].dataset.picked).toBe("");
      fireEvent.keyDown(board, { key: "PageUp" });
      expect(pucks(board)[1].dataset.picked).toBe("");
      fireEvent.keyDown(board, { key: "ArrowRight" });
      expect(onChange).toHaveBeenLastCalledWith(1, { x: 12.5, y: -8 });
    });

    it("leaves the arrows to the app with no point picked, and keeps them while one is", () => {
      const { board, onChange } = setup();
      expect(board.dataset.keyboardCapture).toBeUndefined();
      expect(fireEvent.keyDown(board, { key: "ArrowLeft" })).toBe(true);
      expect(onChange).not.toHaveBeenCalled();
      hover(board, toPx(12), toPy(-8));
      expect(board.dataset.keyboardCapture).toBe("");
      expect(board.dataset.ownKeys?.split(" ")).toEqual(["Ctrl+ArrowLeft", "Ctrl+ArrowRight", "Ctrl+ArrowUp", "Ctrl+ArrowDown"]);
    });

    it("reads out the picked point", () => {
      const { board } = setup();
      fireEvent.keyDown(board, { key: "PageDown" });
      expect(screen.getByText("Shadows at -10.00, 5.00")).toBeTruthy();
    });
  });
});
