// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// #456: expanding a panel scrolls its side column so the panel is in view below
// the pinned ones: all of it when it fits, otherwise with its header at the top.

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { DockHost, setPanelCollapsed, useDockStore } from "../dock";
import { registerPanel, useRegistry } from "../registry";
import { registerEssentialModules } from "@/test/essential-modules.test-support";
import { DEFAULT_SETTINGS, updateSettings, useSettings } from "@/state/settings-store";

const HEADER = 28;
const VIEW = 400;
const PANELS = ["A", "B", "C", "D", "E", "F"];

// The laid-out height of each panel's body. jsdom has no layout, so the column
// is modelled here: panels stacked in order, scrolled, the pinned ones stuck.
let bodies: Record<string, number>;
let observed: { target: Element; run: () => void }[];

const nameOf = (el: Element) => (el as HTMLElement).dataset.dockPanel!.slice(2);
const heightOf = (name: string) =>
  HEADER + (useDockStore.getState().collapsed[`t.${name}`] ? 0 : (bodies[name] ?? 0));
const isPinned = (name: string) => useSettings.getState().pinnedPanels.includes(`t.${name}`);
const before = (name: string) => PANELS.slice(0, PANELS.indexOf(name));
const total = (names: string[]) => names.reduce((sum, name) => sum + heightOf(name), 0);
const panelEl = (name: string) => document.querySelector<HTMLElement>(`[data-dock-panel="t.${name}"]`)!;
const column = () => panelEl("A").parentElement!;
const header = (name: string) => screen.getByRole("button", { name });

function topOf(name: string): number {
  const top = total(before(name)) - column().scrollTop;
  return isPinned(name) ? Math.max(top, total(before(name).filter(isPinned))) : top;
}

/** One frame: every observed element reports its size once laid out. */
const layOut = () => act(() => [...observed].forEach((o) => o.run()));

beforeEach(() => {
  localStorage.clear();
  bodies = {};
  observed = [];
  useRegistry.setState({ panels: {}, modules: {}, layouts: {} });
  registerEssentialModules();
  useSettings.setState({ ...DEFAULT_SETTINGS });
  useDockStore.setState({
    module: null,
    rails: [],
    floating: {},
    zOrder: [],
    collapsed: {},
    hidden: { left: false, right: false, bottom: false, floating: false },
    open: [],
    drag: null,
    target: null,
  });
  vi.stubGlobal(
    "ResizeObserver",
    class {
      private readonly callback: () => void;
      constructor(callback: () => void) {
        this.callback = callback;
      }
      observe(target: Element) {
        observed.push({ target, run: this.callback });
      }
      disconnect() {
        observed = observed.filter((o) => o.run !== this.callback);
      }
    },
  );
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(function (this: HTMLElement) {
    return this.dataset.dockPanel ? heightOf(nameOf(this)) : 0;
  });
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    const zoom = useSettings.getState().uiScale;
    const isPanel = this instanceof HTMLElement && !!this.dataset.dockPanel;
    const top = isPanel ? topOf(nameOf(this)) : 0;
    const height = isPanel ? heightOf(nameOf(this)) : this === column() ? VIEW : 0;
    return new DOMRect(0, (50 + top) * zoom, 280 * zoom, height * zoom);
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function mount({
  heights,
  open = [],
  scrollTop = 0,
  direction = "left",
  fill,
}: {
  heights: Record<string, number>;
  open?: string[];
  scrollTop?: number;
  direction?: "left" | "bottom";
  fill?: string;
}) {
  bodies = heights;
  for (const title of PANELS) {
    registerPanel("t", {
      id: `t.${title}`,
      title,
      component: () => <div>body</div>,
      defaultDock: { module: "develop", direction },
      fill: title === fill,
    });
  }
  render(<DockHost module="develop">{null}</DockHost>);
  act(() =>
    useDockStore.setState({
      collapsed: Object.fromEntries(PANELS.map((name) => [`t.${name}`, !open.includes(name)])),
    }),
  );
  column().scrollTop = scrollTop;
}

async function expand(name: string) {
  await userEvent.click(header(name));
  layOut();
}

describe.each([1, 1.3])("expanding a panel at interface scale %s", (uiScale) => {
  beforeEach(() => updateSettings({ uiScale }));

  it("leaves the column alone when the panel is already in view", async () => {
    mount({ heights: { A: 300, B: 100, C: 600 }, open: ["A", "C"], scrollTop: 200 });
    await expand("B");
    expect(column().scrollTop).toBe(200);
  });

  it("leaves the column alone when pinned heights only round up past the panel", async () => {
    updateSettings({ pinnedPanels: ["t.B", "t.C", "t.D", "t.E"] });
    mount({ heights: { A: 300, F: 100 }, open: ["A"], scrollTop: HEADER + 300 });
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(function (this: HTMLElement) {
      return this.dataset.dockPanel ? heightOf(nameOf(this)) + 0.4 : 0;
    });
    await expand("F");
    expect(column().scrollTop).toBe(HEADER + 300);
  });

  it("scrolls just far enough to show all of a panel that fits", async () => {
    mount({ heights: { A: 300, B: 200 }, open: ["A"] });
    await expand("B");
    expect(topOf("B") + heightOf("B")).toBeCloseTo(VIEW);
  });

  it("puts the header of a panel too tall to fit at the top", async () => {
    mount({ heights: { A: 300, B: 900 }, open: ["A"] });
    await expand("B");
    expect(topOf("B")).toBeCloseTo(0);
  });

  it("puts a tall panel's header below the pinned panels above it", async () => {
    updateSettings({ pinnedPanels: ["t.A", "t.C", "t.F"] });
    mount({ heights: { A: 100, B: 300, D: 900 }, open: ["A", "B"] });
    await expand("D");
    expect(topOf("D")).toBeCloseTo(heightOf("A") + heightOf("C"));
  });

  it("scrolls up a panel that touches a pinned one, whatever the fractions", async () => {
    updateSettings({ pinnedPanels: ["t.A", "t.C"] });
    // At 1.3 the bottom of C comes out a hair past the top of D, which it touches.
    mount({ heights: { A: 50.2, D: 900 }, open: ["A"] });
    await expand("D");
    expect(topOf("D")).toBeCloseTo(heightOf("A") + heightOf("C"));
  });

  it("brings back a header the collapse of the others left above the view", async () => {
    updateSettings({ soloPanels: true, pinnedPanels: ["t.A"] });
    mount({ heights: { B: 1000, D: 900 }, open: ["B"], scrollTop: 900 });
    await expand("D");
    expect(useDockStore.getState().collapsed["t.B"]).toBe(true);
    expect(topOf("D")).toBeCloseTo(heightOf("A"));
  });
});

describe("while the body folds open", () => {
  it("follows the panel as it grows", async () => {
    mount({ heights: { A: 300, B: 0 }, open: ["A"] });
    await expand("B");
    expect(column().scrollTop).toBe(0);
    bodies.B = 200;
    layOut();
    expect(topOf("B") + heightOf("B")).toBe(VIEW);
    bodies.B = 900;
    layOut();
    expect(topOf("B")).toBe(0);
  });

  it.each(["wheel", "pointerDown"] as const)("lets go at a %s", async (event) => {
    mount({ heights: { A: 300, B: 0 }, open: ["A"] });
    await expand("B");
    fireEvent[event](column());
    bodies.B = 900;
    layOut();
    expect(column().scrollTop).toBe(0);
  });

  it("lets go shortly after, so later changes in the panel don't scroll it", () => {
    vi.useFakeTimers();
    mount({ heights: { A: 300, B: 0 }, open: ["A"] });
    fireEvent.keyDown(header("B"), { key: "Enter" });
    layOut();
    act(() => vi.advanceTimersByTime(1000));
    bodies.B = 900;
    layOut();
    expect(column().scrollTop).toBe(0);
  });
});

describe("a panel an extension expands (#457)", () => {
  it("is scrolled into view", () => {
    mount({ heights: { A: 300, B: 900 }, open: ["A"] });
    act(() => setPanelCollapsed("t.B", false));
    layOut();
    expect(topOf("B")).toBeCloseTo(0);
  });

  it("stays where it is when it was expanded already", () => {
    mount({ heights: { A: 300, B: 900 }, open: ["A", "B"] });
    act(() => setPanelCollapsed("t.B", false));
    layOut();
    expect(column().scrollTop).toBe(0);
  });
});

describe("what doesn't scroll the column", () => {
  it("collapsing a panel", async () => {
    mount({ heights: { A: 300, B: 200 }, open: ["A", "B"], scrollTop: 128 });
    await userEvent.click(header("B"));
    layOut();
    expect(column().scrollTop).toBe(128);
  });

  it("a layout that expands panels", () => {
    mount({ heights: { A: 300, B: 900 }, open: ["A"] });
    act(() => useDockStore.setState({ collapsed: {} }));
    layOut();
    expect(column().scrollTop).toBe(0);
  });

  it("a panel beside an expanded one that fills the column", async () => {
    mount({ heights: { A: 300, B: 900 }, open: ["A"], fill: "A" });
    await expand("B");
    expect(column().scrollTop).toBe(0);
  });

  it("a panel in a bottom strip", async () => {
    mount({ heights: { A: 300, B: 900 }, open: ["A"], direction: "bottom" });
    await expand("B");
    expect(column().scrollTop).toBe(0);
  });
});
