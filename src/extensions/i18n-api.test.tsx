// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// api.i18n (#326): an extension's own locale files are read before it
// activates, follow the app's language, and go when it stops.

import { act, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "./host";
import { startInstance, stopInstance } from "./instance";
import type { ExtensionLanguages, SafelightAPI } from "./types";
import { updateSettings } from "@/state/settings-store";

const ID = "acme.words";

const FILES: Record<string, unknown> = {
  "en.json": { hello: "Hello {name}", title: "Words", onlyEn: "Only English" },
  "fr.json": { hello: "Bonjour {name}", title: "Mots" },
  "de.json": { hello: "Hallo {name}", title: "Wörter" },
};

let fetched: string[] = [];
let broken = new Set<string>();

beforeEach(() => {
  fetched = [];
  broken = new Set();
  updateSettings({ language: "system" });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      fetched.push(url);
      const name = new URL(url).pathname.split("/").pop() ?? "";
      if (broken.has(name)) throw new TypeError("Failed to fetch");
      if (!(name in FILES)) return new Response("missing", { status: 404 });
      return new Response(JSON.stringify(FILES[name]), { status: 200 });
    }),
  );
});

afterEach(() => {
  stopInstance(ID);
  updateSettings({ language: "system" });
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function start(languages: ExtensionLanguages | undefined, activate: (api: SafelightAPI) => void) {
  await startInstance({
    id: ID,
    source: "installed",
    version: "1.2.0",
    languages,
    bundle: `installed:${ID}`,
    read: async () => ({ load: async () => ({ activate }) }),
  });
}

describe("api.i18n", () => {
  it("speaks the app's language from activate on", async () => {
    updateSettings({ language: "fr" });
    let said = "";
    let language = "";
    await start({ fallback: "en", available: ["en", "fr"] }, (api) => {
      said = api.i18n.t("hello", { name: "Ana" });
      language = api.i18n.language();
    });
    expect(said).toBe("Bonjour Ana");
    expect(language).toBe("fr");
    expect(fetched.some((u) => u.endsWith("/__plugins__/acme.words/locales/fr.json?v=1.2.0"))).toBe(true);
  });

  it("falls back to the extension's own fallback, then English", async () => {
    updateSettings({ language: "zh-Hant" });
    let api: SafelightAPI | null = null;
    await start({ fallback: "de", available: ["en", "de"] }, (a) => void (api = a));
    expect(api!.i18n.t("hello", { name: "Li" })).toBe("Hallo Li");
    expect(api!.i18n.t("onlyEn")).toBe("Only English");
  });

  it("still starts when a locale file can't be read", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    broken.add("fr.json");
    updateSettings({ language: "fr" });
    let api: SafelightAPI | null = null;
    await start({ available: ["en", "fr"] }, (a) => void (api = a));
    expect(api!.i18n.t("title")).toBe("Words");
  });

  it("re-renders an extension's component in the new language once its file is in", async () => {
    let api: SafelightAPI | null = null;
    await start({ available: ["en", "fr", "de"] }, (a) => void (api = a));
    function Title() {
      const t = api!.i18n.useT();
      return <h2 data-language={api!.i18n.useLanguage()}>{t("title")}</h2>;
    }
    render(<Title />);
    expect(screen.getByRole("heading").textContent).toBe("Words");
    act(() => updateSettings({ language: "de" }));
    await waitFor(() => expect(screen.getByRole("heading").textContent).toBe("Wörter"));
    expect(screen.getByRole("heading").getAttribute("data-language")).toBe("de");
  });

  it("tells onChange listeners once the new language is ready", async () => {
    let api: SafelightAPI | null = null;
    await start({ available: ["en", "de"] }, (a) => void (api = a));
    const heard = new Promise<string>((resolve) => api!.i18n.onChange(resolve));
    updateSettings({ language: "de" });
    expect(await heard).toBe("de");
    expect(api!.i18n.t("title")).toBe("Wörter");
  });

  it("shows keys for an extension that ships no translations", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    let api: SafelightAPI | null = null;
    await start(undefined, (a) => void (api = a));
    expect(api!.i18n.t("title")).toBe("title");
    expect(fetched).toEqual([]);
  });

  it("forgets the extension's messages when it stops", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    let api: SafelightAPI | null = null;
    await start({ available: ["en"] }, (a) => void (api = a));
    stopInstance(ID);
    expect(api!.i18n.t("title")).toBe("title");
  });
});
