// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// index.css's Develop slider knob, as the engine Electron ships computes it:
// hidden on a plain track, where the filled bar shows the value, and shown on a
// gradient track, which has no filled bar, as a line in the theme's own
// colours. An input-styling stylesheet loaded after index.css still shapes both.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import appCss from "../index.css?raw";

let style: HTMLStyleElement;
let host: HTMLDivElement;

beforeEach(() => {
  style = document.createElement("style");
  style.textContent = appCss.replace(/^@import[^;]*;$/gm, "");
  document.head.appendChild(style);
  host = document.createElement("div");
  document.body.appendChild(host);
});

afterEach(() => {
  style.remove();
  host.remove();
});

// The two colours the marker takes, as the stock theme (index.css's @theme
// defaults) and Safelight Light (builtin.tsx) set them.
const THEMES: Record<string, Record<string, string>> = {
  "Safelight Neutral": {
    "--color-text-primary": themeDefault("--color-text-primary"),
    "--color-surface-0": themeDefault("--color-surface-0"),
  },
  "Safelight Light": { "--color-text-primary": "#1c1c1c", "--color-surface-0": "#f4f4f4" },
};

function themeDefault(name: string): string {
  const found = new RegExp(`${name}:\\s*([^;]+);`).exec(appCss);
  if (!found) throw new Error(`index.css sets no ${name}`);
  return found[1].trim();
}

/** A colour as the browser computes it, for comparing against a theme's hex. */
function computed(colour: string): string {
  const probe = document.createElement("span");
  probe.style.color = colour;
  host.appendChild(probe);
  const value = getComputedStyle(probe).color;
  probe.remove();
  return value;
}

function thumb(className: string): CSSStyleDeclaration {
  const el = document.createElement("span");
  el.className = className;
  host.appendChild(el);
  return getComputedStyle(el);
}

describe("the Develop slider's knob", () => {
  it("is hidden on a plain track", () => {
    expect(thumb("sl-slider-thumb").display).toBe("none");
  });

  it("shows on a gradient track", () => {
    expect(thumb("sl-slider-thumb sl-slider-marker").display).not.toBe("none");
  });

  for (const [theme, vars] of Object.entries(THEMES)) {
    it(`is a line on a gradient track in ${theme}'s text colour, edged in its base surface`, () => {
      for (const [name, value] of Object.entries(vars)) host.style.setProperty(name, value);
      const s = thumb("sl-slider-thumb sl-slider-marker");
      expect(parseFloat(s.width)).toBeLessThan(parseFloat(s.height));
      expect(s.backgroundColor).toBe(computed(vars["--color-text-primary"]));
      expect(s.boxShadow).toContain(computed(vars["--color-surface-0"]));
    });
  }

  it("takes an input-styling stylesheet's face on both tracks", () => {
    const custom = document.createElement("style");
    custom.textContent = ".sl-slider-thumb { display: block; width: 12px; height: 12px; border-radius: 50%; }";
    document.head.appendChild(custom);
    try {
      for (const s of [thumb("sl-slider-thumb"), thumb("sl-slider-thumb sl-slider-marker")]) {
        expect(s.display).toBe("block");
        expect(s.width).toBe("12px");
        expect(s.height).toBe("12px");
        expect(s.borderRadius).toBe("50%");
      }
    } finally {
      custom.remove();
    }
  });
});
