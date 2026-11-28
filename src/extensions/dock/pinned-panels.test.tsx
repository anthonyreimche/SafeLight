// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// #320: a panel pinned in a side column keeps its place in the column but
// sticks to the top of it once scrolled there, so the panels below slide under
// it, like frozen rows in a spreadsheet. Pins belong to the panel, not the
// layout, and survive layout switches and restarts as a setting.

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { DockHost, useDockStore } from "../dock";
import { registerPanel, useRegistry } from "../registry";
import { registerEssentialModules } from "@/test/essential-modules.test-support";
import { DEFAULT_SETTINGS, updateSettings, useSettings } from "@/state/settings-store";
import { toggleDockPanelFloating } from "./actions";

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

afterEach(() => vi.restoreAllMocks());

function mount(direction: "left" | "bottom" = "left") {
  for (const title of ["A", "B", "C"]) {
    registerPanel("t", {
      id: `t.${title}`,
      title,
      component: Body,
      defaultDock: { module: "develop", direction },
    });
  }
  return render(<DockHost module="develop">{null}</DockHost>);
}

const title = (name: string) => screen.getByRole("button", { name });
const panelEl = (id: string) =>
  document.querySelector<HTMLElement>(`[data-dock-panel="${id}"]`)!;
const pinned = () => useSettings.getState().pinnedPanels;

describe("pinning a panel in a side column", () => {
  it("starts with nothing pinned", () => {
    expect(DEFAULT_SETTINGS.pinnedPanels).toEqual([]);
  });

  it("pins from the header's right-click menu", async () => {
    const user = userEvent.setup();
    mount();
    fireEvent.contextMenu(title("B"));
    await user.click(screen.getByRole("menuitem", { name: "Pin to top" }));
    expect(pinned()).toEqual(["t.B"]);
    expect(panelEl("t.B").className).toContain("sticky");
    expect(panelEl("t.A").className).not.toContain("sticky");
  });

  it("offers Unpin in the menu once pinned", async () => {
    const user = userEvent.setup();
    updateSettings({ pinnedPanels: ["t.B"] });
    mount();
    fireEvent.contextMenu(title("B"));
    await user.click(screen.getByRole("menuitem", { name: "Unpin" }));
    expect(pinned()).toEqual([]);
    expect(panelEl("t.B").className).not.toContain("sticky");
  });

  it("shows a pin button on a pinned header that unpins it", async () => {
    const user = userEvent.setup();
    updateSettings({ pinnedPanels: ["t.A"] });
    mount();
    expect(screen.queryByRole("button", { name: "Unpin B" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Unpin A" }));
    expect(pinned()).toEqual([]);
  });

  it("stacks a later pinned panel under the earlier ones", () => {
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(function (
      this: HTMLElement,
    ) {
      return this.dataset.dockPanel === "t.A" ? 40 : this.dataset.dockPanel ? 100 : 0;
    });
    updateSettings({ pinnedPanels: ["t.C", "t.A"] });
    mount();
    expect(panelEl("t.A").style.top).toBe("0px");
    expect(panelEl("t.C").style.top).toBe("40px");
  });

  it("restacks when a panel is pinned or unpinned", () => {
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(function (
      this: HTMLElement,
    ) {
      return this.dataset.dockPanel ? 30 : 0;
    });
    updateSettings({ pinnedPanels: ["t.C"] });
    mount();
    expect(panelEl("t.C").style.top).toBe("0px");
    act(() => updateSettings({ pinnedPanels: ["t.C", "t.B"] }));
    expect(panelEl("t.B").style.top).toBe("0px");
    expect(panelEl("t.C").style.top).toBe("30px");
  });

  it("leaves pinned panels open when another is expanded on its own", async () => {
    const user = userEvent.setup();
    updateSettings({ pinnedPanels: ["t.A"] });
    mount();
    await user.keyboard("{Alt>}");
    await user.click(title("C"));
    await user.keyboard("{/Alt}");
    expect(useDockStore.getState().collapsed).toMatchObject({ "t.B": true, "t.C": false });
    expect(useDockStore.getState().collapsed["t.A"]).toBeFalsy();
  });

  it("still lets a pinned panel be collapsed by hand", async () => {
    const user = userEvent.setup();
    updateSettings({ pinnedPanels: ["t.A"] });
    mount();
    await user.click(title("A"));
    expect(useDockStore.getState().collapsed["t.A"]).toBe(true);
  });
});

describe("where pinning doesn't apply", () => {
  it("isn't offered in a bottom strip", () => {
    mount("bottom");
    fireEvent.contextMenu(title("A"));
    expect(screen.queryByRole("menuitem", { name: "Pin to top" })).toBeNull();
  });

  it("isn't offered in a floating window", () => {
    mount();
    act(() => toggleDockPanelFloating("t.B"));
    act(() => toggleDockPanelFloating("t.B"));
    expect(useDockStore.getState().floating["t.B"]).toBeDefined();
    fireEvent.contextMenu(title("B"));
    expect(screen.queryByRole("menuitem", { name: "Pin to top" })).toBeNull();
  });

  it("doesn't stick a pinned panel in a bottom strip", () => {
    updateSettings({ pinnedPanels: ["t.A"] });
    mount("bottom");
    expect(panelEl("t.A").className).not.toContain("sticky");
  });
});

describe("the pinned panels setting", () => {
  it("keeps only panel ids", () => {
    updateSettings({ pinnedPanels: ["t.A", 3, null, "t.B"] as unknown as string[] });
    expect(pinned()).toEqual(["t.A", "t.B"]);
  });
});
