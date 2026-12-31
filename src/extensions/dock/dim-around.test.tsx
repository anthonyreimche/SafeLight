// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// #542: with "Dim around an expanded panel" set, the panel in use keeps
// `data-spotlit` and the shell `data-dimmed` while that panel is open and
// expanded, in a side column or floating. index.css dims the rest.

import { beforeEach, describe, expect, it } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { AppShell } from "@/ui/components/AppShell";
import { useDockStore } from "../dock";
import { registerPanel, useRegistry } from "../registry";
import { registerEssentialModules } from "@/test/essential-modules.test-support";
import { DEFAULT_SETTINGS, updateSettings, useSettings } from "@/state/settings-store";
import {
  closeDockPanel,
  setPanelCollapsed,
  toggleDockPanelFloating,
  toggleDockSide,
} from "./actions";

beforeEach(() => {
  localStorage.clear();
  useRegistry.setState({ panels: {}, modules: {}, layouts: {} });
  registerEssentialModules();
  useSettings.setState({ ...DEFAULT_SETTINGS });
  useDockStore.setState(useDockStore.getInitialState(), true);
});

function mount() {
  for (const name of ["A", "B", "Strip"]) {
    registerPanel("t", {
      id: `t.${name}`,
      title: name,
      component: () => <p>{`${name} body`}</p>,
      defaultDock: { module: "develop", direction: name === "Strip" ? "bottom" : "left" },
    });
  }
  return render(<AppShell module="develop">photo</AppShell>);
}

const press = (text: string) => fireEvent.pointerDown(screen.getByText(text));
const spotlit = () =>
  Array.from(document.querySelectorAll("[data-spotlit]"), (el) => /[AB](?= body)/.exec(el.textContent ?? "")?.[0]);
const dimmed = () => document.querySelector("[data-dimmed]") !== null;

describe("dimming around an expanded panel", () => {
  it("is off by default", () => {
    expect(DEFAULT_SETTINGS.panelDim).toBe(0);
    mount();
    press("A body");
    expect(dimmed()).toBe(false);
  });

  it("starts with the panel in use and moves with it", () => {
    updateSettings({ panelDim: 0.5 });
    mount();
    expect(dimmed()).toBe(false);
    press("A body");
    expect(dimmed()).toBe(true);
    expect(spotlit()).toEqual(["A"]);
    press("B body");
    expect(spotlit()).toEqual(["B"]);
  });

  it("follows a panel an extension expands", () => {
    updateSettings({ panelDim: 0.5 });
    mount();
    act(() => setPanelCollapsed("t.B", true));
    press("A body");
    act(() => setPanelCollapsed("t.B", false));
    expect(spotlit()).toEqual(["B"]);
  });

  it("ends when that panel is collapsed, closed or hidden with its side", () => {
    updateSettings({ panelDim: 0.5 });
    mount();
    press("A body");
    act(() => toggleDockSide("left"));
    expect(dimmed()).toBe(false);
    act(() => toggleDockSide("left"));
    expect(dimmed()).toBe(true);
    act(() => setPanelCollapsed("t.A", true));
    expect(dimmed()).toBe(false);
    press("B body");
    expect(dimmed()).toBe(true);
    act(() => closeDockPanel("t.B"));
    expect(dimmed()).toBe(false);
  });

  it("stays on the panel while a collapsed panel's header is pressed", () => {
    updateSettings({ panelDim: 0.5 });
    mount();
    act(() => setPanelCollapsed("t.B", true));
    press("A body");
    fireEvent.pointerDown(screen.getByRole("button", { name: "B" }));
    expect(spotlit()).toEqual(["A"]);
  });

  it("stays on the panel while a bottom strip is used", () => {
    updateSettings({ panelDim: 0.5 });
    mount();
    press("A body");
    press("Strip body");
    expect(spotlit()).toEqual(["A"]);
  });

  it("goes to a panel opened floating over the photo", () => {
    updateSettings({ panelDim: 0.5 });
    mount();
    act(() => closeDockPanel("t.B"));
    press("A body");
    act(() => toggleDockPanelFloating("t.B"));
    expect(spotlit()).toEqual(["B"]);
    expect(document.querySelector("[data-spotlit]")?.matches(".sl-floating-panel")).toBe(true);
  });
});
