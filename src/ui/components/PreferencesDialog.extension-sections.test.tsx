// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// An extension's Preferences section: one registered without a title takes the
// extension's name, as SettingsContribution.title promises, never its id. The
// rail shows every section's full name on hover, since a long one is cut short
// (more so under Larger text). A number setting's slider is named by its label.

import { SettingsFieldList } from "@/extensions/SettingsFieldList";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, within } from "@testing-library/react";
import { registerSettings, unregisterExtension } from "@/extensions/registry";
import { setExtensionName } from "@/extensions/param-registry";
import { DEFAULT_SETTINGS, useSettings } from "@/state/settings-store";
import { closePreferences, openPreferences, PreferencesDialog } from "./PreferencesDialog";

// 5 px a character: "Luminance strength" is 90 px.
vi.mock("@/ui/text-width", () => ({
  textWidth: (_el: HTMLElement, text: string) => text.length * 5,
  useFontsVersion: () => 0,
}));

class SilentChannel {
  postMessage(): void {}
  addEventListener(): void {}
  removeEventListener(): void {}
}

const ID = "acme.redeye";

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal("BroadcastChannel", SilentChannel);
  useSettings.setState({ ...DEFAULT_SETTINGS });
  setExtensionName(ID, "Red Eye Correction");
});

afterEach(() => {
  act(closePreferences);
  unregisterExtension(ID);
  vi.unstubAllGlobals();
});

const railButton = (name: string) => {
  const rail = screen.getByTitle("Drag to resize").previousElementSibling as HTMLElement;
  return within(rail).queryByRole("button", { name });
};

describe("an extension's Preferences section", () => {
  it("takes the extension's name when registered without a title", () => {
    registerSettings(ID, {
      fields: [{ key: "auto", label: "Fix on open", type: "boolean", default: false }],
    });
    render(<PreferencesDialog />);
    act(() => openPreferences(ID));
    expect(railButton("Red Eye Correction")).not.toBeNull();
    expect(railButton(ID)).toBeNull();
  });

  it("keeps its own title when it gives one", () => {
    registerSettings(ID, {
      title: "Red Eye",
      fields: [{ key: "auto", label: "Fix on open", type: "boolean", default: false }],
    });
    render(<PreferencesDialog />);
    act(() => openPreferences(ID));
    expect(railButton("Red Eye")).not.toBeNull();
  });

  it("names its number setting's slider after the field", () => {
    registerSettings(ID, {
      fields: [{ key: "wait", label: "Double-click wait (ms)", type: "number", default: 250, min: 100, max: 800 }],
    });
    render(<PreferencesDialog />);
    act(() => openPreferences(ID));
    expect(screen.getByRole("slider", { name: "Double-click wait (ms)" })).toBeTruthy();
  });
});

describe("a section's slider labels", () => {
  it("share one column as wide as the longest, as a panel's do, so none is cut short", () => {
    registerSettings(ID, {
      fields: [
        { key: "strength", label: "Luminance strength", type: "number", default: 60, min: 0, max: 100 },
        { key: "range", label: "Range", type: "number", default: 40, min: 0, max: 100 },
      ],
    });
    render(<PreferencesDialog />);
    act(() => openPreferences(ID));
    const label = document.querySelector<HTMLElement>("label.sl-slider-label");
    expect(label?.style.getPropertyValue("--sl-slider-label-column")).toBe("90px");
  });
});

describe("a number setting's slider label", () => {
  it("highlights the searched text and keeps its accessible name", () => {
    render(
      <SettingsFieldList
        extensionId="test.hl"
        query="wait"
        fields={[{ key: "wait", label: "Double-click wait (ms)", type: "number", default: 250, min: 100, max: 800 }]}
      />,
    );
    expect(document.querySelector("label.sl-slider-label mark")?.textContent).toBe("wait");
    expect(screen.getByRole("slider", { name: "Double-click wait (ms)" })).toBeTruthy();
  });
});

describe("the section rail", () => {
  it("shows each section's full name on hover", () => {
    registerSettings(ID, {
      title: "Red Eye Correction for portraits",
      fields: [{ key: "auto", label: "Fix on open", type: "boolean", default: false }],
    });
    render(<PreferencesDialog />);
    act(() => openPreferences("Interface"));
    for (const name of ["Interface", "Red Eye Correction for portraits"]) {
      expect(railButton(name)?.getAttribute("title")).toBe(name);
    }
  });
});
