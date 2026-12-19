// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// #371: one dot in a dock panel's header while the panel's effect changes the
// photo open in Develop, or at least one photo selected in the Library. A
// panel with no image effect never shows one, and Preferences ▸ Interface
// turns the dots off.

import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/state/broadcast", () => ({
  broadcast: () => {},
  onBroadcast: () => () => {},
  WINDOW_ID: "test-window",
}));

const stored = vi.hoisted(() => new Map<string, Record<string, unknown>>());
vi.mock("@/catalog/param-patches", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/catalog/param-patches")>();
  const { DEFAULT_DEVELOP_PARAMS } = await import("@/catalog/types");
  return {
    ...actual,
    storedLook: async (id: string) => ({ params: DEFAULT_DEVELOP_PARAMS, paramBag: stored.get(id) ?? {} }),
  };
});

import { act, render, screen } from "@testing-library/react";
import { normalizeParams } from "@/catalog/types";
import type { CatalogPhoto } from "@/catalog/types";
import { registerStageParams } from "@/extensions/param-registry";
import { useCatalogStore } from "@/state/catalog-store";
import { useDevelopStore } from "@/state/develop-store";
import { DEFAULT_SETTINGS, updateSettings, useSettings } from "@/state/settings-store";
import { DockHost, useDockStore } from "../dock";
import { registerPanel, registerProcessingStage, useRegistry } from "../registry";
import { registerEssentialModules } from "@/test/essential-modules.test-support";

class SilentChannel {
  postMessage(): void {}
  addEventListener(): void {}
  removeEventListener(): void {}
}

const Body = () => null;

function photo(paramBag: Record<string, unknown> = {}) {
  const params = normalizeParams({});
  useDevelopStore.setState({
    photoId: "photo-1",
    params,
    paramBag,
    history: [{ timestamp: 0, label: "Original", params, paramBag }],
    historyIndex: 0,
  });
}

const catalogPhoto = (id: string): CatalogPhoto =>
  ({ id, exif: { colorTemperature: 5200 }, keywords: [], rating: 0 }) as unknown as CatalogPhoto;

const dot = () => screen.queryByRole("img", { name: /changes/ });

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal("BroadcastChannel", SilentChannel);
  stored.clear();
  useRegistry.setState({ panels: {}, modules: {}, layouts: {}, panelHeaderAccessories: {}, processingStages: {} });
  registerEssentialModules();
  useSettings.setState({ ...DEFAULT_SETTINGS, panelEffectDots: true });
  useDockStore.setState({
    module: null,
    rails: [],
    floating: {},
    zOrder: [],
    collapsed: {},
    hidden: { left: false, right: false, bottom: false, floating: false },
    open: [],
    drag: null,
    target: null,
  });
  registerStageParams("acme.glow", "Glow", "acme", [{ key: "amount", glslType: "float", default: 0 }]);
  registerProcessingStage("acme", {
    id: "acme.glow",
    name: "Glow",
    phase: "scene-linear",
    glsl: "lin += amount;",
    uniforms: [{ key: "amount", glslType: "float", default: 0 }],
    dormantWhen: { amount: 0 },
  });
  registerPanel("acme", {
    id: "acme.panel",
    title: "Glow",
    component: Body,
    defaultDock: { module: "develop", direction: "right" },
    modules: ["develop", "library"],
  });
  registerPanel("info", {
    id: "info.panel",
    title: "Info",
    component: Body,
    defaultDock: { module: "develop", direction: "right" },
  });
});

describe("the dot in a dock panel's header", () => {
  it("shows in Develop while the panel's effect changes the open photo", () => {
    photo();
    render(<DockHost module="develop">{null}</DockHost>);
    expect(dot()).toBeNull();
    act(() => useDevelopStore.setState({ paramBag: { "acme.glow.amount": 0.5 } }));
    expect(dot()?.getAttribute("title")).toBe("Glow changes this photo");
    expect(screen.getAllByRole("img", { name: /changes/ })).toHaveLength(1);
  });

  it("waits for Preferences to turn it on", () => {
    useSettings.setState({ ...DEFAULT_SETTINGS });
    photo({ "acme.glow.amount": 0.5 });
    render(<DockHost module="develop">{null}</DockHost>);
    expect(dot()).toBeNull();
    act(() => updateSettings({ panelEffectDots: true }));
    expect(dot()).not.toBeNull();
  });

  it("is turned off in Preferences", () => {
    photo({ "acme.glow.amount": 0.5 });
    render(<DockHost module="develop">{null}</DockHost>);
    expect(dot()).not.toBeNull();
    act(() => updateSettings({ panelEffectDots: false }));
    expect(dot()).toBeNull();
  });

  it("follows the selection in the Library", async () => {
    stored.set("b", { "acme.glow.amount": 0.5 });
    registerPanel("acme", {
      id: "acme.batch",
      title: "Glow batch",
      component: Body,
      defaultDock: { module: "library", direction: "right" },
    });
    useCatalogStore.setState({ photos: [catalogPhoto("a"), catalogPhoto("b")], selectedIds: new Set(["a"]) });
    render(<DockHost module="library">{null}</DockHost>);
    await act(async () => {});
    expect(dot()).toBeNull();
    await act(async () => useCatalogStore.setState({ selectedIds: new Set(["a", "b"]) }));
    expect(dot()?.getAttribute("title")).toBe("Glow batch changes at least one of the selected photos");
  });
});
