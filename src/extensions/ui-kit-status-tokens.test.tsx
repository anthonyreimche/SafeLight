// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Shadow, scrim and status colours for extensions. Core's menus, dialogue
// backdrops and warning text read the same variables, so a theme that sets
// them changes core and extensions together. The shadows stay outside @theme:
// Tailwind copies a theme shadow's value into its utility, where a theme's
// override would never reach it.

import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { Button, tokens } from "./ui-kit";
import type { UITokens } from "./api/components";
import { MENU_SURFACE } from "@/ui/floating";
import { Dialog } from "@/ui/components/Dialog";
import { ConfirmDialogHost, confirmDialog } from "@/ui/components/ConfirmDialog";
import { ExtensionNotices } from "@/ui/components/ExtensionNotices";
import { notify } from "@/state/notification-store";
import { RenamePhotoDialog } from "@/modules/library/RenamePhotoDialog";

const css = readFileSync(path.resolve(__dirname, "../index.css"), "utf-8");

function block(selector: string): string {
  const at = css.indexOf(`${selector} {`);
  expect(at, `${selector} block`).toBeGreaterThanOrEqual(0);
  return css.slice(at, css.indexOf("\n}", at));
}

describe("shadow, scrim and status tokens", () => {
  it("name their variables", () => {
    const expected: Pick<UITokens, "shadowMenu" | "shadowOverlay" | "scrim" | "warning" | "danger"> = {
      shadowMenu: "var(--shadow-menu)",
      shadowOverlay: "var(--shadow-overlay)",
      scrim: "var(--color-scrim)",
      warning: "var(--color-warning)",
      danger: "var(--color-danger)",
    };
    expect(tokens).toMatchObject(expected);
  });

  it("default warning and danger to the label orange and red, and the scrim to half black", () => {
    const theme = block("@theme");
    expect(theme).toMatch(/--color-danger:\s*var\(--color-label-red\);/);
    expect(theme).toMatch(/--color-warning:\s*var\(--color-label-yellow\);/);
    expect(theme).toMatch(/--color-scrim:\s*rgb\(0 0 0 \/ 0\.5\);/);
  });

  it("default the shadows to core's menu (shadow-xl) and notice (shadow-lg) shadows, outside @theme", () => {
    const at = css.indexOf("--shadow-menu:");
    expect(at, "--shadow-menu").toBeGreaterThanOrEqual(0);
    const root = css.slice(css.lastIndexOf("{", at) - ":root ".length, css.indexOf("\n}", at));
    expect(root.startsWith(":root {")).toBe(true);
    expect(root).toMatch(
      /--shadow-menu:\s*0 20px 25px -5px rgb\(0 0 0 \/ 0\.1\),\s*0 8px 10px -6px rgb\(0 0 0 \/ 0\.1\);/,
    );
    expect(root).toMatch(
      /--shadow-overlay:\s*0 10px 15px -3px rgb\(0 0 0 \/ 0\.1\),\s*0 4px 6px -4px rgb\(0 0 0 \/ 0\.1\);/,
    );
    expect(block("@theme")).not.toMatch(/--shadow-/);
  });
});

describe("core reads the same variables", () => {
  it("the floating menu surface takes the menu shadow", () => {
    const classes = MENU_SURFACE.split(" ");
    expect(classes).toContain("shadow-(--shadow-menu)");
    expect(classes).not.toContain("shadow-xl");
  });

  it("a dialogue's backdrop is the scrim", () => {
    render(
      <Dialog labelledBy="t" onClose={() => {}} className="w-[360px]">
        <h2 id="t">Rename</h2>
      </Dialog>,
    );
    const backdrop = screen.getByRole("dialog").parentElement as HTMLElement;
    expect(backdrop.classList).toContain("bg-scrim");
    expect(backdrop.className).not.toMatch(/bg-black\//);
  });

  it("a confirmation's backdrop is the scrim", async () => {
    render(<ConfirmDialogHost />);
    let decision!: Promise<boolean>;
    act(() => {
      decision = confirmDialog({ title: "Remove", message: "Remove the photo?" });
    });
    const backdrop = screen.getByRole("dialog", { name: "Remove" }).parentElement as HTMLElement;
    expect(backdrop.classList).toContain("bg-scrim");
    expect(backdrop.className).not.toMatch(/bg-black\//);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await expect(decision).resolves.toBe(false);
  });
});

describe("core's own surfaces take the theme's shadows", () => {
  const src = path.resolve(__dirname, "..");
  const sources = readdirSync(src, { recursive: true, withFileTypes: true })
    .filter((d) => d.isFile() && /\.tsx?$/.test(d.name) && !/\.test\.tsx?$/.test(d.name))
    .map((d) => path.relative(src, path.join(d.parentPath, d.name)).replace(/\\/g, "/"));

  it("no core component sets Tailwind's own xl or lg shadow", () => {
    expect(sources).toContain("ui/components/ConfirmDialog.tsx");
    const fixed = sources.filter((f) => /(?<![\w-])shadow-(xl|lg)\b/.test(readFileSync(path.join(src, f), "utf-8")));
    expect(fixed).toEqual([]);
  });

  it("a confirmation's card takes the menu shadow", async () => {
    render(<ConfirmDialogHost />);
    let decision!: Promise<boolean>;
    act(() => {
      decision = confirmDialog({ title: "Remove", message: "Remove the photo?" });
    });
    expect(screen.getByRole("dialog", { name: "Remove" }).classList).toContain("shadow-(--shadow-menu)");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await expect(decision).resolves.toBe(false);
  });
});

describe("core's warning text is the warning colour", () => {
  it("an extension's warning notice marks itself with it", () => {
    render(<ExtensionNotices />);
    act(() => {
      void notify("acme.disk", { message: "Low disk.", tone: "warning" });
    });
    const mark = screen.getByText("⚠");
    expect(mark.classList).toContain("text-warning");
    expect(mark.classList).not.toContain("text-label-yellow");
  });
});

describe("core's error text and destructive buttons are the danger colour", () => {
  it("the kit's danger button", () => {
    render(<Button variant="danger">Delete</Button>);
    const button = screen.getByRole("button", { name: "Delete" });
    expect(button.classList).toContain("text-danger");
    expect(button.className).not.toMatch(/label-red/);
  });

  it("a rename's error", () => {
    render(<RenamePhotoDialog title="Rename photo" value="a:b" onSubmit={() => {}} onCancel={() => {}} />);
    const error = screen.getByText(/can't contain/);
    expect(error.classList).toContain("text-danger");
    expect(error.className).not.toMatch(/label-red/);
  });
});
