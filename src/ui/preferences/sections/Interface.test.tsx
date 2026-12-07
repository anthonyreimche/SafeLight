// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Preferences ▸ Interface ▸ Colour in controls: off by default, explained
// by its tooltip, and switched live.

import { afterEach, describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { resetSettings, useSettings } from "@/state/settings-store";
import { InterfaceSection } from "./Interface";

afterEach(resetSettings);

describe("Colour in controls", () => {
  const toggle = () => screen.getByRole("switch", { name: "Colour in controls" });

  it("is off by default and explained on hover, not under it", () => {
    render(<InterfaceSection />);
    expect(useSettings.getState().colourInControls).toBe(false);
    expect(toggle().getAttribute("aria-checked")).toBe("false");
    expect(toggle().getAttribute("title")).toMatch(/colour pickers always show colour/i);
    expect(screen.queryByText(/pull the eye/)).toBeNull();
  });

  it("switches the setting", () => {
    render(<InterfaceSection />);
    fireEvent.click(toggle());
    expect(useSettings.getState().colourInControls).toBe(true);
  });
});
