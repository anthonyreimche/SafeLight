// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// api.ui.Badge as a chip: a Badge given a tone or a remove button, drawn in the
// look Preferences ▸ Interface ▸ Chip style picks through the .sl-chip rules in
// index.css. A plain Badge keeps its 9px pill.

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Badge, uiKit } from "./ui-kit";

const css = readFileSync(path.resolve(__dirname, "../index.css"), "utf-8");

function block(selector: string): string {
  const at = css.indexOf(`${selector} {`);
  expect(at, `${selector} block`).toBeGreaterThanOrEqual(0);
  return css.slice(at, css.indexOf("}", at));
}

const chipOf = (container: HTMLElement) => container.firstElementChild as HTMLElement;

describe("ui.Badge", () => {
  it("is in the kit", () => {
    expect(uiKit.Badge).toBe(Badge);
  });

  it("stays the 9px neutral pill without a tone or remove button", () => {
    const el = chipOf(render(<Badge>Script</Badge>).container);
    expect([...el.classList]).toEqual(
      expect.arrayContaining(["rounded-full", "text-[9px]", "bg-surface-3", "text-text-secondary"]),
    );
    expect(el.classList.contains("sl-chip")).toBe(false);
    expect(el.querySelector("button")).toBeNull();
  });

  it("keeps an explicit colour with white text", () => {
    const el = chipOf(render(<Badge color="#336699">Beta</Badge>).container);
    expect(el.style.background).toBe("rgb(51, 102, 153)");
    expect(el.classList.contains("text-white")).toBe(true);
  });

  it("is a chip with an accent tone", () => {
    const el = chipOf(render(<Badge tone="accent">Sunset</Badge>).container);
    expect(el.classList.contains("sl-chip")).toBe(true);
    expect(el.classList.contains("sl-chip-accent")).toBe(true);
    expect(el.classList.contains("text-[9px]")).toBe(false);
    expect(el.textContent).toBe("Sunset");
  });

  it("is a neutral chip with a neutral tone", () => {
    const el = chipOf(render(<Badge tone="neutral">Sunset</Badge>).container);
    expect(el.classList.contains("sl-chip")).toBe(true);
    expect(el.classList.contains("sl-chip-accent")).toBe(false);
  });

  it("is a neutral chip with only a remove button", () => {
    const el = chipOf(render(<Badge onRemove={() => {}}>Sunset</Badge>).container);
    expect(el.classList.contains("sl-chip")).toBe(true);
    expect(el.classList.contains("sl-chip-accent")).toBe(false);
  });

  it("removes through an ✕ named after its text", async () => {
    const onRemove = vi.fn();
    const user = userEvent.setup();
    render(
      <Badge tone="accent" onRemove={onRemove}>
        Sunset
      </Badge>,
    );
    const remove = screen.getByRole("button", { name: "Remove Sunset" });
    expect(remove.getAttribute("type")).toBe("button");
    expect(remove.getAttribute("title")).toBe("Remove Sunset");
    expect(remove.querySelector('[aria-hidden="true"]')?.textContent).toBe("×");
    await user.click(remove);
    expect(onRemove).toHaveBeenCalledTimes(1);
  });

  it("takes its own remove label", () => {
    render(
      <Badge onRemove={() => {}} removeLabel="Remove Sunset from keyword filter">
        Sunset
      </Badge>,
    );
    expect(screen.getByRole("button", { name: "Remove Sunset from keyword filter" })).toBeTruthy();
  });

  it("names the ✕ after text set in several pieces", () => {
    const count = 3;
    render(
      <Badge onRemove={() => {}}>
        Sunset ({count})
      </Badge>,
    );
    expect(screen.getByRole("button", { name: "Remove Sunset (3)" })).toBeTruthy();
  });

  it("falls back to a plain remove label for children that aren't text", () => {
    render(
      <Badge onRemove={() => {}}>
        <b>Sunset</b>
      </Badge>,
    );
    expect(screen.getByRole("button", { name: "Remove" })).toBeTruthy();
  });

  it("draws the ✕ muted, brighter under the pointer", () => {
    render(<Badge onRemove={() => {}}>Sunset</Badge>);
    const remove = screen.getByRole("button", { name: "Remove Sunset" });
    expect([...remove.classList]).toEqual(
      expect.arrayContaining(["text-text-muted", "hover:text-text-primary"]),
    );
  });
});

describe("the chip style rules", () => {
  it("default to the keyword chip: 10px, a 4px corner, the accent tint", () => {
    const chip = block(".sl-chip");
    expect(chip).toContain("--sl-chip-text: var(--sl-text-xs)");
    expect(chip).toContain("--sl-chip-radius: 0.25rem");
    expect(chip).toContain("--sl-chip-bg: var(--color-surface-3)");
    expect(chip).toContain("--sl-chip-fg: var(--color-text-secondary)");
    for (const prop of ["font-size", "line-height", "font-weight", "border-radius", "background-color", "color"]) {
      expect(chip).toMatch(new RegExp(`(^|[\\s;{])${prop}: var\\(--sl-chip-`));
    }
    const accent = block(".sl-chip-accent");
    expect(accent).toContain("--sl-chip-bg: color-mix(in oklab, var(--color-accent) 20%, transparent)");
    expect(accent).toContain("--sl-chip-fg: var(--color-text-primary)");
  });

  it("turn every chip into the 9px neutral pill under the compact pill", () => {
    const pill = block("html.sl-chip-pill .sl-chip");
    expect(pill).toContain("--sl-chip-text: var(--sl-text-2xs)");
    expect(pill).toContain("--sl-chip-radius: 9999px");
    expect(pill).toContain("--sl-chip-bg: var(--color-surface-3)");
    expect(pill).toContain("--sl-chip-fg: var(--color-text-secondary)");
  });
});
