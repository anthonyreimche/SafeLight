// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Text an extension registers (panel titles, settings, shortcut names) is
// registered in English once, at activate. Core shows it through the
// extension's locale files, looked up under that English text, and switches it
// with the interface language, so no extension registers again (#326).

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  declareExtensionLanguages,
  defineExtensionMessages,
  forgetExtensionMessages,
  loadExtensionMessages,
  onExtensionLanguageChange,
} from "@/i18n/extension-messages";
import { updateSettings } from "@/state/settings-store";
import { useExtensionActions } from "@/state/keybindings-store";
import { getExtensionName, setExtensionName } from "./param-registry";
import { registeredPanelTitle, registerLibraryGrouping, registerPanel, registerSettings, unregisterExtension, useRegistry } from "./registry";
import { makeScopedAPI } from "./host";

const ID = "acme.words";
const Panel = () => null;

const FILES: Record<string, Record<string, string>> = {
  "locales/fr.json": {
    "Word Tools": "Outils de mots",
    Words: "Mots",
    "Show counts": "Afficher les nombres",
    "Counts beside each word.": "Les nombres à côté de chaque mot.",
    Long: "Long",
    Wordless: "Sans mot",
    "Next word": "Mot suivant",
  },
  "locales/de.json": { Words: "Wörter", "Word Tools": "Wortwerkzeuge" },
};

async function speak(language: "fr" | "de" | "system") {
  const switched = new Promise<string>((resolve) => {
    const off = onExtensionLanguageChange(ID, (l) => {
      off();
      resolve(l);
    });
  });
  updateSettings({ language });
  await switched;
}

beforeEach(async () => {
  updateSettings({ language: "fr" });
  declareExtensionLanguages(ID, { available: ["en", "fr", "de"] }, async (path) => FILES[path] ?? {});
  await loadExtensionMessages(ID);
  setExtensionName(ID, "Word Tools");
});

afterEach(() => {
  unregisterExtension(ID);
  forgetExtensionMessages(ID);
  updateSettings({ language: "system" });
  vi.restoreAllMocks();
});

describe("registered text", () => {
  it("shows a panel's title in the extension's language from the start", () => {
    registerPanel(ID, { id: "acme.words.panel", title: "Words", component: Panel });
    expect(useRegistry.getState().panels["acme.words.panel"].title).toBe("Mots");
  });

  it("follows a language switch without registering again", async () => {
    registerPanel(ID, { id: "acme.words.panel", title: "Words", component: Panel });
    await speak("de");
    expect(useRegistry.getState().panels["acme.words.panel"].title).toBe("Wörter");
    await speak("system");
    expect(useRegistry.getState().panels["acme.words.panel"].title).toBe("Words");
  });

  it("still gives the English title for what is saved, such as an Undo step's name", async () => {
    registerPanel(ID, { id: "acme.words.panel", title: "Words", component: Panel });
    expect(registeredPanelTitle("acme.words.panel")).toBe("Words");
    await speak("de");
    expect(registeredPanelTitle("acme.words.panel")).toBe("Words");
  });

  it("translates a Library grouping's name and its heading for the photos in no group", () => {
    registerLibraryGrouping(ID, { id: "acme.words.group", label: "Words", ungroupedLabel: "Wordless", groupOf: () => null });
    expect(useRegistry.getState().libraryGroupings["acme.words.group"]).toMatchObject({ label: "Mots", ungroupedLabel: "Sans mot" });
  });

  it("keeps text the files don't translate as registered", () => {
    registerPanel(ID, { id: "acme.words.other", title: "Untranslated", component: Panel });
    expect(useRegistry.getState().panels["acme.words.other"].title).toBe("Untranslated");
  });

  it("leaves other extensions' text alone", () => {
    registerPanel("acme.other", { id: "acme.other.panel", title: "Words", component: Panel });
    expect(useRegistry.getState().panels["acme.other.panel"].title).toBe("Words");
    unregisterExtension("acme.other");
  });

  it("translates a settings section and its fields", () => {
    registerSettings(ID, {
      title: "Words",
      fields: [
        { key: "counts", label: "Show counts", hint: "Counts beside each word.", type: "boolean", default: true },
        { key: "size", label: "Size", type: "select", default: "long", options: [{ value: "long", label: "Long" }] },
      ],
    });
    const s = useRegistry.getState().settings[ID];
    expect(s.title).toBe("Mots");
    expect(s.fields[0]).toMatchObject({ label: "Afficher les nombres", hint: "Les nombres à côté de chaque mot." });
    expect(s.fields[1].type === "select" && s.fields[1].options[0].label).toBe("Long");
    expect(s.fields[1].label).toBe("Size");
  });

  it("translates an export processor's own settings fields", () => {
    makeScopedAPI(ID).registerExportProcessor({
      id: "acme.words.stamp",
      label: "Words",
      settings: [{ key: "counts", label: "Show counts", hint: "Counts beside each word.", type: "boolean", default: true }],
      process: async (blob) => blob,
    });
    const p = useRegistry.getState().exportProcessors["acme.words.stamp"];
    expect(p.label).toBe("Mots");
    expect(p.settings?.[0]).toMatchObject({ label: "Afficher les nombres", hint: "Les nombres à côté de chaque mot." });
  });

  it("translates a shortcut's name in Preferences ▸ Shortcuts", async () => {
    makeScopedAPI(ID).registerKeybinding({ id: "acme.words.next", label: "Next word", defaultCombo: "", handler: () => {} });
    expect(useExtensionActions.getState().actions.get("acme.words.next")?.label).toBe("Mot suivant");
    await speak("system");
    expect(useExtensionActions.getState().actions.get("acme.words.next")?.label).toBe("Next word");
  });

  it("names the extension in its language where core names it", async () => {
    expect(getExtensionName(ID)).toBe("Outils de mots");
    await speak("de");
    expect(getExtensionName(ID)).toBe("Wortwerkzeuge");
  });
});

describe("a built-in extension's text", () => {
  afterEach(() => {
    unregisterExtension("acme.builtin");
    forgetExtensionMessages("acme.builtin");
  });

  it("comes from tables core holds, at once, and follows a switch", async () => {
    defineExtensionMessages("acme.builtin", { fr: { "Built-in": "Intégré" }, de: { "Built-in": "Integriert" } });
    makeScopedAPI("acme.builtin").registerPipeline({ id: "acme.builtin.pipeline", name: "Built-in" });
    expect(useRegistry.getState().pipelines["acme.builtin.pipeline"].name).toBe("Intégré");
    const switched = new Promise<void>((resolve) => {
      const off = onExtensionLanguageChange("acme.builtin", () => {
        off();
        resolve();
      });
    });
    updateSettings({ language: "de" });
    await switched;
    expect(useRegistry.getState().pipelines["acme.builtin.pipeline"].name).toBe("Integriert");
  });
});
