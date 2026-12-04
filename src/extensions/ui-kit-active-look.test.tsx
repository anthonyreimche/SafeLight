// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The kit's lit state: an active Button and a pressed ListRow action share one
// look, white on the slider fill, and say they are pressed. Every built-in
// theme keeps that fill dark enough for small white text (WCAG AA, 4.5:1).
// Then the layout the kit keeps under Larger text: a wrapped Toggle label reads
// from the left, and a SegmentedControl too wide for its panel shrinks its
// options rather than clipping the last.

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { Button, List, ListRow, SegmentedControl, Toggle } from "./ui-kit";

const noop = () => {};
const has = (el: HTMLElement, list: string) => list.split(" ").every((c) => el.classList.contains(c));

describe("an active Button", () => {
  it("says it is pressed", () => {
    render(<Button active>Add sky</Button>);
    expect(screen.getByRole("button", { name: "Add sky" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("says it is not pressed when active is false", () => {
    render(<Button active={false}>Add sky</Button>);
    expect(screen.getByRole("button", { name: "Add sky" }).getAttribute("aria-pressed")).toBe("false");
  });

  it("is no toggle without active", () => {
    render(<Button>Apply</Button>);
    expect(screen.getByRole("button", { name: "Apply" }).hasAttribute("aria-pressed")).toBe(false);
  });
});

describe("a pressed ListRow action", () => {
  it("takes the active Button's look, not the accent text", () => {
    render(
      <>
        <Button active>Lit</Button>
        <List>
          <ListRow label="Warm" actions={[{ label: "Compare with Warm", icon: "⇆", onClick: noop, pressed: true }]} />
        </List>
      </>,
    );
    const action = screen.getByRole("button", { name: "Compare with Warm" });
    expect(has(action, "bg-slider-fill text-on-accent")).toBe(true);
    expect(action.classList.contains("text-accent")).toBe(false);
    expect(has(screen.getByRole("button", { name: "Lit" }), "bg-slider-fill text-on-accent")).toBe(true);
  });
});

describe("white on the slider fill", () => {
  const luminance = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const builtin = readFileSync(path.resolve(__dirname, "builtin.tsx"), "utf-8");
  const sliderFill = (themeId: string) => {
    const from = builtin.slice(builtin.indexOf(`id: "${themeId}"`));
    const block = from.slice(0, from.indexOf("});"));
    return block.match(/"--color-slider-fill": "(#[0-9a-f]{6})"/i)?.[1];
  };

  it.each(["core.neutral", "core.dark", "core.light"])("clears 4.5:1 in %s", (themeId) => {
    const fill = sliderFill(themeId);
    expect(fill).toBeDefined();
    expect((1 + 0.05) / (luminance(fill!) + 0.05)).toBeGreaterThanOrEqual(4.5);
  });
});

describe("a Toggle whose label wraps", () => {
  it("reads its label from the left, like the switch rows beside it", () => {
    render(<Toggle checked={false} label="Export parent keywords" onChange={noop} />);
    const sw = screen.getByRole("switch", { name: "Export parent keywords" });
    expect(sw.classList.contains("text-left")).toBe(true);
  });
});

describe("a SegmentedControl too wide for its panel", () => {
  const options = ["Off", "Level", "Vertical", "Auto", "Full", "Guided"].map((l) => ({ value: l.toLowerCase(), label: l }));

  it("wraps its options onto another row, drawing dividers with the gaps, rather than cutting every label short", () => {
    const { container } = render(<SegmentedControl value="off" options={options} onChange={noop} />);
    const control = container.querySelector<HTMLElement>(".sl-segmented");
    expect(has(control!, "min-w-0 flex-wrap gap-px bg-border")).toBe(true);
    const guided = screen.getByRole("button", { name: "Guided" });
    expect(guided.className).not.toContain("border-l");
  });

  it("still lets one option wider than the whole panel shrink with an ellipsis", () => {
    render(<SegmentedControl value="off" options={options} onChange={noop} />);
    expect(has(screen.getByRole("button", { name: "Guided" }), "min-w-0 truncate")).toBe(true);
  });

  it("shows a text label in full as the option's tooltip", () => {
    render(<SegmentedControl value="off" options={options} onChange={noop} />);
    expect(screen.getByRole("button", { name: "Guided" }).getAttribute("title")).toBe("Guided");
  });

  it("keeps an option's own tooltip", () => {
    render(
      <SegmentedControl
        value="off"
        options={[{ value: "guided", label: "Guided", title: "Draw the lines that should be straight" }]}
        onChange={noop}
      />,
    );
    expect(screen.getByRole("button", { name: "Guided" }).getAttribute("title")).toBe(
      "Draw the lines that should be straight",
    );
  });
});
