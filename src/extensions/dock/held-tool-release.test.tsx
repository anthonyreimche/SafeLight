// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// #366: a held pick-drag tool (HSL's Target) belongs to the extension that
// armed it. A press on another extension's panel, or on a control another
// extension adds to a panel's header (Panel Switches' switch), lets it go, so
// a later press on the photo meant for that work can't change the panel that
// armed it. A press in the tool's own panel keeps it.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { DockHost, useDockStore } from "../dock";
import { registerPanel, registerPanelHeaderAccessory, useRegistry } from "../registry";
import { colourFieldFor } from "../colour-field-host";
import { registerEssentialModules } from "@/test/essential-modules.test-support";
import { DEFAULT_SETTINGS, useSettings } from "@/state/settings-store";
import { useMaskPanels } from "@/modules/develop/mask-panels";
import { setPickDrag, usePickDragStore, type PickDragTool } from "@/modules/develop/pick-drag";
import { toggleDockPanelFloating } from "./actions";

const target: PickDragTool = { onDown: () => {}, onMove: () => {}, onUp: () => {} };
const held = () => usePickDragStore.getState().held;

const HslPanel = () => (
  <div>
    <input aria-label="Hue" type="range" />
    <button type="button" onClick={() => setPickDrag("hsl", held()?.owner === "hsl" ? null : target)}>
      Target
    </button>
  </div>
);
const RelightPanel = () => (
  <button type="button" aria-label="Add light">
    +
  </button>
);
const RelightMaskPanel = () => (
  <button type="button" aria-label="Light strength">
    1
  </button>
);
const RelightColour = colourFieldFor("relight");
const RelightColourPanel = () => <RelightColour label="Light colour" hue={30} saturation={50} onChange={() => {}} />;

function MasksPanel() {
  const panels = useMaskPanels();
  return (
    <div>
      <button type="button" aria-label="Create mask">
        +
      </button>
      {panels.map(({ id, component: Body }) => (
        <Body key={id} />
      ))}
    </div>
  );
}

const dock = (direction: "left" | "right" = "right") => ({ module: "develop" as const, direction });

beforeEach(() => {
  localStorage.clear();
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
  registerPanel("hsl", { id: "core.hsl", title: "HSL", component: HslPanel, defaultDock: dock() });
});

afterEach(() => {
  usePickDragStore.setState({ held: null });
});

const mount = () => render(<DockHost module="develop">{null}</DockHost>);

describe("a held pick-drag tool and the dock's panels", () => {
  it("is let go by a press in another extension's docked panel", () => {
    registerPanel("relight", { id: "relight.panel", title: "Relight", component: RelightPanel, defaultDock: dock() });
    mount();
    act(() => setPickDrag("hsl", target));
    fireEvent.pointerDown(screen.getByRole("button", { name: "Add light" }));
    expect(held()).toBeNull();
  });

  it("is let go by a press in another extension's floating panel", () => {
    registerPanel("relight", { id: "relight.panel", title: "Relight", component: RelightPanel, defaultDock: dock() });
    mount();
    act(() => toggleDockPanelFloating("relight.panel"));
    act(() => toggleDockPanelFloating("relight.panel"));
    expect(useDockStore.getState().floating["relight.panel"]).toBeDefined();
    act(() => setPickDrag("hsl", target));
    fireEvent.pointerDown(screen.getByRole("button", { name: "Add light" }));
    expect(held()).toBeNull();
  });

  it("stays held through presses in its own panel", async () => {
    const user = userEvent.setup();
    mount();
    await user.click(screen.getByRole("button", { name: "Target" }));
    expect(held()?.owner).toBe("hsl");
    fireEvent.pointerDown(screen.getByRole("slider", { name: "Hue" }));
    expect(held()?.tool).toBe(target);
    await user.click(screen.getByRole("button", { name: "Target" }));
    expect(held()).toBeNull();
  });

  it("gives way to another panel's eyedropper, which then holds the canvas", async () => {
    const user = userEvent.setup();
    registerPanel("relight", {
      id: "relight.panel",
      title: "Relight",
      component: RelightColourPanel,
      defaultDock: dock(),
    });
    mount();
    act(() => setPickDrag("hsl", target));
    await user.click(screen.getByRole("button", { name: "Pick Light colour from the photo" }));
    expect(held()?.owner).toBe("relight");
  });

  it("stays held through presses in its extension's mask sub-panel inside the Masking panel", () => {
    registerPanel("masking", { id: "masking.panel", title: "Masks", component: MasksPanel, defaultDock: dock() });
    registerPanel("relight", {
      id: "relight.panel",
      title: "Relight",
      component: RelightPanel,
      defaultDock: dock("left"),
      mask: { component: RelightMaskPanel, owns: [] },
    });
    mount();
    act(() => setPickDrag("relight", target));
    fireEvent.pointerDown(screen.getByRole("button", { name: "Light strength" }));
    expect(held()?.owner).toBe("relight");
    fireEvent.pointerDown(screen.getByRole("button", { name: "Create mask" }));
    expect(held()).toBeNull();
  });

  it("is let go by a control another extension adds to its own panel's header", () => {
    registerPanelHeaderAccessory("panel-switches", {
      id: "panel-switches.switch",
      component: ({ title }) => (
        <button type="button" aria-label={`Switch ${title} off`}>
          o
        </button>
      ),
    });
    mount();
    act(() => setPickDrag("hsl", target));
    fireEvent.pointerDown(screen.getByRole("button", { name: "Switch HSL off" }));
    expect(held()).toBeNull();
  });
});
