// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The slider-track gradients handed to extensions as api.ui.gradients. Each
// extension that drew its own track (copied below as it stood in 3.2.9) must be
// able to draw the same colours through these, so moving onto them changes
// nothing on screen: the tracks are compared colour by colour along their length.

import { describe, expect, it } from "vitest";
import { cssRgb, hslToRgb, type Rgb } from "./colour-field-math";
import { trackGradients as g } from "./track-gradients";

interface Stop {
  rgb: Rgb;
  at: number | null;
}

/** Top-level commas only: rgb(...) and hsl(...) carry their own. */
function splitTopLevel(s: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === "(") depth++;
    else if (s[i] === ")") depth--;
    else if (s[i] === "," && depth === 0) {
      parts.push(s.slice(start, i).trim());
      start = i + 1;
    }
  }
  parts.push(s.slice(start).trim());
  return parts;
}

function parseColour(text: string): Rgb {
  const hex = /^#([0-9a-f]{6})$/i.exec(text);
  if (hex) {
    const byte = (i: number) => parseInt(hex[1].slice(i, i + 2), 16) / 255;
    return [byte(0), byte(2), byte(4)];
  }
  const rgb = /^rgb\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)\s*\)$/.exec(text);
  if (rgb) return [Number(rgb[1]) / 255, Number(rgb[2]) / 255, Number(rgb[3]) / 255];
  const hsl = /^hsl\(\s*([\d.]+)[,\s]+([\d.]+)%[,\s]+([\d.]+)%\s*\)$/.exec(text);
  if (hsl) return hslToRgb(Number(hsl[1]), Number(hsl[2]), Number(hsl[3]));
  throw new Error(`unparsed colour ${text}`);
}

/** A `linear-gradient(to right, …)` as stops, a hard stop's two positions
 *  as two stops of one colour. */
function parseGradient(css: string): Stop[] {
  const body = /^linear-gradient\(to right,\s*(.*)\)$/.exec(css)?.[1];
  if (!body) throw new Error(`not a left-to-right gradient: ${css}`);
  const stops: Stop[] = [];
  for (const part of splitTopLevel(body)) {
    const m = /^(.*?\))((?:\s+-?[\d.]+%)*)$/.exec(part) ?? /^(#[0-9a-f]{6})((?:\s+-?[\d.]+%)*)$/i.exec(part);
    if (!m) throw new Error(`unparsed stop ${part}`);
    const rgb = parseColour(m[1].trim());
    const ats = m[2].trim() ? m[2].trim().split(/\s+/).map((p) => parseFloat(p) / 100) : [null];
    for (const at of ats) stops.push({ rgb, at });
  }
  return stops;
}

/** CSS's colour at `t` (0..1) along the gradient, sRGB-interpolated. */
function colourAt(css: string, t: number): Rgb {
  const stops = parseGradient(css);
  const at = stops.map((s, i) => s.at ?? (stops.length === 1 ? 0 : i / (stops.length - 1)));
  for (let i = 1; i < at.length; i++) at[i] = Math.max(at[i], at[i - 1]);
  if (t <= at[0]) return stops[0].rgb;
  for (let i = 1; i < stops.length; i++) {
    if (t <= at[i]) {
      const span = at[i] - at[i - 1];
      const f = span === 0 ? 1 : (t - at[i - 1]) / span;
      const a = stops[i - 1].rgb;
      const b = stops[i].rgb;
      return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
    }
  }
  return stops[stops.length - 1].rgb;
}

/** The two tracks draw the same colours, within a rounding step, everywhere
 *  along them. */
function expectSameTrack(actual: string, expected: string, tolerance = 1.5 / 255): void {
  for (let i = 0; i <= 200; i++) {
    const t = i / 200;
    const a = colourAt(actual, t);
    const e = colourAt(expected, t);
    const worst = Math.max(...a.map((v, c) => Math.abs(v - e[c])));
    if (worst > tolerance) {
      throw new Error(`differs at ${(t * 100).toFixed(1)}%: ${cssRgb(a)} vs ${cssRgb(e)}`);
    }
  }
}

describe("hue", () => {
  it("is the HSL hue wheel at full saturation and half lightness, as ColourField's hue bar draws it", () => {
    const stops = Array.from({ length: 13 }, (_, i) => cssRgb(hslToRgb(i * 30, 100, 50)));
    expect(g.hue()).toBe(`linear-gradient(to right, ${stops.join(", ")})`);
  });

  it("takes a saturation, a lightness and a model of its own, as ColourField does", () => {
    const toRgb = (h: number, s: number, l: number): Rgb => {
      const [r, gr, b] = hslToRgb(h, s, l);
      return [b, gr, r];
    };
    const stops = Array.from({ length: 13 }, (_, i) => cssRgb(toRgb(i * 30, 40, 60)));
    expect(g.hue({ saturation: 40, lightness: 60, toRgb })).toBe(`linear-gradient(to right, ${stops.join(", ")})`);
  });

  it("matches the six-stop rainbows of Graduated Density, Black & White and Relight", () => {
    const graduatedDensity = `linear-gradient(to right, ${[0, 60, 120, 180, 240, 300, 360].map((h) => `hsl(${h}, 100%, 50%)`).join(", ")})`;
    const blackAndWhite = "linear-gradient(to right, #ff0000, #ffff00, #00ff00, #00ffff, #0000ff, #ff00ff, #ff0000)";
    const relight = `linear-gradient(to right, ${[0, 60, 120, 180, 240, 300, 360].map((h) => cssRgb(hslToRgb(h, 100, 50))).join(", ")})`;
    expectSameTrack(g.hue(), graduatedDensity);
    expectSameTrack(g.hue(), blackAndWhite);
    expectSameTrack(g.hue(), relight);
  });

  it("matches Retinex's softer hue axis", () => {
    const retinex = `linear-gradient(to right, ${Array.from({ length: 13 }, (_, i) => `hsl(${Math.round((i * 360) / 12)}, 55%, 50%)`).join(", ")})`;
    expectSameTrack(g.hue({ saturation: 55 }), retinex);
  });

  it("matches Film Look's part-circle tracks with its five stops", () => {
    const filmLook = (from: number, to: number) =>
      `linear-gradient(to right, ${[0, 0.25, 0.5, 0.75, 1].map((t) => `hsl(${from + (to - from) * t} 80% 55%)`).join(", ")})`;
    expectSameTrack(g.hue({ from: 0, to: 60, saturation: 80, lightness: 55, stops: 5 }), filmLook(0, 60));
    expectSameTrack(g.hue({ saturation: 80, lightness: 55, stops: 5 }), filmLook(0, 360));
  });
});

describe("saturation", () => {
  it("runs from the grey at the same lightness to the full hue, as an HSL track", () => {
    const stops = Array.from({ length: 11 }, (_, i) => cssRgb(hslToRgb(210, i * 10, 50)));
    expect(g.saturation(210)).toBe(`linear-gradient(to right, ${stops.join(", ")})`);
  });

  it("matches Colorise's and Graduated Density's dark-grey start", () => {
    for (const hue of [0, 37, 128, 200, 300]) {
      const copy = `linear-gradient(to right, rgb(51, 51, 51), hsl(${hue}, 100%, 50%))`;
      expectSameTrack(g.saturation(hue, { neutral: [0.2, 0.2, 0.2] }), copy);
    }
  });

  it("matches Relight's white-to-hue track through Relight's own colour model", () => {
    const lightDisplayRgb = (hue: number, saturation: number): Rgb => {
      const h = hue / 60;
      const s = saturation / 100;
      const channel = (offset: number) => {
        const c = Math.min(Math.max(Math.abs(((((h + offset) % 6) + 6) % 6) - 3) - 1, 0), 1);
        return 1 - s + s * c;
      };
      return [channel(0), channel(4), channel(2)];
    };
    for (const hue of [0, 45, 190, 330]) {
      const copy = `linear-gradient(to right, ${cssRgb(lightDisplayRgb(hue, 0))}, ${cssRgb(lightDisplayRgb(hue, 100))})`;
      expectSameTrack(g.saturation(hue, { toRgb: (h, s) => lightDisplayRgb(h, s) }), copy);
    }
  });
});

describe("lightness", () => {
  it("runs black, through the colour, to white, as ColourField's lightness bar draws it", () => {
    const stops = Array.from({ length: 11 }, (_, i) => cssRgb(hslToRgb(30, 70, i * 10)));
    expect(g.lightness(30, { saturation: 70 })).toBe(`linear-gradient(to right, ${stops.join(", ")})`);
    expectSameTrack(g.lightness(120), "linear-gradient(to right, rgb(0, 0, 0), rgb(0, 255, 0), rgb(255, 255, 255))");
  });
});

describe("sample", () => {
  it("draws any colour function at evenly spaced stops", () => {
    const ramp = (t: number): Rgb => [t, 1 - t, 0.5];
    expect(g.sample(ramp, 3)).toBe("linear-gradient(to right, rgb(0, 255, 128), rgb(128, 128, 128), rgb(255, 0, 128))");
  });

  it("matches Colour Harmony's and Colour Equaliser's stops at stated positions", () => {
    const colour = (t: number): Rgb => hslToRgb(t * 360, 60 + 30 * Math.sin(t * 6), 45);
    const copy = `linear-gradient(to right, ${Array.from({ length: 37 }, (_, i) => `${cssRgb(colour(i / 36))} ${((i / 36) * 100).toFixed(2)}%`).join(", ")})`;
    expectSameTrack(g.sample(colour, 37), copy);
  });
});

describe("stops", () => {
  it("draws colours evenly spaced, or at the positions given", () => {
    expect(g.stops([[1, 0, 0], [0, 0, 1]])).toBe("linear-gradient(to right, rgb(255, 0, 0), rgb(0, 0, 255))");
    expect(g.stops([{ colour: [1, 0, 0], at: 0 }, { colour: [0, 1, 0], at: 0.322 }, [0, 0, 1]])).toBe(
      "linear-gradient(to right, rgb(255, 0, 0) 0%, rgb(0, 255, 0) 32.2%, rgb(0, 0, 255))",
    );
  });

  it("reproduces Colorise's hue track with its uneven stops", () => {
    const colorise =
      "linear-gradient(to right, rgb(255,0,0) 0%, rgb(255,255,0) 16.6%, rgb(0,255,0) 32.2%, " +
      "rgb(0,255,255) 49.8%, rgb(0,0,255) 66.4%, rgb(255,0,255) 83%, rgb(255,0,0) 100%)";
    const at = [0, 0.166, 0.322, 0.498, 0.664, 0.83, 1];
    const hues = [0, 60, 120, 180, 240, 300, 360];
    expectSameTrack(g.stops(hues.map((h, i) => ({ colour: hslToRgb(h, 100, 50), at: at[i] }))), colorise);
    expect(() => expectSameTrack(g.hue(), colorise)).toThrow(/differs/);
  });
});

describe("bands", () => {
  it("draws each colour as a hard-edged band of equal width, as Colour Zones' axis cells", () => {
    expect(g.bands([[1, 0, 0], [0, 1, 0], [0, 0, 1]])).toBe(
      "linear-gradient(to right, rgb(255, 0, 0) 0% 33.3333%, rgb(0, 255, 0) 33.3333% 66.6667%, rgb(0, 0, 255) 66.6667% 100%)",
    );
  });
});
