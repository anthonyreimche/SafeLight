// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Colour tracks for a Slider's `trackBackground` (and NodeCurveEditor's
// `axisGradient`), handed to extensions as api.ui.gradients. Colours are
// display sRGB 0 to 1, as ColourField's `toRgb` gives them, so a track drawn
// through an extension's own colour model shows what its ColourField shows.

import { cssRgb, hslToRgb, type Rgb } from "./colour-field-math";

/** An extension's colour model: hue in degrees, saturation and lightness in
 *  percent, to display sRGB 0 to 1. ColourField takes the same function. */
export type TrackColourModel = (hue: number, saturation: number, lightness: number) => Rgb;

export interface HueTrackOptions {
  /** Percent, 0 to 100. Default 100. */
  saturation?: number;
  /** Percent, 0 to 100. Default 50. */
  lightness?: number;
  /** The hue at the track's left end, in degrees. Default 0. */
  from?: number;
  /** The hue at the track's right end, in degrees. Default 360. */
  to?: number;
  /** How many colours the track is drawn from, ends included. Default 13. */
  stops?: number;
  /** Default: HSL. */
  toRgb?: TrackColourModel;
}

export interface SaturationTrackOptions {
  /** Percent, 0 to 100. Default 50. */
  lightness?: number;
  /** The colour at the left end in place of the model's saturation 0, such
   *  as a dark grey; the track blends from it to the full hue. */
  neutral?: Rgb;
  /** How many colours the track is drawn from, ends included. Default 11. */
  stops?: number;
  /** Default: HSL. */
  toRgb?: TrackColourModel;
}

export interface LightnessTrackOptions {
  /** Percent, 0 to 100. Default 100. */
  saturation?: number;
  /** How many colours the track is drawn from, ends included. Default 11. */
  stops?: number;
  /** Default: HSL. */
  toRgb?: TrackColourModel;
}

/** A colour on a track: evenly spaced among its neighbours, or `at` a place
 *  along it, 0 to 1. */
export type TrackStop = Rgb | { colour: Rgb; at: number };

/** CSS `linear-gradient`s for slider tracks, drawn as core's own colour bars
 *  draw them. Needs Safelight 3.2.10. */
export interface TrackGradients {
  /** The hue wheel, left to right, at one saturation and lightness. */
  hue(options?: HueTrackOptions): string;
  /** One hue from no saturation to full. `hue` in degrees. */
  saturation(hue: number, options?: SaturationTrackOptions): string;
  /** One hue from black, through the colour, to white. `hue` in degrees. */
  lightness(hue: number, options?: LightnessTrackOptions): string;
  /** `colour(t)` for t from 0 at the left to 1 at the right, at `stops`
   *  evenly spaced places (default 13), for a track a single model can't draw. */
  sample(colour: (t: number) => Rgb, stops?: number): string;
  /** The colours given, left to right. */
  stops(colours: readonly TrackStop[]): string;
  /** Each colour a hard-edged band of equal width, left to right. */
  bands(colours: readonly Rgb[]): string;
}

const percent = (v: number): string => `${+(v * 100).toFixed(4)}%`;

const gradient = (stops: readonly string[]): string => `linear-gradient(to right, ${stops.join(", ")})`;

/** `count` evenly spaced values of t, 0 to 1, ends included. */
const along = (count: number): number[] => {
  const n = Math.max(2, Math.round(count));
  return Array.from({ length: n }, (_, i) => i / (n - 1));
};

const mix = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

const sample = (colour: (t: number) => Rgb, stops = 13): string => gradient(along(stops).map((t) => cssRgb(colour(t))));

export const trackGradients: TrackGradients = {
  hue: ({ saturation = 100, lightness = 50, from = 0, to = 360, stops = 13, toRgb = hslToRgb } = {}) =>
    sample((t) => toRgb(from + (to - from) * t, saturation, lightness), stops),

  saturation: (hue, { lightness = 50, neutral, stops = 11, toRgb = hslToRgb } = {}) => {
    if (!neutral) return sample((t) => toRgb(hue, t * 100, lightness), stops);
    const full = toRgb(hue, 100, lightness);
    return sample((t) => mix(neutral, full, t), stops);
  },

  lightness: (hue, { saturation = 100, stops = 11, toRgb = hslToRgb } = {}) =>
    sample((t) => toRgb(hue, saturation, t * 100), stops),

  sample,

  stops: (colours) =>
    gradient(colours.map((c) => ("colour" in c ? `${cssRgb(c.colour)} ${percent(c.at)}` : cssRgb(c)))),

  bands: (colours) =>
    gradient(colours.map((c, i) => `${cssRgb(c)} ${percent(i / colours.length)} ${percent((i + 1) / colours.length)}`)),
};
