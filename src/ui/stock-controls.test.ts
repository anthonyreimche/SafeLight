// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// #369: the app's own UI uses its stock controls and keeps colour graphics
// away from the photo. A checkbox is the kit's Checkbox, never a raw
// <input type="checkbox"> with its own label styling, UI text carries no
// colour emoji, which draw in full colour whatever the theme, and a dropdown
// list is one of the stock ones, so every list shares one look and width.

import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function uiFiles(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = path.join(dir, name);
    if (statSync(p).isDirectory()) {
      // The CLI draws to a terminal, not the app window.
      if (name !== "cli") uiFiles(p, out);
    } else if (name.endsWith(".tsx") && !name.includes(".test.")) {
      out.push(p);
    }
  }
  return out;
}

const rel = (p: string) => path.relative(SRC, p).replaceAll("\\", "/");
const FILES = uiFiles(SRC).map((p) => ({ file: rel(p), code: readFileSync(p, "utf8") }));

// The kit's Checkbox itself, and the first-run setup, whose larger cards draw
// their own tick boxes in the Welcome window's own look.
const RAW_CHECKBOX_ALLOWED = new Set(["extensions/ui-kit.tsx", "modules/welcome/setup/KitsStep.tsx"]);

// A command menu is MenuPanel with MenuItem rows, a list of values is Select,
// and a text field's suggestions are the kit's. The canvas-surround picker is a
// strip of swatches, not a list of named rows. The command palette is the
// results of its own search field, not a dropdown; its rows wear the menu's look.
const ROLE_ALLOWED: Record<string, Set<string>> = {
  menu: new Set(["ui/components/Menu.tsx", "ui/SurroundControl.tsx"]),
  menuitem: new Set(["ui/components/Menu.tsx", "ui/SurroundControl.tsx"]),
  listbox: new Set(["ui/components/Select.tsx", "extensions/ui-kit.tsx", "palette/CommandPalette.tsx"]),
};

describe("stock controls in core UI (#369)", () => {
  it("finds the UI source", () => {
    expect(FILES.length).toBeGreaterThan(100);
  });

  it("draws every checkbox with the kit's Checkbox", () => {
    const raw = FILES.filter(({ file, code }) => !RAW_CHECKBOX_ALLOWED.has(file) && /type=["']checkbox["']/.test(code));
    expect(raw.map((f) => f.file)).toEqual([]);
  });

  it("draws every dropdown list with the stock menu, Select or kit suggestions", () => {
    const found = FILES.flatMap(({ file, code }) =>
      [...code.matchAll(/role=["'](menu|menuitem\w*|listbox)["']/g)]
        .map((m) => (m[1].startsWith("menuitem") ? "menuitem" : m[1]))
        .filter((role) => !ROLE_ALLOWED[role].has(file))
        .map((role) => `${file}: role="${role}"`),
    );
    expect(found).toEqual([]);
  });

  it("puts no colour emoji in UI text", () => {
    const found = FILES.flatMap(({ file, code }) =>
      code
        .split(/\r?\n/)
        .map((line, i) => ({ line, i }))
        .filter(({ line }) => !/^\s*(\/\/|\*|\/\*)/.test(line) && /[\u{1F000}-\u{1FAFF}]/u.test(line))
        .map(({ i }) => `${file}:${i + 1}`),
    );
    expect(found).toEqual([]);
  });
});
