// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The two slot buttons extensions put in core's bars: StatusButton for the
// Develop status bar's small words, ToolbarButton for the Library toolbar's
// action buttons. Each must look exactly like core's own buttons in that bar,
// including the lit state, so an extension's toggle can't drift from them.

import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { Button, uiKit } from "./ui-kit";
import { STATUS_HIT } from "@/ui/status-button";
import { AssessmentToggle } from "@/modules/develop/view-toggles";

const { StatusButton, ToolbarButton } = uiKit;

const classes = (el: HTMLElement) => new Set(el.className.split(/\s+/).filter(Boolean));
const has = (el: HTMLElement, list: string) => list.split(" ").every((c) => el.classList.contains(c));

describe("api.ui.StatusButton", () => {
  it("is a padded 10px status-bar word, muted until hovered", () => {
    render(<StatusButton title="Inspect highlights">Inspect</StatusButton>);
    const b = screen.getByRole("button", { name: "Inspect" });
    expect(has(b, STATUS_HIT)).toBe(true);
    expect(has(b, "text-[10px] text-text-muted hover:text-text-primary")).toBe(true);
    expect(b.getAttribute("type")).toBe("button");
    expect(b.getAttribute("title")).toBe("Inspect highlights");
    expect(b.hasAttribute("aria-pressed")).toBe(false);
    expect(b.hasAttribute("aria-expanded")).toBe(false);
  });

  it("lights while pressed and says so", () => {
    render(<StatusButton pressed>Focus</StatusButton>);
    const b = screen.getByRole("button", { name: "Focus" });
    expect(b.getAttribute("aria-pressed")).toBe("true");
    expect(b.classList.contains("text-text-primary")).toBe(true);
    expect(b.classList.contains("text-text-muted")).toBe(false);
  });

  it("marks an off toggle as not pressed", () => {
    render(<StatusButton pressed={false}>Focus</StatusButton>);
    const b = screen.getByRole("button", { name: "Focus" });
    expect(b.getAttribute("aria-pressed")).toBe("false");
    expect(b.classList.contains("text-text-muted")).toBe(true);
  });

  it("lights while its menu is open", () => {
    render(
      <StatusButton expanded aria-haspopup="menu">
        Mode
      </StatusButton>,
    );
    const b = screen.getByRole("button", { name: "Mode" });
    expect(b.getAttribute("aria-expanded")).toBe("true");
    expect(b.classList.contains("text-text-primary")).toBe(true);
  });

  it("passes the button's own attributes and handlers through", () => {
    const onClick = vi.fn();
    render(
      <StatusButton aria-label="Toggle loupe" className="extra" onClick={onClick}>
        Loupe
      </StatusButton>,
    );
    const b = screen.getByRole("button", { name: "Toggle loupe" });
    expect(b.classList.contains("extra")).toBe(true);
    fireEvent.click(b);
    expect(onClick).toHaveBeenCalledOnce();
  });

  it("dims while disabled and stays muted under the pointer", () => {
    render(<StatusButton disabled>Inspect</StatusButton>);
    const b = screen.getByRole("button", { name: "Inspect" });
    expect(has(b, "disabled:opacity-30 disabled:hover:text-text-muted")).toBe(true);
  });

  it("dims while disabled even when lit", () => {
    render(
      <StatusButton disabled pressed>
        Inspect
      </StatusButton>,
    );
    expect(screen.getByRole("button", { name: "Inspect" }).classList.contains("disabled:opacity-30")).toBe(true);
  });

  it("carries a stable styling hook", () => {
    render(<StatusButton>Inspect</StatusButton>);
    expect(screen.getByRole("button", { name: "Inspect" }).classList.contains("sl-status-button")).toBe(true);
  });

  it("is what core's own status-bar toggles render", () => {
    render(<AssessmentToggle />);
    const b = screen.getByRole("button", { name: "Toggle colour assessment" });
    expect(b.classList.contains("sl-status-button")).toBe(true);
    expect(b.getAttribute("aria-pressed")).toBe("false");
  });
});

describe("api.ui.ToolbarButton", () => {
  it("looks exactly like the Library toolbar's action buttons", () => {
    render(
      <>
        <Button variant="secondary" size="sm">
          Export Data
        </Button>
        <ToolbarButton>Search</ToolbarButton>
      </>,
    );
    const action = classes(screen.getByRole("button", { name: "Export Data" }));
    const tool = screen.getByRole("button", { name: "Search" });
    for (const c of action) expect(tool.classList.contains(c), c).toBe(true);
    expect(tool.getAttribute("type")).toBe("button");
    expect(tool.hasAttribute("aria-pressed")).toBe(false);
  });

  it("lights while active with a tint of its own, not the accent fill or the hover", () => {
    render(<ToolbarButton active>Search</ToolbarButton>);
    const b = screen.getByRole("button", { name: "Search" });
    expect(b.getAttribute("aria-pressed")).toBe("true");
    expect(has(b, "bg-surface-4 text-text-primary")).toBe(true);
    expect(b.classList.contains("bg-surface-2")).toBe(false);
    expect(b.classList.contains("bg-slider-fill")).toBe(false);
  });

  it("marks an off toggle as not pressed", () => {
    render(<ToolbarButton active={false}>Search</ToolbarButton>);
    const b = screen.getByRole("button", { name: "Search" });
    expect(b.getAttribute("aria-pressed")).toBe("false");
    expect(b.classList.contains("bg-surface-2")).toBe(true);
  });

  it("passes the button's own attributes and handlers through", () => {
    const onClick = vi.fn();
    render(
      <ToolbarButton title="Search the library" aria-label="Toggle library search" className="extra" onClick={onClick}>
        Search
      </ToolbarButton>,
    );
    const b = screen.getByRole("button", { name: "Toggle library search" });
    expect(b.getAttribute("title")).toBe("Search the library");
    expect(b.classList.contains("extra")).toBe(true);
    expect(b.classList.contains("sl-toolbar-button")).toBe(true);
    fireEvent.click(b);
    expect(onClick).toHaveBeenCalledOnce();
  });
});
