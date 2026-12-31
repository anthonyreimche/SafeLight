// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A panel header's menu leads to the extension the panel comes from: its page
// in the Extensions window and its section in Preferences (#471).

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { DockHost, useDockStore } from "../dock";
import { dropToFloat } from "./actions";
import { CORE_EXTENSION_ID } from "../core-extension";
import { useInstalledPlugins } from "../loader";
import { registerPanel, registerSettings, useRegistry } from "../registry";
import { useRunningPlugins, type RunningInstance } from "../running-plugins";
import { useExtStoreUI } from "../store-ui";
import { registerEssentialModules } from "@/test/essential-modules.test-support";
import { DEFAULT_SETTINGS, updateSettings, useSettings } from "@/state/settings-store";
import { closeExtensions, useExtensionsOpen } from "@/ui/components/extensions-dialog-store";
import { closePreferences, usePreferencesStore } from "@/ui/preferences/preferences-store";

const EXTENSIONS = "View in Extensions";
const PREFERENCES = "Open in Preferences";
const Body = () => <div>body</div>;

beforeEach(() => {
  localStorage.clear();
  useRegistry.setState({ panels: {}, modules: {}, layouts: {}, settings: {} });
  registerEssentialModules();
  useSettings.setState({ ...DEFAULT_SETTINGS });
  useRunningPlugins.setState({ ids: [], instances: [] });
  useInstalledPlugins.setState({ ids: [] });
  useExtStoreUI.setState({ view: "list", selected: null, pendingDetail: null });
  closeExtensions();
  closePreferences();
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

function show(
  extensionId: string,
  source?: RunningInstance["source"],
  { settings = false, direction = "left" as "left" | "bottom" } = {},
) {
  if (source)
    useRunningPlugins.setState({
      ids: [extensionId],
      instances: [{ id: extensionId, source, name: "Acme", version: "1.0.0" }],
    });
  registerPanel(extensionId, {
    id: "p",
    title: "P",
    component: Body,
    defaultDock: { module: "develop", direction },
  });
  if (settings)
    registerSettings(extensionId, { fields: [{ key: "a", type: "boolean", label: "A", default: false }] });
  return render(<DockHost module="develop">{null}</DockHost>);
}

const header = () => screen.getByRole("button", { name: "P" });
const openMenu = () => fireEvent.contextMenu(header());
const offered = (label: string) => screen.queryByRole("menuitem", { name: label }) !== null;
const choose = (label: string) => fireEvent.click(screen.getByRole("menuitem", { name: label }));

describe("a panel's extension in its header's menu", () => {
  it.each(["installed", "builtin"] as const)("opens an %s extension's page in Extensions", (source) => {
    show("acme.widget", source);
    openMenu();
    choose(EXTENSIONS);
    expect(useExtensionsOpen.getState().open).toBe(true);
    expect(useExtStoreUI.getState().pendingDetail).toBe("acme.widget");
  });

  it("opens the extension's section in Preferences", () => {
    show("acme.widget", "installed", { settings: true });
    openMenu();
    choose(PREFERENCES);
    expect(usePreferencesStore.getState()).toMatchObject({ open: true, target: "acme.widget" });
  });

  it("offers Preferences only when the extension has settings", () => {
    show("acme.widget", "installed");
    openMenu();
    expect(offered(EXTENSIONS)).toBe(true);
    expect(offered(PREFERENCES)).toBe(false);
  });

  it("offers a dev-folder extension's settings, but no page when it has none", () => {
    show("acme.widget", "dev", { settings: true });
    openMenu();
    expect(offered(EXTENSIONS)).toBe(false);
    expect(offered(PREFERENCES)).toBe(true);
  });

  it("opens the installed extension's page from its dev-folder copy", () => {
    useInstalledPlugins.setState({ ids: ["acme.widget"] });
    show("acme.widget", "dev");
    openMenu();
    choose(EXTENSIONS);
    expect(useExtStoreUI.getState().pendingDetail).toBe("acme.widget");
  });

  it("opens an official extension's repository page from a dev-folder copy that isn't installed", () => {
    show("safelight.histogram", "dev");
    openMenu();
    choose(EXTENSIONS);
    expect(useExtStoreUI.getState().pendingDetail).toMatch(/^anthonyreimche\/.+/);
  });

  it("offers neither for a panel of Safelight's own", () => {
    show(CORE_EXTENSION_ID, "builtin", { settings: true });
    openMenu();
    expect(offered(EXTENSIONS)).toBe(false);
    expect(offered(PREFERENCES)).toBe(false);
    expect(offered("Pin to top")).toBe(true);
  });

  it("offers both on a floating panel", () => {
    show("acme.widget", "installed", { settings: true });
    act(() => dropToFloat("p", 200, 100, 300));
    openMenu();
    expect(offered(EXTENSIONS) && offered(PREFERENCES)).toBe(true);
  });

  it("offers both in the bottom strip, and says there is a menu", () => {
    show("acme.widget", "installed", { settings: true, direction: "bottom" });
    expect(header().title).toContain("Right-click for more");
    openMenu();
    expect(offered(EXTENSIONS) && offered(PREFERENCES)).toBe(true);
    expect(offered("Pin to top")).toBe(false);
  });

  it("names the windows as they are titled in the language picked", () => {
    show("acme.widget", "installed", { settings: true });
    act(() => updateSettings({ language: "de" }));
    openMenu();
    expect(offered("In „Erweiterungen“ anzeigen") && offered("In „Einstellungen“ öffnen")).toBe(true);
  });
});

it("hints at the menu on a panel with nothing of its own in it, which can still be moved", () => {
  show("acme.widget", "dev", { direction: "bottom" });
  expect(header().title).toContain("Right-click");
});
