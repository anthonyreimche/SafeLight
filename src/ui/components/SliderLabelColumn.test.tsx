// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Slider labels stay on one line. In a panel, every slider's label column is as
// wide as the panel's longest label (never narrower than the normal 80 px), so
// the tracks line up and nothing wraps; a label too long for half the row is
// cut with an ellipsis and its full text goes in a tooltip. jsdom can't measure
// text, so the measurement is replaced with a fixed width per character, and
// the label's laid-out width is stubbed where a test needs it.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import { DEFAULT_SETTINGS, useSettings } from "@/state/settings-store";
import { Slider } from "./Slider";
import { ColourField } from "./ColourField";
import { SliderLabelColumn } from "./SliderLabelColumn";

// 5 px a character, 6 under Larger text: "Histogram equalization" is 110 px.
vi.mock("@/ui/text-width", () => ({
  textWidth: (_el: HTMLElement, text: string) => text.length * (useSettings.getState().largerText ? 6 : 5),
  useFontsVersion: () => 0,
}));

const noop = () => {};
const labelOf = (name: string) => screen.getByText(name, { selector: "label" });
/** The panel column a label is widened to; its class keeps it from going below 80 px. */
const column = (el: HTMLElement) => el.style.getPropertyValue("--sl-slider-label-column");

let clientWidth = 0;
beforeEach(() => {
  useSettings.setState({ ...DEFAULT_SETTINGS });
  clientWidth = 1000;
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(() => clientWidth);
});
afterEach(() => vi.restoreAllMocks());

function Panel({ labels, compact }: { labels: string[]; compact?: string }) {
  return (
    <SliderLabelColumn>
      {labels.map((l) => (
        <Slider key={l} label={l} value={0} onChange={noop} />
      ))}
      {compact && <Slider label={compact} value={0} compact onChange={noop} />}
    </SliderLabelColumn>
  );
}

describe("a slider's label", () => {
  it("stays on one line, cut with an ellipsis past half its row", () => {
    render(<Slider label="Amount" value={0} onChange={noop} />);
    const label = labelOf("Amount");
    expect(label.className).toMatch(/\btruncate\b/);
    expect(label.className).toContain("max-w-[50%]");
    expect(label.className).toContain("w-[max(calc(80em/11),var(--sl-slider-label-column,0px))]");
  });
});

describe("the label column of a panel", () => {
  // max() keeps the normal width, which grows with the font, while the
  // panel's longest label is shorter.
  it("keeps the normal width while every label fits it", () => {
    render(<Panel labels={["Amount", "Radius"]} />);
    expect(column(labelOf("Amount"))).toBe("30px");
    expect(column(labelOf("Radius"))).toBe("30px");
  });

  it("widens every label to the panel's longest", () => {
    render(<Panel labels={["Amount", "Histogram equalization"]} />);
    for (const name of ["Amount", "Histogram equalization"])
      expect(column(labelOf(name))).toBe("110px");
  });

  it("narrows again when the long label goes", () => {
    const { rerender } = render(<Panel labels={["Amount", "Histogram equalization"]} />);
    rerender(<Panel labels={["Amount"]} />);
    expect(column(labelOf("Amount"))).toBe("30px");
  });

  it("widens with the font under Larger text", () => {
    render(<Panel labels={["Amount", "Contrast sensitivity"]} />);
    expect(column(labelOf("Amount"))).toBe("100px");
    act(() => useSettings.setState({ largerText: true }));
    expect(column(labelOf("Amount"))).toBe("120px");
  });

  it("leaves compact sliders to their own narrow column", () => {
    render(<Panel labels={["Amount"]} compact="Histogram equalization" />);
    expect(column(labelOf("Amount"))).toBe("30px");
    expect(column(labelOf("Histogram equalization"))).toBe("");
  });

  it("lines a colour field's label up with the sliders", () => {
    render(
      <SliderLabelColumn>
        <Slider label="Histogram equalization" value={0} onChange={noop} />
        <ColourField label="Colour" hue={0} onChange={noop} host={{ owner: "ext.test", sample: async () => null }} />
      </SliderLabelColumn>,
    );
    expect(column(screen.getByText("Colour", { selector: "span" }))).toBe("110px");
  });

  it("widens for a colour field's label as for a slider's", () => {
    // "Hautes lumières" (15 characters, 75 px) is the longest label here.
    render(
      <SliderLabelColumn>
        <Slider label="Noirs" value={0} onChange={noop} />
        <ColourField label="Hautes lumières" hue={0} onChange={noop} host={{ owner: "ext.test", sample: async () => null }} />
      </SliderLabelColumn>,
    );
    expect(column(labelOf("Noirs"))).toBe("75px");
  });
});

describe("a label cut short", () => {
  it("gives its full text in a tooltip, with the slider's own tooltip after it", () => {
    clientWidth = 80;
    render(<Slider label="Histogram equalization" title="Spreads the tones" value={0} onChange={noop} />);
    expect(labelOf("Histogram equalization").getAttribute("title")).toBe("Histogram equalization\nSpreads the tones");
  });

  it("has no tooltip of its own when it fits", () => {
    clientWidth = 80;
    render(<Slider label="Amount" value={0} onChange={noop} />);
    expect(labelOf("Amount").hasAttribute("title")).toBe(false);
  });
});

describe("a dock panel", () => {
  it("gives its sliders one label column, apart from another panel's", async () => {
    const { DockHost, useDockStore } = await import("@/extensions/dock");
    const { registerPanel, useRegistry } = await import("@/extensions/registry");
    const { registerEssentialModules } = await import("@/test/essential-modules.test-support");
    localStorage.clear();
    useRegistry.setState({ panels: {}, modules: {}, layouts: {} });
    registerEssentialModules();
    useDockStore.setState({ module: null, rails: [], floating: {}, zOrder: [], collapsed: {}, open: [], drag: null, target: null });
    const place = { module: "develop", direction: "left" } as const;
    registerPanel("t", {
      id: "t.long",
      title: "Long",
      component: () => (
        <>
          <Slider label="Amount" value={0} onChange={noop} />
          <Slider label="Histogram equalization" value={0} onChange={noop} />
        </>
      ),
      defaultDock: place,
    });
    registerPanel("t", {
      id: "t.short",
      title: "Short",
      component: () => <Slider label="Radius" value={0} onChange={noop} />,
      defaultDock: place,
    });
    render(<DockHost module="develop">{null}</DockHost>);
    expect(column(labelOf("Amount"))).toBe("110px");
    expect(column(labelOf("Radius"))).toBe("30px");
  });
});
