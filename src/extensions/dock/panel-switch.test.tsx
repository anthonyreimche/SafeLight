// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// An effect panel's one on/off switch (PanelContribution.switch). Core draws
// it in the panel's dock header and, through usePanelSwitch, in the header of
// the panel's card in a mask; while it is off the panel's body is tucked away
// or greyed out, as Preferences ▸ Interface ▸ Switched-off effects says.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/state/broadcast", () => ({
  broadcast: () => {},
  onBroadcast: () => () => {},
  WINDOW_ID: "test-window",
}));

import { act, fireEvent, render, screen } from "@testing-library/react";
import { defaultMaskAdjustments, normalizeParams, type Mask } from "@/catalog/types";
import { registerStageParams, unregisterStageParams } from "@/extensions/param-registry";
import { MaskScopeProvider } from "@/modules/develop/mask-scope";
import { usePanelSwitch } from "@/modules/develop/panel-switch";
import { PanelSwitchBody, PanelSwitchButton } from "@/modules/develop/PanelSwitchControls";
import { useDevelopStore } from "@/state/develop-store";
import { DEFAULT_SETTINGS, updateSettings, useSettings } from "@/state/settings-store";
import { DockHost, useDockStore } from "../dock";
import { registerPanel, registerPanelHeaderAccessory, useRegistry } from "../registry";
import type { PanelContribution, PanelHeaderContext } from "../types";
import { Section } from "../ui-kit";
import { registerEssentialModules } from "@/test/essential-modules.test-support";

class SilentChannel {
  postMessage(): void {}
  addEventListener(): void {}
  removeEventListener(): void {}
}

const MASK: Mask = {
  id: "m1",
  name: "Mask 1",
  visible: true,
  invert: false,
  opacity: 100,
  adj: defaultMaskAdjustments(),
  panels: [],
  components: [{ id: "c1", kind: "linear", mode: "add", invert: false, linear: { x0: 0, y0: 0, x1: 1, y1: 0 } }],
};

const GlowBody = () => (
  <button type="button" aria-label="Amount">
    1
  </button>
);

function glow(extra: Partial<PanelContribution> = {}) {
  registerPanel("acme", {
    id: "acme.glow",
    title: "Glow",
    component: GlowBody,
    defaultDock: { module: "develop", direction: "right" },
    switch: { param: "acme.glow.on" },
    ...extra,
  });
}

function photo(paramBag: Record<string, unknown> = {}) {
  const params = normalizeParams({ masks: [MASK] });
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
const amount = () => screen.queryByRole("button", { name: "Amount" });
const steps = () => useDevelopStore.getState().history.slice(1);

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal("BroadcastChannel", SilentChannel);
  useRegistry.setState({ panels: {}, modules: {}, layouts: {}, panelHeaderAccessories: {} });
  registerEssentialModules();
  useSettings.setState({ ...DEFAULT_SETTINGS });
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
  registerStageParams("acme.glow", "Glow", "acme", [
    { key: "on", glslType: "bool", default: false },
    { key: "level", glslType: "float", default: 0 },
  ]);
  registerStageParams("acme.sharp", "Sharp", "acme", [{ key: "on", glslType: "float", default: 1 }]);
  photo();
});

afterEach(() => {
  unregisterStageParams("acme.glow");
  unregisterStageParams("acme.sharp");
  vi.unstubAllGlobals();
});

describe("a panel's own switch in its dock header", () => {
  it("is drawn in the header, set from the param, with core's tooltip", () => {
    glow();
    photo({ "acme.glow.on": true });
    mount();
    const sw = headerSwitch();
    expect(sw.closest("[data-dock-panel]")?.firstElementChild?.contains(sw)).toBe(true);
    expect(sw.getAttribute("aria-checked")).toBe("true");
    expect(sw.getAttribute("title")).toBe("Turn Glow on or off");
  });

  it("reads the param's default when the photo stores none", () => {
    glow({ switch: { param: "acme.sharp.on" } });
    mount();
    expect(headerSwitch().getAttribute("aria-checked")).toBe("true");
  });

  it("flips the param as one step named for the panel, in its extension's name", () => {
    glow();
    mount();
    fireEvent.click(headerSwitch());
    expect(useDevelopStore.getState().paramBag["acme.glow.on"]).toBe(true);
    expect(steps().map((s) => s.label)).toEqual(["Glow on"]);
    expect(steps()[0].source).toBe("acme");
    expect(headerSwitch().getAttribute("aria-checked")).toBe("true");
    fireEvent.click(headerSwitch());
    expect(useDevelopStore.getState().paramBag["acme.glow.on"]).toBe(false);
    expect(steps().map((s) => s.label)).toEqual(["Glow on", "Glow off"]);
  });

  it("writes a number param as 1 or 0", () => {
    glow({ switch: { param: "acme.sharp.on" } });
    photo({ "acme.sharp.on": 1 });
    mount();
    fireEvent.click(headerSwitch());
    expect(useDevelopStore.getState().paramBag["acme.sharp.on"]).toBe(0);
    fireEvent.click(headerSwitch());
    expect(useDevelopStore.getState().paramBag["acme.sharp.on"]).toBe(1);
  });

  it("writes the panel's other values that go with the switch in the same step", () => {
    const patch = vi.fn((on: boolean, params: Readonly<Record<string, unknown>>) => ({
      "acme.glow.level": on && params["acme.glow.on"] === true ? 2 : undefined,
    }));
    glow({ switch: { param: "acme.glow.on", patch } });
    mount();
    fireEvent.click(headerSwitch());
    expect(useDevelopStore.getState().paramBag).toEqual({ "acme.glow.on": true, "acme.glow.level": 2 });
    expect(steps()).toHaveLength(1);
    expect(steps()[0].paramBag).toEqual({ "acme.glow.on": true, "acme.glow.level": 2 });
  });

  it("tucks the body away while off and brings it back when switched on", () => {
    glow();
    mount();
    expect(useSettings.getState().offEffectControls).toBe("hide");
    expect(amount()).toBeNull();
    expect(screen.getByText("Glow")).toBeTruthy();
    fireEvent.click(headerSwitch());
    expect(amount()).toBeTruthy();
  });

  it("greys the body out of reach while off when the preference says dim, following it live", () => {
    glow();
    mount();
    act(() => updateSettings({ offEffectControls: "dim" }));
    const body = amount()?.closest("[inert]");
    expect(body).toBeTruthy();
    expect(body?.className).toContain("opacity-45");
    fireEvent.click(headerSwitch());
    expect(amount()?.closest("[inert]")).toBeNull();
    expect(amount()?.closest(".opacity-45")).toBeNull();
    fireEvent.click(headerSwitch());
    expect(amount()?.closest("[inert]")).toBeTruthy();
    act(() => updateSettings({ offEffectControls: "hide" }));
    expect(amount()).toBeNull();
  });

  it("follows an undo", () => {
    glow();
    mount();
    fireEvent.click(headerSwitch());
    act(() => {
      useDevelopStore.setState({ paramBag: { "acme.glow.on": false } });
    });
    expect(headerSwitch().getAttribute("aria-checked")).toBe("false");
    expect(amount()).toBeNull();
  });

  it("is held off with the panel's reason, the body tucked away whatever the param says", () => {
    glow({ switch: { param: "acme.glow.on", useDisabled: () => "Works on RAW photos only" } });
    photo({ "acme.glow.on": true });
    mount();
    const sw = headerSwitch();
    expect(sw.getAttribute("aria-checked")).toBe("false");
    expect(sw.hasAttribute("disabled")).toBe(true);
    expect(sw.getAttribute("title")).toBe("Works on RAW photos only");
    fireEvent.click(sw);
    expect(steps()).toHaveLength(0);
    expect(amount()).toBeNull();
  });

  it("leaves a panel without a switch as it was", () => {
    registerPanel("acme", {
      id: "acme.plain",
      title: "Plain",
      component: GlowBody,
      defaultDock: { module: "develop", direction: "right" },
    });
    mount();
    expect(screen.queryByRole("switch")).toBeNull();
    expect(amount()).toBeTruthy();
    act(() => updateSettings({ offEffectControls: "dim" }));
    expect(amount()?.closest("[inert]")).toBeNull();
    expect(amount()?.closest(".opacity-45")).toBeNull();
  });
});

describe("a header accessory beside a panel's own switch", () => {
  it("is told which panels have their own switch, to leave its on/off out there", () => {
    const seen: Record<string, boolean | undefined> = {};
    registerPanelHeaderAccessory("panel-switches", {
      id: "panel-switches.switch",
      component: ({ panelId, hasSwitch }: PanelHeaderContext) => {
        seen[panelId] = hasSwitch;
        return null;
      },
    });
    glow();
    registerPanel("acme", {
      id: "acme.plain",
      title: "Plain",
      component: GlowBody,
      defaultDock: { module: "develop", direction: "right" },
    });
    mount();
    expect(seen).toEqual({ "acme.glow": true, "acme.plain": false });
  });
});

describe("a panel's own switch on its card in a mask", () => {
  function Card({ panelId, title }: { panelId: string; title: string }) {
    const panelSwitch = usePanelSwitch(panelId);
    return (
      <Section title={title} right={<PanelSwitchButton panelSwitch={panelSwitch} title={title} />}>
        <PanelSwitchBody panelSwitch={panelSwitch}>
          <GlowBody />
        </PanelSwitchBody>
      </Section>
    );
  }

  const card = (panelId = "acme.glow") =>
    render(
      <MaskScopeProvider maskId="m1">
        <Card panelId={panelId} title="Glow" />
      </MaskScopeProvider>,
    );

  it("flips the mask's copy only, as one step named for the panel", () => {
    glow();
    photo({ "acme.glow.on": true });
    card();
    expect(headerSwitch().getAttribute("aria-checked")).toBe("false");
    expect(amount()).toBeNull();
    fireEvent.click(headerSwitch());
    expect(useDevelopStore.getState().params.masks[0].bag).toEqual({ "acme.glow.on": true });
    expect(useDevelopStore.getState().paramBag).toEqual({ "acme.glow.on": true });
    expect(steps().map((s) => s.label)).toEqual(["Glow on"]);
    expect(amount()).toBeTruthy();
  });

  it("is the same control as the dock header's", () => {
    glow();
    const dock = mount();
    const header = headerSwitch().outerHTML;
    dock.unmount();
    card();
    expect(headerSwitch().outerHTML).toBe(header);
  });

  it("greys the mask's body out while off when the preference says dim", () => {
    glow();
    updateSettings({ offEffectControls: "dim" });
    card();
    expect(amount()?.closest("[inert]")).toBeTruthy();
  });

  it("is held off with the panel's reason in the mask too", () => {
    glow({ switch: { param: "acme.glow.on", useDisabled: () => "Works on RAW photos only" } });
    card();
    expect(headerSwitch().hasAttribute("disabled")).toBe(true);
    expect(headerSwitch().getAttribute("title")).toBe("Works on RAW photos only");
    expect(amount()).toBeNull();
  });

  it("gives a panel without a switch nothing to spread", () => {
    registerPanel("acme", { id: "acme.plain", title: "Plain", component: GlowBody });
    card("acme.plain");
    expect(screen.queryByRole("switch")).toBeNull();
    expect(amount()).toBeTruthy();
  });
});

describe("registering a panel's switch", () => {
  it("drops a switch that names no param, with a warning", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    glow({ switch: { param: 42 } as unknown as PanelContribution["switch"] });
    expect(useRegistry.getState().panels["acme.glow"]?.switch).toBeUndefined();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('panel "acme.glow" switch'));
    warn.mockRestore();
  });
});
