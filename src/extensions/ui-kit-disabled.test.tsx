// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A disabled kit control is dimmed like a disabled Button, its inputs are truly
// disabled so the keyboard can't reach them, and its tooltip stays, since it is
// usually what says why the control is off.

import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { SegmentedControl, Toggle } from "./ui-kit";
import { Slider } from "@/ui/components/Slider";
import type { SegmentedControlProps, SliderProps, ToggleProps } from "./api/components";

const noop = () => {};

describe("Slider disabled", () => {
  const props: SliderProps = {
    label: "Gradient",
    value: 25,
    onChange: noop,
    disabled: true,
    title: "Needs more than one iteration",
  };

  it("disables the track and the value field", () => {
    render(<Slider {...props} />);
    expect((screen.getByRole("slider", { name: "Gradient" }) as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByRole("textbox", { name: "Gradient value" }) as HTMLInputElement).disabled).toBe(true);
  });

  it("dims the row and keeps its tooltip over the track too", () => {
    const { container } = render(<Slider {...props} />);
    const row = container.firstElementChild as HTMLElement;
    expect(row.className.split(" ")).toContain("opacity-45");
    expect(row.getAttribute("title")).toBe("Needs more than one iteration");
    expect(screen.getByRole("slider").hasAttribute("title")).toBe(false);
  });

  it("ignores drags, Shift+wheel and double-click", () => {
    const onChange = vi.fn();
    const onCommit = vi.fn();
    const { container } = render(<Slider {...props} onChange={onChange} onCommit={onCommit} />);
    const range = screen.getByRole("slider");
    fireEvent.pointerDown(range, { button: 0, clientX: 10, pointerId: 1 });
    fireEvent.pointerMove(range, { clientX: 80, pointerId: 1 });
    fireEvent.pointerUp(range, { pointerId: 1 });
    fireEvent.wheel(container.querySelector(".sl-slider-wrap")!, { deltaY: -100, shiftKey: true });
    fireEvent.doubleClick(range);
    expect(onChange).not.toHaveBeenCalled();
    expect(onCommit).not.toHaveBeenCalled();
  });

  it("leaves an enabled slider as it was", () => {
    const { container } = render(<Slider label="Gradient" value={25} onChange={noop} />);
    expect((container.firstElementChild as HTMLElement).className.split(" ")).not.toContain("opacity-45");
    expect((screen.getByRole("slider") as HTMLInputElement).disabled).toBe(false);
    expect(screen.getByRole("slider").getAttribute("title")).toMatch(/^Drag to adjust/);
  });
});

describe("Toggle disabled", () => {
  const props: ToggleProps = {
    checked: false,
    label: "Invert",
    onChange: noop,
    disabled: true,
    title: "Turn on the mask first",
  };

  it("disables the switch, which keeps its tooltip and label", () => {
    render(<Toggle {...props} />);
    const sw = screen.getByRole("switch", { name: "Invert" }) as HTMLButtonElement;
    expect(sw.disabled).toBe(true);
    expect(sw.getAttribute("title")).toBe("Turn on the mask first");
    expect(sw.className).toContain("disabled:opacity-45");
  });

  it("ignores clicks", () => {
    const onChange = vi.fn();
    render(<Toggle {...props} onChange={onChange} />);
    fireEvent.click(screen.getByRole("switch"));
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe("SegmentedControl disabled", () => {
  const props: SegmentedControlProps = {
    value: "a",
    onChange: noop,
    disabled: true,
    options: [
      { value: "a", label: "Fast", title: "Quicker, softer" },
      { value: "b", label: "Fine", title: "Slower, sharper" },
    ],
  };

  it("disables every option and dims the group, keeping the option tooltips", () => {
    const { container } = render(<SegmentedControl {...props} />);
    const buttons = screen.getAllByRole("button") as HTMLButtonElement[];
    expect(buttons.every((b) => b.disabled)).toBe(true);
    expect(buttons.map((b) => b.getAttribute("title"))).toEqual(["Quicker, softer", "Slower, sharper"]);
    expect((container.firstElementChild as HTMLElement).className.split(" ")).toContain("opacity-45");
  });

  it("ignores clicks", () => {
    const onChange = vi.fn();
    render(<SegmentedControl {...props} onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: "Fine" }));
    expect(onChange).not.toHaveBeenCalled();
  });

  it("drops the hover lift while disabled", () => {
    render(<SegmentedControl {...props} />);
    expect(screen.getByRole("button", { name: "Fine" }).className).not.toContain("hover:bg-surface-3");
  });
});
