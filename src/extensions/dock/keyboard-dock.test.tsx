// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// What a drag does in the dock, done without one: a panel moves from its
// header's menu, a rail or window is resized from its focused edge, and the
// focus stays with the panel it was on (#425).

import { beforeEach, describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { DockHost, useDockStore, type FloatState, type RailState } from "../dock";
import { registerPanel, useRegistry } from "../registry";
import { ownsKey } from "@/state/keybindings-store";
import { DEFAULT_SETTINGS, updateSettings, useSettings } from "@/state/settings-store";
import { registerEssentialModules } from "@/test/essential-modules.test-support";
import { MAX_RAIL, MIN_BOTTOM, MIN_FLOAT, MIN_RAIL } from "./store";

const LAYOUT_KEY = "sl_dock_layout_v4:develop";
const Body = () => <button>inside</button>;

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

const rail = (side: RailState["side"], panels: string[]): RailState => ({
  id: side,
  side,
  width: 280,
  ...(side === "bottom" ? { height: 120 } : {}),
  panels,
});

function mount(rails: RailState[], floating: Record<string, FloatState> = {}) {
  for (const id of ["A", "B", "C"]) {
    registerPanel("t", { id, title: id, component: Body, allowBottomDock: id !== "C" });
  }
  localStorage.setItem(
    LAYOUT_KEY,
    JSON.stringify({ rails, floating, zOrder: Object.keys(floating), collapsed: {} }),
  );
  render(<DockHost module="develop">{null}</DockHost>);
}

const title = (id: string) => screen.getByRole("button", { name: id });
const openMenu = (id: string) => {
  title(id).focus();
  fireEvent.contextMenu(title(id));
};
const offered = () => screen.getAllByRole("menuitem").map((el) => el.textContent);
const choose = async (id: string, item: string) => {
  openMenu(id);
  await userEvent.click(screen.getByRole("menuitem", { name: item }));
};
const panelsOn = (side: RailState["side"]) =>
  useDockStore.getState().rails.filter((r) => r.side === side).flatMap((r) => r.panels);
const railOn = (side: RailState["side"]) => useDockStore.getState().rails.find((r) => r.side === side);

describe("moving a panel from its header's menu", () => {
  it("offers the moves there are from where the panel sits", () => {
    mount([rail("left", ["A", "B", "C"])]);
    openMenu("A");
    expect(offered()).toEqual(
      expect.arrayContaining(["Move down", "Move to the right side", "Move to the bottom", "Float"]),
    );
    expect(offered()).not.toContain("Move up");
    expect(offered()).not.toContain("Move to the left side");
  });

  it("offers the bottom only to a panel that lays out across it", () => {
    mount([rail("left", ["A", "C"])]);
    openMenu("C");
    expect(offered()).not.toContain("Move to the bottom");
  });

  it("moves it within its column and keeps the focus on it", async () => {
    mount([rail("left", ["A", "B", "C"])]);
    await choose("A", "Move down");
    expect(panelsOn("left")).toEqual(["B", "A", "C"]);
    expect(document.activeElement).toBe(title("A"));
    await choose("C", "Move up");
    expect(panelsOn("left")).toEqual(["B", "C", "A"]);
  });

  it("names the moves along a bottom strip by its direction", async () => {
    mount([rail("bottom", ["A", "B"])]);
    await choose("B", "Move left");
    expect(panelsOn("bottom")).toEqual(["B", "A"]);
    openMenu("B");
    expect(offered()).toContain("Move right");
  });

  it("moves it to another side, into the rail there or a new one, and keeps the focus on it", async () => {
    mount([rail("left", ["A", "B"]), rail("right", ["C"])]);
    await choose("A", "Move to the right side");
    expect(panelsOn("right")).toEqual(["C", "A"]);
    expect(document.activeElement).toBe(title("A"));
    await choose("A", "Move to the bottom");
    expect(panelsOn("bottom")).toEqual(["A"]);
    expect(document.activeElement).toBe(title("A"));
  });

  it("floats it, and docks a floating one", async () => {
    mount([rail("left", ["A", "B"])]);
    await choose("A", "Float");
    expect(Object.keys(useDockStore.getState().floating)).toEqual(["A"]);
    expect(document.activeElement).toBe(title("A"));
    openMenu("A");
    expect(offered()).not.toContain("Float");
    await userEvent.click(screen.getByRole("menuitem", { name: "Move to the left side" }));
    expect(panelsOn("left")).toEqual(["B", "A"]);
  });
});

describe("closing a panel from the keyboard", () => {
  it("moves the focus to the panel that takes its place, or the one before", async () => {
    mount([rail("left", ["A", "B", "C"])]);
    const close = async (id: string) => {
      screen.getByRole("button", { name: `Close ${id} panel` }).focus();
      await userEvent.keyboard("{Enter}");
    };
    await close("B");
    expect(document.activeElement).toBe(title("C"));
    await close("C");
    expect(document.activeElement).toBe(title("A"));
  });

  it("leaves the focus alone after a click, so Space stays the photo's", async () => {
    mount([rail("left", ["A", "B"])]);
    await userEvent.click(screen.getByRole("button", { name: "Close A panel" }));
    expect(document.activeElement).toBe(document.body);
  });
});

describe("a header the keyboard is on", () => {
  it("keeps the focus as its panel goes back to its place", async () => {
    mount([rail("left", ["B"])], { A: { x: 0, y: 0, width: 300, home: { side: "left", railIndex: 0, width: 280, order: ["A", "B"] } } });
    title("A").focus();
    await userEvent.keyboard("{Control>}{Enter}{/Control}");
    expect(panelsOn("left")).toEqual(["A", "B"]);
    expect(document.activeElement).toBe(title("A"));
  });

  it("takes the focus from its pin, which goes as it is unpinned", async () => {
    updateSettings({ pinnedPanels: ["A"] });
    mount([rail("left", ["A", "B"])]);
    screen.getByRole("button", { name: "Unpin A" }).focus();
    await userEvent.keyboard("{Enter}");
    expect(document.activeElement).toBe(title("A"));
  });
});

describe("resizing from the keyboard", () => {
  const edge = (name: string) => screen.getByRole("separator", { name });

  it("moves a side column's edge the way the arrow points", async () => {
    mount([rail("left", ["A"]), rail("right", ["C"])]);
    edge("Width of the left panels").focus();
    await userEvent.keyboard("{ArrowRight}");
    expect(railOn("left")?.width).toBe(290);
    edge("Width of the right panels").focus();
    await userEvent.keyboard("{ArrowRight}{ArrowRight}");
    expect(railOn("right")?.width).toBe(260);
  });

  it("goes to the narrowest with Home and the widest with End, in bigger steps with Shift", async () => {
    mount([rail("right", ["C"])]);
    const handle = edge("Width of the right panels");
    handle.focus();
    await userEvent.keyboard("{End}");
    expect(railOn("right")?.width).toBe(MAX_RAIL);
    await userEvent.keyboard("{Home}");
    expect(railOn("right")?.width).toBe(MIN_RAIL);
    await userEvent.keyboard("{Shift>}{ArrowLeft}{/Shift}");
    expect(railOn("right")?.width).toBe(MIN_RAIL + 50);
    expect(handle.getAttribute("aria-valuenow")).toBe(String(MIN_RAIL + 50));
    expect(handle.getAttribute("aria-valuemin")).toBe(String(MIN_RAIL));
    expect(handle.getAttribute("aria-valuemax")).toBe(String(MAX_RAIL));
    expect(handle.getAttribute("aria-orientation")).toBe("vertical");
  });

  it("sets the bottom strip's height", async () => {
    mount([rail("bottom", ["A"])]);
    edge("Height of the bottom panels").focus();
    await userEvent.keyboard("{ArrowUp}");
    expect(railOn("bottom")?.height).toBe(130);
    await userEvent.keyboard("{Home}");
    expect(railOn("bottom")?.height).toBe(MIN_BOTTOM);
  });

  it("sets a floating window's width, and its height when that is on", async () => {
    updateSettings({ floatPanelHeight: true });
    mount([], { A: { x: 40, y: 40, width: 300, height: 200 } });
    const float = () => useDockStore.getState().floating.A;
    edge("Width of the A window").focus();
    await userEvent.keyboard("{ArrowRight}");
    expect(float().width).toBe(310);
    await userEvent.keyboard("{Home}");
    expect(float().width).toBe(MIN_FLOAT);
    edge("Height of the A window").focus();
    await userEvent.keyboard("{ArrowDown}");
    expect(float().height).toBe(210);
    await userEvent.keyboard("{Enter}");
    expect(float().height).toBeUndefined();
  });

  it("takes no focus from a drag, after which the arrows are still the photos'", async () => {
    mount([rail("left", ["A"])]);
    title("A").focus();
    await userEvent.click(edge("Width of the left panels"));
    expect(document.activeElement).toBe(title("A"));
  });

  it("keeps the arrows from the app's shortcuts, which step through the photos", () => {
    mount([rail("left", ["A"])]);
    const e = new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true });
    edge("Width of the left panels").dispatchEvent(e);
    expect(ownsKey(e)).toBe(true);
  });
});

describe("what a screen reader hears of the dock", () => {
  it("names each side and each panel", () => {
    mount([rail("left", ["A"]), rail("bottom", ["B"])]);
    expect(screen.getByRole("region", { name: "Left panels" })).not.toBeNull();
    expect(screen.getByRole("region", { name: "Bottom panels" })).not.toBeNull();
    expect(screen.getByRole("group", { name: "A" })).not.toBeNull();
  });
});
