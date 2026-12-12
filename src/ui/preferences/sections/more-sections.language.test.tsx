// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Rendering, Performance, Export, Shortcuts, Extensions, Updates and About
// follow the interface language (#326), switching while they're open.

import { afterEach, describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import type { ReactElement } from "react";
import { textIn } from "@/i18n/i18n.test-support";
import type { CoreKey } from "@/i18n";
import { updateSettings } from "@/state/settings-store";

vi.mock("@/diagnostics/environment", () => ({ readWebGLInfo: () => null }));

const { RenderingSection } = await import("./Rendering");
const { PerformanceSection } = await import("./Performance");
const { ExportSection } = await import("./Export");
const { ShortcutsSection } = await import("./Shortcuts");
const { ExtensionsSection } = await import("./Extensions");
const { UpdatesSection } = await import("./Updates");
const { AboutSection } = await import("./About");

afterEach(() => {
  act(() => updateSettings({ language: "system" }));
});

const switchesTo = (section: ReactElement, keys: CoreKey[]) => {
  render(section);
  for (const key of keys) expect(screen.queryByText(textIn("de", key))).toBeNull();
  act(() => updateSettings({ language: "de" }));
  for (const key of keys) expect(screen.getByText(textIn("de", key))).toBeTruthy();
};

describe("the remaining Preferences sections in another language", () => {
  it("Rendering", () => {
    switchesTo(<RenderingSection />, ["prefs.rendering.displayTransform", "prefs.rendering.replacementNote"]);
  });

  it("Performance", () => {
    switchesTo(<PerformanceSection />, [
      "prefs.performance.integrated",
      "prefs.performance.integrated.hint",
      "prefs.performance.renderResolution.dynamic",
      "prefs.performance.fujifilm.faster",
    ]);
  });

  it("Export", () => {
    switchesTo(<ExportSection />, ["prefs.export.tiffBitDepth", "prefs.export.ifExists.number", "prefs.export.note"]);
    expect(screen.getAllByRole("radio", { name: textIn("de", "prefs.export.bitDepth", { bits: 16 }) })).toHaveLength(2);
  });

  it("Shortcuts, except the action names", () => {
    switchesTo(<ShortcutsSection />, [
      "settings.singleKeyShortcuts",
      "prefs.shortcuts.develop",
      "prefs.shortcuts.viewport",
      "prefs.shortcuts.fixed.zoomWheel",
      "prefs.shortcuts.resetAll",
    ]);
  });

  it("Extensions", () => {
    switchesTo(<ExtensionsSection />, ["prefs.extensions.onlyVerified", "prefs.extensions.workspaceSwap.always", "prefs.extensions.open"]);
  });

  it("Updates", () => {
    switchesTo(<UpdatesSection />, ["prefs.updates.channel", "prefs.updates.checkNow", "prefs.updates.loadReleases"]);
  });

  it("About, keeping names and links", () => {
    switchesTo(<AboutSection />, ["prefs.about.tagline", "prefs.about.reportIssue", "prefs.about.legal.privacy"]);
    expect(screen.getByText("github.com/anthonyreimche/SafeLight")).toBeTruthy();
  });
});
