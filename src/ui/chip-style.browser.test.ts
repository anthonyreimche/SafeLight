// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// index.css's chip rules as the engine Electron ships computes them: the look
// Preferences ▸ Interface ▸ Chip style picks, under Larger text, and with a
// theme colour a subtree sets for itself.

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
  document.documentElement.classList.remove("sl-chip-pill", "sl-larger-text");
});

function chip(accent: boolean, parent: HTMLElement = host): CSSStyleDeclaration {
  const el = document.createElement("span");
  el.className = accent ? "sl-chip sl-chip-accent" : "sl-chip";
  el.textContent = "Sunset";
  parent.appendChild(el);
  return getComputedStyle(el);
}

function background(value: string, parent: HTMLElement = host): string {
  const el = document.createElement("span");
  el.style.backgroundColor = value;
  parent.appendChild(el);
  return getComputedStyle(el).backgroundColor;
}

describe("a keyword chip", () => {
  it("is 10px on a 4px corner, tinted with the accent", () => {
    const s = chip(true);
    expect(s.fontSize).toBe("10px");
    expect(s.borderRadius).toBe("4px");
    expect(s.fontWeight).toBe("400");
    expect(s.backgroundColor).toBe(background("color-mix(in oklab, rgb(0, 128, 255) 20%, transparent)"));
    expect(s.color).toBe("rgb(240, 240, 240)");
  });

  it("is grey with secondary text in the neutral tone", () => {
    const s = chip(false);
    expect(s.backgroundColor).toBe("rgb(60, 60, 60)");
    expect(s.color).toBe("rgb(180, 180, 180)");
  });

  it("grows to 12px under Larger text", () => {
    document.documentElement.classList.add("sl-larger-text");
    expect(chip(true).fontSize).toBe("12px");
  });

  it("takes the accent a panel sets for itself", () => {
    const panel = document.createElement("div");
    panel.style.setProperty("--color-accent", "rgb(255, 0, 0)");
    host.appendChild(panel);
    expect(chip(true, panel).backgroundColor).toBe(
      background("color-mix(in oklab, rgb(255, 0, 0) 20%, transparent)", panel),
    );
  });
});

describe("a compact pill", () => {
  beforeEach(() => document.documentElement.classList.add("sl-chip-pill"));

  it("is the 9px grey pill whatever the tone", () => {
    for (const accent of [true, false]) {
      const s = chip(accent);
      expect(s.fontSize).toBe("9px");
      expect(s.lineHeight).toBe("9px");
      expect(s.fontWeight).toBe("500");
      expect(s.borderRadius).toBe("9999px");
      expect(s.backgroundColor).toBe("rgb(60, 60, 60)");
      expect(s.color).toBe("rgb(180, 180, 180)");
    }
  });

  it("grows to 11px under Larger text", () => {
    document.documentElement.classList.add("sl-larger-text");
    expect(chip(true).fontSize).toBe("11px");
  });
});
