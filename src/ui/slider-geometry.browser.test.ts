// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Every slider-like control core offers is drawn by the stock Slider, so each
// one's row, track, fill, knob and value field measure as the plain Slider's
// do, in the engine Electron ships with the app's real stylesheet: in the
// stock and light themes, with no input style, with Input Styling's Classic
// knob and with a thinner track, and under Larger controls. Colour in controls
// is a preference, off by default; colour pickers' bars keep their colour,
// since it is the value being chosen.

import "@/index.css";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createElement as h, type ReactElement } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { activateAccessibility, deactivateAccessibility } from "@/state/accessibility";
import { resetSettings, updateSettings } from "@/state/settings-store";
import { SettingsFieldList } from "@/extensions/SettingsFieldList";
import { SliderField } from "@/ui/preferences/fields";
import { trackGradients } from "@/ui/track-gradients";
import { ColourField } from "./components/ColourField";
import { ColourSwatchPicker } from "./components/ColourSwatchPicker";
import { ColourWheel } from "./components/ColourWheel";
import { MarkerStrip } from "./components/MarkerStrip";
import { NodeCurveEditor } from "./components/NodeCurveEditor";
import { Slider } from "./components/Slider";

// Safelight Light's colours (builtin.tsx); Safelight Neutral is index.css's
// own defaults.
const THEMES: Record<string, Record<string, string>> = {
  "Safelight Neutral": {},
  "Safelight Light": {
    "--color-surface-0": "#f4f4f4",
    "--color-surface-2": "#e0e0e0",
    "--color-surface-3": "#d2d2d2",
    "--color-text-primary": "#1c1c1c",
    "--color-text-secondary": "#5a5a5a",
    "--color-slider-fill": "#767676",
  },
};

// Input Styling's Classic preset, as its compileCss writes the slider part.
const CLASSIC = `
.sl-slider-thumb, .sl-slider-marker {
  display: block;
  width: 12px;
  height: 12px;
  background: var(--color-text-primary);
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.4);
  border-radius: 50%;
}

.sl-slider-marker {
  box-shadow: 0 0 0 1px var(--color-surface-0);
}
`;

// A thinner track, as Input Styling's Precise preset sets it.
const THIN_TRACK = ".sl-slider-track { height: 4px; }";

const STYLES: Record<string, string> = {
  "no input style": "",
  "Input Styling Classic": CLASSIC,
  "an input style's 4 px track": THIN_TRACK,
};

let host: HTMLDivElement;
let root: Root;
let inputStyle: HTMLStyleElement;

beforeEach(() => {
  resetSettings();
  activateAccessibility();
  host = document.createElement("div");
  host.style.width = "280px";
  document.body.appendChild(host);
  root = createRoot(host);
  inputStyle = document.createElement("style");
  document.head.appendChild(inputStyle);
});

afterEach(() => {
  deactivateAccessibility();
  root.unmount();
  host.remove();
  inputStyle.remove();
  for (const name of Object.keys(THEMES["Safelight Light"])) document.documentElement.style.removeProperty(name);
  resetSettings();
});

const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

function show(el: ReactElement): void {
  flushSync(() => root.render(el));
}

const noop = () => {};

interface Geometry {
  rowHeight: number;
  wrapHeight: number;
  trackHeight: number;
  trackRadius: string;
  trackClips: boolean;
  fillRadius: string | null;
  knob: string;
  knobWidth: string;
  knobHeight: string;
  valueHeight: number | null;
  valueFont: string | null;
  valueWidth: number | null;
}

/** The parts a slider is drawn from, found from its range input. */
function parts(input: HTMLInputElement) {
  const wrap = input.closest<HTMLElement>(".sl-slider-wrap");
  const track = wrap?.querySelector<HTMLElement>(".sl-slider-track") ?? null;
  const row = wrap?.parentElement ?? null;
  if (!wrap || !track || !row) throw new Error(`${input.getAttribute("aria-label")} is not drawn by the Slider`);
  return {
    row,
    wrap,
    track,
    fill: track.querySelector<HTMLElement>(".sl-slider-fill"),
    veil: track.querySelector<HTMLElement>(".sl-slider-veil"),
    knob: wrap.querySelector<HTMLElement>(".sl-slider-thumb"),
    value: row.querySelector<HTMLInputElement>(".sl-slider-value"),
  };
}

function measure(input: HTMLInputElement): Geometry {
  const p = parts(input);
  const knob = p.knob ? getComputedStyle(p.knob) : null;
  const track = getComputedStyle(p.track);
  const value = p.value ? getComputedStyle(p.value) : null;
  return {
    rowHeight: p.row.getBoundingClientRect().height,
    wrapHeight: p.wrap.getBoundingClientRect().height,
    trackHeight: p.track.getBoundingClientRect().height,
    trackRadius: track.borderTopLeftRadius,
    trackClips: track.overflow === "hidden",
    fillRadius: p.fill ? getComputedStyle(p.fill).borderTopLeftRadius : null,
    knob: knob?.display ?? "absent",
    knobWidth: knob?.width ?? "",
    knobHeight: knob?.height ?? "",
    valueHeight: p.value ? p.value.getBoundingClientRect().height : null,
    valueFont: value?.fontSize ?? null,
    valueWidth: p.value ? p.value.getBoundingClientRect().width : null,
  };
}

/** The range input named `name`, in the page or a popover. */
function range(name: string): HTMLInputElement {
  const found = [...document.querySelectorAll<HTMLInputElement>('input[type="range"]')].find(
    (i) => i.getAttribute("aria-label") === name,
  );
  if (!found) throw new Error(`no slider named ${name}`);
  return found;
}

async function reference(): Promise<Geometry> {
  show(h(Slider, { label: "Exposure", value: 25, onChange: noop }));
  await frame();
  return measure(range("Exposure"));
}

/** Each slider-like control, drawn on its own, and the range input to
 *  measure; `compact` ones keep the narrow value field the prop asks for. */
const CONTROLS: { name: string; compact?: boolean; hideValue?: boolean; draw(): Promise<HTMLInputElement> }[] = [
  {
    name: "a gradient-track Slider",
    async draw() {
      show(h(Slider, { label: "Hue", value: 180, min: 0, max: 360, trackBackground: trackGradients.hue(), onChange: noop }));
      await frame();
      return range("Hue");
    },
  },
  {
    name: "a compact Slider",
    compact: true,
    async draw() {
      show(h(Slider, { label: "Lift", compact: true, value: 10, onChange: noop }));
      await frame();
      return range("Lift");
    },
  },
  {
    name: "ColourWheel's level slider",
    compact: true,
    async draw() {
      show(
        h(ColourWheel, {
          label: "Shadows",
          hue: 30,
          saturation: 40,
          onChange: noop,
          level: { label: "brightness", value: 5, onChange: noop },
        }),
      );
      await frame();
      return range("Shadows brightness");
    },
  },
  {
    name: "ColourField's hue bar",
    hideValue: true,
    async draw() {
      show(h(ColourField, { label: "Tint", hue: 200, onChange: noop, pick: false, host: { owner: "test", sample: async () => null } }));
      host.querySelector<HTMLButtonElement>('button[aria-label="Tint"]')?.click();
      await frame();
      return range("Tint hue");
    },
  },
  {
    name: "ColourField's lightness bar",
    hideValue: true,
    async draw() {
      show(
        h(ColourField, {
          label: "Tint",
          hue: 200,
          saturation: 50,
          lightness: 40,
          onChange: noop,
          pick: false,
          host: { owner: "test", sample: async () => null },
        }),
      );
      host.querySelector<HTMLButtonElement>('button[aria-label="Tint"]')?.click();
      await frame();
      return range("Tint lightness");
    },
  },
  {
    name: "ColourSwatchPicker's lightness bar",
    hideValue: true,
    async draw() {
      show(h(ColourSwatchPicker, { label: "Ink", value: "#336699cc", alpha: true, onChange: noop }));
      host.querySelector<HTMLButtonElement>('button[aria-label="Ink"]')?.click();
      await frame();
      return range("Ink lightness");
    },
  },
  {
    name: "ColourSwatchPicker's opacity bar",
    hideValue: true,
    async draw() {
      show(h(ColourSwatchPicker, { label: "Ink", value: "#336699cc", alpha: true, onChange: noop }));
      host.querySelector<HTMLButtonElement>('button[aria-label="Ink"]')?.click();
      await frame();
      return range("Ink opacity");
    },
  },
  {
    name: "a Preferences slider",
    async draw() {
      show(h(SliderField, { label: "Default quality", value: 90, min: 10, max: 100, step: 1, defaultValue: 90, onChange: noop }));
      await frame();
      return range("Default quality");
    },
  },
  {
    name: "an extension's number setting",
    async draw() {
      show(
        h(SettingsFieldList, {
          extensionId: "test.geometry",
          fields: [{ type: "number", key: "wait", label: "Wait", default: 40, min: 0, max: 100 }],
        }),
      );
      await frame();
      return range("Wait");
    },
  },
];

function expectSameGeometry(got: Geometry, ref: Geometry, control: (typeof CONTROLS)[number]): void {
  expect.soft(got.rowHeight, "row height").toBe(ref.rowHeight);
  expect.soft(got.wrapHeight, "wrap height").toBe(ref.wrapHeight);
  expect.soft(got.trackHeight, "track height").toBe(ref.trackHeight);
  expect.soft(got.trackRadius, "track radius").toBe(ref.trackRadius);
  expect.soft(got.trackClips, "track clips its fill").toBe(ref.trackClips);
  expect.soft(got.knob, "knob shown").toBe(ref.knob);
  expect.soft(got.knobWidth, "knob width").toBe(ref.knobWidth);
  expect.soft(got.knobHeight, "knob height").toBe(ref.knobHeight);
  if (got.fillRadius !== null) expect.soft(got.fillRadius, "fill radius").toBe(ref.fillRadius);
  if (control.hideValue) {
    expect.soft(got.valueHeight, "value field").toBeNull();
  } else {
    expect.soft(got.valueHeight, "value field height").toBe(ref.valueHeight);
    if (!control.compact) {
      expect.soft(got.valueFont, "value font").toBe(ref.valueFont);
      expect.soft(got.valueWidth, "value field width").toBe(ref.valueWidth);
    }
  }
}

describe("every slider-like control measures as the stock Slider", () => {
  for (const [theme, vars] of Object.entries(THEMES)) {
    for (const [styleName, css] of Object.entries(STYLES)) {
      for (const colour of [false, true]) {
        for (const larger of [false, true]) {
        for (const control of CONTROLS) {
          it(`${control.name}, in ${theme}, ${styleName}, colour ${colour ? "on" : "off"}${larger ? ", larger controls" : ""}`, async () => {
            for (const [name, value] of Object.entries(vars)) document.documentElement.style.setProperty(name, value);
            inputStyle.textContent = css;
            updateSettings({ colourInControls: colour, largerControls: larger });
            const ref = await reference();
            const got = measure(await control.draw());
            expectSameGeometry(got, ref, control);
          });
        }
        }
      }
    }
  }
});

describe("settings sliders are the Develop row", () => {
  for (const control of CONTROLS.filter((c) => c.name === "a Preferences slider" || c.name === "an extension's number setting")) {
    it(`${control.name} has its label left of the track and an editable value`, async () => {
      const p = parts(await control.draw());
      const label = p.row.querySelector<HTMLElement>(".sl-slider-label");
      expect(label, "label in the row").not.toBeNull();
      expect(label?.getBoundingClientRect().right ?? Infinity).toBeLessThanOrEqual(p.track.getBoundingClientRect().left);
      expect(p.value?.tagName).toBe("INPUT");
      expect(getComputedStyle(label ?? p.row).textTransform).toBe("none");
    });
  }
});

describe("Larger controls", () => {
  const track = (input: HTMLInputElement) => parts(input).track.getBoundingClientRect().height;
  const plainTrack = async () => {
    await reference();
    return track(range("Exposure"));
  };

  it("thickens the one Slider's track to 10 px, from the stock 6", async () => {
    expect(await plainTrack()).toBe(6);
    updateSettings({ largerControls: true });
    expect(await plainTrack()).toBe(10);
  });

  it("outranks an input style's track thickness", async () => {
    inputStyle.textContent = THIN_TRACK;
    expect(await plainTrack()).toBe(4);
    updateSettings({ largerControls: true });
    expect(await plainTrack()).toBe(10);
  });

  it("thickens every slider-like control the same way, colour or not", async () => {
    updateSettings({ largerControls: true, colourInControls: true });
    for (const control of CONTROLS) {
      show(h("span"));
      expect.soft(track(await control.draw()), control.name).toBe(10);
    }
  });
});

/** The track's own background image: a colour ramp, or "none". */
function trackImage(input: HTMLInputElement): string {
  return getComputedStyle(parts(input).track).backgroundImage;
}

describe("colour in controls", () => {
  const drawGradient = async () => {
    show(h(Slider, { label: "Hue", value: 180, min: 0, max: 360, trackBackground: trackGradients.hue(), onChange: noop }));
    await frame();
    return range("Hue");
  };

  it("is off by default: a gradient Slider draws exactly the stock slider", async () => {
    const plain = await reference();
    const input = await drawGradient();
    const p = parts(input);
    expect(trackImage(input)).toBe("none");
    expect(getComputedStyle(p.track).backgroundColor).toBe(getComputedStyle(parts(range("Hue")).track).backgroundColor);
    expect(p.veil).toBeNull();
    expect(p.fill).not.toBeNull();
    expect(p.knob?.classList.contains("sl-slider-marker")).toBe(false);
    expect(measure(input).fillRadius).toBe(plain.fillRadius);
  });

  it("on, draws the ramp with a veil past the value and no knob in the stock style", async () => {
    updateSettings({ colourInControls: true });
    const input = await drawGradient();
    const p = parts(input);
    expect(trackImage(input)).toContain("gradient");
    expect(p.veil).not.toBeNull();
    expect(p.fill).toBeNull();
    expect(getComputedStyle(p.knob ?? document.body).display).toBe("none");
  });

  it("switches live", async () => {
    const input = await drawGradient();
    expect(trackImage(input)).toBe("none");
    flushSync(() => updateSettings({ colourInControls: true }));
    await frame();
    expect(trackImage(range("Hue"))).toContain("gradient");
  });

  it("stays in a colour picker's bars, where the colour is the value chosen", async () => {
    show(h(ColourSwatchPicker, { label: "Ink", value: "#336699cc", alpha: true, onChange: noop }));
    host.querySelector<HTMLButtonElement>('button[aria-label="Ink"]')?.click();
    await frame();
    expect(trackImage(range("Ink lightness"))).toContain("gradient");
    expect(trackImage(range("Ink opacity"))).toContain("gradient");
  });

  const strip = async () => {
    show(
      h(MarkerStrip, {
        label: "Levels",
        values: [0, 50, 100],
        gradient: "linear-gradient(to right, #000, #f00)",
        onChange: noop,
      }),
    );
    await frame();
    return host.querySelector<HTMLElement>(".sl-marker-strip-band");
  };

  it("leaves a MarkerStrip's colour band plain while off, at the same height", async () => {
    const band = await strip();
    expect(band).not.toBeNull();
    expect(getComputedStyle(band ?? host).backgroundImage).toBe("none");
    const offHeight = band?.getBoundingClientRect().height;
    flushSync(() => updateSettings({ colourInControls: true }));
    await frame();
    const on = host.querySelector<HTMLElement>(".sl-marker-strip-band");
    expect(getComputedStyle(on ?? host).backgroundImage).toContain("gradient");
    expect(on?.getBoundingClientRect().height).toBe(offHeight);
  });

  it("leaves a curve editor's axis strip plain while off, at the same height, and draws it while on", async () => {
    show(
      h(NodeCurveEditor, {
        label: "Hue curve",
        nodes: [
          { x: 0.2, y: 0.5 },
          { x: 0.8, y: 0.5 },
        ],
        axisGradient: trackGradients.hue(),
        onChange: noop,
        onCommit: noop,
      }),
    );
    await frame();
    const axis = () => host.querySelector<HTMLElement>(".sl-curve-axis");
    expect(getComputedStyle(axis() ?? host).backgroundImage).toBe("none");
    const offHeight = axis()?.getBoundingClientRect().height;
    flushSync(() => updateSettings({ colourInControls: true }));
    await frame();
    expect(getComputedStyle(axis() ?? host).backgroundImage).toContain("gradient");
    expect(axis()?.getBoundingClientRect().height).toBe(offHeight);
  });

  it("never makes a MarkerStrip a slider track", async () => {
    await strip();
    expect(host.querySelector(".sl-slider-track, .sl-slider-thumb, .sl-slider-marker, input[type='range']")).toBeNull();
  });
});
