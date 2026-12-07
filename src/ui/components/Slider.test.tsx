// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The Develop slider's styling hooks: the `sl-slider-*` classes an
// input-styling extension targets, and the knob element that exists only so
// such a stylesheet can show it (index.css hides it by default). Drag/scrub
// behaviour is pointer-geometry driven and stays manually verified. Then the
// typed value field (select on focus, Enter keeps, Escape reverts) and
// Shift+wheel stepping.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { useDevelopStore } from "@/state/develop-store";
import { resetSettings, updateSettings } from "@/state/settings-store";
import { Slider } from "./Slider.tsx";

const noop = () => {};
const at25 = { value: 25, min: -100, max: 100 }; // 62.5% along the track

describe("Slider labelNode", () => {
  it("shows the node in the label while the accessible name stays the plain label", () => {
    const { container } = render(
      <Slider label="Exposure" labelNode={<mark>Expo</mark>} {...at25} onChange={noop} />,
    );
    expect(container.querySelector("label.sl-slider-label mark")?.textContent).toBe("Expo");
    expect(container.querySelector("label.sl-slider-label")?.textContent).toBe("Expo");
    expect(screen.getByRole("slider", { name: "Exposure" })).toBeTruthy();
  });
});

describe("Slider styling hooks", () => {
  it("exposes wrapper, label, track, fill, thumb and value hooks", () => {
    const { container } = render(<Slider label="Exposure" {...at25} onChange={noop} />);
    expect(container.querySelector("label.sl-slider-label")?.textContent).toBe("Exposure");
    const wrap = container.querySelector(".sl-slider-wrap");
    expect(wrap?.querySelector(".sl-slider-track > .sl-slider-fill")).not.toBeNull();
    expect(wrap?.querySelector(".sl-slider-thumb")).not.toBeNull();
    expect(container.querySelector("input.sl-slider-value")).not.toBeNull();
  });

  it("places the thumb at the value, matching the fill", () => {
    const { container } = render(<Slider label="Exposure" {...at25} onChange={noop} />);
    const fill = container.querySelector<HTMLElement>(".sl-slider-fill")!;
    const thumb = container.querySelector<HTMLElement>(".sl-slider-thumb")!;
    expect(fill.style.width).toBe("62.5%");
    expect(thumb.style.left).toBe("62.5%");
    expect(thumb.getAttribute("aria-hidden")).toBe("true");
  });

  describe("given a colour track, with Colour in controls off (the default)", () => {
    const gradient = "linear-gradient(to right, red, blue)";
    const html = (el: Element) => el.innerHTML.replace(/ id="[^"]*"| for="[^"]*"/g, "");
    beforeEach(resetSettings);

    it("draws exactly the stock slider", () => {
      const plain = render(<Slider label="Hue" {...at25} onChange={noop} />).container;
      const coloured = render(<Slider label="Hue" {...at25} trackBackground={gradient} onChange={noop} />).container;
      expect(html(coloured)).toBe(html(plain));
    });

    it("still draws a colour picker's bar in colour, since the colour is the value chosen", () => {
      const c = render(<Slider label="" ariaLabel="Hue" {...at25} trackBackground={gradient} colourIsValue onChange={noop} />).container;
      expect(c.querySelector<HTMLElement>(".sl-slider-track")!.style.background).toContain("linear-gradient");
      expect(c.querySelector(".sl-slider-veil")).not.toBeNull();
    });

    it("draws the colour once the preference is switched on, live", () => {
      const c = render(<Slider label="Hue" {...at25} trackBackground={gradient} onChange={noop} />).container;
      expect(c.querySelector(".sl-slider-veil")).toBeNull();
      act(() => updateSettings({ colourInControls: true }));
      expect(c.querySelector<HTMLElement>(".sl-slider-track")!.style.background).toContain("linear-gradient");
    });
  });

  describe("on a gradient track, with Colour in controls on", () => {
    const gradient = "linear-gradient(to right, red, blue)";
    const plain = () => render(<Slider label="Hue" {...at25} onChange={noop} />).container;
    const coloured = () => render(<Slider label="Hue" {...at25} trackBackground={gradient} onChange={noop} />).container;
    const classes = (el: Element | null) => [...(el?.classList ?? [])].sort();
    beforeEach(() => updateSettings({ colourInControls: true }));
    afterEach(resetSettings);

    it("draws the gradient in place of the fill, on the plain slider's track", () => {
      const c = coloured();
      const track = c.querySelector<HTMLElement>(".sl-slider-track")!;
      expect(track.style.background).toContain("linear-gradient");
      expect(c.querySelector(".sl-slider-fill")).toBeNull();
      const plainTrack = classes(plain().querySelector(".sl-slider-track")).filter((k) => k !== "bg-surface-3");
      expect(classes(track)).toEqual(plainTrack);
    });

    it("shows the value with the plain slider's thumb, marked only as a gradient's, its face left to the stylesheets", () => {
      const c = coloured();
      const thumbs = c.querySelectorAll<HTMLElement>(".sl-slider-thumb");
      expect(thumbs).toHaveLength(1);
      const thumb = thumbs[0];
      expect(thumb.style.left).toBe("62.5%");
      expect(thumb.getAttribute("aria-hidden")).toBe("true");
      const plainThumb = classes(plain().querySelector(".sl-slider-thumb"));
      expect(classes(thumb)).toEqual([...plainThumb, "sl-slider-marker"].sort());
      expect(thumb.style.background).toBe("");
      expect(thumb.style.boxShadow).toBe("");
    });

    it("shows the value as a filled bar: the ramp up to the value, veiled past it", () => {
      const c = coloured();
      const veils = c.querySelectorAll<HTMLElement>(".sl-slider-track > .sl-slider-veil");
      expect(veils).toHaveLength(1);
      expect(veils[0].style.marginLeft).toBe("62.5%");
      expect(veils[0].style.background).toBe("");
      expect(plain().querySelector(".sl-slider-veil")).toBeNull();
    });

    it("keeps the plain slider's row, hit area, drag hint and value field", () => {
      const a = plain();
      const b = coloured();
      expect(classes(b.querySelector(".sl-slider-wrap"))).toEqual(classes(a.querySelector(".sl-slider-wrap")));
      const rangeA = a.querySelector<HTMLInputElement>('input[type="range"]')!;
      const rangeB = b.querySelector<HTMLInputElement>('input[type="range"]')!;
      expect(rangeB.className).toBe(rangeA.className);
      expect(rangeB.title).toBe(rangeA.title);
      expect(b.querySelector<HTMLInputElement>("input.sl-slider-value")!.className).toBe(
        a.querySelector<HTMLInputElement>("input.sl-slider-value")!.className,
      );
    });
  });

  it("omits the value field with hideValue", () => {
    const { container } = render(<Slider label="Amount" {...at25} hideValue onChange={noop} />);
    expect(container.querySelector(".sl-slider-value")).toBeNull();
  });
});

describe("Slider title", () => {
  it("puts the tooltip on the row, keeping the track's own drag hint", () => {
    const { container } = render(
      <Slider label="Amount" title="How strongly the effect applies" {...at25} onChange={noop} />,
    );
    const row = container.firstElementChild as HTMLElement;
    expect(row.getAttribute("title")).toBe("How strongly the effect applies");
    expect(row.contains(container.querySelector("label.sl-slider-label"))).toBe(true);
    expect(row.contains(container.querySelector("input.sl-slider-value"))).toBe(true);
    const track = container.querySelector<HTMLInputElement>('input[type="range"]')!;
    expect(track.title).toMatch(/to adjust/);
  });

  it("adds no title to the row without one", () => {
    const { container } = render(<Slider label="Amount" {...at25} onChange={noop} />);
    expect((container.firstElementChild as HTMLElement).hasAttribute("title")).toBe(false);
  });
});

/** A slider over real state, recording its changes and commits. */
function Harness({
  initial,
  step,
  min,
  max,
  allowOverRange,
  onChange,
  onCommit,
}: {
  initial: number;
  step?: number;
  min?: number;
  max?: number;
  allowOverRange?: boolean;
  onChange: (v: number) => void;
  onCommit: () => void;
}) {
  const [value, setValue] = useState(initial);
  return (
    <Slider
      label="Exposure"
      value={value}
      step={step}
      min={min}
      max={max}
      allowOverRange={allowOverRange}
      onChange={(v) => {
        setValue(v);
        onChange(v);
      }}
      onCommit={onCommit}
    />
  );
}

const field = () => screen.getByRole("textbox", { name: "Exposure value" }) as HTMLInputElement;

describe("the typed value", () => {
  it("selects the whole value on focus, so typing replaces it", () => {
    render(<Harness initial={25} onChange={noop} onCommit={noop} />);
    act(() => field().focus());
    expect(field().value).toBe("25");
    expect([field().selectionStart, field().selectionEnd]).toEqual([0, 2]);
  });

  it("keeps the typed value and leaves the field on Enter", () => {
    const onCommit = vi.fn();
    const onChange = vi.fn();
    render(<Harness initial={25} onChange={onChange} onCommit={onCommit} />);
    act(() => field().focus());
    fireEvent.change(field(), { target: { value: "40" } });
    fireEvent.keyDown(field(), { key: "Enter" });
    expect(document.activeElement).not.toBe(field());
    expect(onChange).toHaveBeenLastCalledWith(40);
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(field().value).toBe("+40");
  });

  it("reads a decimal comma as the decimal separator", () => {
    const onChange = vi.fn();
    render(<Harness initial={25} step={0.1} onChange={onChange} onCommit={noop} />);
    act(() => field().focus());
    fireEvent.change(field(), { target: { value: "1,5" } });
    fireEvent.blur(field());
    expect(onChange).toHaveBeenLastCalledWith(1.5);
  });

  it("puts the value back and commits nothing on Escape", () => {
    const onCommit = vi.fn();
    const onChange = vi.fn();
    render(<Harness initial={25} onChange={onChange} onCommit={onCommit} />);
    act(() => field().focus());
    fireEvent.change(field(), { target: { value: "40" } });
    fireEvent.keyDown(field(), { key: "Escape" });
    expect(document.activeElement).not.toBe(field());
    expect(onChange).toHaveBeenLastCalledWith(25);
    expect(onCommit).not.toHaveBeenCalled();
    expect(field().value).toBe("+25");
  });

  it.each([
    { step: 1, typed: "37.6", stored: 38, shown: "+38" },
    { step: 0.05, typed: "0.37", stored: 0.35, shown: "+0.35" },
    { step: 10, typed: "-23", stored: -20, shown: "-20" },
  ])("stores $typed snapped to a $step step, as the box shows it", ({ step, typed, stored, shown }) => {
    const onChange = vi.fn();
    render(<Harness initial={0} step={step} onChange={onChange} onCommit={noop} />);
    act(() => field().focus());
    fireEvent.change(field(), { target: { value: typed } });
    fireEvent.blur(field());
    expect(onChange).toHaveBeenLastCalledWith(stored);
    expect(field().value).toBe(shown);
  });

  it.each([
    { typed: "150.7", stored: 100, shown: "+100" },
    { typed: "-250", stored: -100, shown: "-100" },
  ])("clamps $typed typed past the track to its end", ({ typed, stored, shown }) => {
    const onChange = vi.fn();
    render(<Harness initial={0} min={-100} max={100} onChange={onChange} onCommit={noop} />);
    act(() => field().focus());
    fireEvent.change(field(), { target: { value: typed } });
    fireEvent.blur(field());
    expect(onChange).toHaveBeenLastCalledWith(stored);
    expect(field().value).toBe(shown);
    expect(field().classList.contains("text-label-red")).toBe(false);
  });

  it("keeps a value typed past the track with allowOverRange, snapped to the step and shown red", () => {
    const onChange = vi.fn();
    render(<Harness initial={0} min={-100} max={100} allowOverRange onChange={onChange} onCommit={noop} />);
    act(() => field().focus());
    fireEvent.change(field(), { target: { value: "150.7" } });
    fireEvent.blur(field());
    expect(onChange).toHaveBeenLastCalledWith(151);
    expect(field().value).toBe("+151");
    expect(field().classList.contains("text-label-red")).toBe(true);
  });
});

describe("the shown value", () => {
  const shownFor = (props: { value: number; min?: number; max?: number }) => {
    render(<Slider label="Amount" {...props} onChange={noop} />);
    return (screen.getByRole("textbox", { name: "Amount value" }) as HTMLInputElement).value;
  };

  it("signs a positive value when the range goes below zero", () => {
    expect(shownFor({ value: 25, min: -100, max: 100 })).toBe("+25");
  });

  it.each([
    { what: "an amount", value: 10, min: 0, max: 100, shown: "10" },
    { what: "a Kelvin value", value: 5500, min: 2000, max: 50000, shown: "5500" },
    { what: "a multiplier", value: 1, min: 0.25, max: 4, shown: "1" },
  ])("leaves the sign off $what whose range starts at or above zero", ({ shown, ...props }) => {
    expect(shownFor(props)).toBe(shown);
  });
});

describe("Slider under Larger text", () => {
  // Larger text raises the font of the text-[10px]/[11px] classes; widths in em
  // of that font grow with it, and stay 80/48 px (36/32 compact) at normal size.
  it.each([
    { compact: false, label: "w-[max(calc(80em/11),var(--sl-slider-label-column,0px))]", value: "w-[calc(48em/11)]" },
    { compact: true, label: "w-[calc(36em/10)]", value: "w-[calc(32em/10)]" },
  ])("sizes the label column and value box from the font (compact $compact)", ({ compact, label, value }) => {
    const { container } = render(<Slider label="Smoothing diameter" {...at25} compact={compact} onChange={noop} />);
    expect(container.querySelector(".sl-slider-label")?.classList).toContain(label);
    expect(container.querySelector(".sl-slider-value")?.classList).toContain(value);
  });
});

describe("Shift+wheel over the slider", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const track = () => screen.getByRole("slider", { name: "Exposure" }).parentElement!;

  it("steps a hundredth of the range per notch, up raising the value", () => {
    const onChange = vi.fn();
    render(<Harness initial={25} onChange={onChange} onCommit={noop} />);
    fireEvent.wheel(track(), { deltaY: -100, shiftKey: true });
    expect(onChange).toHaveBeenLastCalledWith(27);
    fireEvent.wheel(track(), { deltaY: 100, shiftKey: true });
    fireEvent.wheel(track(), { deltaY: 100, shiftKey: true });
    expect(onChange).toHaveBeenLastCalledWith(23);
  });

  it("reads the horizontal delta some systems turn Shift+wheel into", () => {
    const onChange = vi.fn();
    render(<Harness initial={25} onChange={onChange} onCommit={noop} />);
    fireEvent.wheel(track(), { deltaX: -100, deltaY: 0, shiftKey: true });
    expect(onChange).toHaveBeenLastCalledWith(27);
  });

  it("snaps to the slider's step and stops at its ends", () => {
    const onChange = vi.fn();
    render(<Harness initial={4.98} min={-5} max={5} step={0.01} onChange={onChange} onCommit={noop} />);
    fireEvent.wheel(track(), { deltaY: -100, shiftKey: true });
    expect(onChange).toHaveBeenLastCalledWith(5);
    fireEvent.wheel(track(), { deltaY: 100, shiftKey: true });
    expect(onChange).toHaveBeenLastCalledWith(4.9);
  });

  it("commits once after the notches settle", () => {
    const onCommit = vi.fn();
    render(<Harness initial={25} onChange={noop} onCommit={onCommit} />);
    fireEvent.wheel(track(), { deltaY: -100, shiftKey: true });
    fireEvent.wheel(track(), { deltaY: -100, shiftKey: true });
    expect(onCommit).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(500));
    expect(onCommit).toHaveBeenCalledTimes(1);
  });

  it("drops its waiting commit when Develop moves to another photo", () => {
    useDevelopStore.setState({ photoId: "a" });
    const onCommit = vi.fn();
    render(<Harness initial={25} onChange={noop} onCommit={onCommit} />);
    fireEvent.wheel(track(), { deltaY: -100, shiftKey: true });

    act(() => useDevelopStore.setState({ photoId: "b" }));
    act(() => vi.advanceTimersByTime(500));

    expect(onCommit).not.toHaveBeenCalled();
    useDevelopStore.setState({ photoId: null });
  });

  it("leaves a plain wheel to scroll the panel", () => {
    const onChange = vi.fn();
    render(<Harness initial={25} onChange={onChange} onCommit={noop} />);
    const plain = fireEvent.wheel(track(), { deltaY: -100 });
    expect(plain).toBe(true);
    expect(onChange).not.toHaveBeenCalled();
    expect(fireEvent.wheel(track(), { deltaY: -100, shiftKey: true })).toBe(false);
  });
});

describe("a drag when Develop moves to another photo", () => {
  afterEach(() => useDevelopStore.setState({ photoId: null }));

  /** The range input over a 200 px track, so 1 px is one unit of -100..100. */
  const rangeInput = () => {
    const input = screen.getByRole("slider", { name: "Exposure" });
    vi.spyOn(input, "getBoundingClientRect").mockReturnValue(
      DOMRect.fromRect({ x: 0, y: 0, width: 200, height: 16 }),
    );
    return input;
  };

  it("drags and commits on the photo it started on", () => {
    useDevelopStore.setState({ photoId: "a" });
    const onChange = vi.fn();
    const onCommit = vi.fn();
    render(<Harness initial={25} onChange={onChange} onCommit={onCommit} />);
    const input = rangeInput();

    fireEvent.pointerDown(input, { button: 0, clientX: 100, pointerId: 1 });
    fireEvent.pointerMove(input, { clientX: 110, pointerId: 1 });
    fireEvent.pointerUp(input, { pointerId: 1 });

    expect(onChange).toHaveBeenLastCalledWith(35);
    expect(onCommit).toHaveBeenCalledTimes(1);
  });

  it("hands the next photo nothing from a drag begun on the last one", () => {
    useDevelopStore.setState({ photoId: "a" });
    const onChange = vi.fn();
    const onCommit = vi.fn();
    render(<Harness initial={25} onChange={onChange} onCommit={onCommit} />);
    const input = rangeInput();

    fireEvent.pointerDown(input, { button: 0, clientX: 100, pointerId: 1 });
    act(() => useDevelopStore.setState({ photoId: "b" }));
    fireEvent.pointerMove(input, { clientX: 110, pointerId: 1 });
    fireEvent.pointerUp(input, { pointerId: 1 });

    expect(onChange).not.toHaveBeenCalled();
    expect(onCommit).not.toHaveBeenCalled();
  });
});

// Shift+double-click sets the one value automatically when the caller gives
// onAuto; a plain double-click still resets.
describe("Slider auto", () => {
  const track = () => screen.getByRole("slider", { name: "Exposure" });

  it("calls onAuto on Shift+double-click, and neither resets nor commits", () => {
    const onChange = vi.fn();
    const onCommit = vi.fn();
    const onAuto = vi.fn();
    render(<Slider label="Exposure" {...at25} onChange={onChange} onCommit={onCommit} onAuto={onAuto} />);
    fireEvent.doubleClick(track(), { shiftKey: true });
    expect(onAuto).toHaveBeenCalledTimes(1);
    expect(onChange).not.toHaveBeenCalled();
    expect(onCommit).not.toHaveBeenCalled();
  });

  it("still resets on a double-click without Shift", () => {
    const onChange = vi.fn();
    const onAuto = vi.fn();
    render(<Slider label="Exposure" {...at25} defaultValue={0} onChange={onChange} onAuto={onAuto} />);
    fireEvent.doubleClick(track());
    expect(onChange).toHaveBeenCalledWith(0);
    expect(onAuto).not.toHaveBeenCalled();
  });

  it("resets on Shift+double-click when there is no onAuto", () => {
    const onChange = vi.fn();
    render(<Slider label="Exposure" {...at25} defaultValue={0} onChange={onChange} />);
    fireEvent.doubleClick(track(), { shiftKey: true });
    expect(onChange).toHaveBeenCalledWith(0);
  });

  it("names the gesture in the track's tooltip only when it is offered", () => {
    const { rerender } = render(<Slider label="Exposure" {...at25} onChange={noop} />);
    expect(track().getAttribute("title")).not.toContain("Shift+double-click");
    rerender(<Slider label="Exposure" {...at25} onChange={noop} onAuto={noop} />);
    expect(track().getAttribute("title")).toContain("Shift+double-click for auto");
  });

  it("calls the latest onAuto after a re-render", () => {
    const first = vi.fn();
    const second = vi.fn();
    const { rerender } = render(<Slider label="Exposure" {...at25} onChange={noop} onAuto={first} />);
    rerender(<Slider label="Exposure" {...at25} onChange={noop} onAuto={second} />);
    fireEvent.doubleClick(track(), { shiftKey: true });
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });
});
