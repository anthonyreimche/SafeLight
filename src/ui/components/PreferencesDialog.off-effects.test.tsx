// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Preferences ▸ Interface ▸ Switched-off effects: an effect that is off hides
// its controls by default, and greying them out is one click away.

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

const option = (name: string) => screen.getByRole("button", { name });

describe("Preferences ▸ Interface ▸ Switched-off effects", () => {
  it("marks Hide while nothing is chosen, each choice explained in its tooltip", () => {
    showInterface();
    expect(screen.getByText("Switched-off effects")).toBeTruthy();
    expect(option("Hide controls").getAttribute("aria-pressed")).toBe("true");
    expect(option("Grey out controls").getAttribute("aria-pressed")).toBe("false");
    expect(option("Hide controls").getAttribute("title")).toBeTruthy();
    expect(option("Grey out controls").getAttribute("title")).toBeTruthy();
  });

  it("switches to greying out and back", async () => {
    const user = userEvent.setup();
    showInterface();
    await user.click(option("Grey out controls"));
    expect(useSettings.getState().offEffectControls).toBe("dim");
    expect(option("Grey out controls").getAttribute("aria-pressed")).toBe("true");

    await user.click(option("Hide controls"));
    expect(useSettings.getState().offEffectControls).toBe("hide");
  });
});
