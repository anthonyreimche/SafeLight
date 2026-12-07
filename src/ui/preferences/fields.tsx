// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { createContext, useContext, useLayoutEffect } from "react";
import { Slider } from "@/ui/components/Slider";
import { Switch } from "@/ui/components/Switch";
import { inputCls, labelCls } from "@/ui/field-styles";
import { radioGroupKeyDown, radioTabIndex } from "@/ui/radio-group";
import { prefTextMatches, type PrefQuery, type TextIndex } from "./search";

// While searching, every section body renders its *real* controls inside this
// context. The Field/Toggle/Slider wrappers read it and hide themselves when
// their label and hint don't match, so the results show the matching settings
// as live, editable controls rather than static text, and each one that shows
// tells its section, which hides itself when none does.
export interface PrefSearch {
  /** null: nothing is searched, so everything shows. */
  query: PrefQuery | null;
  /** The section's name and synonyms, which a setting's match may lean on. */
  context: TextIndex | null;
  /** Called by a setting that shows a result; returns its retraction. */
  onHit: (() => () => void) | null;
}

export const NO_PREF_SEARCH: PrefSearch = { query: null, context: null, onHit: null };
export const PrefSearchContext = createContext<PrefSearch>(NO_PREF_SEARCH);

/** Whether text matches the search in progress, or null with no search. For
 *  rows the field wrappers don't cover, such as a list of key bindings. */
export function usePrefFilter(): ((...texts: (string | undefined)[]) => boolean) | null {
  const { query, context } = useContext(PrefSearchContext);
  if (!query) return null;
  return (...texts) => prefTextMatches(query, texts, context);
}

/** Tells the section a result of this component's shows. */
export function usePrefHit(shown: boolean): void {
  const { onHit } = useContext(PrefSearchContext);
  useLayoutEffect(() => (shown && onHit ? onHit() : undefined), [shown, onHit]);
}

/** A field wrapper is visible when there's no active search, or its text matches it.
 *  Exported so extension-contributed settings sections (e.g. Accessibility)
 *  can reuse the same search-aware field primitives. */
export function useFieldVisible(label: string, hint?: string): boolean {
  const filter = usePrefFilter();
  const visible = !filter || filter(label, hint);
  usePrefHit(!!filter && visible);
  return visible;
}

// ─── Small controls ──────────────────────────────────────────────────────────

export { inputCls, labelCls };
export const btnCls =
  "rounded bg-surface-3 px-2.5 py-1 text-[11px] text-text-secondary hover:bg-surface-4 hover:text-text-primary";

export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  if (!useFieldVisible(label, hint)) return null;
  return (
    <div>
      <div className={labelCls}>{label}</div>
      <div className="mt-1.5">{children}</div>
      {hint && (
        <p className="mt-1 text-[10px] leading-relaxed text-text-muted">
          {hint}
        </p>
      )}
    </div>
  );
}

export function ToggleField({
  label,
  hint,
  title,
  checked,
  onChange,
}: {
  label: string;
  hint?: string;
  /** A tooltip, for a setting explained on hover rather than under it. */
  title?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  if (!useFieldVisible(label, hint ?? title)) return null;
  return (
    <div>
      <Switch
        checked={checked}
        onChange={onChange}
        title={title}
        className="w-full justify-between gap-3 text-left"
      >
        <span className="text-[11px] text-text-primary">{label}</span>
      </Switch>
      {hint && (
        <p className="mt-1 text-[10px] leading-relaxed text-text-muted">
          {hint}
        </p>
      )}
    </div>
  );
}

/** A setting's slider: core's Slider row, as Develop draws it, so it measures,
 *  moves, takes typed values and input styles as every slider. */
export function SliderField({
  label,
  title,
  value,
  min,
  max,
  step,
  defaultValue,
  onChange,
}: {
  label: string;
  /** A tooltip, for the unit and what the setting does. */
  title?: string;
  value: number;
  min: number;
  max: number;
  step: number;
  /** Double-clicking the track resets to this. */
  defaultValue: number;
  onChange: (v: number) => void;
}) {
  if (!useFieldVisible(label)) return null;
  return (
    <Slider
      label={label}
      title={title}
      value={value}
      min={min}
      max={max}
      step={step}
      defaultValue={defaultValue}
      onChange={onChange}
    />
  );
}

const optionCls = (on: boolean) =>
  `rounded px-2 py-1 text-[11px] ${
    on
      ? "bg-slider-fill text-on-accent"
      : "bg-surface-2 text-text-secondary hover:bg-surface-3 hover:text-text-primary"
  }`;

export function OptionRow<T extends string | number>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { value: T; label: string; title?: string }[];
  onChange: (v: T) => void;
}) {
  const anyChecked = options.some((o) => o.value === value);
  return (
    <div role="radiogroup" onKeyDown={radioGroupKeyDown} className="flex flex-wrap gap-1.5">
      {options.map((o, i) => (
        <button
          key={String(o.value)}
          type="button"
          role="radio"
          onClick={() => onChange(o.value)}
          aria-checked={o.value === value}
          tabIndex={radioTabIndex(o.value === value, i, anyChecked)}
          title={o.title}
          className={optionCls(o.value === value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** OptionRow where any number of the options can be on: each click turns one
 *  on or off. A disabled option shows its `title` as the reason. */
export function MultiOptionRow<T extends string | number>({
  values,
  options,
  onChange,
}: {
  values: readonly T[];
  options: { value: T; label: string; disabled?: boolean; title?: string }[];
  onChange: (v: T[]) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map((o) => {
        const on = values.includes(o.value);
        return (
          <button
            key={String(o.value)}
            onClick={() => onChange(on ? values.filter((v) => v !== o.value) : [...values, o.value])}
            aria-pressed={on}
            disabled={o.disabled}
            title={o.title}
            className={`${optionCls(on)} disabled:cursor-default disabled:opacity-45`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
