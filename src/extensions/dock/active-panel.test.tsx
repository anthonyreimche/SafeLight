// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// #455: the panel in use, last pressed or focused, carries `data-active` beside
// the `sl-dock-panel` class, so a stylesheet can set it apart from the others.

import { describe, it, expect, beforeEach } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { createPortal } from "react-dom";
import { DockHost, useDockStore } from "../dock";
import { registerPanel, useRegistry } from "../registry";
import { registerEssentialModules } from "@/test/essential-modules.test-support";
import { DEFAULT_SETTINGS, useSettings } from "@/state/settings-store";
import { closeDockPanel, toggleDockPanelFloating } from "./actions";
import { savePending } from "./store";

const PANELS = ["A", "B", "C"];

beforeEach(() => {
  localStorage.clear();
  useRegistry.setState({ panels: {}, modules: {}, layouts: {} });
  registerEssentialModules();
  useSettings.setState({ ...DEFAULT_SETTINGS });
  useDockStore.setState(useDockStore.getInitialState(), true);
});

function mount(direction: "left" | "bottom" = "left") {
  for (const name of PANELS) {
    registerPanel("t", {
      id: `t.${name}`,
      title: name,
      component: () => (
        <div>
          <p>{`${name} body`}</p>
          <input aria-label={`${name} field`} />
          {createPortal(<button>{`${name} popup`}</button>, document.body)}
        </div>
      ),
      defaultDock: { module: "develop", direction },
    });
  }
  return render(
    <DockHost module="develop">
      <button>canvas</button>
    </DockHost>,
  );
}

const press = (el: HTMLElement) => fireEvent.pointerDown(el);
const active = () => {
  const lit = document.querySelectorAll<HTMLElement>(".sl-dock-panel[data-active]");
  return Array.from(lit, (el) => /[ABC](?= body)/.exec(el.textContent ?? "")?.[0]);
};

describe("the panel in use", () => {
  it("is no panel until one is used", () => {
    mount();
    expect(document.querySelectorAll(".sl-dock-panel")).toHaveLength(3);
    expect(active()).toEqual([]);
  });

  it.each(["left", "bottom"] as const)("is the docked panel last pressed (%s)", (direction) => {
    mount(direction);
    press(screen.getByText("A body"));
    expect(active()).toEqual(["A"]);
    press(screen.getByRole("button", { name: "B" }));
    expect(active()).toEqual(["B"]);
  });

  it("follows keyboard focus", () => {
    mount();
    press(screen.getByText("A body"));
    act(() => screen.getByLabelText("C field").focus());
    expect(active()).toEqual(["C"]);
  });

  it("can be a floating panel", () => {
    mount();
    act(() => {
      toggleDockPanelFloating("t.B");
      toggleDockPanelFloating("t.B");
    });
    expect(useDockStore.getState().floating).toHaveProperty("t.B");
    press(screen.getByText("B body"));
    expect(active()).toEqual(["B"]);
    expect(document.querySelector(".sl-floating-panel")?.matches(".sl-dock-panel")).toBe(true);
  });

  it("counts a panel's own popup as the panel", () => {
    mount();
    press(screen.getByText("A body"));
    press(screen.getByRole("button", { name: "B popup" }));
    expect(active()).toEqual(["B"]);
  });

  it("stays while the canvas is used", () => {
    mount();
    press(screen.getByText("A body"));
    const canvas = screen.getByRole("button", { name: "canvas" });
    press(canvas);
    act(() => canvas.focus());
    expect(active()).toEqual(["A"]);
  });

  it("is none once that panel closes, and reopening it doesn't bring it back", () => {
    mount();
    press(screen.getByText("A body"));
    act(() => closeDockPanel("t.B"));
    expect(active()).toEqual(["A"]);
    act(() => closeDockPanel("t.A"));
    expect(active()).toEqual([]);
    act(() => toggleDockPanelFloating("t.A"));
    expect(active()).toEqual([]);
  });

  it("is none after a module change", () => {
    const { rerender } = mount();
    press(screen.getByText("A body"));
    rerender(<DockHost module="library">{null}</DockHost>);
    rerender(<DockHost module="develop">{null}</DockHost>);
    expect(active()).toEqual([]);
  });

  it("leaves the layout as it was", () => {
    mount();
    press(screen.getByText("A body"));
    expect(active()).toEqual(["A"]);
    expect(savePending()).toBe(false);
  });
});
