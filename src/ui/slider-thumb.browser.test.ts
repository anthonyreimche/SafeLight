// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// index.css's Develop slider knob, as the engine Electron ships computes it:
// hidden on a plain track, where the filled bar shows the value, and shown on a
// gradient track, which has no filled bar. An input-styling stylesheet loaded
// after index.css still shapes both.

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

  it("takes an input-styling stylesheet's face on both tracks", () => {
    const custom = document.createElement("style");
    custom.textContent = ".sl-slider-thumb { display: block; width: 12px; border-radius: 50%; }";
    document.head.appendChild(custom);
    try {
      for (const s of [thumb("sl-slider-thumb"), thumb("sl-slider-thumb sl-slider-marker")]) {
        expect(s.display).toBe("block");
        expect(s.width).toBe("12px");
        expect(s.borderRadius).toBe("50%");
      }
    } finally {
      custom.remove();
    }
  });
});
