// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// index.css's selected-row rules as the engine Electron ships computes them:
// the tint Preferences ▸ Interface ▸ Selected row picks, on a row and through
// the --sl-row-selected variable, the current row's bar, the hover-revealed
// controls, and a theme colour a subtree sets for itself.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import appCss from "../index.css?raw";

const THEME = `
:root {
  --color-surface-3: rgb(60, 60, 60);
  --color-accent: rgb(0, 128, 255);
  --color-text-primary: rgb(240, 240, 240);
  --color-text-secondary: rgb(180, 180, 180);
}
`;

let style: HTMLStyleElement;
let host: HTMLDivElement;

beforeEach(() => {
  style = document.createElement("style");
  style.textContent = THEME + appCss.replace(/^@import[^;]*;$/gm, "");
  document.head.appendChild(style);
  host = document.createElement("div");
  document.body.appendChild(host);
});

afterEach(() => {
  style.remove();
  host.remove();
  document.documentElement.classList.remove("sl-row-selected-neutral");
});

function row(className: string, parent: HTMLElement = host): CSSStyleDeclaration {
  const el = document.createElement("li");
  el.className = className;
  el.textContent = "Mask 1";
  parent.appendChild(el);
  return getComputedStyle(el);
}

function background(value: string, parent: HTMLElement = host): string {
  const el = document.createElement("span");
  el.style.backgroundColor = value;
  parent.appendChild(el);
  return getComputedStyle(el).backgroundColor;
}

const ACCENT_TINT = "color-mix(in oklab, rgb(0, 128, 255) 20%, transparent)";

describe("a selected row", () => {
  it("is tinted with the accent at 20%, in primary text", () => {
    const s = row("sl-row-selected");
    expect(s.backgroundColor).toBe(background(ACCENT_TINT));
    expect(s.color).toBe("rgb(240, 240, 240)");
  });

  it("is surface 3 under the neutral style, live", () => {
    const s = row("sl-row-selected");
    document.documentElement.classList.add("sl-row-selected-neutral");
    expect(s.backgroundColor).toBe("rgb(60, 60, 60)");
  });

  it("takes the accent a panel sets for itself", () => {
    const panel = document.createElement("div");
    panel.style.setProperty("--color-accent", "rgb(255, 0, 0)");
    host.appendChild(panel);
    expect(row("sl-row-selected", panel).backgroundColor).toBe(
      background("color-mix(in oklab, rgb(255, 0, 0) 20%, transparent)", panel),
    );
  });
});

describe("the --sl-row-selected variable", () => {
  it("is the same tint, for an extension's own list", () => {
    expect(background("var(--sl-row-selected)")).toBe(background(ACCENT_TINT));
    document.documentElement.classList.add("sl-row-selected-neutral");
    expect(background("var(--sl-row-selected)")).toBe("rgb(60, 60, 60)");
  });
});

describe("the current row", () => {
  it("carries a 2px accent bar at its start", () => {
    expect(row("sl-row-current").boxShadow).toBe("rgb(0, 128, 255) 2px 0px 0px 0px inset");
  });
});

describe("a row's hover-revealed controls", () => {
  function control(pressed: boolean): CSSStyleDeclaration {
    const li = document.createElement("li");
    li.className = "sl-list-row";
    const button = document.createElement("button");
    button.className = "sl-list-row-reveal";
    if (pressed) button.setAttribute("aria-pressed", "true");
    li.appendChild(button);
    host.appendChild(li);
    return getComputedStyle(button);
  }

  it("are hidden while the row isn't hovered or focused, unless pressed", () => {
    if (!matchMedia("(hover: hover)").matches) return;
    expect(control(false).opacity).toBe("0");
    expect(control(true).opacity).toBe("1");
  });
});
