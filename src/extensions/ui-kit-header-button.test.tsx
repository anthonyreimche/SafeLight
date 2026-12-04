// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A control in a dock panel's header sits on surface-2, so the ghost button's
// surface-2 hover can't be seen there. The header variant and the icon size give
// extensions the header's own look, which core's Pin button renders through.

import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { Button, uiKit } from "./ui-kit";
import { DockHost, useDockStore } from "./dock";
import { registerPanel, useRegistry } from "./registry";
import { registerEssentialModules } from "@/test/essential-modules.test-support";
import { DEFAULT_SETTINGS, useSettings } from "@/state/settings-store";

const has = (el: HTMLElement, list: string) => list.split(" ").every((c) => el.classList.contains(c));

describe("api.ui.Button header variant", () => {
  it("is secondary text that lifts to surface-3 and primary under the pointer", () => {
    render(<Button variant="header">Reset</Button>);
    const b = screen.getByRole("button", { name: "Reset" });
    expect(has(b, "bg-transparent text-text-secondary hover:bg-surface-3 hover:text-text-primary")).toBe(true);
    expect(b.classList.contains("hover:bg-surface-2")).toBe(false);
    expect(b.classList.contains("border")).toBe(false);
  });

  it("changes colour at once on hover, as core's header controls do", () => {
    render(<Button variant="header">Reset</Button>);
    expect(screen.getByRole("button", { name: "Reset" }).classList.contains("transition-colors")).toBe(false);
  });

  it("leaves the other variants' hover fade alone", () => {
    render(
      <>
        <Button variant="primary">P</Button>
        <Button variant="secondary">S</Button>
        <Button variant="ghost">G</Button>
        <Button variant="danger">D</Button>
        <Button variant="header" active>
          A
        </Button>
      </>,
    );
    for (const name of ["P", "S", "G", "D", "A"])
      expect(screen.getByRole("button", { name }).classList.contains("transition-colors"), name).toBe(true);
  });

  it("is the kit's Button", () => {
    expect(uiKit.Button).toBe(Button);
  });
});

describe("api.ui.Button icon size", () => {
  it("is a 20px square with no padding that doesn't shrink in a row", () => {
    render(
      <Button size="icon" aria-label="Pin">
        <svg />
      </Button>,
    );
    const b = screen.getByRole("button", { name: "Pin" });
    expect(has(b, "h-5 w-5 p-0 shrink-0")).toBe(true);
    expect(b.className).not.toMatch(/\bp[xy]-/);
  });

  it("sets a glyph at 11px, which grows with Larger text", () => {
    render(<Button size="icon">×</Button>);
    expect(screen.getByRole("button", { name: "×" }).classList.contains("text-[11px]")).toBe(true);
  });

  it("keeps the sm and md sizes as they were", () => {
    render(
      <>
        <Button size="sm">Small</Button>
        <Button>Medium</Button>
      </>,
    );
    expect(has(screen.getByRole("button", { name: "Small" }), "px-2 py-1 text-[10px]")).toBe(true);
    expect(has(screen.getByRole("button", { name: "Medium" }), "px-3 py-1.5 text-[11px]")).toBe(true);
  });
});

describe("the dock header's Pin button", () => {
  it("renders through the kit's header icon button", () => {
    localStorage.clear();
    useRegistry.setState({ panels: {}, modules: {}, layouts: {} });
    registerEssentialModules();
    useSettings.setState({ ...DEFAULT_SETTINGS, pinnedPanels: ["t.A"] });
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
    registerPanel("t", {
      id: "t.A",
      title: "A",
      component: () => <div>body</div>,
      defaultDock: { module: "develop", direction: "left" },
    });
    render(<DockHost module="develop">{null}</DockHost>);

    render(
      <Button variant="header" size="icon" aria-label="reference">
        <svg />
      </Button>,
    );
    const reference = screen.getByRole("button", { name: "reference" });
    const pin = screen.getByRole("button", { name: "Unpin A" });
    expect(pin.className).toBe(reference.className);
  });
});
