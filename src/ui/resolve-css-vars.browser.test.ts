// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// What api.ui.resolveTokens stands on, in the engine Electron ships: a theme's
// value may be another variable, a relative colour or a colour-mix, none of
// which a canvas's fillStyle takes until the browser has computed it.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createRootStyleStore, resolveCssVars, type ResolveAs } from "./resolve-css-vars";

const VARS = {
  danger: "var(--color-danger)",
  accent: "var(--color-accent)",
  scrim: "var(--color-scrim)",
  shadow: "var(--shadow-menu)",
  textXs: "var(--sl-text-xs)",
  tracking: "var(--sl-heading-tracking)",
  font: "var(--font-mono)",
  missing: "var(--color-not-defined)",
} as const;

const AS: Record<keyof typeof VARS, ResolveAs> = {
  danger: "color",
  accent: "color",
  scrim: "color",
  shadow: "box-shadow",
  textXs: "font-size",
  tracking: "raw",
  font: "raw",
  missing: "color",
};

const SHEET = `
:root {
  --color-label-red: #ff0000;
  --color-danger: var(--color-label-red);
  --color-accent: rgb(from #808080 r g b / 1);
  --color-scrim: color-mix(in srgb, black 50%, transparent);
  --shadow-menu: 0 2px 4px var(--color-label-red);
  --sl-text-xs: 10px;
  --sl-heading-tracking: 0.1em;
  --font-mono: "Afacad", system-ui, sans-serif;
}
html.sl-larger-text { --sl-text-xs: 12px; }
`;

let style: HTMLStyleElement;

beforeEach(() => {
  style = document.createElement("style");
  style.textContent = SHEET;
  document.head.appendChild(style);
});

afterEach(() => {
  style.remove();
  document.documentElement.classList.remove("sl-larger-text");
  document.documentElement.style.removeProperty("--color-accent");
});

const resolve = (el?: Element) => resolveCssVars(VARS, (k) => AS[k], el);

function canvasTakes(colour: string): string {
  const ctx = document.createElement("canvas").getContext("2d")!;
  ctx.fillStyle = "#010203";
  ctx.fillStyle = colour;
  return String(ctx.fillStyle);
}

describe("resolveCssVars in Chromium", () => {
  it("follows a variable that names another", () => {
    expect(resolve().danger).toBe("rgb(255, 0, 0)");
  });

  it("computes relative colours and colour mixes into values a canvas takes", () => {
    const t = resolve();
    expect(t.accent).toBe("rgb(128, 128, 128)");
    expect(canvasTakes(t.accent)).toBe("#808080");
    expect(t.scrim).toBe("rgba(0, 0, 0, 0.5)");
    expect(canvasTakes(t.scrim)).toBe("rgba(0, 0, 0, 0.5)");
  });

  it("resolves the colours inside a shadow", () => {
    const { shadow } = resolve();
    expect(shadow).toContain("rgb(255, 0, 0)");
    expect(shadow).not.toContain("var(");
  });

  it("gives text sizes in pixels and follows Larger text", () => {
    expect(resolve().textXs).toBe("10px");
    document.documentElement.classList.add("sl-larger-text");
    expect(resolve().textXs).toBe("12px");
  });

  it("keeps a raw value as the theme wrote it", () => {
    const t = resolve();
    expect(t.tracking).toBe("0.1em");
    expect(t.font).toContain("Afacad");
  });

  it("gives an empty string for a variable nothing defines", () => {
    expect(resolve().missing).toBe("");
  });

  it("reads the variables in force on a canvas it's given", () => {
    const canvas = document.createElement("canvas");
    canvas.style.setProperty("--color-accent", "#00ff00");
    document.body.appendChild(canvas);
    expect(resolve(canvas).accent).toBe("rgb(0, 255, 0)");
    expect(canvas.childElementCount).toBe(0);
    canvas.remove();
  });
});

describe("createRootStyleStore in Chromium", () => {
  it("re-reads after the root's class or variables change, and only notifies on a difference", async () => {
    const store = createRootStyleStore(() => resolve());
    expect(store.getSnapshot().textXs).toBe("10px");
    let calls = 0;
    const off = store.subscribe(() => calls++);
    expect(calls).toBe(0);

    document.documentElement.classList.add("sl-larger-text");
    await Promise.resolve();
    expect(calls).toBe(1);
    expect(store.getSnapshot().textXs).toBe("12px");

    document.documentElement.style.setProperty("--sl-ui-scale", "1.5");
    await Promise.resolve();
    expect(calls).toBe(1);
    document.documentElement.style.removeProperty("--sl-ui-scale");
    off();
  });
});
