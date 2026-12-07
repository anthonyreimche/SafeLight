// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// An extension value as its slider shows it (UniformDeclaration.display), for
// every tool that lists another extension's values: History, shortcut
// readouts, `slu`. Without a mapping the stored value shows.

import type { ParamDisplay, ParamFormatOptions, ParamOption } from "./types";

/** What showing a value needs of its descriptor. */
export interface DisplayedParam {
  range?: { min: number; max: number; step?: number };
  display?: ParamDisplay;
}

const MOST_DECIMALS = 10;
const FALLBACK_DECIMALS = 2;
const JOINED_UNITS: ReadonlySet<string> = new Set(["%", "°"]);

const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isName = (v: unknown): v is string => typeof v === "string" && v !== "";
const isNameList = (v: unknown): v is string[] => Array.isArray(v) && v.length > 0 && v.every(isName);
function isOption(v: unknown): v is ParamOption {
  if (typeof v !== "object" || v === null) return false;
  const { value, label }: { value?: unknown; label?: unknown } = v;
  return Number.isInteger(value) && isName(label);
}
const isOptionList = (v: unknown): v is ParamOption[] =>
  Array.isArray(v) &&
  v.length > 0 &&
  v.every(isOption) &&
  new Set(v.map((option: ParamOption) => option.value)).size === v.length;

/** A copy of declared options core can use: a list of names, or of whole
 *  values each named once. */
function optionsOf(declared: unknown): ParamDisplay["options"] {
  if (isNameList(declared)) return [...declared];
  if (isOptionList(declared)) return declared.map(({ value, label }) => ({ value, label }));
  return undefined;
}

/** The sound fields of a declared display mapping, or undefined when none is
 *  left. It comes from an extension's own declaration, so any field may be of
 *  any type. */
export function paramDisplayOf(declared: unknown): ParamDisplay | undefined {
  if (typeof declared !== "object" || declared === null) return undefined;
  const { scale, offset, unit, decimals, options: declaredOptions }: { [K in keyof ParamDisplay]?: unknown } = declared;
  const options = optionsOf(declaredOptions);
  const out: ParamDisplay = {
    ...(finite(scale) && scale !== 0 && { scale }),
    ...(finite(offset) && { offset }),
    ...(typeof unit === "string" && unit !== "" && { unit }),
    ...(Number.isInteger(decimals) && finite(decimals) && decimals >= 0 && decimals <= MOST_DECIMALS && { decimals }),
    ...(options && { options }),
  };
  return Object.keys(out).length > 0 ? out : undefined;
}

/** The option that names `stored`, a whole number. */
export function optionName(display: ParamDisplay | undefined, stored: number): string | undefined {
  if (!Number.isInteger(stored)) return undefined;
  const options: readonly (string | ParamOption)[] = display?.options ?? [];
  const found = options.find((option, index) => (typeof option === "string" ? index : option.value) === stored);
  return typeof found === "string" ? found : found?.label;
}

/** Without the float error of the mapping's product: 0.07 × 100 is 7. */
const tidy = (n: number): number => Number(n.toPrecision(12));

/** `stored` in the units its slider shows. */
export function shownParamValue(d: DisplayedParam | undefined, stored: number, opts: ParamFormatOptions = {}): number {
  const scale = d?.display?.scale ?? 1;
  const offset = opts.change ? 0 : (d?.display?.offset ?? 0);
  return tidy(stored * scale + offset);
}

function decimalsOf(d: DisplayedParam | undefined): number {
  if (d?.display?.decimals !== undefined) return d.display.decimals;
  const step = d?.range?.step;
  if (!finite(step) || step <= 0) return FALLBACK_DECIMALS;
  const text = String(tidy(step * Math.abs(d?.display?.scale ?? 1)));
  if (text.includes("e")) return FALLBACK_DECIMALS;
  return Math.min(text.split(".")[1]?.length ?? 0, MOST_DECIMALS);
}

/** Whether the slider's shown range runs below 0, so a value above 0 shows its "+". */
function hasNegativeSide(d: DisplayedParam | undefined): boolean {
  if (!d?.range) return false;
  return Math.min(shownParamValue(d, d.range.min), shownParamValue(d, d.range.max)) < 0;
}

/** `stored` as its slider shows it, with the declared unit: Local Contrast's
 *  Detail stored as 1.75 reads "275". A change reads signed, "+100". A value
 *  an option names reads as that name; a change is never one. */
export function formatParamValue(d: DisplayedParam | undefined, stored: number, opts: ParamFormatOptions = {}): string {
  const name = opts.change ? undefined : optionName(d?.display, stored);
  if (name !== undefined) return name;
  const shown = Number(shownParamValue(d, stored, opts).toFixed(decimalsOf(d)));
  const plus = shown > 0 && (opts.change || hasNegativeSide(d));
  const number = shown === 0 ? "0" : `${plus ? "+" : ""}${shown}`;
  const unit = d?.display?.unit;
  return unit ? number + unitSuffix(unit) : number;
}

/** A unit as it follows its number: "%" and "°" join it, a word after a space. */
export function unitSuffix(unit: string): string {
  return JOINED_UNITS.has(unit) ? unit : ` ${unit}`;
}
