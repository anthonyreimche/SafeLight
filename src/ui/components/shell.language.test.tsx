// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The app shell's chrome speaks the interface language (#326): the top bar,
// its menus, the module tabs and the storage banner switch with it at once.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { updateSettings } from "@/state/settings-store";
import { useProjectStore } from "@/project/project-store";
import { registerPanel, useRegistry } from "@/extensions/registry";
import { setExtensionName } from "@/extensions/param-registry";
import { textIn } from "@/i18n/i18n.test-support";
import { TopBar } from "./TopBar";
import { ViewMenu } from "./ViewMenu";
import { LayoutMenu } from "./LayoutMenu";
import { StorageBanner } from "./StorageBanner";

const Body = () => null;

beforeEach(() => {
  window.history.replaceState({}, "", "/");
  useRegistry.setState({ panels: {}, themes: {} });
});

afterEach(() => {
  act(() => updateSettings({ language: "system" }));
  useProjectStore.setState({ openError: null, openErrorRecentId: null, openErrorReadOnly: false });
});

describe("shell chrome language", () => {
  it("names the top bar's buttons in the language picked, without a restart", () => {
    render(<TopBar />);
    expect(screen.getByRole("button", { name: "Extensions" })).toBeTruthy();
    act(() => updateSettings({ language: "de" }));
    expect(screen.getByRole("button", { name: textIn("de", "shell.extensions") })).toBeTruthy();
    expect(screen.getByRole("button", { name: textIn("de", "prefs.title") }).getAttribute("title")).toBe(
      textIn("de", "shell.preferences.tooltip", { preferences: textIn("de", "prefs.title") }),
    );
    expect(screen.getByRole("button", { name: textIn("de", "shell.reportIssue") })).toBeTruthy();
    expect(screen.getByRole("navigation", { name: textIn("de", "shell.modules") })).toBeTruthy();
  });

  it("translates the View menu, keeping panel titles as their extensions give them", async () => {
    setExtensionName("gmic", "G'MIC");
    registerPanel("gmic", { id: "gmic.vignette", title: "Vignette", component: Body });
    act(() => updateSettings({ language: "fr" }));
    render(<ViewMenu />);
    await userEvent.setup().click(screen.getByRole("button", { name: textIn("fr", "shell.view") }));
    expect(screen.getByText(textIn("fr", "shell.view.panels"))).toBeTruthy();
    expect(screen.getByText(textIn("fr", "settings.theme"))).toBeTruthy();
    expect(screen.getByRole("menuitemcheckbox", { name: "Vignette" }).getAttribute("title")).toBe(
      textIn("fr", "shell.panelFromSource", { title: "Vignette", source: "G'MIC" }),
    );
  });

  it("translates the Layout menu's own items", async () => {
    act(() => updateSettings({ language: "zh-Hans" }));
    render(<LayoutMenu />);
    await userEvent.setup().click(screen.getByRole("button", { name: textIn("zh-Hans", "shell.layout") }));
    expect(screen.getByRole("menuitemcheckbox", { name: textIn("zh-Hans", "shell.layout.custom") })).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: textIn("zh-Hans", "shell.layout.manage") })).toBeTruthy();
  });

  it("translates the storage banner's buttons", () => {
    useProjectStore.setState({ openError: "Couldn't open", openErrorRecentId: "r1", openErrorReadOnly: true });
    act(() => updateSettings({ language: "zh-Hant" }));
    render(<StorageBanner />);
    expect(screen.getByRole("button", { name: textIn("zh-Hant", "prefs.title") })).toBeTruthy();
    expect(screen.getByRole("button", { name: textIn("zh-Hant", "shell.removeFromRecents") })).toBeTruthy();
  });
});
