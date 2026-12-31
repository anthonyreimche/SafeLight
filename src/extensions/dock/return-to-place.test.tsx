// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A panel dragged out of a column goes back where it sat with Ctrl+click on its
// header (Cmd+click on macOS) or "Return to its place" in the header's menu (#466).

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import {
  addUserLayout,
  applyDockLayout,
  CUSTOM_LAYOUT,
  DockHost,
  toggleDockPanelFloating,
  toggleDockSide,
  useDockStore,
  useUserLayouts,
} from "../dock";
import { dropToFloat, dropToRail, closeDockPanel, reopenClosedDockPanel } from "../dock/actions";
import { registerPanel, useRegistry } from "../registry";
import type { PanelContribution } from "../types";
import { registerEssentialModules } from "@/test/essential-modules.test-support";
import { DEFAULT_SETTINGS, useSettings } from "@/state/settings-store";

const LAYOUT_KEY = "sl_dock_layout_v4:develop";
const RETURN = "Return to its place";
const Body = () => <div>body</div>;

beforeEach(() => {
  localStorage.clear();
  useRegistry.setState({ panels: {}, modules: {}, layouts: {} });
  registerEssentialModules();
  useUserLayouts.setState({ layouts: {} });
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
    closed: [],
  });
  void applyDockLayout(CUSTOM_LAYOUT);
});

afterEach(() => vi.unstubAllGlobals());

const RIGHT = { id: "right-1", side: "right", width: 300, panels: ["A", "B", "C"] };

function panel(id: string, extra: Partial<PanelContribution> = {}) {
  registerPanel("t", { id, title: id, component: Body, ...extra });
}

function boot(rails: object[] = [RIGHT]) {
  for (const id of ["A", "B", "C", "D"]) if (!useRegistry.getState().panels[id]) panel(id);
  localStorage.setItem(LAYOUT_KEY, JSON.stringify({ rails, floating: {}, zOrder: [], collapsed: {} }));
  return render(<DockHost module="develop">{null}</DockHost>);
}

const columns = () => useDockStore.getState().rails.map((r) => r.panels);
const floating = () => Object.keys(useDockStore.getState().floating);
const float = (id: string) => act(() => dropToFloat(id, 200, 100, 300));
const title = (id: string) => screen.getByRole("button", { name: id });

function click(id: string, keys: { ctrlKey?: boolean; metaKey?: boolean } = {}) {
  fireEvent.pointerDown(title(id), { button: 0, clientX: 40, clientY: 40, ...keys });
  fireEvent.pointerUp(window, { button: 0, clientX: 40, clientY: 40, ...keys });
}
const ctrlClick = (id: string) => click(id, { ctrlKey: true });

/** Let the debounced layout save (300ms) run, then close the window. */
async function quit(view: { unmount: () => void }) {
  await act(() => new Promise((r) => setTimeout(r, 350)));
  view.unmount();
  useDockStore.setState({ module: null, rails: [], floating: {}, zOrder: [] });
}

describe("returning a floating panel to its place", () => {
  it("puts a panel dragged onto the canvas back between its neighbours on Ctrl+click", () => {
    const view = boot();
    const dock = view.container.firstElementChild!;
    vi.spyOn(dock, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 1200, 800));
    fireEvent.pointerDown(title("B"), { button: 0, clientX: 1000, clientY: 300 });
    fireEvent.pointerMove(window, { clientX: 600, clientY: 400 });
    fireEvent.pointerUp(window, { clientX: 600, clientY: 400 });
    expect(floating()).toEqual(["B"]);
    expect(columns()).toEqual([["A", "C"]]);

    ctrlClick("B");
    expect(floating()).toEqual([]);
    expect(columns()).toEqual([["A", "B", "C"]]);
    expect(useDockStore.getState().collapsed.B).toBeFalsy();
  });

  it("returns it from the header's menu, offered only while it floats", () => {
    boot();
    fireEvent.contextMenu(title("B"));
    expect(screen.queryByText(RETURN)).toBeNull();
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });

    float("B");
    fireEvent.contextMenu(title("B"));
    fireEvent.click(screen.getByText(RETURN));
    expect(columns()).toEqual([["A", "B", "C"]]);
  });

  it("returns it from the keyboard with Ctrl+Enter", () => {
    boot();
    float("B");
    fireEvent.keyDown(title("B"), { key: "Enter", ctrlKey: true });
    expect(columns()).toEqual([["A", "B", "C"]]);
  });

  it("names the gesture in the header's tooltip only while it floats", () => {
    boot();
    expect(title("B").title).not.toContain("Ctrl+click");
    float("B");
    expect(title("B").title).toContain("Ctrl+click to return it to its place");
  });

  it("still remembers the place after the window is moved again", () => {
    boot();
    float("B");
    act(() => dropToFloat("B", 500, 300, 300));
    ctrlClick("B");
    expect(columns()).toEqual([["A", "B", "C"]]);
  });

  it.each([
    ["A", "B"],
    ["B", "A"],
  ])("keeps the column's order when several return, %s first", (first, second) => {
    for (const order of [["A", "B"], ["B", "A"]]) {
      const view = boot();
      order.forEach(float);
      ctrlClick(first);
      ctrlClick(second);
      expect(columns()).toEqual([["A", "B", "C"]]);
      view.unmount();
      useDockStore.setState({ module: null });
    }
  });

  it("rebuilds a column that emptied, at its position and width, for each panel it held", () => {
    boot([
      { id: "left-1", side: "left", width: 320, panels: ["A", "B"] },
      { id: "left-2", side: "left", width: 260, panels: ["C"] },
    ]);
    float("A");
    float("B");
    expect(columns()).toEqual([["C"]]);
    ctrlClick("B");
    ctrlClick("A");
    expect(columns()).toEqual([["A", "B"], ["C"]]);
    expect(useDockStore.getState().rails[0].width).toBe(320);
  });

  it("shows the side it returns to when that side is hidden", () => {
    boot();
    float("B");
    act(() => toggleDockSide("right"));
    ctrlClick("B");
    expect(useDockStore.getState().hidden.right).toBe(false);
  });

  it("forgets the place once the panel is docked elsewhere", () => {
    boot([RIGHT, { id: "right-2", side: "right", width: 280, panels: ["D"] }]);
    float("B");
    act(() => dropToRail("B", "right-2", 0));
    float("B");
    ctrlClick("B");
    expect(columns()).toEqual([["A", "C"], ["B", "D"]]);
  });

  it("remembers the place across a restart", async () => {
    const view = boot();
    float("B");
    await quit(view);
    render(<DockHost module="develop">{null}</DockHost>);
    ctrlClick("B");
    expect(columns()).toEqual([["A", "B", "C"]]);
  });

  // A saved layout numbers its columns afresh, so a remembered column id could
  // name another column.
  it("remembers the place in a saved layout", () => {
    boot([
      { id: "develop-right-1", side: "right", width: 300, panels: ["A"] },
      { id: "x", side: "right", width: 300, panels: ["D"] },
      { id: "y", side: "right", width: 300, panels: ["B", "C"] },
    ]);
    float("A");
    float("B");
    act(() => {
      const id = addUserLayout("Mine");
      void applyDockLayout(id);
    });
    ctrlClick("B");
    expect(columns()).toEqual([["D"], ["B", "C"]]);
    ctrlClick("A");
    expect(columns()).toEqual([["A"], ["D"], ["B", "C"]]);
  });

  it("keeps the place through closing and reopening the window", () => {
    boot();
    float("B");
    act(() => closeDockPanel("B"));
    act(() => void reopenClosedDockPanel());
    ctrlClick("B");
    expect(columns()).toEqual([["A", "B", "C"]]);
  });

  it("finds the place of a panel, and beside a neighbour, that another has replaced", async () => {
    const view = boot();
    float("B");
    act(() => closeDockPanel("C"));
    await quit(view);
    act(() => {
      const { panels } = useRegistry.getState();
      const { A: _a, B: _b, ...rest } = panels;
      useRegistry.setState({ panels: rest });
      panel("A2", { replaces: ["A"] });
      panel("B2", { replaces: ["B"] });
    });
    render(<DockHost module="develop">{null}</DockHost>);
    ctrlClick("B2");
    expect(columns()).toEqual([["A2", "B2"]]);
  });

  it("docks a panel opened from the View menu at its default place", () => {
    panel("D", { defaultDock: { module: "develop", direction: "right" } });
    boot();
    act(() => toggleDockPanelFloating("D"));
    ctrlClick("D");
    expect(floating()).toEqual([]);
    expect(columns()).toEqual([["A", "B", "C", "D"]]);
  });

  it("leaves a floating panel with nowhere to return to as it was: no menu item, and a click that folds it", () => {
    panel("D", { defaultDock: { module: "library", direction: "right" } });
    boot();
    act(() => toggleDockPanelFloating("D"));
    fireEvent.contextMenu(title("D"));
    expect(screen.queryByText(RETURN)).toBeNull();
    expect(title("D").title).not.toContain("Ctrl+click");
    ctrlClick("D");
    expect(floating()).toEqual(["D"]);
    expect(useDockStore.getState().collapsed.D).toBe(true);
  });

  it("folds a docked panel on Ctrl+click, as before", () => {
    boot();
    ctrlClick("B");
    expect(useDockStore.getState().collapsed.B).toBe(true);
  });

  describe("on macOS", () => {
    beforeEach(() => vi.stubGlobal("safelightNative", { platform: "darwin" }));

    it("returns on Cmd+click, and names that key", () => {
      boot();
      float("B");
      expect(title("B").title).toContain("Cmd+click to return it to its place");
      click("B", { metaKey: true });
      expect(columns()).toEqual([["A", "B", "C"]]);
    });

    it("leaves Ctrl+click, the right-click there, to the menu", () => {
      boot();
      float("B");
      ctrlClick("B");
      expect(floating()).toEqual(["B"]);
      expect(useDockStore.getState().collapsed.B).toBeFalsy();
    });
  });
});
