// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Shared UI primitives handed to extensions via api.ui.
//
// Why this exists: runtime-loaded extensions can't use Tailwind (the build only
// scans core), so each one used to hand-roll its own inline-styled buttons,
// selects, number inputs, toggles, etc. — ~60% of a typical extension's UI code,
// reinvented with subtly different padding / radius / font-size every time. These
// components are authored here (where Tailwind IS scanned) and rendered inside the
// extension's own subtree (same React tree), so they pick up the app theme and
// look identical everywhere. Styling matches the Preferences controls exactly —
// the same `labelCls` / `inputCls` SettingsFieldList already uses.
//
// Keep every Tailwind class LITERAL (no `gap-${n}` interpolation) — Tailwind only
// emits classes it can see in source. Dynamic values go through inline `style`.

import type {
  CSSProperties,
  InputHTMLAttributes,
  KeyboardEvent,
  ReactNode,
  Ref,
  TextareaHTMLAttributes,
} from "react";
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import { useT, type Translate } from "@/i18n";
import { inputCls, labelCls } from "./SettingsFieldList";
import { Select as CoreSelect, type SelectGroup, type SelectOption } from "@/ui/components/Select";
import { Switch } from "@/ui/components/Switch";
import { LoadingDots } from "@/ui/components/LoadingDots";
import { PickerIcon } from "@/ui/components/PickerIcon";
import { ColourSwatchPicker } from "@/ui/components/ColourSwatchPicker";
import { ColourMark } from "@/ui/components/ColourMark";
import { Tabs } from "@/ui/components/Tabs";
import { Skeleton } from "@/ui/components/Skeleton";
import { useDelayedFlag } from "@/ui/use-delayed-flag";
import { parseDecimal } from "@/ui/parse-decimal";
import { useFontsVersion } from "@/ui/text-width";
import { createRootStyleStore, resolveCssVars, type ResolveAs } from "@/ui/resolve-css-vars";
import { STATUS_HIT } from "@/ui/status-button";
import { pushEscapeHandler } from "@/ui/escape-stack";
import { radioGroupKeyDown, radioTabIndex } from "@/ui/radio-group";
import { AnchoredCard } from "@/ui/components/Popover";
import { useSettings } from "@/state/settings-store";
import type { NoticeTone } from "@/state/notification-store";
import type {
  BadgeProps,
  ColourSwatchesProps,
  ButtonProps,
  ButtonSize,
  ButtonVariant,
  CalloutProps,
  CheckboxProps,
  KeywordInputProps,
  KeywordSuggestion,
  ListGroupProps,
  ListProps,
  ListRowProps,
  PickerButtonProps,
  ResolvedTokens,
  SectionProps,
  SegmentedControlProps,
  StatusButtonProps,
  TextInputProps,
  TextProps,
  TextSize,
  TextSuggestion,
  TextTone,
  ToolbarButtonProps,
  UITokens,
} from "./api/components";

// ── Buttons ──────────────────────────────────────────────────────────────────

const BTN_BASE =
  "inline-flex items-center justify-center gap-1.5 rounded font-medium leading-none disabled:opacity-45 disabled:cursor-default";
const BTN_SIZE: Record<ButtonSize, string> = {
  sm: "px-2 py-1 text-[10px]",
  md: "px-3 py-1.5 text-[11px]",
  icon: "h-5 w-5 shrink-0 p-0 text-[11px]",
};
// The header variant matches the dock header's own controls, which change colour
// at once; the rest fade.
const BTN_VARIANT: Record<ButtonVariant, string> = {
  primary: "bg-slider-fill text-on-accent transition-colors hover:opacity-90",
  secondary: "border border-border bg-surface-2 text-text-primary transition-colors hover:bg-surface-3",
  ghost: "bg-transparent text-text-secondary transition-colors hover:bg-surface-2",
  danger: "border border-border bg-transparent text-danger transition-colors hover:bg-surface-2",
  header: "bg-transparent text-text-secondary hover:bg-surface-3 hover:text-text-primary",
};
const BTN_ACTIVE = "bg-slider-fill text-on-accent transition-colors";

export function Button({
  variant = "secondary",
  size = "md",
  active,
  full = false,
  className = "",
  type = "button",
  children,
  ...rest
}: ButtonProps) {
  const look = active ? BTN_ACTIVE : BTN_VARIANT[variant];
  return (
    <button
      type={type}
      aria-pressed={active}
      className={`${BTN_BASE} ${BTN_SIZE[size]} ${look} ${full ? "w-full" : ""} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}

export function StatusButton({
  pressed,
  expanded,
  className = "",
  type = "button",
  children,
  ...rest
}: StatusButtonProps) {
  const look =
    pressed || expanded
      ? "text-text-primary"
      : "text-text-muted hover:text-text-primary disabled:hover:text-text-muted";
  return (
    <button
      type={type}
      aria-pressed={pressed}
      aria-expanded={expanded}
      className={`sl-status-button ${STATUS_HIT} text-[10px] disabled:opacity-30 ${look} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}

export function ToolbarButton({ active, className = "", type = "button", children, ...rest }: ToolbarButtonProps) {
  const look = active
    ? "border border-border bg-surface-4 text-text-primary transition-colors"
    : BTN_VARIANT.secondary;
  return (
    <button
      type={type}
      aria-pressed={active}
      className={`sl-toolbar-button ${BTN_BASE} ${BTN_SIZE.sm} ${look} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}

// ── Form controls ─────────────────────────────────────────────────────────────

export interface SelectProps {
  value: string;
  onChange: (value: string) => void;
  /** Flat options, or `groups` for headed sections. */
  options?: SelectOption[];
  groups?: SelectGroup[];
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  ariaLabel?: string;
  title?: string;
}

/** The app dropdown, full-width by default to match the old inline select. */
export function Select({ className = "", ...props }: SelectProps) {
  return <CoreSelect {...props} className={`w-full ${className}`} />;
}

// With `suggestions` the field is an ARIA 1.2 list-autocomplete combobox: focus
// stays in the field and the highlighted row is named by aria-activedescendant,
// which resolves only through aria-controls, since the list is portalled out.

/** The row the arrows or the pointer moved to; null keeps the default, the top
 *  row or none as Highlight the top suggestion says. Only a row the arrows
 *  moved to is taken by Tab. */
type Moved = { index: number; keyed: boolean } | null;

function assignRef<T>(ref: Ref<T> | undefined, value: T | null): void {
  if (typeof ref === "function") ref(value);
  else if (ref) ref.current = value;
}

function TextField({
  value,
  onChange,
  suggestions,
  onAccept,
  inputRef,
  className = "",
  ...rest
}: TextInputProps & { inputRef?: Ref<HTMLInputElement> }) {
  const fieldRef = useRef<HTMLInputElement | null>(null);
  const listId = useId();
  const t = useT();
  const topFirst = useSettings((s) => s.highlightTopSuggestion);
  const [focused, setFocused] = useState(false);
  const [shut, setShut] = useState(false);
  const [moved, setMoved] = useState<Moved>(null);

  const combo = suggestions !== undefined;
  const list = suggestions ?? [];
  const n = list.length;
  const open = combo && focused && !shut && !rest.disabled && n > 0;
  const lit = moved && moved.index < n ? moved.index : topFirst && n > 0 ? 0 : -1;

  useEffect(() => {
    if (open && lit >= 0) document.getElementById(`${listId}-${lit}`)?.scrollIntoView({ block: "nearest" });
  }, [open, lit, listId]);

  const accept = (v: string) => {
    setShut(true);
    setMoved(null);
    (onAccept ?? onChange)(v);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (open) {
      switch (e.key) {
        case "ArrowDown":
          e.preventDefault();
          setMoved({ index: lit < 0 ? 0 : (lit + 1) % n, keyed: true });
          return;
        case "ArrowUp":
          e.preventDefault();
          setMoved({ index: lit <= 0 ? n - 1 : lit - 1, keyed: true });
          return;
        case "Enter":
          if (lit >= 0) {
            e.preventDefault();
            accept(list[lit].value);
            return;
          }
          break;
        case "Tab":
          if (moved?.keyed && moved.index === lit) {
            e.preventDefault();
            accept(list[lit].value);
            return;
          }
          setShut(true);
          break;
        case "Escape":
          // Stopped so the app's Esc doesn't close a dialogue the field is in
          // once the list has left the escape stack.
          e.preventDefault();
          e.stopPropagation();
          setShut(true);
          return;
      }
    } else if (combo && e.key === "ArrowDown" && n > 0 && !rest.disabled) {
      e.preventDefault();
      setShut(false);
      return;
    }
    rest.onKeyDown?.(e);
  };

  return (
    <>
      <input
        value={value}
        onChange={(e) => {
          setShut(false);
          setMoved(null);
          onChange(e.target.value);
        }}
        spellCheck={false}
        className={`${inputCls} ${className}`}
        {...rest}
        {...(combo && {
          role: "combobox",
          autoComplete: "off",
          "aria-autocomplete": "list" as const,
          "aria-expanded": open,
          "aria-controls": open ? listId : undefined,
          "aria-activedescendant": open && lit >= 0 ? `${listId}-${lit}` : undefined,
        })}
        ref={(el) => {
          fieldRef.current = el;
          assignRef(inputRef, el);
        }}
        onKeyDown={onKeyDown}
        onFocus={(e) => {
          setFocused(true);
          setShut(false);
          rest.onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          rest.onBlur?.(e);
        }}
      />
      {combo && (
        <AnchoredCard
          open={open}
          onClose={() => setShut(true)}
          ariaLabel={rest["aria-label"] ?? t("kit.suggestions")}
          anchor={fieldRef}
          role="listbox"
          id={listId}
          keepFocus
          fitAnchor
          padding="p-1"
        >
          {list.map((s, i) => (
            <div
              key={`${i}:${s.value}`}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === lit}
              onMouseDown={(e) => e.preventDefault()}
              onMouseEnter={() => setMoved({ index: i, keyed: false })}
              onClick={() => accept(s.value)}
              className={`flex cursor-pointer items-baseline gap-2 rounded-sm px-2 py-1 text-[11px] text-text-primary${
                i === lit ? " bg-surface-3" : ""
              }`}
            >
              <span className="min-w-0 truncate">{s.label ?? s.value}</span>
              {s.context !== undefined && s.context !== null && (
                <span className="ml-auto min-w-0 truncate text-text-muted">{s.context}</span>
              )}
            </div>
          ))}
        </AnchoredCard>
      )}
    </>
  );
}

export function TextInput(props: TextInputProps) {
  return <TextField {...props} />;
}

const MAX_KEYWORD_SUGGESTIONS = 8;

function keywordMatches(all: KeywordSuggestion[], typed: string, values: string[]): TextSuggestion[] {
  const q = typed.trim().toLowerCase();
  if (!q) return [];
  const taken = new Set(values.map((v) => v.toLowerCase()));
  const later = (s: KeywordSuggestion) => {
    const k = s.value.toLowerCase();
    return k === q ? 0 : k.startsWith(q) ? 1 : 2;
  };
  return all
    .filter((s) => {
      const k = s.value.toLowerCase();
      return k.includes(q) && !taken.has(k);
    })
    .sort((a, b) => later(a) - later(b) || (b.count ?? 0) - (a.count ?? 0))
    .slice(0, MAX_KEYWORD_SUGGESTIONS)
    .map((s) => ({ value: s.value, context: s.count }));
}

export function KeywordInput({
  values,
  onAdd,
  onRemove,
  suggestions = [],
  placeholder,
  ariaLabel,
  tone = "neutral",
  removeLabel,
  inputRef,
}: KeywordInputProps) {
  const [text, setText] = useState("");
  const shown = useMemo(() => keywordMatches(suggestions, text, values), [suggestions, text, values]);

  const add = (keywords: string[]) => {
    setText("");
    const taken = new Set(values.map((v) => v.toLowerCase()));
    for (const raw of keywords) {
      const k = raw.trim();
      if (!k || taken.has(k.toLowerCase())) continue;
      taken.add(k.toLowerCase());
      onAdd(k);
    }
  };

  return (
    <div className="flex flex-col gap-1">
      {values.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {values.map((v) => (
            <Badge key={v} tone={tone} onRemove={() => onRemove(v)} removeLabel={removeLabel?.(v)}>
              {v}
            </Badge>
          ))}
        </div>
      )}
      <TextField
        value={text}
        onChange={setText}
        suggestions={shown}
        onAccept={(k) => add([k])}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === ",") {
            e.preventDefault();
            add(text.split(","));
          } else if (e.key === "Backspace" && text === "" && values.length > 0) {
            onRemove(values[values.length - 1]);
          }
        }}
        placeholder={placeholder}
        aria-label={ariaLabel ?? placeholder}
        inputRef={inputRef}
      />
    </div>
  );
}

export interface NumberInputProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, "onChange" | "value" | "type"> {
  value: number;
  onChange: (value: number) => void;
  /** CSS width (e.g. "54px"); defaults to a compact fixed width. */
  width?: string;
}

// A number attribute as the field reads it: absent or unparseable ("any") is
// `fallback`.
function numberAttr(attr: number | string | undefined, fallback: number): number {
  const n = typeof attr === "number" ? attr : parseDecimal(attr ?? "");
  return Number.isFinite(n) ? n : fallback;
}

export function NumberInput({
  value,
  onChange,
  width = "56px",
  className = "",
  style,
  min,
  max,
  step,
  onBlur,
  onKeyDown,
  readOnly,
  ...rest
}: NumberInputProps) {
  // The text while it is being edited, so "-", "" or "1." can sit in the field
  // without being reported or overwritten; null shows `value`.
  const [draft, setDraft] = useState<string | null>(null);
  const lo = numberAttr(min, Number.NEGATIVE_INFINITY);
  const hi = numberAttr(max, Number.POSITIVE_INFINITY);
  const clamp = (n: number) => Math.min(hi, Math.max(lo, n));
  // The owner's onBlur as of the render that lands a clamped value.
  const onBlurRef = useRef(onBlur);
  onBlurRef.current = onBlur;

  const stepBy = (direction: 1 | -1) => {
    const size = numberAttr(step, 1);
    const decimals = (String(size).split(".")[1] ?? "").length;
    const next = clamp(Number((value + direction * size).toFixed(decimals)));
    setDraft(null);
    if (next !== value) onChange(next);
  };

  return (
    <input
      type="text"
      inputMode="decimal"
      value={draft ?? String(value)}
      onChange={(e) => {
        setDraft(e.target.value);
        const n = parseDecimal(e.target.value);
        // Outside min/max it may be on its way to a valid value ("1" of "15"
        // when min is 10); it lands clamped when the edit ends.
        if (Number.isFinite(n) && n >= lo && n <= hi) onChange(n);
      }}
      readOnly={readOnly}
      onKeyDown={(e) => {
        onKeyDown?.(e);
        if (e.defaultPrevented || readOnly) return;
        if (e.key === "Enter") {
          e.currentTarget.blur();
        } else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
          e.preventDefault();
          stepBy(e.key === "ArrowUp" ? 1 : -1);
        }
      }}
      onBlur={(e) => {
        if (draft !== null) {
          setDraft(null);
          const n = parseDecimal(draft);
          // Owners often commit from their own state in onBlur, so the clamped
          // value renders first and that state holds it.
          if (Number.isFinite(n) && clamp(n) !== value) flushSync(() => onChange(clamp(n)));
        }
        onBlurRef.current?.(e);
      }}
      style={{ width, ...style }}
      className={`rounded bg-surface-2 px-2 py-1 text-[11px] text-text-primary outline-none focus:bg-surface-3 ${className}`}
      {...rest}
    />
  );
}

export interface TextAreaProps
  extends Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "onChange" | "value"> {
  value: string;
  onChange: (value: string) => void;
  /** Use the monospace font (for code / SVG markup). */
  mono?: boolean;
}

export function TextArea({ value, onChange, mono = false, rows = 4, className = "", ...rest }: TextAreaProps) {
  return (
    <textarea
      value={value}
      onChange={(e) => onChange(e.target.value)}
      rows={rows}
      spellCheck={false}
      className={`w-full resize-y rounded bg-surface-2 px-2 py-1.5 text-[11px] leading-relaxed text-text-primary outline-none placeholder:text-text-muted focus:bg-surface-3 ${mono ? "font-code" : ""} ${className}`}
      {...rest}
    />
  );
}

export interface ToggleProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** Optional inline label shown before the switch. */
  label?: ReactNode;
  ariaLabel?: string;
  /** Tooltip over the label and the switch. Needs Safelight 3.2.9. */
  title?: string;
  /** Dimmed and out of reach of the pointer and keyboard; the tooltip still
   *  shows. Needs Safelight 3.2.9. */
  disabled?: boolean;
}

// The label stays on one line, as a slider's does: in a row too narrow for it
// the button shrinks and the label is cut, with its full text in the tooltip.
export function Toggle({ checked, onChange, label, ariaLabel, title, disabled }: ToggleProps) {
  const labelRef = useRef<HTMLSpanElement>(null);
  const [cutText, setCutText] = useState<string | null>(null);
  const largerText = useSettings((s) => s.largerText);
  const fontsVersion = useFontsVersion();
  useLayoutEffect(() => {
    const el = labelRef.current;
    if (!el) return;
    const check = () => setCutText(el.scrollWidth > el.clientWidth ? el.textContent : null);
    check();
    const resize = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(check);
    resize?.observe(el);
    return () => resize?.disconnect();
  }, [label, largerText, fontsVersion]);
  return (
    <Switch
      checked={checked}
      onChange={onChange}
      ariaLabel={ariaLabel ?? (typeof label === "string" ? label : undefined)}
      title={cutText === null ? title : title ? `${cutText}\n${title}` : cutText}
      disabled={disabled}
      className="min-w-0 max-w-full gap-2 text-left disabled:opacity-45 disabled:cursor-default"
    >
      {label != null && (
        <span ref={labelRef} className="min-w-0 truncate text-[11px] text-text-primary">
          {label}
        </span>
      )}
    </Switch>
  );
}

export function Checkbox({ checked, onChange, label, ariaLabel, title, disabled = false }: CheckboxProps) {
  const ref = useRef<HTMLInputElement>(null);
  const mixed = checked === "mixed";
  const mixedRef = useRef(mixed);
  mixedRef.current = mixed;
  // `indeterminate` is a DOM property with no attribute, so React can't set it.
  useLayoutEffect(() => {
    if (ref.current) ref.current.indeterminate = mixed;
  }, [mixed]);
  return (
    <label
      title={title}
      className={`sl-checkbox flex items-center gap-2 text-[11px] text-text-secondary ${
        disabled ? "cursor-default opacity-45" : "cursor-pointer"
      }`}
    >
      <input
        ref={ref}
        type="checkbox"
        checked={checked === true}
        disabled={disabled}
        aria-label={ariaLabel}
        onChange={(e) => {
          const box = e.currentTarget;
          onChange(box.checked);
          // A click clears it; an owner that keeps the box mixed won't re-render
          // it, and one that renders inside onChange has already set it.
          box.indeterminate = mixedRef.current;
        }}
      />
      {label != null && <span className="min-w-0 flex-1">{label}</span>}
    </label>
  );
}

// A radio group: the arrows move through the options and choose, so a focused
// option keeps them from the app's photo keys, as a native segmented control does.
export function SegmentedControl({ value, onChange, options, size = "md", disabled = false, ariaLabel }: SegmentedControlProps) {
  const pad = size === "sm" ? "px-2 py-1 text-[10px]" : "px-2.5 py-1.5 text-[11px]";
  const anyChecked = options.some((o) => o.value === value);
  // Dimmed as a whole, so the dividers fade with the options. The dividers are
  // the 1 px gaps over the border colour, so options too wide for the panel
  // (Larger text, a narrow card) wrap onto another row and stay readable; only
  // a single option wider than the whole panel shrinks with an ellipsis.
  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      onKeyDown={radioGroupKeyDown}
      className={`sl-segmented flex min-w-0 flex-wrap gap-px overflow-hidden rounded border border-border bg-border ${
        disabled ? "opacity-45" : ""
      }`}
    >
      {options.map((o, i) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          title={o.title ?? plainText(o.label) ?? undefined}
          aria-checked={value === o.value}
          tabIndex={radioTabIndex(value === o.value, i, anyChecked)}
          disabled={disabled}
          onClick={() => onChange(o.value)}
          className={`min-w-0 flex-auto truncate ${pad} ${
            value === o.value
              ? "bg-slider-fill text-on-accent"
              : `bg-surface-2 text-text-secondary ${disabled ? "cursor-default" : "hover:bg-surface-3"}`
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** The eyedropper button every colour tool shows: core's icon and the word
 *  "Picker", so no tool names it differently. The tool's own `title` says what
 *  its pick does. */
export function PickerButton({ size = "sm", busy = false, className = "", ...rest }: PickerButtonProps) {
  const t = useT();
  return (
    <Button size={size} className={`whitespace-nowrap ${className}`} {...rest}>
      <PickerIcon size={size === "sm" ? 11 : 12} />
      {busy ? <LoadingDots label={t("kit.picker")} /> : t("kit.picker")}
    </Button>
  );
}

/** A row of colour dots in the pressed Button's look for the chosen one. Each
 *  swatch is a Button, so size, focus and the dimmed state are the kit's. */
// A swatch is a Button's look without its side padding, which would squeeze the
// dot in a narrow column, and with a border either way, so picking one doesn't
// shift the row.
const SWATCH_SIZE: Record<"sm" | "md", string> = {
  sm: "px-0 py-1 text-[10px]",
  md: "px-0 py-1.5 text-[11px]",
};

export function ColourSwatches({ items, value, onChange, size = "sm", disabled = false, ariaLabel }: ColourSwatchesProps) {
  const anyChecked = items.some((item) => item.id === value);
  return (
    <div role="radiogroup" aria-label={ariaLabel} onKeyDown={radioGroupKeyDown} className="flex min-w-0 gap-1">
      {items.map((item, i) => {
        const active = item.id === value;
        const look = active ? `${BTN_ACTIVE} border border-transparent` : BTN_VARIANT.secondary;
        return (
          <button
            key={item.id}
            type="button"
            role="radio"
            aria-checked={active}
            tabIndex={radioTabIndex(active, i, anyChecked)}
            disabled={disabled}
            title={item.label}
            aria-label={item.label}
            className={`${BTN_BASE} ${SWATCH_SIZE[size]} ${look} min-w-0 flex-1 basis-0`}
            onClick={() => onChange(item.id)}
          >
            <ColourMark colour={item.colour} filled={active} />
          </button>
        );
      })}
    </div>
  );
}

// ── Layout & containers ───────────────────────────────────────────────────────

export interface FieldProps {
  label?: ReactNode;
  hint?: ReactNode;
  children: ReactNode;
  /** Tooltip over the whole field. A control inside with its own title shows
   *  that one instead. Needs Safelight 3.2.9. */
  title?: string;
}

/** A stacked label + control + hint, matching the Preferences field look. */
export function Field({ label, hint, children, title }: FieldProps) {
  return (
    <div className="flex flex-col gap-1.5" title={title}>
      {label != null && <span className={labelCls}>{label}</span>}
      {children}
      {hint != null && (
        <p className="text-[10px] leading-relaxed text-text-muted">{hint}</p>
      )}
    </div>
  );
}

/** A labelled group: an uppercase header (with optional right-aligned control)
 *  over its children. The recurring "section title + stack" pattern. */
/** An effect switch's tooltip: whether the effect is on now, and what a click
 *  does. */
export function effectSwitchTitle(t: Translate, name: string | null | undefined, on: boolean): string {
  if (!name) return t(on ? "kit.switch.on" : "kit.switch.off");
  return t(on ? "kit.switch.on.named" : "kit.switch.off.named", { name });
}

export function Section({
  title,
  right,
  children,
  titleTip,
  collapsible = false,
  defaultOpen = true,
  open: openProp,
  onOpenChange,
  enabled,
  onEnabledChange,
  switchDisabled,
}: SectionProps) {
  const [openState, setOpenState] = useState(defaultOpen);
  const offControls = useSettings((s) => s.offEffectControls);
  const t = useT();
  const open = !collapsible || (openProp ?? openState);
  // A held switch (the effect doesn't apply here) counts as off whatever the setting says.
  const off = enabled === false || (enabled !== undefined && switchDisabled !== undefined);
  const toggle = () => {
    const next = !open;
    if (openProp === undefined) setOpenState(next);
    onOpenChange?.(next);
  };
  const name = plainText(title);
  const effectSwitch = onEnabledChange && (
    <Toggle
      checked={!off}
      onChange={onEnabledChange}
      ariaLabel={name ?? undefined}
      title={switchDisabled ?? effectSwitchTitle(t, name, !off)}
      disabled={switchDisabled !== undefined}
    />
  );
  // Off with no switch of its own (a mode such as Off turned the effect off),
  // the whole section goes, header too, or is greyed out whole.
  const wholeOff = off && !onEnabledChange;
  if (wholeOff && offControls === "hide") return null;
  // The body stays in one wrapper whichever state it's in, so greying it out
  // or bringing it back doesn't remount the extension's controls.
  const body = wholeOff ? (
    children
  ) :
    enabled === undefined ? (
      children
    ) : off && offControls === "hide" ? null : (
      <div inert={off} className={`flex flex-col gap-2 ${off ? "opacity-45" : ""}`}>
        {children}
      </div>
    );
  return (
    <div inert={wholeOff} className={`flex flex-col gap-2 ${wholeOff ? "opacity-45" : ""}`}>
      <div className="flex items-center justify-between">
        {collapsible ? (
          <button
            type="button"
            aria-expanded={open}
            title={titleTip}
            onClick={toggle}
            className={`flex min-w-0 flex-1 items-center gap-1.5 text-left ${labelCls} hover:text-text-primary`}
          >
            <span className="w-2 text-[9px] text-text-muted" aria-hidden="true">
              {open ? "▾" : "▸"}
            </span>
            <span>{title}</span>
          </button>
        ) : (
          <span className={labelCls} title={titleTip}>
            {title}
          </span>
        )}
        {effectSwitch ? (
          <div className="flex items-center gap-2">
            {right}
            {effectSwitch}
          </div>
        ) : (
          right
        )}
      </div>
      {open && body}
    </div>
  );
}

export interface CardProps {
  children: ReactNode;
  className?: string;
}

export function Card({ children, className = "" }: CardProps) {
  return (
    <div className={`rounded-lg border border-border-subtle bg-surface-1 p-3 ${className}`}>
      {children}
    </div>
  );
}

// A chip's size, corner, weight and colours come from index.css's .sl-chip
// rules, which Preferences ▸ Interface ▸ Chip style switches through
// html.sl-chip-pill.
function plainText(node: ReactNode): string | null {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (!Array.isArray(node)) return null;
  const parts = node.map(plainText);
  return parts.every((p) => p !== null) ? parts.join("") : null;
}

export function Badge({ children, color, tone, onRemove, removeLabel }: BadgeProps) {
  const t = useT();
  if (tone !== undefined || onRemove !== undefined) {
    const text = plainText(children);
    const label = removeLabel ?? (text ? t("kit.remove.named", { name: text }) : t("kit.remove"));
    return (
      <span
        className={`sl-chip inline-flex items-center gap-0.5 whitespace-nowrap px-1.5 py-0.5${
          tone === "accent" ? " sl-chip-accent" : ""
        }`}
        style={color ? { background: color, color: "var(--color-white)" } : undefined}
      >
        {children}
        {onRemove && (
          <button
            type="button"
            onClick={onRemove}
            aria-label={label}
            title={label}
            className="ml-0.5 text-text-muted hover:text-text-primary"
          >
            <span aria-hidden="true">×</span>
          </button>
        )}
      </span>
    );
  }
  return (
    <span
      className={`inline-block whitespace-nowrap rounded-full px-1.5 py-0.5 text-[9px] font-medium leading-none ${
        color ? "text-white" : "bg-surface-3 text-text-secondary"
      }`}
      style={color ? { background: color } : undefined}
    >
      {children}
    </span>
  );
}

// ── Text ─────────────────────────────────────────────────────────────────────

// The text-[Npx] classes, not inline sizes: index.css's Larger text rules target them.
const TEXT_SIZE: Record<TextSize, string> = {
  "2xs": "text-[9px]",
  xs: "text-[10px]",
  sm: "text-[11px]",
};
const TEXT_TONE: Record<TextTone, string> = {
  primary: "text-text-primary",
  secondary: "text-text-secondary",
  muted: "text-text-muted",
  danger: "text-danger",
  warning: "text-warning",
  success: "text-label-green",
};

export function Text({
  tone = "primary",
  size = "sm",
  mono = false,
  truncate = false,
  selectable = false,
  role,
  title,
  children,
}: TextProps) {
  return (
    <span
      role={role}
      title={title}
      className={`${TEXT_SIZE[size]} ${TEXT_TONE[tone]}${mono ? " font-code" : ""}${
        truncate ? " block min-w-0 truncate" : ""
      }${selectable ? " select-text" : ""}`}
    >
      {children}
    </span>
  );
}

const CALLOUT_BAR: Record<NoticeTone, string> = {
  info: "border-slider-fill",
  success: "border-label-green",
  warning: "border-warning",
  error: "border-danger",
};

export function Callout({ tone = "info", role, children }: CalloutProps) {
  return (
    <div
      role={role}
      data-tone={tone}
      className={`sl-callout select-text border-l-2 ${CALLOUT_BAR[tone]} pl-2 text-[11px] leading-normal text-text-secondary`}
    >
      {children}
    </div>
  );
}

// ── Lists ────────────────────────────────────────────────────────────────────

// A group's own li and ol are the list's space too; its header is a button.
const LIST_SPACE = ".sl-list, .sl-list-group, .sl-list-group > ol";

// A List is a WAI-ARIA layout grid: each row (a ListRow, a group's header) is a
// role="row" whose main button, switch, actions and ✕ are its cells. The grid
// is one tab stop, on the control last focused in it, else the current row's;
// ↑/↓ move to the next or previous row's main button, Home and End to the
// first and last row's, and ←/→ along the row's own controls, without
// wrapping. keybindings-store's role rule keeps these keys from the app, so a
// focused row never steps the photo; Page Up/Down are the grid's too, and
// unused. A row's rename field types its own keys.
const CELL_CONTROLS = ':scope > [role="gridcell"] > button:not(:disabled), :scope > [role="gridcell"] > input';
const MAIN_CONTROL = ":scope > .sl-list-row-main > button:not(:disabled), :scope > .sl-list-row-main > input";

const rowControls = (row: Element): HTMLElement[] => [...row.querySelectorAll<HTMLElement>(CELL_CONTROLS)];
const mainControl = (row: Element): HTMLElement | undefined =>
  row.querySelector<HTMLElement>(MAIN_CONTROL) ?? rowControls(row)[0];
// A List held inside another's group is a grid of its own.
const ownedBy = (grid: Element) => (el: Element) => el.closest('[role="grid"]') === grid;
const listRows = (grid: Element): Element[] =>
  [...grid.querySelectorAll('[role="row"]')].filter((row) => ownedBy(grid)(row) && mainControl(row) !== undefined);

function keepOneTabStop(grid: Element, last: HTMLElement | null): void {
  const rows = listRows(grid);
  const controls = rows.flatMap(rowControls);
  const current = rows.find((row) => {
    const flag = mainControl(row)?.getAttribute("aria-current");
    return flag != null && flag !== "false";
  });
  const stop = (last && controls.includes(last) ? last : undefined) ?? (current && mainControl(current)) ?? controls[0];
  for (const control of grid.querySelectorAll<HTMLElement>('[role="gridcell"] > button, [role="gridcell"] > input')) {
    if (ownedBy(grid)(control)) control.tabIndex = control === stop ? 0 : -1;
  }
}

function moveInList(e: KeyboardEvent<HTMLOListElement>): void {
  const target = e.target;
  if (e.defaultPrevented || e.ctrlKey || e.metaKey || !(target instanceof HTMLElement) || target instanceof HTMLInputElement) return;
  const row = target.closest('[role="row"]');
  if (!row || !ownedBy(e.currentTarget)(row)) return;
  const rows = listRows(e.currentTarget);
  const at = rows.indexOf(row);
  const controls = rowControls(row);
  const cell = controls.indexOf(target);
  const to =
    e.key === "ArrowDown" || e.key === "ArrowUp"
      ? mainControl(rows[at + (e.key === "ArrowDown" ? 1 : -1)] ?? row)
      : e.key === "Home" || e.key === "End"
        ? mainControl(rows[e.key === "Home" ? 0 : rows.length - 1] ?? row)
        : e.key === "ArrowRight" || e.key === "ArrowLeft"
          ? controls[cell + (e.key === "ArrowRight" ? 1 : -1)] ?? target
          : null;
  if (to === null) return;
  e.preventDefault();
  to?.focus();
}

export function List({ children, ariaLabel, onBackgroundClick }: ListProps) {
  const ref = useRef<HTMLOListElement>(null);
  const last = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const grid = ref.current;
    if (!grid) return;
    const sync = () => keepOneTabStop(grid, last.current);
    sync();
    // Rows come and go, and a row's controls with them, outside this render.
    const watch = typeof MutationObserver === "undefined" ? null : new MutationObserver(sync);
    watch?.observe(grid, { childList: true, subtree: true, attributes: true, attributeFilter: ["aria-current", "disabled"] });
    return () => watch?.disconnect();
  }, []);
  return (
    <ol
      ref={ref}
      role="grid"
      aria-label={ariaLabel}
      className="sl-list flex flex-col gap-0.5"
      onKeyDown={moveInList}
      onFocus={(e) => {
        if (!(e.target instanceof HTMLElement) || !e.target.parentElement?.matches('[role="gridcell"]')) return;
        last.current = e.target;
        keepOneTabStop(e.currentTarget, e.target);
      }}
      onClick={
        onBackgroundClick &&
        ((e) => {
          const t = e.target;
          if (t instanceof Element && t.matches(LIST_SPACE) && t.closest(".sl-list") === e.currentTarget) {
            onBackgroundClick();
          }
        })
      }
    >
      {children}
    </ol>
  );
}

// The selected and current looks come from index.css's .sl-row-selected and
// .sl-row-current, which Preferences ▸ Interface ▸ Selected row switches. The
// row's controls are siblings of its main button: a button can't hold another.
const ROW_CONTROL = "sl-list-row-reveal shrink-0 rounded px-1 py-0.5 leading-none";
// Every row's leading swatch or icon sits in one slot, at least this wide, so
// labels start at one place whatever the icon; a nested row steps in by the
// slot and its gap, which starts it under its parent's label.
const ROW_LEADING_PX = 12;
const ROW_INDENT_PX = ROW_LEADING_PX + 8;

export function ListRow({
  label,
  detail,
  subtitle,
  indent = 0,
  leading,
  selected = false,
  current = false,
  dimmed = false,
  visible = true,
  onToggleVisible,
  onRename,
  renaming: renamingProp,
  onRenamingChange,
  actions,
  onRemove,
  removeLabel,
  className = "",
  type = "button",
  onDoubleClick,
  onKeyDown,
  onMouseEnter,
  onMouseLeave,
  "aria-current": ariaCurrent,
  ...rest
}: ListRowProps) {
  const [renamingState, setRenamingState] = useState(false);
  const t = useT();
  const renaming = onRename !== undefined && (renamingProp ?? renamingState);
  const mainRef = useRef<HTMLButtonElement>(null);
  const refocus = useRef(false);
  const text = plainText(label);

  useLayoutEffect(() => {
    if (renaming || !refocus.current) return;
    refocus.current = false;
    mainRef.current?.focus();
  }, [renaming]);

  const setRenaming = (next: boolean) => {
    if (renamingProp === undefined) setRenamingState(next);
    onRenamingChange?.(next);
  };
  const finishRename = (name: string | null, returnFocus: boolean) => {
    const trimmed = name?.trim();
    if (trimmed && trimmed !== text) onRename?.(trimmed);
    refocus.current = returnFocus;
    setRenaming(false);
  };

  const state = current
    ? " sl-row-selected sl-row-current"
    : selected
      ? " sl-row-selected"
      : " text-text-secondary hover:bg-surface-2 hover:text-text-primary";
  const lead =
    leading == null ? null : (
      <span className="sl-list-row-leading flex shrink-0 items-center justify-center" style={{ minWidth: ROW_LEADING_PX }}>
        {leading}
      </span>
    );
  const removeName = removeLabel ?? (text ? t("kit.remove.named", { name: text }) : t("kit.remove"));
  const eyeName = text
    ? t(visible ? "kit.hide.named" : "kit.show.named", { name: text })
    : t(visible ? "kit.hide" : "kit.show");

  return (
    <li
      role="row"
      className={`sl-list-row flex min-w-0 items-center gap-0.5 rounded text-[11px]${state}${
        dimmed ? " opacity-45" : ""
      }`}
      style={indent > 0 ? { paddingInlineStart: indent * ROW_INDENT_PX } : undefined}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
    >
      {onToggleVisible && (
        <span role="gridcell" className="contents">
          <button
            type="button"
            onClick={onToggleVisible}
            aria-label={eyeName}
            title={eyeName}
            className={`shrink-0 rounded py-0.5 pl-1.5 pr-0.5 leading-none hover:text-text-primary ${
              visible ? "text-text-muted" : "text-text-muted/40"
            }`}
          >
            <span aria-hidden="true">{visible ? "◉" : "○"}</span>
          </button>
        </span>
      )}
      <span role="gridcell" className="sl-list-row-main contents">
        {renaming ? (
          <RenameField initial={text ?? ""} onDone={finishRename} />
        ) : (
          <button
            ref={mainRef}
            type={type}
            aria-current={ariaCurrent ?? (selected || current ? "true" : undefined)}
            className={`flex min-w-0 flex-1 ${
              subtitle != null ? "flex-col items-stretch gap-0.5" : "items-center gap-2"
            } rounded px-2 py-1 text-left disabled:cursor-default ${className}`}
            data-own-keys={onRename ? "F2" : undefined}
            onDoubleClick={(e) => {
              onDoubleClick?.(e);
              if (onRename && !e.defaultPrevented) setRenaming(true);
            }}
            onKeyDown={(e) => {
              onKeyDown?.(e);
              // Only a plain F2, the one data-own-keys keeps from the app: a
              // modified F2 is the app's shortcut.
              const plain = !(e.ctrlKey || e.metaKey || e.altKey || e.shiftKey);
              if (onRename && e.key === "F2" && plain && !e.defaultPrevented) {
                e.preventDefault();
                setRenaming(true);
              }
            }}
            {...rest}
          >
            {subtitle != null ? (
              <>
                <span data-row-line="" className="flex min-w-0 items-center gap-2">
                  {lead}
                  <span className="min-w-0 flex-1 truncate">{label}</span>
                  {detail != null && <span className="shrink-0 tabular-nums text-text-muted">{detail}</span>}
                </span>
                <span className="break-words text-[10px] text-text-muted">{subtitle}</span>
              </>
            ) : (
              <>
                {lead}
                <span className="min-w-0 flex-1 truncate">{label}</span>
                {detail != null && <span className="shrink-0 tabular-nums text-text-muted">{detail}</span>}
              </>
            )}
          </button>
        )}
      </span>
      {actions?.map((a) => (
        <span key={a.label} role="gridcell" className="contents">
          <button
            type="button"
            onClick={a.onClick}
            disabled={a.disabled}
            aria-label={a.icon != null ? a.label : undefined}
            aria-pressed={a.pressed}
            title={a.title ?? a.label}
            className={`${ROW_CONTROL} disabled:opacity-30 ${
              a.pressed ? BTN_ACTIVE : "text-text-muted enabled:hover:text-text-primary"
            }${a.danger ? " enabled:hover:text-danger" : ""}`}
          >
            {a.icon ?? a.label}
          </button>
        </span>
      ))}
      {onRemove && (
        <span role="gridcell" className="contents">
          <button
            type="button"
            onClick={onRemove}
            aria-label={removeName}
            title={removeName}
            className={`${ROW_CONTROL} mr-0.5 text-text-muted hover:text-danger`}
          >
            <span aria-hidden="true">×</span>
          </button>
        </span>
      )}
    </li>
  );
}

/** Mounted once per rename, so a blur after Enter or Escape can't commit twice. */
function RenameField({
  initial,
  onDone,
}: {
  initial: string;
  onDone: (name: string | null, returnFocus: boolean) => void;
}) {
  const [name, setName] = useState(initial);
  const t = useT();
  const done = useRef(false);
  const finish = (keep: boolean, returnFocus: boolean) => {
    if (done.current) return;
    done.current = true;
    onDone(keep ? name : null, returnFocus);
  };
  const finishRef = useRef(finish);
  finishRef.current = finish;
  useLayoutEffect(() => pushEscapeHandler(() => finishRef.current(false, true)), []);
  return (
    <input
      autoFocus
      value={name}
      aria-label={t("kit.name")}
      spellCheck={false}
      onChange={(e) => setName(e.target.value)}
      onFocus={(e) => e.currentTarget.select()}
      onBlur={() => finish(true, false)}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          finish(true, true);
        }
      }}
      className={`${inputCls} min-w-0 flex-1`}
    />
  );
}

export function ListGroup({
  title,
  count,
  defaultOpen = true,
  open: openProp,
  onOpenChange,
  children,
}: ListGroupProps) {
  const [openState, setOpenState] = useState(defaultOpen);
  const open = openProp ?? openState;
  const toggle = () => {
    const next = !open;
    if (openProp === undefined) setOpenState(next);
    onOpenChange?.(next);
  };
  // The title may be an element, so the rows' list is named by it, not from it.
  const titleId = useId();
  return (
    <li role="none" className="sl-list-group flex flex-col gap-0.5">
      <div role="row" className="contents">
        <span role="gridcell" className="sl-list-row-main contents">
          <button
            type="button"
            aria-expanded={open}
            onClick={toggle}
            className="flex w-full min-w-0 items-center gap-1 px-1 py-0.5 text-left text-[10px] font-semibold uppercase tracking-wide text-text-muted hover:text-text-secondary"
          >
            <span className="w-3 shrink-0" aria-hidden="true">
              {open ? "▾" : "▸"}
            </span>
            <span id={titleId} className="min-w-0 flex-1 truncate">{title}</span>
            {count !== undefined && <span className="shrink-0 tabular-nums opacity-60">{count}</span>}
          </button>
        </span>
      </div>
      {open && (
        <ol role="rowgroup" aria-labelledby={titleId} className="flex flex-col gap-0.5">
          {children}
        </ol>
      )}
    </li>
  );
}

export interface ProgressBarProps {
  /** 0..1. Ignored while `indeterminate`. */
  value?: number;
  /** A wait of unknown length: a segment slides along the track instead. */
  indeterminate?: boolean;
  /** Stay hidden until the bar has been shown this long, so a quick task never flashes it. */
  delayMs?: number;
  /** What is in progress, for screen readers, such as "Exporting". */
  label?: string;
}

export function ProgressBar({ value = 0, indeterminate = false, delayMs = 0, label }: ProgressBarProps) {
  const shown = useDelayedFlag(true, delayMs);
  if (!shown) return null;
  const pct = Math.round(Math.max(0, Math.min(1, value)) * 100);
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={indeterminate ? undefined : 0}
      aria-valuemax={indeterminate ? undefined : 100}
      aria-valuenow={indeterminate ? undefined : pct}
      className="sl-enter-fade relative h-1 w-full overflow-hidden rounded bg-surface-3"
    >
      {indeterminate ? (
        <div className="sl-indeterminate absolute inset-y-0 w-1/3 bg-slider-fill" />
      ) : (
        <div
          className="h-full bg-slider-fill transition-[width] duration-240 ease-out"
          style={{ width: `${pct}%` }}
        />
      )}
    </div>
  );
}

export interface StackProps {
  children: ReactNode;
  /** Gap in pixels. */
  gap?: number;
  style?: CSSProperties;
}

/** Vertical flex with a pixel gap (gaps are inline so any value works). */
export function Stack({ children, gap = 8, style }: StackProps) {
  return <div style={{ display: "flex", flexDirection: "column", gap, ...style }}>{children}</div>;
}

export interface RowProps {
  children: ReactNode;
  gap?: number;
  align?: CSSProperties["alignItems"];
  justify?: CSSProperties["justifyContent"];
  wrap?: boolean;
  style?: CSSProperties;
}

/** Horizontal flex with a pixel gap. */
export function Row({ children, gap = 8, align = "center", justify, wrap, style }: RowProps) {
  return (
    <div
      style={{
        display: "flex",
        gap,
        alignItems: align,
        justifyContent: justify,
        flexWrap: wrap ? "wrap" : undefined,
        ...style,
      }}
    >
      {children}
    </div>
  );
}

// ── Token reference ───────────────────────────────────────────────────────────

/** The canonical theme CSS-variable strings, for the rare inline-style case. Use
 *  these instead of hand-writing `var(--color-…)` so extensions can't drift onto
 *  names that don't exist (some did, e.g. `--color-text` / `--color-text-tertiary`). */
/** Core's names for the colour labels, as the Library's label menu shows them. */
export const labelNames = {
  red: "Red",
  yellow: "Yellow",
  green: "Green",
  blue: "Blue",
  purple: "Purple",
} as const;

export const tokens = {
  surface0: "var(--color-surface-0)",
  surface1: "var(--color-surface-1)",
  surface2: "var(--color-surface-2)",
  surface3: "var(--color-surface-3)",
  surface4: "var(--color-surface-4)",
  border: "var(--color-border)",
  borderSubtle: "var(--color-border-subtle)",
  textPrimary: "var(--color-text-primary)",
  textSecondary: "var(--color-text-secondary)",
  textMuted: "var(--color-text-muted)",
  accent: "var(--color-accent)",
  accentHover: "var(--color-accent-hover)",
  sliderFill: "var(--color-slider-fill)",
  rating: "var(--color-rating)",
  labelRed: "var(--color-label-red)",
  labelYellow: "var(--color-label-yellow)",
  labelGreen: "var(--color-label-green)",
  labelBlue: "var(--color-label-blue)",
  labelPurple: "var(--color-label-purple)",
  white: "var(--color-white)",
  fontMono: "var(--font-mono)",
  fontCode: "var(--font-code)",
  text2xs: "var(--sl-text-2xs)",
  textXs: "var(--sl-text-xs)",
  textSm: "var(--sl-text-sm)",
  headingCase: "var(--sl-heading-case)",
  headingTracking: "var(--sl-heading-tracking)",
  shadowMenu: "var(--shadow-menu)",
  shadowOverlay: "var(--shadow-overlay)",
  scrim: "var(--color-scrim)",
  warning: "var(--color-warning)",
  danger: "var(--color-danger)",
  rowSelected: "var(--sl-row-selected)",
} as const;

// Every other token is a colour. Tracking stays raw: an `em` computed on the
// probe would be relative to the probe's font, not the caller's.
const RESOLVE_AS: Partial<Record<keyof UITokens, ResolveAs>> = {
  fontMono: "raw",
  fontCode: "raw",
  text2xs: "font-size",
  textXs: "font-size",
  textSm: "font-size",
  headingCase: "raw",
  headingTracking: "raw",
  shadowMenu: "box-shadow",
  shadowOverlay: "box-shadow",
};

export function resolveTokens(el?: Element): ResolvedTokens {
  const doc = el?.ownerDocument ?? document;
  const text = el ?? doc.body ?? doc.documentElement;
  return {
    ...resolveCssVars(tokens, (key) => RESOLVE_AS[key] ?? "color", el),
    fontFamily: (doc.defaultView ?? window).getComputedStyle(text).fontFamily,
  };
}

const resolvedTokenStore = createRootStyleStore(() => resolveTokens());

export function useResolvedTokens(): ResolvedTokens {
  return useSyncExternalStore(resolvedTokenStore.subscribe, resolvedTokenStore.getSnapshot);
}

/** The whole kit, as handed to extensions via api.ui. */
export const uiKit = {
  Button,
  StatusButton,
  ToolbarButton,
  PickerButton,
  Select,
  TextInput,
  KeywordInput,
  NumberInput,
  TextArea,
  Toggle,
  Checkbox,
  SegmentedControl,
  Tabs,
  ColourSwatches,
  ColourSwatchPicker,
  ColourMark,
  Field,
  Section,
  Card,
  Badge,
  Text,
  Callout,
  List,
  ListRow,
  ListGroup,
  ProgressBar,
  LoadingDots,
  Skeleton,
  useDelayedFlag,
  Stack,
  Row,
  tokens,
  labelNames,
  useResolvedTokens,
  resolveTokens,
};
