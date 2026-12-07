// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The kit's tab strip: a tablist whose chosen tab is underlined in the accent,
// one tab stop that the arrow keys, Home and End move (choosing as they go),
// and a slot at the strip's end for a control of the caller's.

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { ownsKey } from "@/state/keybindings-store";
import { Tabs } from "./Tabs";

afterEach(cleanup);

const TABS = [
  { value: "console", label: "Console" },
  { value: "issues", label: "Issues", title: "Warnings and errors" },
  { value: "system", label: "System" },
];

function mount(initial = "console", right?: React.ReactNode) {
  const onChange = vi.fn();
  function Harness() {
    const [value, setValue] = useState(initial);
    return (
      <Tabs
        ariaLabel="Inspector"
        value={value}
        tabs={TABS}
        right={right}
        onChange={(v) => {
          onChange(v);
          setValue(v);
        }}
      />
    );
  }
  render(<Harness />);
  return { onChange, tab: (name: string) => screen.getByRole("tab", { name }) };
}

describe("Tabs", () => {
  it("is a named tablist of tabs, the chosen one selected and underlined", () => {
    const { tab } = mount("issues");
    expect(screen.getByRole("tablist", { name: "Inspector" })).toBeTruthy();
    expect(screen.getAllByRole("tab")).toHaveLength(3);
    expect(tab("Issues").getAttribute("aria-selected")).toBe("true");
    expect(tab("Console").getAttribute("aria-selected")).toBe("false");
    expect(tab("Issues").querySelector("[data-tab-indicator]")?.classList).toContain("bg-slider-fill");
    expect(tab("Console").querySelector("[data-tab-indicator]")).toBeNull();
    expect(tab("Issues").classList).toContain("text-text-primary");
    expect(tab("Console").classList).toContain("text-text-muted");
  });

  it("gives a tab its tooltip", () => {
    const { tab } = mount();
    expect(tab("Issues").title).toBe("Warnings and errors");
  });

  it("chooses a tab on click", () => {
    const { tab, onChange } = mount();
    fireEvent.click(tab("System"));
    expect(onChange).toHaveBeenCalledWith("system");
    expect(tab("System").getAttribute("aria-selected")).toBe("true");
  });

  it("keeps one tab stop, on the chosen tab", () => {
    const { tab } = mount("issues");
    expect(tab("Issues").tabIndex).toBe(0);
    expect(tab("Console").tabIndex).toBe(-1);
    expect(tab("System").tabIndex).toBe(-1);
  });

  it("moves and chooses with the arrow keys, wrapping, and with Home and End", () => {
    const { tab, onChange } = mount();
    fireEvent.keyDown(tab("Console"), { key: "ArrowRight" });
    expect(onChange).toHaveBeenLastCalledWith("issues");
    expect(document.activeElement).toBe(tab("Issues"));
    fireEvent.keyDown(tab("Issues"), { key: "End" });
    expect(onChange).toHaveBeenLastCalledWith("system");
    fireEvent.keyDown(tab("System"), { key: "ArrowRight" });
    expect(onChange).toHaveBeenLastCalledWith("console");
    fireEvent.keyDown(tab("Console"), { key: "ArrowLeft" });
    expect(onChange).toHaveBeenLastCalledWith("system");
    fireEvent.keyDown(tab("System"), { key: "Home" });
    expect(onChange).toHaveBeenLastCalledWith("console");
  });

  it("keeps its keys from the app's shortcuts", () => {
    const { tab } = mount();
    for (const key of ["ArrowLeft", "ArrowRight", "Home", "End"]) {
      const e = new KeyboardEvent("keydown", { key });
      Object.defineProperty(e, "target", { value: tab("Console") });
      expect(ownsKey(e)).toBe(true);
    }
  });

  it("puts the caller's control at the strip's end, outside the tablist", () => {
    mount("console", <button type="button">Pop out</button>);
    const button = screen.getByRole("button", { name: "Pop out" });
    expect(screen.getByRole("tablist").contains(button)).toBe(false);
    expect(button.closest(".sl-tabs")).not.toBeNull();
  });
});
