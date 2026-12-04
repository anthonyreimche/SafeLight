// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Preferences ▸ Interface ▸ Highlight the top suggestion: on by default, so
// Enter in a field with suggestions takes the first; off, Enter keeps what was
// typed until an arrow key picks one.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { openPreferences, PreferencesDialog } from "./PreferencesDialog";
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

describe("Preferences ▸ Interface ▸ Highlight the top suggestion", () => {
  it("is on until turned off, and back", async () => {
    const user = userEvent.setup();
    render(<PreferencesDialog />);
    act(() => openPreferences("Interface"));
    const toggle = screen.getByRole("switch", { name: "Highlight the top suggestion" });
    expect(toggle.getAttribute("aria-checked")).toBe("true");

    await user.click(toggle);
    expect(useSettings.getState().highlightTopSuggestion).toBe(false);
    await user.click(toggle);
    expect(useSettings.getState().highlightTopSuggestion).toBe(true);
  });
});
