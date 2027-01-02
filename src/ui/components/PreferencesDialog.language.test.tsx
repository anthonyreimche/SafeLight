// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Preferences ▸ Interface ▸ Language (#326): follows the system by default,
// lists each language in itself, and switches the window at once.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { openPreferences, PreferencesDialog } from "./PreferencesDialog";
import { LANGUAGES } from "@/i18n/language-list";
import { resetSettings, useSettings } from "@/state/settings-store";

class SilentChannel {
  postMessage(): void {}
  addEventListener(): void {}
  removeEventListener(): void {}
}

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal("BroadcastChannel", SilentChannel);
  resetSettings();
});

afterEach(() => {
  resetSettings();
  vi.unstubAllGlobals();
});

const showInterface = () => {
  render(<PreferencesDialog />);
  act(() => openPreferences("Interface"));
};

describe("Preferences ▸ Interface ▸ Language", () => {
  it("follows the system by default, naming the language that gives", () => {
    showInterface();
    expect(screen.getByRole("combobox", { name: "Language" }).textContent).toContain("System (English)");
  });

  it("offers the system and every language, each named in itself", async () => {
    const user = userEvent.setup();
    showInterface();
    await user.click(screen.getByRole("combobox", { name: "Language" }));
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual([
      "System (English)",
      ...LANGUAGES.map((l) => l.name),
    ]);
  });

  it("switches the window to the language picked, without a restart", async () => {
    const user = userEvent.setup();
    showInterface();
    await user.click(screen.getByRole("combobox", { name: "Language" }));
    await user.click(screen.getByRole("option", { name: "Deutsch" }));
    expect(useSettings.getState().language).toBe("de");
    expect(screen.getByRole("combobox", { name: "Sprache" }).textContent).toContain("Deutsch");
  });
});
