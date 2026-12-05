// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Rig finding 4 (3.2.10): a module shown before the extensions that dock panels
// in it by default have started (a relaunch straight into the Library) seeds
// its default arrangement from the few registered so far. Until the person
// changes something, a late panel joins the defaults, and the partial
// arrangement is never saved.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { applyDockLayout, CUSTOM_LAYOUT, initModule, useLayoutStore } from "./layouts";
import { layoutKey, useDockStore } from "./store";
import { setRailWidth } from "./actions";
import { registerPanel, useRegistry } from "../registry";
import { registerEssentialModules } from "@/test/essential-modules.test-support";

const Empty = () => null;
const panel = (id: string, order: number) =>
  registerPanel(`ext.${id}`, {
    id,
    title: id,
    component: Empty,
    defaultDock: { module: "library", direction: "left", order },
  });
const leftPanels = () => useDockStore.getState().rails.filter((r) => r.side === "left").flatMap((r) => r.panels);

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  useRegistry.setState({ panels: {}, modules: {}, layouts: {} });
  registerEssentialModules();
  useDockStore.setState({ module: null, rails: [], floating: {}, zOrder: [], collapsed: {}, open: [] });
  applyDockLayout(CUSTOM_LAYOUT);
});

afterEach(() => {
  vi.useRealTimers();
  localStorage.clear();
});

describe("a module's defaults while its panels are still starting", () => {
  it("take in a panel that registers late, and save nothing", () => {
    panel("x.folders", 1);
    initModule("library");
    expect(leftPanels()).toEqual(["x.folders"]);
    panel("x.filters", 2);
    panel("x.info", 3);
    vi.advanceTimersByTime(1000);
    expect(leftPanels()).toEqual(["x.folders", "x.filters", "x.info"]);
    expect(localStorage.getItem(layoutKey("library"))).toBeNull();
    expect(useLayoutStore.getState().activeId).toBe(CUSTOM_LAYOUT);
  });

  it("stop once the person changes the arrangement", () => {
    panel("x.folders", 1);
    initModule("library");
    const rail = useDockStore.getState().rails[0];
    setRailWidth(rail.id, 300);
    vi.advanceTimersByTime(1000);
    panel("x.filters", 2);
    vi.advanceTimersByTime(1000);
    expect(leftPanels()).toEqual(["x.folders"]);
  });
});
