// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// index.css's Develop slider knob, as the engine Electron ships computes it:
// hidden on every track, where a filled bar shows the value. A gradient track
// shows its ramp up to the value and veils it past there in the theme's plain
// track colour. An input-styling stylesheet loaded after index.css shows and
// shapes the knob on both.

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

function veil(): CSSStyleDeclaration {
  const el = document.createElement("div");
  el.className = "sl-slider-veil";
  host.appendChild(el);
  return getComputedStyle(el);
}

// Safelight Light's plain track colour (builtin.tsx).
const TRACKS: Record<string, string> = {
  "Safelight Neutral": themeDefault("--color-surface-3"),
  "Safelight Light": "#d2d2d2",
};

describe("the Develop slider's knob", () => {
  it("is hidden on a plain track", () => {
    expect(thumb("sl-slider-thumb").display).toBe("none");
  });

  it("is hidden on a gradient track too", () => {
    expect(thumb("sl-slider-thumb sl-slider-marker").display).toBe("none");
  });

  for (const [theme, track] of Object.entries(TRACKS)) {
    it(`gives way on a gradient track to a veil past the value, in ${theme}'s plain track colour`, () => {
      host.style.setProperty("--color-surface-3", track);
      const s = veil();
      expect(s.backgroundColor).toBe(computed(track));
      expect(Number(s.opacity)).toBeGreaterThan(0.5);
      expect(Number(s.opacity)).toBeLessThan(1);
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

  for (const [theme, vars] of Object.entries(THEMES)) {
    it(`on a colour track, shown by a knob style that sets no face, is no bigger than the plain knob, edged in ${theme}'s base surface`, () => {
      for (const [name, value] of Object.entries(vars)) host.style.setProperty(name, value);
      const custom = document.createElement("style");
      custom.textContent = ".sl-slider-thumb { display: block; }";
      document.head.appendChild(custom);
      try {
        const plain = thumb("sl-slider-thumb");
        const s = thumb("sl-slider-thumb sl-slider-marker");
        expect([s.width, s.height]).toEqual([plain.width, plain.height]);
        expect(s.boxShadow).toContain(computed(vars["--color-surface-0"]));
      } finally {
        custom.remove();
      }
    });
  }
});
