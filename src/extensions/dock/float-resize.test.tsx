// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Floating windows widen from the right edge up to the whole workspace (#314).
// With Preferences ▸ Interface ▸ Resize floating panels' height on, the bottom
// edge sets the height and the corner both; off (the default), a window keeps
// its natural height, as before.

import { describe, it, expect, beforeEach } from "vitest";
import { act, render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { DockHost, useDockStore, type FloatState } from "../dock";
import { registerPanel, useRegistry } from "../registry";
import { registerEssentialModules } from "@/test/essential-modules.test-support";
import { DEFAULT_SETTINGS, updateSettings, useSettings } from "@/state/settings-store";

const LAYOUT_KEY = "sl_dock_layout_v4:develop";
const Body = () => <div>body</div>;

beforeEach(() => {
  localStorage.clear();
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
});

/** Boot the dock with one panel floating at `float`. */
function mount(float: FloatState) {
  registerPanel("t", { id: "t.float", title: "Float", component: Body });
  localStorage.setItem(
    LAYOUT_KEY,
    JSON.stringify({ rails: [], floating: { "t.float": float }, zOrder: ["t.float"], collapsed: {} }),
  );
  const view = render(<DockHost module="develop">{null}</DockHost>);
  const win = () => view.container.querySelector<HTMLElement>(".sl-floating-panel")!;
  const grip = (axes: "x" | "y" | "xy") =>
    win().querySelector<HTMLElement>(`[data-float-resize="${axes}"]`)!;
  return { view, win, grip };
}

const float = () => useDockStore.getState().floating["t.float"];

/** Give `el` a measured box; jsdom lays nothing out. */
function measure(el: Element, width: number, height: number) {
  Object.defineProperty(el, "getBoundingClientRect", {
    configurable: true,
    value: () => ({ x: 0, y: 0, left: 0, top: 0, right: width, bottom: height, width, height }),
  });
}

async function drag(handle: Element, dx: number, dy: number) {
  await userEvent.pointer([
    { keys: "[MouseLeft>]", target: handle, coords: { clientX: 100, clientY: 100 } },
    { target: handle, coords: { clientX: 100 + dx, clientY: 100 + dy } },
    { keys: "[/MouseLeft]", target: handle },
  ]);
}

describe("a floating window's height, by default", () => {
  it("has only its right edge to drag", () => {
    const { grip } = mount({ x: 40, y: 40, width: 300 });
    expect(grip("x")).not.toBeNull();
    expect(grip("y")).toBeNull();
    expect(grip("xy")).toBeNull();
  });

  it("widens past the old 480px limit", async () => {
    const { grip } = mount({ x: 40, y: 40, width: 300 });
    await drag(grip("x"), 400, 0);
    expect(float()).toEqual({ x: 40, y: 40, width: 700 });
  });

  it("caps its natural height in window terms, undoing the UI-scale zoom's inflation of vh", () => {
    const { win } = mount({ x: 40, y: 40, width: 300 });
    const scroller = win().querySelector(".overflow-y-auto");
    expect(scroller?.className).toContain("max-h-[calc(70vh/var(--sl-ui-scale,1))]");
  });

  it("stays its natural height, keeping a height set while the setting was on", () => {
    const { win } = mount({ x: 40, y: 40, width: 300, height: 500 });
    expect(win().style.height).toBe("");
    expect(float().height).toBe(500);
  });

  it("takes the kept height when the setting is turned on", () => {
    const { win } = mount({ x: 40, y: 40, width: 300, height: 500 });
    act(() => updateSettings({ floatPanelHeight: true }));
    expect(win().style.height).toBe("500px");
  });
});

describe("resizing a floating window with its height on", () => {
  beforeEach(() => updateSettings({ floatPanelHeight: true }));

  it("has a right edge, a bottom edge and a corner to drag", () => {
    const { grip } = mount({ x: 40, y: 40, width: 300 });
    expect(grip("x")).not.toBeNull();
    expect(grip("y")).not.toBeNull();
    expect(grip("xy")).not.toBeNull();
  });

  it("takes a height from the bottom edge, starting at the height it had", async () => {
    const { win, grip } = mount({ x: 40, y: 40, width: 300 });
    measure(win(), 300, 260);
    await drag(grip("y"), 0, 140);
    expect(float()).toEqual({ x: 40, y: 40, width: 300, height: 400 });
    expect(win().style.height).toBe("400px");
  });

  it("sizes both ways from the corner", async () => {
    const { grip } = mount({ x: 40, y: 40, width: 300, height: 300 });
    await drag(grip("xy"), 200, 150);
    expect(float()).toEqual({ x: 40, y: 40, width: 500, height: 450 });
  });

  it("grows no further than the workspace", async () => {
    const { view, grip } = mount({ x: 100, y: 50, width: 300, height: 300 });
    measure(view.container.firstElementChild!, 1000, 700);
    await drag(grip("xy"), 5000, 5000);
    expect(float()).toEqual({ x: 100, y: 50, width: 900, height: 650 });
  });

  it("lets a centred window fill the workspace", async () => {
    const { view, grip } = mount({ x: 0, y: 0, width: 300, height: 300, centered: true });
    measure(view.container.firstElementChild!, 1000, 700);
    await drag(grip("xy"), 5000, 5000);
    expect(float()).toEqual({ x: 0, y: 0, width: 1000, height: 700, centered: true });
  });

  it("goes back to its natural height on a double-click of the bottom edge", async () => {
    const { win, grip } = mount({ x: 40, y: 40, width: 300, height: 500 });
    await userEvent.dblClick(grip("y"));
    expect(float()).toEqual({ x: 40, y: 40, width: 300 });
    expect(win().style.height).toBe("");
  });

  it("folds to its header when collapsed, keeping the height for later", async () => {
    const { win } = mount({ x: 40, y: 40, width: 300, height: 500 });
    act(() => useDockStore.setState({ collapsed: { "t.float": true } }));
    expect(win().style.height).toBe("");
    expect(float().height).toBe(500);
  });

  it("keeps its height across a restart", async () => {
    const first = mount({ x: 40, y: 40, width: 300, height: 300 });
    await drag(first.grip("y"), 0, 100);
    await act(() => new Promise((r) => setTimeout(r, 350)));
    first.view.unmount();

    render(<DockHost module="develop">{null}</DockHost>);
    expect(float()).toEqual({ x: 40, y: 40, width: 300, height: 400 });
  });
});
