// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Tooltips on the kit controls extensions share. A title on a wrapper element
// is hidden wherever a child carries its own, so each control puts the title on
// the element that covers its label and its control together.

import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { Field, Toggle } from "./ui-kit";
import { Slider } from "@/ui/components/Slider";
import type { FieldProps, SliderProps, ToggleProps } from "./api/components";

const noop = () => {};

describe("Toggle title", () => {
  it("puts the tooltip on the switch, which holds the label too", () => {
    const props: ToggleProps = { checked: true, label: "Invert", title: "Swap the lit and unlit sides", onChange: noop };
    render(<Toggle {...props} />);
    const sw = screen.getByRole("switch", { name: "Invert" });
    expect(sw.getAttribute("title")).toBe("Swap the lit and unlit sides");
    expect(sw.textContent).toBe("Invert");
  });

  it("adds no title without one", () => {
    render(<Toggle checked={false} label="Invert" onChange={noop} />);
    expect(screen.getByRole("switch").hasAttribute("title")).toBe(false);
  });
});

describe("Field title", () => {
  it("puts the tooltip on the field's root, over its label and control", () => {
    const props: FieldProps = {
      label: "Radius",
      title: "How far the blur reaches",
      children: <input aria-label="Radius" />,
    };
    const { container } = render(<Field {...props} />);
    const root = container.firstElementChild as HTMLElement;
    expect(root.getAttribute("title")).toBe("How far the blur reaches");
    expect(root.contains(screen.getByRole("textbox", { name: "Radius" }))).toBe(true);
  });
});

describe("api.components.Slider title", () => {
  it("accepts the public props' title", () => {
    const props: SliderProps = { label: "Glow", value: 0, onChange: noop, title: "Spread of the glow" };
    const { container } = render(<Slider {...props} />);
    expect((container.firstElementChild as HTMLElement).getAttribute("title")).toBe("Spread of the glow");
  });
});
