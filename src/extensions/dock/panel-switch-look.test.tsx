// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// #388: one look for every panel's power switch in the dock header, whether
// the panel has its own or Panel Switches draws one. A panel at its defaults
// looks untouched; one switched off with settings kept is crossed out, or,
// as Preferences ▸ Interface ▸ Panel switches says, dimmed while bright
// means on. The switches line up whatever draws them.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/state/broadcast", () => ({
  broadcast: () => {},
  onBroadcast: () => () => {},
  WINDOW_ID: "test-window",
}));

import { act, render, screen } from "@testing-library/react";
import { defaultMaskAdjustments, normalizeParams, type Mask } from "@/catalog/types";
import { registerStageParams, unregisterStageParams } from "@/extensions/param-registry";
import { MaskScopeProvider } from "@/modules/develop/mask-scope";
import { usePanelSwitch } from "@/modules/develop/panel-switch";
import { PanelSwitchButton } from "@/modules/develop/PanelSwitchControls";
import { useDevelopStore } from "@/state/develop-store";
import { DEFAULT_SETTINGS, updateSettings, useSettings } from "@/state/settings-store";
import { DockHost, useDockStore } from "../dock";
import { registerPanel, registerPanelHeaderAccessory, registerProcessingStage, useRegistry } from "../registry";
import type { PanelContribution, PanelHeaderContext } from "../types";
import { registerEssentialModules } from "@/test/essential-modules.test-support";

class SilentChannel {
  postMessage(): void {}
  addEventListener(): void {}
  removeEventListener(): void {}
}

const Body = () => null;

function glow(extra: Partial<PanelContribution> = {}) {
  registerPanel("acme", {
    id: "acme.glow",
    title: "Glow",
    component: Body,
    defaultDock: { module: "develop", direction: "right" },
    switch: { param: "acme.glow.on" },
    ...extra,
  });
}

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

const mount = () => render(<DockHost module="develop">{null}</DockHost>);
const headerSwitch = () => screen.getByRole("switch", { name: "Glow" });
const crossedOut = (el: Element) => el.querySelector('path[d="m2 2 20 20"]') !== null;
const dimmed = (el: Element) => el.classList.contains("opacity-45");
const bright = (el: Element) => (el as HTMLElement).style.color === "var(--color-text-primary)";
const dot = () => screen.queryByRole("img", { name: /changes/ });

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal("BroadcastChannel", SilentChannel);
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
  const uniforms = [
    { key: "on", glslType: "bool", default: false },
    { key: "level", glslType: "float", default: 0 },
  ] as const;
  registerStageParams("acme.glow", "Glow", "acme", [...uniforms]);
  registerProcessingStage("acme", {
    id: "acme.glow",
    name: "Glow",
    phase: "scene-linear",
    glsl: "if (on) lin += level;",
    uniforms: [...uniforms],
  });
  photo();
});

afterEach(() => {
  unregisterStageParams("acme.glow");
  vi.unstubAllGlobals();
});

describe("the header switch's look", () => {
  it("shows a panel off at its defaults as untouched, not crossed out, and still switches it on", () => {
    glow();
    mount();
    const sw = headerSwitch();
    expect(sw.getAttribute("aria-checked")).toBe("false");
    expect(crossedOut(sw)).toBe(false);
    expect(dimmed(sw)).toBe(true);
    expect(sw.hasAttribute("disabled")).toBe(false);
  });

  it("crosses out a panel switched off with its settings kept", () => {
    glow();
    photo({ "acme.glow.on": false, "acme.glow.level": 0.5 });
    mount();
    const sw = headerSwitch();
    expect(crossedOut(sw)).toBe(true);
    expect(dimmed(sw)).toBe(false);
    expect(bright(sw)).toBe(true);
  });

  it("shows a panel that's on plainly", () => {
    glow();
    photo({ "acme.glow.on": true });
    mount();
    const sw = headerSwitch();
    expect(crossedOut(sw)).toBe(false);
    expect(dimmed(sw)).toBe(false);
    expect(bright(sw)).toBe(false);
  });

  it("goes back to untouched once the panel is switched off with nothing else set", () => {
    glow();
    photo({ "acme.glow.on": true });
    mount();
    act(() => headerSwitch().click());
    expect(headerSwitch().getAttribute("aria-checked")).toBe("false");
    expect(crossedOut(headerSwitch())).toBe(false);
    expect(dimmed(headerSwitch())).toBe(true);
  });

  it("is bright when on and dimmed when off, never crossed out, when the preference says so", () => {
    glow();
    photo({ "acme.glow.on": false, "acme.glow.level": 0.5 });
    act(() => updateSettings({ panelSwitchLook: "dim" }));
    mount();
    expect(crossedOut(headerSwitch())).toBe(false);
    expect(dimmed(headerSwitch())).toBe(true);
    act(() => headerSwitch().click());
    expect(crossedOut(headerSwitch())).toBe(false);
    expect(dimmed(headerSwitch())).toBe(false);
    expect(bright(headerSwitch())).toBe(true);
  });

  it("draws a switch with nothing to switch, as Panel Switches hands one, untouched and out of reach", () => {
    render(
      <PanelSwitchButton
        title="Tone Levels"
        panelSwitch={{
          enabled: false,
          atDefaults: true,
          switchDisabled: "Tone Levels is at its defaults",
          onEnabledChange: () => {},
        }}
      />,
    );
    const sw = screen.getByRole("switch", { name: "Tone Levels" });
    expect(sw.hasAttribute("disabled")).toBe(true);
    expect(sw.getAttribute("title")).toBe("Tone Levels is at its defaults");
    expect(crossedOut(sw)).toBe(false);
    expect(bright(sw)).toBe(false);
  });
});

describe("the switch on a panel's card in a mask", () => {
  const mask = (bag: Record<string, unknown>): Mask => ({
    id: "m1",
    name: "Mask 1",
    visible: true,
    invert: false,
    opacity: 100,
    adj: defaultMaskAdjustments(),
    panels: [],
    components: [{ id: "c1", kind: "linear", mode: "add", invert: false, linear: { x0: 0, y0: 0, x1: 1, y1: 0 } }],
    bag,
  });

  function Card() {
    return <PanelSwitchButton panelSwitch={usePanelSwitch("acme.glow")} title="Glow" />;
  }

  const card = (bag: Record<string, unknown>) => {
    const params = normalizeParams({ masks: [mask(bag)] });
    useDevelopStore.setState({ params, paramBag: {} });
    return render(
      <MaskScopeProvider maskId="m1">
        <Card />
      </MaskScopeProvider>,
    );
  };

  it("reads the mask's own values: untouched there, crossed out once switched off with one kept", () => {
    glow({ mask: { component: Body, owns: ["acme.glow.level"] } });
    card({});
    expect(dimmed(headerSwitch())).toBe(true);
    expect(crossedOut(headerSwitch())).toBe(false);
    act(() =>
      useDevelopStore.setState({ params: normalizeParams({ masks: [mask({ "acme.glow.level": 0.5 })] }) }),
    );
    expect(crossedOut(headerSwitch())).toBe(true);
  });
});

describe("the header's controls", () => {
  it("leave no gap for a header control that draws nothing, so every panel's switch lines up", () => {
    registerPanelHeaderAccessory("panel-switches", {
      id: "panel-switches.switch",
      component: ({ hasSwitch }: PanelHeaderContext) => (hasSwitch ? null : <button type="button">power</button>),
    });
    glow();
    mount();
    const header = headerSwitch().closest("[data-dock-panel]")!.firstElementChild!;
    const empty = [...header.children].filter((el) => el.tagName === "SPAN" && el.childNodes.length === 0);
    expect(empty.length).toBeGreaterThan(0);
    for (const el of empty) expect(el.classList.contains("empty:hidden")).toBe(true);
  });
});

describe("the dot beside a panel's own switch", () => {
  beforeEach(() => {
    const uniforms = [{ key: "on", glslType: "float", default: 1 }] as const;
    registerStageParams("acme.sharp", "Sharp", "acme", [...uniforms]);
    registerProcessingStage("acme", { id: "acme.sharp", name: "Sharp", phase: "decode", glsl: "", uniforms: [...uniforms] });
  });

  afterEach(() => unregisterStageParams("acme.sharp"));

  it("shows for an effect on by default, untouched", () => {
    glow({ switch: { param: "acme.sharp.on" } });
    mount();
    expect(dot()).not.toBeNull();
    act(() => headerSwitch().click());
    expect(dot()).toBeNull();
  });

  it("doesn't show while the panel holds its switch off for this photo", () => {
    glow({ switch: { param: "acme.sharp.on", useDisabled: () => "RAW photos only" } });
    mount();
    expect(dot()).toBeNull();
  });
});
