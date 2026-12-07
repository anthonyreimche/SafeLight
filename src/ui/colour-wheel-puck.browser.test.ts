// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// index.css's colour wheel and colour plane puck, as the engine Electron ships
// computes it: a gradient slider's marker face, round, which an input-styling
// sheet reshapes as it reshapes the slider's knob; a toned point keeps its
// light or dark face.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import appCss from "../index.css?raw";

let style: HTMLStyleElement;
let host: HTMLDivElement;

beforeEach(() => {
  style = document.createElement("style");
  style.textContent = appCss.replace(/^@import[^;]*;$/gm, "");
  document.head.appendChild(style);
  host = document.createElement("div");
  host.style.setProperty("--color-text-primary", "#1c1c1c");
  host.style.setProperty("--color-surface-0", "#f4f4f4");
  document.body.appendChild(host);
});

afterEach(() => {
  style.remove();
  host.remove();
});

function puck(tone?: "light" | "dark"): CSSStyleDeclaration {
  const el = document.createElement("span");
  el.className = "sl-slider-marker sl-colour-wheel-puck";
  if (tone) el.dataset.tone = tone;
  host.appendChild(el);
  return getComputedStyle(el);
}

describe("the colour wheel's puck", () => {
  it("is the marker's face, round, in the theme's text colour edged in its base surface", () => {
    const s = puck();
    expect(s.width).toBe("10px");
    expect(s.height).toBe("10px");
    expect(s.borderRadius).toBe("50%");
    expect(s.backgroundColor).toBe("rgb(28, 28, 28)");
    expect(s.boxShadow).toContain("rgb(244, 244, 244)");
  });

  it("takes an input-styling sheet's knob face", () => {
    const custom = document.createElement("style");
    custom.textContent = ".sl-slider-marker { width: 12px; height: 12px; border-radius: 2px; background: rgb(1, 2, 3); }";
    document.head.appendChild(custom);
    try {
      const s = puck();
      expect([s.width, s.height, s.borderRadius, s.backgroundColor]).toEqual(["12px", "12px", "2px", "rgb(1, 2, 3)"]);
    } finally {
      custom.remove();
    }
  });

  it("keeps a toned point light or dark in any theme and knob style", () => {
    const custom = document.createElement("style");
    custom.textContent = ".sl-slider-marker { background: rgb(1, 2, 3); border-radius: 2px; }";
    document.head.appendChild(custom);
    try {
      const light = puck("light");
      const dark = puck("dark");
      expect(light.backgroundColor).toBe("rgb(230, 230, 230)");
      expect(dark.backgroundColor).toBe("rgb(26, 26, 26)");
      expect(dark.borderRadius).toBe("2px");
    } finally {
      custom.remove();
    }
  });
});
