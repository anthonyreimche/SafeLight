// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Preferences ▸ Performance picks how Fujifilm RAWs are decoded: the best
// quality, or one pass that takes about half the time (#355).

import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { DEFAULT_SETTINGS, getSettings, updateSettings } from "@/state/settings-store";

vi.mock("@/diagnostics/environment", () => ({ readWebGLInfo: () => null }));

const { PerformanceSection } = await import("./Performance");

afterEach(() => {
  updateSettings({ fujifilmRawDecode: DEFAULT_SETTINGS.fujifilmRawDecode });
});

const field = (label: string) => screen.getByText(label).parentElement as HTMLElement;

describe("Fujifilm RAW decoding preference", () => {
  it("starts on Best and switches to Faster", () => {
    render(<PerformanceSection />);
    const decode = within(field("Fujifilm RAW decoding"));
    expect(decode.getByRole("button", { name: "Best" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(decode.getByRole("button", { name: "Faster" }));
    expect(getSettings().fujifilmRawDecode).toBe("faster");
  });
});
