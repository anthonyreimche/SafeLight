// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AppSettings } from "./settings-store";

type SettingsModule = typeof import("./settings-store");
type StorageListener = (e: StorageEvent) => void;

const KEY = "sl_settings_v1";

function memoryStorage(seed: Record<string, string> = {}): Storage {
  const m = new Map(Object.entries(seed));
  return {
    get length() {
      return m.size;
    },
    clear: () => m.clear(),
    key: (i: number) => [...m.keys()][i] ?? null,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, String(v)),
    removeItem: (k: string) => void m.delete(k),
  };
}

/** The three bits of the document applySideEffects writes to. */
interface DomProbe {
  bodyStyle: { zoom: string };
  rootVars: Map<string, string>;
  rootClasses: Set<string>;
}

function stubDocument(): DomProbe {
  const probe: DomProbe = {
    bodyStyle: { zoom: "" },
    rootVars: new Map(),
    rootClasses: new Set(),
  };
  vi.stubGlobal("document", {
    body: { style: probe.bodyStyle },
    documentElement: {
      style: {
        setProperty: (k: string, v: string) => void probe.rootVars.set(k, v),
        removeProperty: (k: string) => void probe.rootVars.delete(k),
      },
      classList: {
        toggle: (name: string, on: boolean) =>
          on ? probe.rootClasses.add(name) : probe.rootClasses.delete(name),
      },
    },
  });
  return probe;
}

/** The store hydrates at module-evaluation time, so each scenario needs a fresh
 *  module graph on top of the storage it should have booted from. */
async function boot(stored?: string): Promise<SettingsModule> {
  vi.stubGlobal("localStorage", memoryStorage(stored === undefined ? {} : { [KEY]: stored }));
  vi.resetModules();
  return import("./settings-store");
}

const persisted = (): Partial<AppSettings> =>
  JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<AppSettings>;

let dom: DomProbe;

beforeEach(() => {
  dom = stubDocument();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("hydration", () => {
  it("boots on the factory defaults when nothing is stored", async () => {
    const { getSettings, DEFAULT_SETTINGS } = await boot();
    expect(getSettings()).toEqual(DEFAULT_SETTINGS);
  });

  it("layers the stored values over the defaults", async () => {
    const { getSettings, DEFAULT_SETTINGS } = await boot(
      JSON.stringify({ uiScale: 1.5, exportQuality: 72, thumbMaxEdge: 960 }),
    );
    const s = getSettings();
    expect([s.uiScale, s.exportQuality, s.thumbMaxEdge]).toEqual([1.5, 72, 960]);
    // Everything the payload didn't mention keeps its default.
    expect(s.canvasSurround).toBe(DEFAULT_SETTINGS.canvasSurround);
    expect(s.exportPresets).toEqual([]);
  });

  it("ignores a stored key that no longer maps to a setting", async () => {
    const { getSettings, DEFAULT_SETTINGS } = await boot(
      JSON.stringify({ retiredPreference: "gone", exportBundle: false }),
    );
    expect(getSettings().exportBundle).toBe(false);
    expect(getSettings().uiScale).toBe(DEFAULT_SETTINGS.uiScale);
  });

  it("falls back to the defaults for an unreadable store", async () => {
    for (const junk of ["{not json", '"a string"', "[1,2]", "null", "42"]) {
      const { getSettings, DEFAULT_SETTINGS } = await boot(junk);
      expect(getSettings()).toEqual(DEFAULT_SETTINGS);
    }
  });

  it("replaces a non-finite stored scale with the default, keeps a real one", async () => {
    // JSON turns NaN and Infinity into null; the stepper can't recover from them.
    const { getSettings, DEFAULT_SETTINGS } = await boot('{"uiScale":null}');
    expect(getSettings().uiScale).toBe(DEFAULT_SETTINGS.uiScale);
    expect(DEFAULT_SETTINGS.uiScale).toBe(1);
    expect((await boot('{"uiScale":1.3}')).getSettings().uiScale).toBe(1.3);
  });

  it("keeps the dimming around an expanded panel within its range", async () => {
    expect((await boot('{"panelDim":1}')).getSettings().panelDim).toBe(0.8);
    expect((await boot('{"panelDim":-1}')).getSettings().panelDim).toBe(0);
    expect((await boot('{"panelDim":"dark"}')).getSettings().panelDim).toBe(0);
  });

  it("folds the retired update channels into stable", async () => {
    for (const legacy of ["minor", "patch", ""]) {
      const { getSettings } = await boot(JSON.stringify({ updateChannel: legacy }));
      expect(getSettings().updateChannel).toBe("stable");
    }
    const { getSettings } = await boot(JSON.stringify({ updateChannel: "all" }));
    expect(getSettings().updateChannel).toBe("all");
  });

  // TIFF's depth defaults to 16; PNG's must not, or every PNG would turn 16-bit.
  describe("the PNG bit depth", () => {
    it("defaults to 8 beside a TIFF default of 16", async () => {
      const { getSettings, DEFAULT_SETTINGS } = await boot();
      expect(DEFAULT_SETTINGS.exportPngBitDepth).toBe(8);
      expect(DEFAULT_SETTINGS.exportTiffBitDepth).toBe(16);
      expect(getSettings().exportPngBitDepth).toBe(8);
    });

    it("reads a stored choice back after a restart", async () => {
      const { updateSettings } = await boot();
      updateSettings({ exportPngBitDepth: 16 });
      expect(persisted().exportPngBitDepth).toBe(16);

      const { getSettings } = await boot(localStorage.getItem(KEY) ?? "");
      expect(getSettings().exportPngBitDepth).toBe(16);
    });

    it("gives 8 to settings stored before the field existed", async () => {
      const { getSettings } = await boot(
        JSON.stringify({ exportFormat: "image/png", exportTiffBitDepth: 16, exportQuality: 72 }),
      );
      expect(getSettings().exportPngBitDepth).toBe(8);
      expect(getSettings().exportTiffBitDepth).toBe(16);
    });
  });
});

// Discussion #294: Preferences ▸ Library ▸ Cropped photos.
describe("cropped photos' thumbnails", () => {
  it("show the crop's result by default", async () => {
    const { getSettings } = await boot();
    expect(getSettings().thumbnailCrop).toBe("result");
  });

  it("keep a choice offered and drop any other", async () => {
    expect((await boot(JSON.stringify({ thumbnailCrop: "frame" }))).getSettings().thumbnailCrop).toBe("frame");
    for (const junk of ["whole", "", 1, null]) {
      const { getSettings } = await boot(JSON.stringify({ thumbnailCrop: junk }));
      expect(getSettings().thumbnailCrop).toBe("result");
    }
  });
});

// Preferences ▸ Interface ▸ Language, and the Welcome setup's Look step (#326).
describe("language", () => {
  const rootLang = () => (document.documentElement as { lang?: string }).lang;

  it("follows the system by default", async () => {
    const { getSettings, DEFAULT_SETTINGS } = await boot();
    expect(DEFAULT_SETTINGS.language).toBe("system");
    expect(getSettings().language).toBe("system");
  });

  it("keeps a language, one added from a file too, and drops anything else", async () => {
    for (const code of ["fr", "de", "zh-Hans", "zh-Hant", "en", "pt-BR"])
      expect((await boot(JSON.stringify({ language: code }))).getSettings().language).toBe(code);
    for (const junk of ["spanish", "", "FR", 1, null]) {
      const { getSettings } = await boot(JSON.stringify({ language: junk }));
      expect(getSettings().language).toBe("system");
    }
  });

  it("names the language in use on the document, live and at boot", async () => {
    vi.stubGlobal("navigator", { language: "de-DE", languages: ["de-DE"] });
    vi.stubGlobal("window", { addEventListener: () => {} });
    const { updateSettings, initSettings } = await boot(JSON.stringify({ language: "system" }));
    initSettings();
    expect(rootLang()).toBe("de");
    updateSettings({ language: "zh-Hant" });
    expect(rootLang()).toBe("zh-Hant");
  });
});

// Preferences ▸ Interface ▸ Chip style: how api.ui.Badge's chips look.
describe("chip style", () => {
  it("is the keyword chip by default", async () => {
    const { getSettings, DEFAULT_SETTINGS } = await boot();
    expect(DEFAULT_SETTINGS.chipStyle).toBe("chip");
    expect(getSettings().chipStyle).toBe("chip");
  });

  it("keeps a style offered and drops any other", async () => {
    expect((await boot(JSON.stringify({ chipStyle: "pill" }))).getSettings().chipStyle).toBe("pill");
    for (const junk of ["round", "", 1, null]) {
      const { getSettings } = await boot(JSON.stringify({ chipStyle: junk }));
      expect(getSettings().chipStyle).toBe("chip");
    }
  });

  it("puts the compact pill on the root class, live and at boot", async () => {
    const { updateSettings } = await boot();
    expect(dom.rootClasses.has("sl-chip-pill")).toBe(false);

    updateSettings({ chipStyle: "pill" });
    expect(dom.rootClasses.has("sl-chip-pill")).toBe(true);

    updateSettings({ chipStyle: "chip" });
    expect(dom.rootClasses.has("sl-chip-pill")).toBe(false);
  });
});

// Preferences ▸ Interface ▸ Selected row: the tint behind a selected list row.
describe("selected row style", () => {
  it("is the accent tint by default", async () => {
    const { getSettings, DEFAULT_SETTINGS } = await boot();
    expect(DEFAULT_SETTINGS.selectedRowStyle).toBe("accent");
    expect(getSettings().selectedRowStyle).toBe("accent");
  });

  it("keeps a style offered and drops any other", async () => {
    expect((await boot(JSON.stringify({ selectedRowStyle: "neutral" }))).getSettings().selectedRowStyle).toBe("neutral");
    for (const junk of ["grey", "", 1, null]) {
      const { getSettings } = await boot(JSON.stringify({ selectedRowStyle: junk }));
      expect(getSettings().selectedRowStyle).toBe("accent");
    }
  });

  it("puts the neutral tint on the root class, live", async () => {
    const { updateSettings } = await boot();
    expect(dom.rootClasses.has("sl-row-selected-neutral")).toBe(false);

    updateSettings({ selectedRowStyle: "neutral" });
    expect(dom.rootClasses.has("sl-row-selected-neutral")).toBe(true);

    updateSettings({ selectedRowStyle: "accent" });
    expect(dom.rootClasses.has("sl-row-selected-neutral")).toBe(false);
  });
});

// Preferences ▸ Interface ▸ Switched-off effects: what a Section with an off
// switch does with its controls.
describe("switched-off effect controls", () => {
  it("hides them by default", async () => {
    const { getSettings, DEFAULT_SETTINGS } = await boot();
    expect(DEFAULT_SETTINGS.offEffectControls).toBe("hide");
    expect(getSettings().offEffectControls).toBe("hide");
  });

  it("keeps a choice offered and drops any other", async () => {
    expect((await boot(JSON.stringify({ offEffectControls: "dim" }))).getSettings().offEffectControls).toBe("dim");
    for (const junk of ["grey", "", 1, null, true]) {
      const { getSettings } = await boot(JSON.stringify({ offEffectControls: junk }));
      expect(getSettings().offEffectControls).toBe("hide");
    }
  });
});

// Preferences ▸ Interface ▸ Mark panels that change the photo: the dot in a
// dock panel's header.
describe("panel effect dots", () => {
  it("are off by default", async () => {
    const { getSettings, DEFAULT_SETTINGS } = await boot();
    expect(DEFAULT_SETTINGS.panelEffectDots).toBe(false);
    expect(getSettings().panelEffectDots).toBe(false);
  });

  it("start off for settings saved by 3.2.11, whose true was its default", async () => {
    const { getSettings } = await boot(JSON.stringify({ panelEffectDots: true, uiScale: 1.5 }));
    expect(getSettings().panelEffectDots).toBe(false);
    expect(getSettings().uiScale).toBe(1.5);
  });

  it("stay on once turned on after the change", async () => {
    const first = await boot(JSON.stringify({ panelEffectDots: true }));
    first.updateSettings({ panelEffectDots: true });
    const again = await boot(localStorage.getItem(KEY) ?? undefined);
    expect(again.getSettings().panelEffectDots).toBe(true);
  });
});

// Preferences ▸ Interface ▸ Highlight the top suggestion: whether Enter takes a
// suggestion list's first entry before an arrow key is pressed.
describe("highlight the top suggestion", () => {
  it("is on by default", async () => {
    const { getSettings, DEFAULT_SETTINGS } = await boot();
    expect(DEFAULT_SETTINGS.highlightTopSuggestion).toBe(true);
    expect(getSettings().highlightTopSuggestion).toBe(true);
  });

  it("keeps a stored choice and drops anything that isn't one", async () => {
    expect((await boot(JSON.stringify({ highlightTopSuggestion: false }))).getSettings().highlightTopSuggestion).toBe(false);
    expect((await boot(JSON.stringify({ highlightTopSuggestion: "no" }))).getSettings().highlightTopSuggestion).toBe(true);
  });
});

describe("window sizes", () => {
  it("remember none by default", async () => {
    expect((await boot()).getSettings().windowSizes).toEqual({});
  });

  it("keep positive sizes and drop anything else", async () => {
    const { getSettings } = await boot(
      JSON.stringify({
        windowSizes: {
          preferences: { width: 900, height: 600 },
          extensions: { width: 700, height: -5 },
          "whats-new": { height: 500, colour: "red" },
          broken: "wide",
          empty: { width: null },
        },
      }),
    );
    expect(getSettings().windowSizes).toEqual({
      preferences: { width: 900, height: 600 },
      extensions: { width: 700 },
      "whats-new": { height: 500 },
    });
  });

  it("fall back to none when the stored value isn't a map", async () => {
    expect((await boot(JSON.stringify({ windowSizes: [1, 2] }))).getSettings().windowSizes).toEqual({});
  });
});

describe("Develop zoom", () => {
  it("defaults to 800% at most, with the status bar's 25% to 200% buttons", async () => {
    const { getSettings } = await boot();
    expect(getSettings().developMaxZoom).toBe(8);
    expect(getSettings().developZoomStops).toEqual([0.25, 0.5, 1, 1.5, 2]);
  });

  it("keeps a maximum it offers and drops any other", async () => {
    for (const max of [2, 4, 8, 16]) {
      const { getSettings } = await boot(JSON.stringify({ developMaxZoom: max }));
      expect(getSettings().developMaxZoom).toBe(max);
    }
    for (const junk of [0, -4, 3, 1000, "8", null]) {
      const { getSettings } = await boot(JSON.stringify({ developMaxZoom: junk }));
      expect(getSettings().developMaxZoom).toBe(8);
    }
  });

  it("keeps the offered stops, in order, once each", async () => {
    const { updateSettings, getSettings } = await boot();
    updateSettings({ developZoomStops: [4, 1, 0.25, 4, 0, -1, 7, Number.NaN, 16] });
    expect(getSettings().developZoomStops).toEqual([0.25, 1, 4, 16]);
    const { getSettings: reread } = await boot(localStorage.getItem(KEY) ?? "");
    expect(reread().developZoomStops).toEqual([0.25, 1, 4, 16]);
  });

  it("allows no stops at all, leaving the status bar's Fit", async () => {
    const { updateSettings, getSettings } = await boot();
    updateSettings({ developZoomStops: [] });
    expect(getSettings().developZoomStops).toEqual([]);
  });
});

describe("updateSettings", () => {
  it("patches only the named keys and writes the whole object back", async () => {
    const { updateSettings, getSettings, DEFAULT_SETTINGS } = await boot();

    updateSettings({ exportQuality: 60 });

    expect(getSettings().exportQuality).toBe(60);
    expect(getSettings().exportFormat).toBe(DEFAULT_SETTINGS.exportFormat);
    // The full object is persisted, so the next boot doesn't need the defaults.
    expect(persisted()).toEqual({ ...getSettings(), panelEffectDotsOffByDefault: true });
  });

  it("round-trips a change through storage into a fresh boot", async () => {
    const { updateSettings } = await boot();
    updateSettings({
      uiFont: "Inter, sans-serif",
      exportLongEdge: 2048,
      exportPresets: [
        {
          name: "Web",
          format: "image/webp",
          quality: 82,
          longEdge: 1600,
          colorSpace: "srgb",
          sharpenAmount: 30,
          sharpenRadius: 1,
          tiffBitDepth: 8,
        },
      ],
      colorOverrides: { neutral: { "--color-text": "#101010" } },
    });
    const raw = localStorage.getItem(KEY);

    const { getSettings } = await boot(raw ?? "");

    const s = getSettings();
    expect(s.uiFont).toBe("Inter, sans-serif");
    expect(s.exportLongEdge).toBe(2048);
    expect(s.exportPresets[0].name).toBe("Web");
    expect(s.colorOverrides).toEqual({ neutral: { "--color-text": "#101010" } });
  });

  it("keeps an explicit null (export at original size) rather than defaulting it", async () => {
    const { updateSettings } = await boot();
    updateSettings({ exportLongEdge: 3000 });
    updateSettings({ exportLongEdge: null });

    const { getSettings } = await boot(localStorage.getItem(KEY) ?? "");
    expect(getSettings().exportLongEdge).toBeNull();
  });
});

// Whether and how Safelight updates itself and its extensions is the user's
// call in Preferences; an extension writing settings can't change it.
describe("updateSettingsFromExtension", () => {
  it("drops the update policy keys and applies the rest", async () => {
    const { updateSettingsFromExtension, getSettings, DEFAULT_SETTINGS } = await boot();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    updateSettingsFromExtension({
      checkExtensionUpdates: !DEFAULT_SETTINGS.checkExtensionUpdates,
      autoUpdateExtensions: !DEFAULT_SETTINGS.autoUpdateExtensions,
      checkForUpdates: !DEFAULT_SETTINGS.checkForUpdates,
      updateChannel: "all",
      exportQuality: 60,
    });
    const s = getSettings();
    expect(s.checkExtensionUpdates).toBe(DEFAULT_SETTINGS.checkExtensionUpdates);
    expect(s.autoUpdateExtensions).toBe(DEFAULT_SETTINGS.autoUpdateExtensions);
    expect(s.checkForUpdates).toBe(DEFAULT_SETTINGS.checkForUpdates);
    expect(s.updateChannel).toBe(DEFAULT_SETTINGS.updateChannel);
    expect(s.exportQuality).toBe(60);
    expect(persisted().exportQuality).toBe(60);
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });

  it("drops the workspace version choices, which decide what extension code runs", async () => {
    const { updateSettingsFromExtension, getSettings } = await boot();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    updateSettingsFromExtension({ workspaceLockSwap: "always", workspaceLockScope: "all" });
    expect(getSettings().workspaceLockSwap).toBe("ask");
    expect(getSettings().workspaceLockScope).toBe("pixels");
    warn.mockRestore();
  });

  it("is what the extension API's appSettings.update calls", async () => {
    const { readFileSync } = await import("node:fs");
    const host = readFileSync(new URL("../extensions/host.tsx", import.meta.url), "utf8");
    expect(host).toMatch(/appSettings: { update: updateSettingsFromExtension }/);
  });
});

describe("resetSettings", () => {
  it("puts every preference back to its factory value and persists that", async () => {
    const { updateSettings, resetSettings, getSettings, DEFAULT_SETTINGS } = await boot(
      JSON.stringify({ uiScale: 2, highContrast: true, updateChannel: "all" }),
    );
    updateSettings({ defaultGridSize: 320 });

    resetSettings();

    expect(getSettings()).toEqual(DEFAULT_SETTINGS);
    expect(persisted()).toEqual({ ...DEFAULT_SETTINGS, panelEffectDotsOffByDefault: true });
  });
});

describe("document side effects", () => {
  it("applies CSS zoom only above/below 100%", async () => {
    const { updateSettings } = await boot();

    updateSettings({ uiScale: 1.25 });
    expect(dom.bodyStyle.zoom).toBe("1.25");

    updateSettings({ uiScale: 1 });
    expect(dom.bodyStyle.zoom).toBe("");
  });

  it("publishes the zoom as --sl-ui-scale so vh caps can divide it back out", async () => {
    const { updateSettings } = await boot();

    updateSettings({ uiScale: 1.25 });
    expect(dom.rootVars.get("--sl-ui-scale")).toBe("1.25");

    updateSettings({ uiScale: 1 });
    expect(dom.rootVars.has("--sl-ui-scale")).toBe(false);
  });

  it("overrides the mono stack only while a font is chosen", async () => {
    const { updateSettings } = await boot();

    updateSettings({ uiFont: "IBM Plex Mono" });
    expect(dom.rootVars.get("--font-mono")).toBe("IBM Plex Mono");

    updateSettings({ uiFont: "" });
    expect(dom.rootVars.has("--font-mono")).toBe(false);
  });

  it("pins the canvas surround, or hands it back to the theme", async () => {
    const { updateSettings } = await boot();

    updateSettings({ canvasSurroundOverride: true, canvasSurround: "#3b3b3b" });
    expect(dom.rootVars.get("--color-canvas-surround")).toBe("#3b3b3b");

    updateSettings({ canvasSurroundOverride: false });
    expect(dom.rootVars.has("--color-canvas-surround")).toBe(false);
  });

  it("mirrors reduce-motion onto the root class", async () => {
    const { updateSettings } = await boot();

    updateSettings({ reduceMotion: true });
    expect(dom.rootClasses.has("sl-reduce-motion")).toBe(true);

    updateSettings({ reduceMotion: false });
    expect(dom.rootClasses.has("sl-reduce-motion")).toBe(false);
  });
});

describe("stepCanvasSurround", () => {
  it("indexes the middle-grey rung the stepper falls back to", async () => {
    const { CANVAS_SURROUND_SHADES, DEFAULT_CANVAS_SURROUND, DEFAULT_CANVAS_SURROUND_INDEX } =
      await boot();
    expect(CANVAS_SURROUND_SHADES[DEFAULT_CANVAS_SURROUND_INDEX].value).toBe(
      DEFAULT_CANVAS_SURROUND,
    );
  });

  it("walks one rung at a time in both directions", async () => {
    const { stepCanvasSurround, getSettings } = await boot();

    stepCanvasSurround(-1);
    expect(getSettings().canvasSurround).toBe("#686868");

    stepCanvasSurround(1);
    stepCanvasSurround(1);
    expect(getSettings().canvasSurround).toBe("#8a8a8a");
  });

  it("clamps at black and at white", async () => {
    const { stepCanvasSurround, getSettings, CANVAS_SURROUND_SHADES } = await boot();

    for (let i = 0; i < CANVAS_SURROUND_SHADES.length + 2; i++) stepCanvasSurround(-1);
    expect(getSettings().canvasSurround).toBe("#000000");

    for (let i = 0; i < CANVAS_SURROUND_SHADES.length + 2; i++) stepCanvasSurround(1);
    expect(getSettings().canvasSurround).toBe("#ffffff");
  });

  it("resumes from middle grey when the stored shade is off the ladder", async () => {
    const { stepCanvasSurround, getSettings } = await boot(
      JSON.stringify({ canvasSurround: "#123456" }),
    );

    stepCanvasSurround(1);

    expect(getSettings().canvasSurround).toBe("#8a8a8a");
  });

  it("pins the surround even when it was following the theme", async () => {
    const { stepCanvasSurround, getSettings } = await boot(
      JSON.stringify({ canvasSurroundOverride: false }),
    );

    stepCanvasSurround(-1);

    expect(getSettings().canvasSurroundOverride).toBe(true);
    expect(dom.rootVars.get("--color-canvas-surround")).toBe("#686868");
  });
});

describe("validation", () => {
  it("keeps the interface scale inside its range, whatever was stored", async () => {
    for (const bad of [0, -1, 50, "big", true]) {
      const { getSettings, UI_SCALE_MIN, UI_SCALE_MAX } = await boot(JSON.stringify({ uiScale: bad }));
      const scale = getSettings().uiScale;
      expect(scale).toBeGreaterThanOrEqual(UI_SCALE_MIN);
      expect(scale).toBeLessThanOrEqual(UI_SCALE_MAX);
    }
    expect((await boot('{"uiScale":0}')).getSettings().uiScale).toBe(1);
    expect((await boot('{"uiScale":50}')).getSettings().uiScale).toBe(2);
  });

  it("replaces wrong-typed stored values with the defaults", async () => {
    const { getSettings, DEFAULT_SETTINGS } = await boot(
      JSON.stringify({ developMaxEdge: "x", reduceMotion: "yes", uiFont: 3, colorOverrides: [], exportPresets: {} }),
    );
    const s = getSettings();
    expect(s.developMaxEdge).toBe(DEFAULT_SETTINGS.developMaxEdge);
    expect(s.reduceMotion).toBe(false);
    expect(s.uiFont).toBe("");
    expect(s.colorOverrides).toEqual({});
    expect(s.exportPresets).toEqual([]);
  });

  it("defaults developDynamicDetail on, keeps a stored boolean and refuses other types", async () => {
    expect((await boot("{}")).getSettings().developDynamicDetail).toBe(true);
    expect((await boot('{"developDynamicDetail":false}')).getSettings().developDynamicDetail).toBe(false);
    expect((await boot('{"developDynamicDetail":"no"}')).getSettings().developDynamicDetail).toBe(true);
    const { updateSettings } = await boot("{}");
    updateSettings({ developDynamicDetail: false });
    expect(persisted()).toMatchObject({ developDynamicDetail: false });
  });

  it("keeps a preference that moved to an extension, for an earlier Safelight to read again", async () => {
    const { updateSettings } = await boot('{"fujifilmRawDecode":"faster"}');
    updateSettings({ uiScale: 1.25 });
    expect(JSON.parse(localStorage.getItem("sl_settings_v1") ?? "{}")).toMatchObject({ fujifilmRawDecode: "faster", uiScale: 1.25 });
  });

  it("keeps a key from a newer build through a load and save", async () => {
    const { updateSettings } = await boot(JSON.stringify({ fromTheFuture: { a: 1 } }));
    updateSettings({ exportBundle: false });
    expect(persisted()).toMatchObject({ fromTheFuture: { a: 1 }, exportBundle: false });
  });

  it("refuses wrong-typed and unknown keys in an update", async () => {
    const { updateSettings, getSettings } = await boot();
    updateSettings(JSON.parse('{"uiScale":"abc","thumbMaxEdge":"big","bogusKey":1}') as Partial<AppSettings>);
    expect(getSettings().uiScale).toBe(1);
    expect(getSettings().thumbMaxEdge).toBe(640);
    expect(persisted()).not.toHaveProperty("bogusKey");
    expect(getSettings()).not.toHaveProperty("bogusKey");
  });

  it("clamps an out-of-range scale in an update", async () => {
    const { updateSettings, getSettings } = await boot();
    updateSettings({ uiScale: 0.1 });
    expect(getSettings().uiScale).toBe(0.8);
    expect(dom.bodyStyle.zoom).toBe("0.8");
    updateSettings({ uiScale: 0 });
    expect(getSettings().uiScale).toBe(0.8);
  });

  it("accepts the shapes the extensions write", async () => {
    const { updateSettings, getSettings } = await boot();
    updateSettings({ exportLongEdge: 2048 });
    expect(getSettings().exportLongEdge).toBe(2048);
    updateSettings({ exportLongEdge: null });
    expect(getSettings().exportLongEdge).toBeNull();
    updateSettings({ exportLongEdge: -5 });
    expect(getSettings().exportLongEdge).toBeNull();
    const presets = [{ name: "Web" }] as unknown as AppSettings["exportPresets"];
    updateSettings({ exportPresets: presets, colorOverrides: { dark: { "--color-accent": "#fff" } } });
    expect(getSettings().exportPresets).toEqual(presets);
    expect(getSettings().colorOverrides).toEqual({ dark: { "--color-accent": "#fff" } });
  });
});

describe("initSettings", () => {
  function storageEvent(key: string, newValue: string | null): StorageEvent {
    return { key, newValue } as unknown as StorageEvent;
  }

  async function bootWithWindow(stored?: string) {
    const listeners: StorageListener[] = [];
    vi.stubGlobal("window", {
      addEventListener: (_type: string, fn: StorageListener) => void listeners.push(fn),
    });
    const mod = await boot(stored);
    mod.initSettings();
    return { ...mod, notify: (raw: string | null, key = KEY) => listeners[0](storageEvent(key, raw)) };
  }

  it("applies the current settings to the document at boot", async () => {
    await bootWithWindow(
      JSON.stringify({ uiScale: 1.4, uiFont: "Inter", chipStyle: "pill", selectedRowStyle: "neutral" }),
    );
    expect(dom.bodyStyle.zoom).toBe("1.4");
    expect(dom.rootVars.get("--font-mono")).toBe("Inter");
    expect(dom.rootClasses.has("sl-chip-pill")).toBe(true);
    expect(dom.rootClasses.has("sl-row-selected-neutral")).toBe(true);
  });

  it("adopts a preference changed in another window", async () => {
    const { getSettings, notify } = await bootWithWindow();

    notify(JSON.stringify({ ...getSettings(), uiScale: 1.75, reduceMotion: true }));

    expect(getSettings().uiScale).toBe(1.75);
    expect(dom.bodyStyle.zoom).toBe("1.75");
    expect(dom.rootClasses.has("sl-reduce-motion")).toBe(true);
  });

  it("migrates a legacy channel arriving from an older build", async () => {
    const { getSettings, notify } = await bootWithWindow();

    notify(JSON.stringify({ updateChannel: "patch" }));

    expect(getSettings().updateChannel).toBe("stable");
  });

  it("ignores other keys, clears and unreadable payloads", async () => {
    const { getSettings, updateSettings, notify } = await bootWithWindow();
    updateSettings({ uiScale: 1.1 });

    notify(JSON.stringify({ uiScale: 2 }), "sl_theme");
    notify(null);
    notify("{not json");
    notify("[1,2]");

    expect(getSettings().uiScale).toBe(1.1);
  });
});

describe("workspace lock settings", () => {
  it("default to asking and to extensions that change photos, and refuse other values", async () => {
    const { getSettings } = await boot(JSON.stringify({ workspaceLockSwap: "sometimes", workspaceLockScope: "all" }));
    expect(getSettings().workspaceLockSwap).toBe("ask");
    expect(getSettings().workspaceLockScope).toBe("all");
  });
});
