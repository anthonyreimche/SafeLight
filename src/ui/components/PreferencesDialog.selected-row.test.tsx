// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Preferences ▸ Interface ▸ Selected row: the accent tint is the default and
// the neutral grey one click away, reaching every list at once.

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

describe("Preferences ▸ Interface ▸ Selected row", () => {
  it("marks the accent tint while nothing is chosen", () => {
    showInterface();
    expect(screen.getByText("Selected row")).toBeTruthy();
    expect(pressed("Accent tint")).toBe("true");
    expect(pressed("Neutral")).toBe("false");
  });

  it("switches every list to the neutral tint and back", async () => {
    const user = userEvent.setup();
    showInterface();
    await user.click(screen.getByRole("button", { name: "Neutral" }));
    expect(useSettings.getState().selectedRowStyle).toBe("neutral");
    expect(document.documentElement.classList.contains("sl-row-selected-neutral")).toBe(true);
    expect(pressed("Neutral")).toBe("true");

    await user.click(screen.getByRole("button", { name: "Accent tint" }));
    expect(useSettings.getState().selectedRowStyle).toBe("accent");
    expect(document.documentElement.classList.contains("sl-row-selected-neutral")).toBe(false);
  });
});
