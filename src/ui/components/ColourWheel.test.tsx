// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The shared colour wheel: a hue and saturation disc with a puck, its value
// fields and an optional level slider under it. Its pointer maths and click
// rules are Colour Grading 3.1.2's, so a drag or a double-click stores what it
// stored there.

import { afterEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { ColourWheel, type ColourWheelProps, type ColourWheelValue } from "./ColourWheel";
import { Slider } from "./Slider";
import { updateSettings } from "@/state/settings-store";
import { textIn } from "@/i18n/i18n.test-support";
import { clearExtensionCursors, registerCursor } from "@/state/cursor-store";

/** Colour Grading 3.1.2's wheel box, in CSS px, and its disc radius in it. */
const SIZE = 112;
const C = SIZE / 2;
const RADIUS = C - 3;

afterEach(() => {
  vi.useRealTimers();
  clearExtensionCursors("acme.cursors");
});

/** Give an element a square box so pointer maths has a size. */
function sized(el: HTMLElement, size = SIZE, left = 0, top = 0): HTMLElement {
  el.getBoundingClientRect = () => new DOMRect(left, top, size, size);
  return el;
}

function setup(props: Partial<ColourWheelProps> = {}) {
  const onChange = vi.fn<(v: ColourWheelValue) => void>();
  const onCommit = vi.fn();
  const utils = render(
    <ColourWheel label="Shadows" hue={210} saturation={30} onChange={onChange} onCommit={onCommit} {...props} />,
  );
  return { ...utils, onChange, onCommit };
}

const disc = (name = "Shadows") => sized(screen.getByRole("slider", { name: `${name} hue and saturation` }));

/** A click as Chromium sends it: the pointer events carry no click count
 *  (detail 0); only mousedown, mouseup and click do. */
function click(el: HTMLElement, count: number, clientX: number, clientY: number) {
  fireEvent.pointerDown(el, { detail: 0, clientX, clientY, pointerId: 1, button: 0 });
  fireEvent.mouseDown(el, { detail: count, clientX, clientY });
  fireEvent.pointerUp(el, { detail: 0, clientX, clientY, pointerId: 1 });
  fireEvent.mouseUp(el, { detail: count, clientX, clientY });
  fireEvent.click(el, { detail: count, clientX, clientY });
}

function doubleClick(el: HTMLElement, clientX: number, clientY: number, secondX = clientX, secondY = clientY) {
  click(el, 1, clientX, clientY);
  click(el, 2, secondX, secondY);
  fireEvent.doubleClick(el, { detail: 2, clientX: secondX, clientY: secondY });
}

/** The share of the disc's radius a puck sits from the centre along one axis,
 *  from its `calc(50% + k * (50% - 3px))`. */
function along(css: string): number {
  const m = /^calc\(50% \+ (.+) \* \(50% - 3px\)\)$/.exec(css) ?? /^calc\(50% \+ \(50% - 3px\) \* (.+)\)$/.exec(css);
  if (!m) throw new Error(`not a puck position: ${css}`);
  return Number(m[1]);
}

const last = (fn: ReturnType<typeof vi.fn>) => fn.mock.lastCall?.[0] as ColourWheelValue;

describe("ColourWheel", () => {
  it("is a labelled disc that reads out its hue and saturation", () => {
    setup();
    expect(screen.getByText("Shadows")).toBeTruthy();
    const d = disc();
    expect(d.getAttribute("aria-valuetext")).toBe("Hue 210°, saturation 30%");
    expect(d.tabIndex).toBe(0);
    expect(d.dataset.keyboardCapture).toBe("");
  });

  it("marks its value with a gradient slider's marker, so the theme and input styling reach the puck", () => {
    setup({ hue: 0, saturation: 100 });
    const puck = disc().querySelector<HTMLElement>(".sl-colour-wheel-puck")!;
    expect(puck.classList.contains("sl-slider-marker")).toBe(true);
    expect(puck.getAttribute("aria-hidden")).toBe("true");
    expect(along(puck.style.left)).toBe(1);
    expect(along(puck.style.top)).toBe(0);
    expect(puck.style.background).toBe("");
  });

  it("puts hue 90 below the centre: hue runs clockwise from the right", () => {
    setup({ hue: 90, saturation: 50 });
    const puck = disc().querySelector<HTMLElement>(".sl-colour-wheel-puck")!;
    expect(along(puck.style.left)).toBeCloseTo(0, 12);
    expect(along(puck.style.top)).toBe(0.5);
  });

  it("draws its colours through the extension's colour model, at the wheel's lightness", () => {
    const toRgb = vi.fn((h: number, s: number, l: number): [number, number, number] => [h / 360, s / 100, l / 100]);
    setup({ lightness: 40, toRgb });
    const face = disc().querySelector<HTMLElement>(".sl-colour-wheel-face")!;
    const bg = face.style.background;
    expect(bg).toContain("radial-gradient(closest-side, rgb(0, 0, 102), transparent)");
    expect(bg).toContain("conic-gradient(from 90deg, rgb(0, 255, 102)");
    expect(toRgb).toHaveBeenCalledWith(0, 0, 40);
    expect(toRgb).toHaveBeenCalledWith(180, 100, 40);
  });

  it("draws HSL by default, red to the right", () => {
    setup();
    const bg = disc().querySelector<HTMLElement>(".sl-colour-wheel-face")!.style.background;
    expect(bg).toContain("radial-gradient(closest-side, rgb(128, 128, 128), transparent)");
    expect(bg).toContain("conic-gradient(from 90deg, rgb(255, 0, 0)");
  });

  it("rings the disc as core's colour areas are ringed and caps it at maxSize", () => {
    setup({ maxSize: 112 });
    const d = disc();
    expect(d.style.maxWidth).toBe("112px");
    expect(d.querySelector(".sl-colour-wheel-face")!.className).toMatch(/\bring-1\b.*\bring-black\/15\b|\bring-black\/15\b.*\bring-1\b/);
  });

  it("takes the theme's crosshair cursor, and a cursor theme's change to it", () => {
    setup();
    expect(disc().style.cursor).toBe("crosshair");
    act(() => registerCursor("acme.cursors", { id: "crosshair", css: "cell" }));
    expect(disc().style.cursor).toBe("cell");
  });

  describe("pointer maths, as Colour Grading 3.1.2's", () => {
    it("sets the hue and saturation under a click", () => {
      const { onChange } = setup();
      click(disc(), 1, C + 30, C);
      expect(last(onChange).hue).toBe(0);
      expect(last(onChange).saturation).toBeCloseTo((30 / RADIUS) * 100, 10);
      click(disc(), 1, C, C + 30);
      expect(last(onChange).hue).toBeCloseTo(90, 10);
    });

    it("holds saturation at 100 past the rim", () => {
      const { onChange } = setup();
      click(disc(), 1, C - 70, C);
      expect(last(onChange)).toEqual({ hue: 180, saturation: 100 });
    });

    it("follows a drag and commits it once, on release", () => {
      const { onChange, onCommit } = setup();
      const d = disc();
      fireEvent.pointerDown(d, { detail: 0, clientX: C + 30, clientY: C, pointerId: 1, button: 0 });
      fireEvent.mouseDown(d, { detail: 1, clientX: C + 30, clientY: C });
      fireEvent.pointerMove(d, { clientX: C, clientY: C + 30, pointerId: 1 });
      expect(onCommit).not.toHaveBeenCalled();
      fireEvent.pointerUp(d, { detail: 0, clientX: C, clientY: C + 30, pointerId: 1 });
      expect(last(onChange).hue).toBeCloseTo(90, 10);
      expect(last(onChange).saturation).toBeCloseTo((30 / RADIUS) * 100, 10);
      expect(onCommit).toHaveBeenCalledTimes(1);
    });

    it("moves a quarter as far with Shift held, from where the puck was", () => {
      const { onChange } = setup({ hue: 0, saturation: (20 / RADIUS) * 100 });
      const d = disc();
      fireEvent.pointerDown(d, { detail: 0, clientX: C + 40, clientY: C + 40, pointerId: 1, button: 0, shiftKey: true });
      fireEvent.mouseDown(d, { detail: 1, clientX: C + 40, clientY: C + 40, shiftKey: true });
      expect(onChange).not.toHaveBeenCalled();
      fireEvent.pointerMove(d, { clientX: C + 40, clientY: C + 120, pointerId: 1, shiftKey: true });
      const v = last(onChange);
      expect(v.hue).toBeCloseTo((Math.atan2(20, 20) * 180) / Math.PI, 10);
      expect(v.saturation).toBeCloseTo((Math.hypot(20, 20) / RADIUS) * 100, 10);
    });

    it("maps the pointer through the shown size, so a wheel at another size or Interface scale agrees", () => {
      const { onChange } = setup();
      const d = sized(screen.getByRole("slider", { name: "Shadows hue and saturation" }), 224, 10, 20);
      Object.defineProperty(d, "offsetWidth", { configurable: true, value: 112 });
      click(d, 1, 10 + 112 + 60, 20 + 112);
      expect(last(onChange)).toEqual({ hue: 0, saturation: (60 / (112 - 6)) * 100 });
    });
  });

  describe("clicks and double-clicks", () => {
    it("keeps a click waiting a double-click's time before it commits", () => {
      vi.useFakeTimers();
      const { onCommit } = setup();
      click(disc(), 1, C, C + 20);
      expect(onCommit).not.toHaveBeenCalled();
      act(() => vi.advanceTimersByTime(500));
      expect(onCommit).toHaveBeenCalledTimes(1);
    });

    it("resets to the centre on a double-click, as one step in place of its first click", () => {
      vi.useFakeTimers();
      const { onChange, onCommit } = setup();
      doubleClick(disc(), C + 30, C);
      expect(last(onChange)).toEqual({ hue: 0, saturation: 0 });
      expect(onCommit).toHaveBeenCalledTimes(1);
      act(() => vi.advanceTimersByTime(1000));
      expect(onCommit).toHaveBeenCalledTimes(1);
    });

    it("resets to defaultValue when one is given", () => {
      const { onChange } = setup({ defaultValue: { hue: 30, saturation: 10 } });
      doubleClick(disc(), C + 30, C);
      expect(last(onChange)).toEqual({ hue: 30, saturation: 10 });
    });

    it("resets on a double-click whose second click drifted", () => {
      const { onChange, onCommit } = setup();
      doubleClick(disc(), C + 30, C, C + 28, C + 2);
      expect(last(onChange)).toEqual({ hue: 0, saturation: 0 });
      expect(onCommit).toHaveBeenCalledTimes(1);
    });

    it("sets nothing on the second press of a double-click", () => {
      const { onChange } = setup();
      const d = disc();
      click(d, 1, C + 30, C);
      const calls = onChange.mock.calls.length;
      fireEvent.pointerDown(d, { detail: 0, clientX: C, clientY: C + 30, pointerId: 1, button: 0 });
      fireEvent.mouseDown(d, { detail: 2, clientX: C, clientY: C + 30 });
      expect(onChange.mock.calls.length).toBe(calls);
    });

    it("keeps a drag on the second press of a double-click, with no reset", () => {
      const { onChange, onCommit } = setup();
      const d = disc();
      click(d, 1, C + 30, C);
      fireEvent.pointerDown(d, { detail: 0, clientX: C + 30, clientY: C, pointerId: 1, button: 0 });
      fireEvent.mouseDown(d, { detail: 2, clientX: C + 30, clientY: C });
      fireEvent.pointerMove(d, { clientX: C, clientY: C + 30, pointerId: 1 });
      fireEvent.pointerUp(d, { detail: 0, clientX: C, clientY: C + 30, pointerId: 1 });
      fireEvent.doubleClick(d, { detail: 2, clientX: C, clientY: C + 30 });
      expect(last(onChange).hue).toBeCloseTo(90, 10);
      expect(onCommit).toHaveBeenCalledTimes(2);
    });

    it("keeps a drag's step when a quick click after it makes a double-click", () => {
      const { onCommit, onChange } = setup();
      const d = disc();
      fireEvent.pointerDown(d, { detail: 0, clientX: C + 30, clientY: C, pointerId: 1, button: 0 });
      fireEvent.mouseDown(d, { detail: 1, clientX: C + 30, clientY: C });
      fireEvent.pointerMove(d, { clientX: C, clientY: C + 30, pointerId: 1 });
      fireEvent.pointerUp(d, { detail: 0, clientX: C, clientY: C + 30, pointerId: 1 });
      expect(onCommit).toHaveBeenCalledTimes(1);
      click(d, 2, C, C + 30);
      fireEvent.doubleClick(d, { detail: 2 });
      expect(onCommit).toHaveBeenCalledTimes(2);
      expect(last(onChange)).toEqual({ hue: 0, saturation: 0 });
    });

    it("waits for the double-click while its second press is held down", () => {
      vi.useFakeTimers();
      const { onCommit } = setup();
      const d = disc();
      click(d, 1, C + 30, C);
      act(() => vi.advanceTimersByTime(300));
      fireEvent.pointerDown(d, { detail: 0, clientX: C + 30, clientY: C, pointerId: 1, button: 0 });
      fireEvent.mouseDown(d, { detail: 2, clientX: C + 30, clientY: C });
      act(() => vi.advanceTimersByTime(400));
      expect(onCommit).not.toHaveBeenCalled();
      fireEvent.pointerUp(d, { detail: 0, clientX: C + 30, clientY: C, pointerId: 1 });
      fireEvent.doubleClick(d, { detail: 2, clientX: C + 30, clientY: C });
      expect(onCommit).toHaveBeenCalledTimes(1);
    });

    it("keeps a reset through a triple-click as one step", () => {
      vi.useFakeTimers();
      const { onChange, onCommit } = setup();
      const d = disc();
      doubleClick(d, C + 30, C);
      click(d, 3, C + 28, C + 4);
      act(() => vi.advanceTimersByTime(1000));
      expect(last(onChange)).toEqual({ hue: 0, saturation: 0 });
      expect(onCommit).toHaveBeenCalledTimes(1);
    });

    it("commits a waiting click before a key press, so Undo takes the click", () => {
      const { onCommit } = setup();
      click(disc(), 1, C, C + 20);
      fireEvent.keyDown(window, { key: "z", ctrlKey: true });
      expect(onCommit).toHaveBeenCalledTimes(1);
    });

    it("commits a waiting click when the pointer leaves the wheel", () => {
      const { onCommit } = setup();
      click(disc(), 1, C, C + 20);
      fireEvent.pointerLeave(disc(), { pointerId: 1 });
      expect(onCommit).toHaveBeenCalledTimes(1);
    });

    it("commits a waiting click when the wheel goes away", () => {
      const { onCommit, unmount } = setup();
      click(disc(), 1, C, C + 20);
      unmount();
      expect(onCommit).toHaveBeenCalledTimes(1);
    });

    it("commits one wheel's waiting click when another wheel is pressed", () => {
      const first = vi.fn();
      const second = vi.fn();
      render(
        <>
          <ColourWheel label="Shadows" hue={0} saturation={0} onChange={() => {}} onCommit={first} />
          <ColourWheel label="Highlights" hue={0} saturation={0} onChange={() => {}} onCommit={second} />
        </>,
      );
      click(disc("Shadows"), 1, C, C + 20);
      click(disc("Highlights"), 1, C, C + 20);
      expect(first).toHaveBeenCalledTimes(1);
      expect(second).not.toHaveBeenCalled();
    });

    it("drops nothing of another wheel's when this one resets", () => {
      const first = vi.fn();
      const second = vi.fn();
      render(
        <>
          <ColourWheel label="Shadows" hue={0} saturation={0} onChange={() => {}} onCommit={first} />
          <ColourWheel label="Highlights" hue={0} saturation={0} onChange={() => {}} onCommit={second} />
        </>,
      );
      click(disc("Shadows"), 1, C, C + 20);
      fireEvent.doubleClick(disc("Highlights"), { detail: 2 });
      expect(first).toHaveBeenCalledTimes(1);
      expect(second).toHaveBeenCalledTimes(1);
    });
  });

  describe("keys", () => {
    it("steps the hue with Left and Right and the saturation with Up and Down, 10 with Shift, committing on key-up", () => {
      const { onChange, onCommit } = setup({ hue: 359, saturation: 95 });
      const d = disc();
      fireEvent.keyDown(d, { key: "ArrowRight" });
      expect(last(onChange)).toEqual({ hue: 0, saturation: 95 });
      fireEvent.keyDown(d, { key: "ArrowUp", shiftKey: true });
      expect(last(onChange)).toEqual({ hue: 359, saturation: 100 });
      fireEvent.keyDown(d, { key: "ArrowDown" });
      expect(last(onChange)).toEqual({ hue: 359, saturation: 94 });
      fireEvent.keyDown(d, { key: "ArrowLeft", shiftKey: true });
      expect(last(onChange)).toEqual({ hue: 349, saturation: 95 });
      expect(onCommit).not.toHaveBeenCalled();
      fireEvent.keyUp(d, { key: "ArrowLeft" });
      expect(onCommit).toHaveBeenCalledTimes(1);
      fireEvent.keyUp(d, { key: "Shift" });
      expect(onCommit).toHaveBeenCalledTimes(1);
    });

    it("commits a run of keys when the focus leaves before the key comes up", () => {
      const { onCommit } = setup();
      fireEvent.keyDown(disc(), { key: "ArrowUp" });
      fireEvent.blur(disc());
      expect(onCommit).toHaveBeenCalledTimes(1);
    });

    it("leaves other keys to the app", () => {
      const { onChange } = setup();
      const e = fireEvent.keyDown(disc(), { key: "z", ctrlKey: true });
      expect(e).toBe(true);
      expect(onChange).not.toHaveBeenCalled();
    });
  });

  describe("value fields", () => {
    const fields = () => screen.getAllByRole("textbox") as HTMLInputElement[];

    it("show the hue in degrees and the saturation in whole numbers, a hue just under 360 as 0", () => {
      setup({ hue: 359.6, saturation: 37.6 });
      expect(fields().map((f) => f.value)).toEqual(["0", "38"]);
      expect(fields().map((f) => f.getAttribute("aria-label"))).toEqual(["Shadows hue", "Shadows saturation"]);
      expect(fields().map((f) => f.title)).toEqual(["Shadows hue", "Shadows saturation"]);
    });

    it("read as two fields each followed by its own unit, with no slash between", () => {
      const { container } = setup();
      const row = container.querySelector(".sl-colour-wheel-values") as HTMLElement;
      expect(row.textContent).not.toContain("/");
      const [hue, sat] = fields();
      expect(hue.nextElementSibling?.textContent).toBe("°");
      expect(sat.nextElementSibling?.textContent).toBe("%");
    });

    it("look like a compact slider's value field", () => {
      setup();
      for (const f of fields()) {
        expect(f.className).toMatch(/\bsl-slider-value\b/);
        expect(f.className.split(" ")).toContain("text-[10px]");
      }
    });

    it("take a typed hue wrapped round the wheel and commit it when the field loses focus", () => {
      const { onChange, onCommit } = setup();
      const [hue] = fields();
      fireEvent.focus(hue);
      fireEvent.change(hue, { target: { value: "390" } });
      expect(last(onChange)).toEqual({ hue: 30, saturation: 30 });
      fireEvent.change(hue, { target: { value: "-30" } });
      expect(last(onChange)).toEqual({ hue: 330, saturation: 30 });
      expect(onCommit).not.toHaveBeenCalled();
      fireEvent.blur(hue);
      expect(onCommit).toHaveBeenCalledTimes(1);
    });

    it("cap a typed saturation at 0 and 100, and ignore what isn't a number", () => {
      const { onChange } = setup();
      const [, sat] = fields();
      fireEvent.focus(sat);
      fireEvent.change(sat, { target: { value: "" } });
      fireEvent.change(sat, { target: { value: "-" } });
      expect(onChange).not.toHaveBeenCalled();
      fireEvent.change(sat, { target: { value: "140" } });
      expect(last(onChange)).toEqual({ hue: 210, saturation: 100 });
      fireEvent.change(sat, { target: { value: "-5" } });
      expect(last(onChange)).toEqual({ hue: 210, saturation: 0 });
    });

    it("put the value back on Escape, with nothing to commit", () => {
      const { onChange, onCommit } = setup();
      const [hue] = fields();
      fireEvent.focus(hue);
      fireEvent.change(hue, { target: { value: "100" } });
      fireEvent.keyDown(hue, { key: "Escape" });
      expect(last(onChange)).toEqual({ hue: 210, saturation: 30 });
      fireEvent.blur(hue);
      expect(onCommit).not.toHaveBeenCalled();
    });

    it("make a typed value its own step when a press on the wheel follows", () => {
      const { onChange, onCommit } = setup();
      const [hue] = fields();
      fireEvent.focus(hue);
      fireEvent.change(hue, { target: { value: "120" } });
      const d = disc();
      fireEvent.pointerDown(d, { detail: 0, clientX: C + 30, clientY: C, pointerId: 1, button: 0 });
      fireEvent.mouseDown(d, { detail: 1, clientX: C + 30, clientY: C });
      expect(onCommit).toHaveBeenCalledTimes(1);
      expect(onChange.mock.calls.map(([v]) => v.hue)).toEqual([120, 0]);
      fireEvent.blur(hue);
      expect(onCommit).toHaveBeenCalledTimes(1);
    });

    it("are left out with hideValue", () => {
      setup({ hideValue: true });
      expect(screen.queryAllByRole("textbox")).toHaveLength(0);
    });
  });

  describe("level slider", () => {
    it("is core's compact Slider under the wheel, named after it", () => {
      const onLevel = vi.fn();
      const onLevelCommit = vi.fn();
      const { container } = setup({
        level: { label: "brightness", value: -10, min: -100, max: 100, defaultValue: 0, onChange: onLevel, onCommit: onLevelCommit },
      });
      const range = screen.getByRole("slider", { name: "Shadows brightness" }) as HTMLInputElement;
      expect(range.type).toBe("range");
      expect([range.min, range.max, range.value]).toEqual(["-100", "100", "-10"]);
      const plain = render(<Slider label="" ariaLabel="x" compact value={0} onChange={() => {}} />).container;
      const valueField = (root: Element) => root.querySelector(".sl-slider-value")!.className;
      expect(valueField(container.querySelector(".sl-colour-wheel")!)).toContain(valueField(plain).split(" ").find((c) => c.startsWith("w-["))!);
      expect(range.parentElement!.closest("[title]")?.getAttribute("title")).toBe("Shadows brightness");
    });

    it("names the disc, its fields and its level in the language in use, as whole phrases", () => {
      updateSettings({ language: "de" });
      setup({ level: { label: "Helligkeit", value: 0, onChange: () => {} } });
      screen.getByRole("slider", { name: textIn("de", "colourWheel.disc", { label: "Shadows" }) });
      screen.getByRole("slider", { name: textIn("de", "colourWheel.level", { label: "Shadows", level: "Helligkeit" }) });
      screen.getByRole("textbox", { name: textIn("de", "colourWheel.hue", { label: "Shadows" }) });
      updateSettings({ language: "system" });
    });

    it("commits a waiting click before the level changes", () => {
      const onLevel = vi.fn();
      const { onCommit } = setup({ level: { label: "brightness", value: 0, onChange: onLevel } });
      click(disc(), 1, C, C + 20);
      fireEvent.change(screen.getByRole("slider", { name: "Shadows brightness" }), { target: { value: "12" } });
      expect(onCommit).toHaveBeenCalledTimes(1);
      expect(onLevel).toHaveBeenCalledWith(12);
    });
  });
});
