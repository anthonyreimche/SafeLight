// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Preferences ▸ Interface ▸ Chip style: the keyword chip is the default and the
// compact pill one click away, reaching every chip at once.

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

const showInterface = () => {
  render(<PreferencesDialog />);
  act(() => openPreferences("Interface"));
};

const pressed = (name: string) => screen.getByRole("button", { name }).getAttribute("aria-pressed");

describe("Preferences ▸ Interface ▸ Chip style", () => {
  it("marks the keyword chip while nothing is chosen", () => {
    showInterface();
    expect(pressed("Keyword chip")).toBe("true");
    expect(pressed("Compact pill")).toBe("false");
  });

  it("switches every chip to the compact pill and back", async () => {
    const user = userEvent.setup();
    showInterface();
    await user.click(screen.getByRole("button", { name: "Compact pill" }));
    expect(useSettings.getState().chipStyle).toBe("pill");
    expect(document.documentElement.classList.contains("sl-chip-pill")).toBe(true);
    expect(pressed("Compact pill")).toBe("true");

    await user.click(screen.getByRole("button", { name: "Keyword chip" }));
    expect(useSettings.getState().chipStyle).toBe("chip");
    expect(document.documentElement.classList.contains("sl-chip-pill")).toBe(false);
  });
});
