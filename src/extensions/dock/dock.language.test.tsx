// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A dock panel's header speaks the interface language (#326); the panel's
// title stays as its extension gives it.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act, render, screen } from "@testing-library/react";
import { DockHost, useDockStore } from "../dock";
import { registerPanel, useRegistry } from "../registry";
import { registerEssentialModules } from "@/test/essential-modules.test-support";
import { DEFAULT_SETTINGS, updateSettings, useSettings } from "@/state/settings-store";
import { textIn } from "@/i18n/i18n.test-support";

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

afterEach(() => {
  act(() => updateSettings({ language: "system" }));
});

describe("dock panel header language", () => {
  it("names the close button and gestures in the language picked, without a restart", () => {
    registerPanel("t", {
      id: "t.A",
      title: "A",
      component: Body,
      defaultDock: { module: "develop", direction: "left" },
    });
    render(<DockHost module="develop">{null}</DockHost>);
    expect(screen.getByRole("button", { name: "Close A panel" })).toBeTruthy();
    act(() => updateSettings({ language: "de" }));
    const close = screen.getByRole("button", { name: textIn("de", "dock.closePanel", { title: "A" }) });
    expect(close.getAttribute("title")).toBe(textIn("de", "dock.close.tooltip"));
    expect(screen.getByRole("button", { name: "A" }).getAttribute("title")).toContain(textIn("de", "dock.header.drag"));
  });
});
