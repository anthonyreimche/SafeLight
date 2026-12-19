// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The compact colour control, handed to extensions as
// api.ui.ColourSwatchPicker: a small swatch that shows a hex colour at its own
// opacity over a checkerboard and opens ColourField's picker parts in a
// popover (a hue-by-saturation area, a lightness bar, an opacity bar with
// `alpha`, and a hex field). It speaks hex both ways and sends nothing until
// the person moves the colour, so a value it shows comes back as it was.

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import type { ColourSwatchPickerProps } from "@/extensions/api/components";
import { useT } from "@/i18n";
import { cssRgb, hslToRgb, rgbToHsl, toHex, type Hsl, type Rgb } from "@/ui/colour-field-math";
import { trackGradients } from "@/ui/track-gradients";
import { ColourBar, keyStep, useDrag } from "./ColourField";
import { Popover } from "./Popover";

interface Hsla extends Hsl {
  /** Percent, 0 to 100. */
  alpha: number;
}

/** The checkerboard a translucent colour is seen over. */
const CHECKER =
  "conic-gradient(var(--color-text-muted) 25%, var(--color-surface-2) 0 50%, var(--color-text-muted) 0 75%, var(--color-surface-2) 0) 0 0 / 8px 8px";

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** The hue-by-saturation area, in full colour whatever the colour chosen, so a
 *  grey or white still shows every hue to aim at. */
const AREA = `linear-gradient(to bottom, transparent, ${cssRgb(hslToRgb(0, 0, 50))}), ${trackGradients.hue({ saturation: 100, lightness: 50 })}`;

/** `#rgb`, `#rgba`, `#rrggbb` or `#rrggbbaa`, the `#` optional; the alpha
 *  forms only `withAlpha`. Alpha is 0 to 1. */
function readHex(text: string, withAlpha: boolean): { rgb: Rgb; alpha: number } | null {
  const m = /^#?([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(text.trim());
  if (!m) return null;
  const digits = m[1].length <= 4 ? [...m[1]].map((c) => c + c).join("") : m[1];
  if (digits.length === 8 && !withAlpha) return null;
  const [r, g, b, a = 255] = (digits.match(/../g) ?? []).map((p) => parseInt(p, 16));
  return { rgb: [r / 255, g / 255, b / 255], alpha: a / 255 };
}

function hexOf(c: Hsla, withAlpha: boolean): string {
  const rgb = toHex(hslToRgb(c.hue, c.saturation, c.lightness));
  const byte = Math.round((clamp(c.alpha, 0, 100) * 255) / 100);
  return withAlpha && byte < 255 ? `${rgb}${byte.toString(16).padStart(2, "0")}` : rgb;
}

function colourOf(value: string, withAlpha: boolean): Hsla {
  const read = readHex(value, true) ?? { rgb: [0, 0, 0] as const, alpha: 1 };
  return { ...rgbToHsl(read.rgb), alpha: withAlpha ? read.alpha * 100 : 100 };
}

/** A hex value as this control writes it, to tell its own writes from the
 *  caller's. */
function canonical(value: string, withAlpha: boolean): string {
  return readHex(value, true) ? hexOf(colourOf(value, withAlpha), withAlpha) : value;
}

/** A small swatch that opens a colour picker in a popover. Needs Safelight
 *  3.2.10. */
export function ColourSwatchPicker(props: ColourSwatchPickerProps) {
  const { value, label, alpha = false, title, disabled = false } = props;
  const t = useT();
  const [open, setOpen] = useState(false);
  const [colour, setColour] = useState(() => colourOf(value, alpha));
  const anchorRef = useRef<HTMLButtonElement>(null);
  const latest = useRef(props);
  latest.current = props;
  // The hex this control last sent: the value coming back as it doesn't move
  // the picker, which keeps a grey's hue while its lightness changes.
  const sent = useRef<string | null>(null);

  useEffect(() => {
    if (canonical(value, alpha) !== sent.current) setColour(colourOf(value, alpha));
  }, [value, alpha]);

  const emit = (next: Hsla) => {
    setColour(next);
    const hex = hexOf(next, alpha);
    sent.current = hex;
    latest.current.onChange(hex);
  };
  const commit = () => latest.current.onCommit?.();

  const { hue, saturation: s, lightness: l } = colour;
  const rgb = hslToRgb(hue, s, l);
  const bytes = rgb.map((v) => Math.round(v * 255)).join(", ");
  const opacity = Math.round(clamp(colour.alpha, 0, 100) * 10) / 1000;

  const area = useDrag(({ x, y }) => emit({ ...colour, hue: x * 360, saturation: (1 - y) * 100 }), commit);
  const stepKeys = (apply: (d: { x: number; y: number }) => Hsla) => (e: KeyboardEvent) => {
    const d = keyStep(e);
    if (!d) return;
    e.preventDefault();
    emit(apply(d));
    commit();
  };

  const shownHex = hexOf(colour, alpha);
  const [hexText, setHexText] = useState(shownHex);
  const editingHex = useRef(false);
  useEffect(() => {
    if (!editingHex.current) setHexText(shownHex);
  }, [shownHex]);

  const takeHex = () => {
    editingHex.current = false;
    const read = readHex(hexText, alpha);
    const next = read ? { ...rgbToHsl(read.rgb), alpha: read.alpha * 100 } : null;
    if (!next || hexOf(next, alpha) === shownHex) {
      setHexText(shownHex);
      return;
    }
    emit(next);
    commit();
  };

  return (
    <>
      <button
        ref={anchorRef}
        type="button"
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={open}
        title={title ?? t("colour.choose", { name: label })}
        disabled={disabled}
        className="sl-colour-swatch-picker group relative h-5 w-6 shrink-0 cursor-pointer rounded disabled:cursor-default disabled:opacity-50"
        style={{ background: CHECKER }}
        onClick={() => setOpen((o) => !o)}
      >
        <span
          aria-hidden="true"
          className="sl-colour-swatch-fill absolute inset-0 rounded ring-1 ring-inset ring-black/15 group-hover:ring-text-muted"
          style={{ backgroundColor: `rgba(${bytes}, ${opacity})` }}
        />
      </button>
      <Popover open={open} onClose={() => setOpen(false)} ariaLabel={label} anchor={anchorRef} width={200}>
        <div className="sl-colour-picker flex flex-col gap-1.5">
          <div
            role="slider"
            tabIndex={0}
            aria-label={t("colour.area", { name: label })}
            aria-valuemin={0}
            aria-valuemax={360}
            aria-valuenow={Math.round(hue)}
            aria-valuetext={t("colour.area.value", { hue: Math.round(hue), saturation: Math.round(s) })}
            className="sl-colour-area relative h-24 w-full cursor-crosshair touch-none rounded ring-1 ring-inset ring-black/15"
            style={{
              background: AREA,
            }}
            {...area}
            onKeyDown={stepKeys((d) => ({ ...colour, hue: clamp(hue + d.x, 0, 360), saturation: clamp(s + d.y, 0, 100) }))}
          >
            <span
              className="sl-colour-marker pointer-events-none absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-text-primary ring-1 ring-surface-0"
              style={{ left: `${(hue / 360) * 100}%`, top: `${100 - s}%` }}
            />
          </div>
          <ColourBar
            name={t("colour.lightness", { name: label })}
            value={l}
            max={100}
            defaultValue={50}
            background={trackGradients.lightness(hue, { saturation: s, toRgb: hslToRgb })}
            onChange={(lightness) => emit({ ...colour, lightness })}
            onCommit={commit}
          />
          {alpha && (
            <ColourBar
              name={t("colour.opacity", { name: label })}
              value={colour.alpha}
              max={100}
              defaultValue={100}
              background={`linear-gradient(to right, rgba(${bytes}, 0), rgb(${bytes})), ${CHECKER}`}
              onChange={(a) => emit({ ...colour, alpha: a })}
              onCommit={commit}
            />
          )}
          <input
            type="text"
            aria-label={t("colour.hex", { name: label })}
            spellCheck={false}
            className="sl-colour-hex w-20 rounded border border-border bg-surface-2 px-1.5 py-0.5 font-code text-[11px] text-text-primary"
            value={hexText}
            onFocus={() => (editingHex.current = true)}
            onChange={(e) => setHexText(e.currentTarget.value)}
            onBlur={takeHex}
            onKeyDown={(e) => {
              if (e.key === "Enter") takeHex();
            }}
          />
        </div>
      </Popover>
    </>
  );
}
