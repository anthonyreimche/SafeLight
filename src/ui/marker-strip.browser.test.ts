// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// index.css's MarkerStrip, as the engine Electron ships computes it: the
// curve editors' grid, lines and points in the theme's curve colours, lit
// while taken, and out of reach of an input style's slider knob rules.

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

// The curve colours as the stock theme leaves them (CurveEditor's defaults)
// and as Safelight Light sets them (builtin.tsx).
const THEMES: Record<string, Record<string, string> | null> = {
  "Safelight Neutral": null,
  "Safelight Light": {
    "--curve-grid": "#d6d6d6",
    "--curve-ring": "#5a5a5a",
    "--curve-ring-focused": "#000000",
    "--curve-point": "#1c1c1c",
  },
};
const DEFAULTS: Record<string, string> = {
  "--curve-grid": "#2a2a2a",
  "--curve-ring": "#9c9c9c",
  "--curve-ring-focused": "#ffffff",
  "--curve-point": "#f0f0f0",
};

function computed(colour: string): string {
  const probe = document.createElement("span");
  probe.style.color = colour;
  host.appendChild(probe);
  const value = getComputedStyle(probe).color;
  probe.remove();
  return value;
}

function handle(hot = false): HTMLSpanElement {
  const el = document.createElement("span");
  el.className = "sl-marker-strip-handle";
  el.style.position = "absolute";
  el.style.height = "40px";
  if (hot) el.dataset.hot = "";
  host.appendChild(el);
  return el;
}

describe("the marker strip", () => {
  for (const [theme, vars] of Object.entries(THEMES)) {
    it(`draws its grid, lines and grips in ${theme}'s curve colours`, () => {
      for (const [name, value] of Object.entries(vars ?? {})) host.style.setProperty(name, value);
      const colour = (name: string) => computed(vars?.[name] ?? DEFAULTS[name]);
      const graph = document.createElement("div");
      graph.className = "sl-marker-strip-graph";
      host.appendChild(graph);
      expect(getComputedStyle(graph).backgroundImage).toContain(colour("--curve-grid"));

      const idle = handle();
      expect(getComputedStyle(idle, "::before").backgroundColor).toBe(colour("--curve-ring"));
      expect(getComputedStyle(idle, "::after").backgroundColor).toBe(colour("--curve-point"));
      expect(getComputedStyle(idle, "::after").clipPath).toContain("polygon");

      const lit = handle(true);
      expect(getComputedStyle(lit, "::before").backgroundColor).toBe(colour("--curve-ring-focused"));
      expect(getComputedStyle(lit, "::after").backgroundColor).toBe(colour("--curve-ring-focused"));
    });
  }

  it("is a one-pixel line, not a knob", () => {
    const line = getComputedStyle(handle(), "::before");
    expect(line.width).toBe("1px");
    expect(parseFloat(line.height)).toBeGreaterThan(20);
  });

  it("keeps its look under an input style's knob rules", () => {
    const custom = document.createElement("style");
    custom.textContent =
      ".sl-slider-thumb, .sl-slider-marker { display: block; width: 12px; height: 12px; border-radius: 50%; background: rgb(1, 2, 3); }";
    document.head.appendChild(custom);
    try {
      const s = getComputedStyle(handle());
      expect(s.borderRadius).toBe("0px");
      expect(s.backgroundColor).toBe("rgba(0, 0, 0, 0)");
      expect(getComputedStyle(handle(), "::before").width).toBe("1px");
    } finally {
      custom.remove();
    }
  });
});
