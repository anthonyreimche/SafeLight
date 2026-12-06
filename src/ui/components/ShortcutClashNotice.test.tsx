// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The top bar's word, once the extensions have loaded, that two of them
// default to the same keys (or one to Safelight's own), and which one has them.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useExternalPluginsSettled } from "@/extensions/loader";
import { setExtensionName } from "@/extensions/param-registry";
import { registerExtensionAction, setBinding, useExtensionActions, useKeybindings } from "@/state/keybindings-store";
import { usePreferencesStore } from "@/ui/preferences/preferences-store";
import { ShortcutClashNotice, useDismissedShortcutClashes } from "./ShortcutClashNotice";

const noop = () => {};

const registerCopy = () =>
  registerExtensionAction("acme.copies", { id: "acme.copies.create", label: "Create virtual copy", defaultCombo: "Ctrl+'", handler: noop });
const registerGrid = () =>
  registerExtensionAction("acme.crop", { id: "acme.crop.grid", label: "Show grid", defaultCombo: "Ctrl+'", handler: noop });

beforeEach(() => {
  localStorage.clear();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  useKeybindings.setState({ overrides: {} });
  useExtensionActions.setState({ actions: new Map() });
  useDismissedShortcutClashes.setState({ keys: new Set() });
  usePreferencesStore.setState({ open: false, target: undefined });
  useExternalPluginsSettled.setState({ settled: true });
  setExtensionName("acme.copies", "Virtual Copies");
  setExtensionName("acme.crop", "Crop");
  setExtensionName("acme.tool", "Tool Box");
});

afterEach(() => {
  vi.restoreAllMocks();
  useExternalPluginsSettled.setState({ settled: false });
});

describe("ShortcutClashNotice", () => {
  it("shows nothing without a clash", () => {
    registerCopy();
    const { container } = render(<ShortcutClashNotice />);
    expect(container.textContent).toBe("");
  });

  it("names both extensions and the one that has the keys, in one notice", () => {
    registerGrid();
    registerCopy();
    render(<ShortcutClashNotice />);
    expect(screen.getAllByRole("status")).toHaveLength(1);
    screen.getByText("Crop and Virtual Copies both use Ctrl+'; Virtual Copies has it.");
  });

  it("says Safelight keeps its own keys from an extension's default", () => {
    registerExtensionAction("acme.tool", { id: "acme.tool.run", label: "Run", defaultCombo: "Ctrl+B", handler: noop });
    render(<ShortcutClashNotice />);
    screen.getByText("Tool Box uses Ctrl+B, one of Safelight's own shortcuts; Safelight keeps it.");
  });

  it("counts several clashes, naming each in its tooltip", () => {
    registerGrid();
    registerCopy();
    registerExtensionAction("acme.tool", { id: "acme.tool.run", label: "Run", defaultCombo: "Ctrl+B", handler: noop });
    render(<ShortcutClashNotice />);
    const message = screen.getByText("2 extension shortcuts share keys with other actions.");
    expect(message.title).toBe(
      "Crop and Virtual Copies both use Ctrl+'; Virtual Copies has it.\n" +
        "Tool Box uses Ctrl+B, one of Safelight's own shortcuts; Safelight keeps it.",
    );
  });

  it("waits until the extensions have loaded", () => {
    useExternalPluginsSettled.setState({ settled: false });
    registerGrid();
    registerCopy();
    render(<ShortcutClashNotice />);
    expect(screen.queryByRole("status")).toBeNull();
    act(() => useExternalPluginsSettled.setState({ settled: true }));
    screen.getByRole("status");
  });

  it("goes once the person rebinds one", () => {
    registerGrid();
    registerCopy();
    render(<ShortcutClashNotice />);
    act(() => setBinding("acme.crop.grid", "Ctrl+Alt+O"));
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("opens Preferences on Shortcuts to choose other keys", async () => {
    registerGrid();
    registerCopy();
    const user = userEvent.setup();
    render(<ShortcutClashNotice />);
    await user.click(screen.getByRole("button", { name: "Choose keys" }));
    expect(usePreferencesStore.getState()).toMatchObject({ open: true, target: "Shortcuts" });
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("stays away once dismissed, until another clash comes", async () => {
    registerGrid();
    registerCopy();
    const user = userEvent.setup();
    render(<ShortcutClashNotice />);
    await user.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(screen.queryByRole("status")).toBeNull();
    act(() => {
      registerExtensionAction("acme.tool", { id: "acme.tool.run", label: "Run", defaultCombo: "Ctrl+B", handler: noop });
    });
    screen.getByText("Tool Box uses Ctrl+B, one of Safelight's own shortcuts; Safelight keeps it.");
    expect(screen.queryByText(/Virtual Copies/)).toBeNull();
  });
});
