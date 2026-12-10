// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A Section can carry an effect's on/off switch. While the effect is off its
// controls are tucked away, or greyed out and out of reach, as the person
// picks in Preferences; the header and its switch always stay.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/state/broadcast", () => ({
  broadcast: () => {},
  onBroadcast: () => () => {},
  WINDOW_ID: "test-window",
}));

import { act, fireEvent, render, screen } from "@testing-library/react";
import { defaultMaskAdjustments, normalizeParams, type Mask } from "@/catalog/types";
import { registerStageParams, unregisterStageParams } from "@/extensions/param-registry";
import { MaskScopeProvider, useParamScope } from "@/modules/develop/mask-scope";
import { useDevelopStore } from "@/state/develop-store";
import { resetSettings, updateSettings, useSettings } from "@/state/settings-store";
import { Button, Section } from "./ui-kit";

class SilentChannel {
  postMessage(): void {}
  addEventListener(): void {}
  removeEventListener(): void {}
}

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal("BroadcastChannel", SilentChannel);
  resetSettings();
});

afterEach(() => {
  resetSettings();
  vi.unstubAllGlobals();
});

const body = () => screen.queryByRole("button", { name: "Strength" });

function Effect({ enabled, onEnabledChange }: { enabled?: boolean; onEnabledChange?: (on: boolean) => void }) {
  return (
    <Section title="Retinex" enabled={enabled} onEnabledChange={onEnabledChange}>
      <button type="button">Strength</button>
    </Section>
  );
}

describe("Section with an on/off switch", () => {
  it("draws the switch in the header with core's tooltip", () => {
    render(<Effect enabled onEnabledChange={() => {}} />);
    const sw = screen.getByRole("switch", { name: "Retinex" });
    expect(sw.getAttribute("aria-checked")).toBe("true");
    expect(sw.getAttribute("title")).toBe("Retinex is on. Click to switch it off");
    expect(body()).toBeTruthy();
  });

  it("hides the body while off by default, keeping the header and switch", () => {
    render(<Effect enabled={false} onEnabledChange={() => {}} />);
    expect(useSettings.getState().offEffectControls).toBe("hide");
    expect(screen.getByText("Retinex")).toBeTruthy();
    expect(screen.getByRole("switch", { name: "Retinex" }).getAttribute("aria-checked")).toBe("false");
    expect(screen.getByRole("switch", { name: "Retinex" }).getAttribute("title")).toBe("Retinex is off. Click to switch it on");
    expect(body()).toBeNull();
  });

  it("asks for the change through onEnabledChange", () => {
    const onEnabledChange = vi.fn();
    const { rerender } = render(<Effect enabled={false} onEnabledChange={onEnabledChange} />);
    fireEvent.click(screen.getByRole("switch", { name: "Retinex" }));
    expect(onEnabledChange).toHaveBeenLastCalledWith(true);
    rerender(<Effect enabled onEnabledChange={onEnabledChange} />);
    fireEvent.click(screen.getByRole("switch", { name: "Retinex" }));
    expect(onEnabledChange).toHaveBeenLastCalledWith(false);
  });

  it("keeps the right control beside the switch", () => {
    render(
      <Section title="Dark frame" enabled onEnabledChange={() => {}} right={<button type="button">Pick</button>}>
        <p>Body</p>
      </Section>,
    );
    expect(screen.getByRole("button", { name: "Pick" })).toBeTruthy();
    expect(screen.getByRole("switch", { name: "Dark frame" })).toBeTruthy();
  });

  it("greys the body out of reach while off when the preference says dim", () => {
    updateSettings({ offEffectControls: "dim" });
    render(<Effect enabled={false} onEnabledChange={() => {}} />);
    const strength = screen.getByText("Strength");
    const group = strength.parentElement;
    expect(group?.hasAttribute("inert")).toBe(true);
    expect(group?.className).toContain("opacity-45");
  });

  it("gives the body back in full when switched on in dim mode", () => {
    updateSettings({ offEffectControls: "dim" });
    render(<Effect enabled onEnabledChange={() => {}} />);
    const group = screen.getByRole("button", { name: "Strength" }).parentElement;
    expect(group?.hasAttribute("inert")).toBe(false);
    expect(group?.className).not.toContain("opacity-45");
  });

  it("follows a change of the preference at once", () => {
    render(<Effect enabled={false} onEnabledChange={() => {}} />);
    expect(screen.queryByText("Strength")).toBeNull();
    act(() => updateSettings({ offEffectControls: "dim" }));
    expect(screen.getByText("Strength").parentElement?.hasAttribute("inert")).toBe(true);
    act(() => updateSettings({ offEffectControls: "hide" }));
    expect(screen.queryByText("Strength")).toBeNull();
  });

  it("lets enabled alone govern the whole section, header too, with no switch drawn", () => {
    render(<Effect enabled={false} />);
    expect(screen.queryByRole("switch")).toBeNull();
    expect(screen.queryByText("Retinex")).toBeNull();
    expect(body()).toBeNull();
  });

  it("greys the whole section, header too, when enabled alone is off in dim mode", () => {
    updateSettings({ offEffectControls: "dim" });
    render(<Effect enabled={false} />);
    const section = screen.getByText("Retinex").closest("[inert]");
    expect(section).not.toBeNull();
    expect(section?.className).toContain("opacity-45");
    expect(section?.contains(screen.getByText("Strength"))).toBe(true);
  });

  it("can hold its switch off where the effect doesn't apply, saying why", () => {
    const onEnabledChange = vi.fn();
    render(
      <Section title="Retinex" enabled={false} onEnabledChange={onEnabledChange} switchDisabled="Works on RAW photos only">
        <Button>Strength</Button>
      </Section>,
    );
    const toggle = screen.getByRole("switch");
    expect(toggle.hasAttribute("disabled") || toggle.getAttribute("aria-disabled") === "true").toBe(true);
    expect(toggle.closest("[title='Works on RAW photos only']")).not.toBeNull();
    fireEvent.click(toggle);
    expect(onEnabledChange).not.toHaveBeenCalled();
  });

  it("shows a held switch as off and the effect as off, even if its setting says on", () => {
    render(
      <Section title="Retinex" enabled onEnabledChange={() => {}} switchDisabled="Works on RAW photos only">
        <Button>Strength</Button>
      </Section>,
    );
    expect(screen.getByRole("switch").getAttribute("aria-checked")).toBe("false");
    expect(body()).toBeNull();
  });

  it("keeps today's section when enabled is left out", () => {
    const { container } = render(<Effect />);
    expect(screen.queryByRole("switch")).toBeNull();
    const strength = screen.getByRole("button", { name: "Strength" });
    expect(strength.parentElement).toBe(container.firstElementChild);
  });

  it("keeps a folded collapsible section folded whatever the switch says", () => {
    render(
      <Section title="Retinex" collapsible defaultOpen={false} enabled onEnabledChange={() => {}}>
        <p>Body</p>
      </Section>,
    );
    expect(screen.queryByText("Body")).toBeNull();
    expect(screen.getByRole("switch", { name: "Retinex" })).toBeTruthy();
  });
});

describe("Section with an on/off switch in a mask sub-panel", () => {
  const MASK: Mask = {
    id: "m1",
    name: "Mask 1",
    visible: true,
    invert: false,
    opacity: 100,
    adj: defaultMaskAdjustments(),
    panels: [],
    components: [
      { id: "c1", kind: "linear", mode: "add", invert: false, linear: { x0: 0, y0: 0, x1: 1, y1: 0 } },
    ],
  };

  function MaskPanel() {
    const scope = useParamScope();
    const on = scope.getParam("acme.glow.on") === true;
    return (
      <Section
        title="Glow"
        enabled={on}
        onEnabledChange={(next) => {
          scope.setParams({ "acme.glow.on": next });
          scope.commit(next ? "Glow on" : "Glow off");
        }}
      >
        <button type="button">Amount</button>
      </Section>
    );
  }

  beforeEach(() => {
    registerStageParams("acme.glow", "Glow", "acme", [{ key: "on", glslType: "bool", default: false }]);
    const params = normalizeParams({ masks: [MASK] });
    useDevelopStore.setState({
      photoId: "photo-1",
      params,
      paramBag: {},
      history: [{ timestamp: 0, label: "Original", params, paramBag: {} }],
      historyIndex: 0,
    });
  });

  afterEach(() => unregisterStageParams("acme.glow"));

  it("tucks the mask's controls away while its copy is off and brings them back", () => {
    render(
      <MaskScopeProvider maskId="m1">
        <MaskPanel />
      </MaskScopeProvider>,
    );
    expect(screen.queryByRole("button", { name: "Amount" })).toBeNull();
    fireEvent.click(screen.getByRole("switch", { name: "Glow" }));
    expect(useDevelopStore.getState().params.masks[0].bag).toMatchObject({ "acme.glow.on": true });
    expect(useDevelopStore.getState().paramBag).toEqual({});
    expect(screen.getByRole("button", { name: "Amount" })).toBeTruthy();
  });

  it("greys them out in dim mode, as in the dock", () => {
    updateSettings({ offEffectControls: "dim" });
    render(
      <MaskScopeProvider maskId="m1">
        <MaskPanel />
      </MaskScopeProvider>,
    );
    expect(screen.getByText("Amount").parentElement?.hasAttribute("inert")).toBe(true);
  });
});
