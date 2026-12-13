// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A brush tip's name and group are registered in English and shown in their
// extension's language, switching with it; the picker's own words are core's
// (#326).

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import {
  declareExtensionLanguages,
  forgetExtensionMessages,
  loadExtensionMessages,
  onExtensionLanguageChange,
} from "@/i18n/extension-messages";
import { textIn } from "@/i18n/i18n.test-support";
import { BrushTipPicker } from "@/modules/develop/BrushTipPicker";
import { updateSettings } from "@/state/settings-store";
import { brushTips, dropBrushTips, registerBrushTip } from "./brush-tip-registry";

const OWNER = "acme.tips";
const FILES: Record<string, Record<string, string>> = {
  "locales/fr.json": { Leaf: "Feuille", Nature: "Nature (fr)" },
  "locales/de.json": { Leaf: "Blatt", Nature: "Natur" },
};

afterEach(() => {
  cleanup();
  dropBrushTips(OWNER);
  forgetExtensionMessages(OWNER);
  updateSettings({ language: "system" });
});

describe("brush tips in other languages", () => {
  it("name a tip and its group from their extension's files, following a switch", async () => {
    updateSettings({ language: "fr" });
    declareExtensionLanguages(OWNER, { available: ["fr", "de"] }, async (path) => FILES[path] ?? {});
    await loadExtensionMessages(OWNER);
    registerBrushTip(OWNER, { id: "acme.tips.leaf", label: "Leaf", group: "Nature", alpha: { width: 2, height: 2, data: new Uint8Array([255, 255, 255, 255]) } });
    expect(brushTips().find((t) => t.id === "acme.tips.leaf")).toMatchObject({ label: "Feuille", group: "Nature (fr)" });
    const switched = new Promise<void>((resolve) => {
      const off = onExtensionLanguageChange(OWNER, () => {
        off();
        resolve();
      });
    });
    updateSettings({ language: "de" });
    await switched;
    expect(brushTips().find((t) => t.id === "acme.tips.leaf")).toMatchObject({ label: "Blatt", group: "Natur" });
  });

  it("puts the picker's own words in the interface's language", () => {
    updateSettings({ language: "de" });
    render(<BrushTipPicker tips={[]} value={null} onChange={() => {}} />);
    screen.getByRole("radiogroup", { name: textIn("de", "brush.tip") });
    screen.getByRole("radio", { name: textIn("de", "brush.round") });
  });
});
