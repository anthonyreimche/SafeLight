// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Preferences search finds a setting from what its row shows (label and hint),
// so nothing a section renders can be left out of it, and it reads plain
// requests and typos the way the extension store's search does.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { registerSettings, unregisterExtension } from "@/extensions/registry";
import { DEFAULT_SETTINGS, updateSettings, useSettings } from "@/state/settings-store";
import { textIn } from "@/i18n/i18n.test-support";
import { closePreferences, openPreferences, PreferencesDialog } from "./PreferencesDialog";

class SilentChannel {
  postMessage(): void {}
  addEventListener(): void {}
  removeEventListener(): void {}
}

const searchFor = async (query: string) => {
  render(<PreferencesDialog />);
  act(() => openPreferences());
  await userEvent.type(screen.getByRole("textbox", { name: "Search settings" }), query);
};

const sectionShown = (label: string) => screen.queryByRole("button", { name: new RegExp(`${label}$`) });

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal("BroadcastChannel", SilentChannel);
  useSettings.setState({ ...DEFAULT_SETTINGS });
});

afterEach(() => {
  act(closePreferences);
  unregisterExtension("acme.grain");
  updateSettings({ language: "system" });
  vi.unstubAllGlobals();
});

describe("PreferencesDialog search", () => {
  it("finds every setting a section shows", async () => {
    await searchFor("mark edited");
    screen.getByRole("switch", { name: "Mark edited photos" });
    expect(sectionShown("Interface")).toBeNull();
  });

  it("finds a setting by a word of its hint", async () => {
    await searchFor("diagnostics");
    screen.getByText("Feedback");
    expect(sectionShown("About")).not.toBeNull();
  });

  it("forgives typos", async () => {
    await searchFor("intreface scale");
    screen.getByText("Interface scale");
  });

  it("reads a plain request", async () => {
    await searchFor("make the interface bigger");
    screen.getByText("Interface scale");
    expect(screen.queryByText("Interface font")).toBeNull();
  });

  it("lets the section's name count toward a match", async () => {
    await searchFor("library grid");
    screen.getByText("Default grid size");
    expect(sectionShown("Previews")).toBeNull();
  });

  it("shows a whole section its name matches", async () => {
    await searchFor("shortcuts");
    screen.getByText(/Click a shortcut, then press the new keys/);
  });

  it("finds extension settings the same way", async () => {
    registerSettings("acme.grain", {
      title: "Grain",
      fields: [{ key: "size", label: "Grain size", hint: "Bigger clumps look like faster film.", type: "boolean", default: false }],
    });
    await searchFor("clumsp");
    screen.getByRole("switch", { name: "Grain size" });
  });

  it("finds a setting by Chinese characters, which come without spaces", async () => {
    act(() => updateSettings({ language: "zh-Hans" }));
    render(<PreferencesDialog />);
    act(() => openPreferences());
    await userEvent.type(screen.getByRole("textbox", { name: textIn("zh-Hans", "prefs.search.label") }), "网格");
    screen.getByText(textIn("zh-Hans", "prefs.library.gridSize"));
  });

  it("says when nothing matches", async () => {
    await searchFor("zzqx");
    screen.getByText("No settings match “zzqx”.");
    expect(sectionShown("Interface")).toBeNull();
  });
});

describe("PreferencesDialog in another language", () => {
  const inFrench = () => act(() => updateSettings({ language: "fr" }));
  const searchInFrench = async (query: string) => {
    inFrench();
    render(<PreferencesDialog />);
    act(() => openPreferences());
    await userEvent.type(screen.getByRole("textbox", { name: textIn("fr", "prefs.search.label") }), query);
  };

  it("names the window, its search and its sections in the language chosen", () => {
    render(<PreferencesDialog />);
    act(() => openPreferences());
    inFrench();
    screen.getByText(textIn("fr", "prefs.title"));
    screen.getByRole("textbox", { name: textIn("fr", "prefs.search.label") });
    screen.getByRole("button", { name: textIn("fr", "prefs.section.library") });
    screen.getByRole("button", { name: textIn("fr", "prefs.resetAll") });
  });

  it("finds a setting by its translated label", async () => {
    await searchInFrench("grille");
    screen.getByText(textIn("fr", "prefs.library.gridSize"));
    expect(sectionShown(textIn("fr", "prefs.section.library"))).not.toBeNull();
  });

  it("says when nothing matches", async () => {
    await searchInFrench("zzqx");
    screen.getByText(textIn("fr", "prefs.search.none", { query: "zzqx" }));
  });
});
