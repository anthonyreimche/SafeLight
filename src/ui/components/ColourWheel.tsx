// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The shared colour wheel, handed to extensions as api.components.ColourWheel:
// a hue and saturation disc with a puck, its hue and saturation fields, and an
// optional level slider under it (a colour grade's brightness, say). The disc
// is drawn as core's colour bars are, through the extension's colour model, and
// the puck is a gradient slider's marker, so the theme and input styling shape
// it. Its pointer maths and click rules came from Colour Grading's wheels.

import { useEffect, useLayoutEffect, useRef, useState, type FocusEvent, type KeyboardEvent, type PointerEvent } from "react";
import { resolveCursorCss, useCursorStore } from "@/state/cursor-store";
import { cssRgb, hslToRgb, type Rgb } from "@/ui/colour-field-math";
import { parseDecimal } from "@/ui/parse-decimal";
import { Slider } from "./Slider";
import { useT } from "@/i18n";

/** A wheel's place: hue in degrees, 0 to 360, saturation in percent. */
export interface ColourWheelValue {
  hue: number;
  saturation: number;
}

/** A slider under the wheel. Needs Safelight 3.2.10. */
export interface ColourWheelLevel {
  /** Its name after the wheel's, for the tooltip and screen readers:
   *  "brightness" names a Shadows wheel's slider "Shadows brightness". */
  label: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  /** Double-clicking the track resets to this. */
  defaultValue?: number;
  onChange(value: number): void;
  onCommit?(): void;
}

export interface ColourWheelProps {
  /** Shown over the wheel, and names its disc, fields and slider, such as
   *  "Shadows". */
  label: string;
  /** Degrees, 0 to 360: 0 points right and hue runs clockwise, 90 down. */
  hue: number;
  /** Percent, 0 at the centre to 100 at the rim. */
  saturation: number;
  /** Live while a drag lasts, and once for each key or typed value. */
  onChange(value: ColourWheelValue): void;
  /** A gesture ended: commit one undo step. A click waits a double-click's
   *  time first, so the double-click's reset stands as one step in its
   *  place; a key press, the pointer leaving the wheel or another wheel's
   *  press ends the wait at once. */
  onCommit?(): void;
  /** Where a double-click puts the puck. The centre by default. */
  defaultValue?: ColourWheelValue;
  /** The lightness, in percent, the disc's colours are drawn at. Default 50. */
  lightness?: number;
  /** The colour to show for hue, saturation and lightness, display sRGB 0 to
   *  1, as ColourField takes it. Default: HSL. */
  toRgb?(hue: number, saturation: number, lightness: number): Rgb;
  /** A slider under the wheel, such as its brightness. */
  level?: ColourWheelLevel;
  /** The widest the disc draws, in CSS px. It fills its column by default,
   *  and shrinks with a narrower one either way. */
  maxSize?: number;
  /** Leave out the hue and saturation fields. */
  hideValue?: boolean;
  /** Tooltip on the wheel's label. The disc keeps its own gesture hint, and
   *  each field names itself. */
  title?: string;
}

/** CSS px between the disc's rim and its box, for the rim's ring. */
const GUTTER = 3;
/** How far the puck moves for the pointer's travel with Shift held. */
const FINE = 0.25;
/** Pointer travel, in px, past which a press is a drag, not a click. */
const CLICK_SLOP = 3;
/** How long a click waits for a second one before it becomes an undo step:
 *  Windows' default double-click time. Any commit drops the redo steps, so
 *  the first click of a double-click must never commit. */
const DOUBLE_CLICK_MS = 500;
/** How many hues the disc's ring of colours is drawn from, ends included. */
const HUE_STOPS = 25;

/** The class a colour wheel's or colour plane's puck wears, beside a gradient
 *  slider's marker class: index.css makes it round. */
export const PUCK = "sl-slider-marker sl-colour-wheel-puck pointer-events-none absolute -translate-x-1/2 -translate-y-1/2";

/** Visual px per layout px: Interface scale zooms the page, and the rect is
 *  in visual px. */
export function shownScale(el: HTMLElement, rect: DOMRect): number {
  return el.offsetWidth > 0 ? rect.width / el.offsetWidth : 1;
}

const wrapHue = (h: number) => ((h % 360) + 360) % 360;
const clampSat = (s: number) => Math.max(0, Math.min(100, s));

/** The disc: the hues round the rim at full saturation, blending to the
 *  model's grey at the centre, as ColourField's area blends its hue bar. */
function discBackground(lightness: number, toRgb: (h: number, s: number, l: number) => Rgb): string {
  const hues = Array.from({ length: HUE_STOPS }, (_, i) => cssRgb(toRgb((360 * i) / (HUE_STOPS - 1), 100, lightness)));
  return `radial-gradient(closest-side, ${cssRgb(toRgb(0, 0, lightness))}, transparent), conic-gradient(from 90deg, ${hues.join(", ")})`;
}

// ── The one click, on any wheel, still waiting to become an undo step ──

interface WaitingClick {
  owner: object;
  commit(): void;
  timer: ReturnType<typeof setTimeout> | null;
}

let waiting: WaitingClick | null = null;

function stopWaiting(): WaitingClick | null {
  const w = waiting;
  if (!w) return null;
  if (w.timer) clearTimeout(w.timer);
  window.removeEventListener("keydown", endWaiting, true);
  waiting = null;
  return w;
}

function endWaiting(): void {
  stopWaiting()?.commit();
}

function holdClick(owner: object, commit: () => void): void {
  endWaiting();
  waiting = { owner, commit, timer: setTimeout(endWaiting, DOUBLE_CLICK_MS) };
  // Ahead of the app's shortcuts, so Ctrl+Z undoes the click itself rather
  // than throwing it away with the step before it.
  window.addEventListener("keydown", endWaiting, true);
}

function pauseWaiting(): void {
  if (waiting?.timer) clearTimeout(waiting.timer);
  if (waiting) waiting.timer = null;
}

function resumeWaiting(): void {
  if (waiting && !waiting.timer) waiting.timer = setTimeout(endWaiting, DOUBLE_CLICK_MS);
}

/** Forgets `owner`'s waiting click, which its double-click replaces; another
 *  wheel's is committed instead. */
function dropWaiting(owner: object): void {
  if (waiting?.owner === owner) stopWaiting();
  else endWaiting();
}

// ── Value fields ──

interface ValueFieldProps {
  name: string;
  shown: number;
  onEdit(): void;
  onType(n: number): void;
  onRevert(): void;
  onDone(): void;
}

/** A compact slider's value field: the text while it is typed, Enter to take
 *  it, Escape to put the value back. */
function ValueField({ name, shown, onEdit, onType, onRevert, onDone }: ValueFieldProps) {
  const [editing, setEditing] = useState<string | null>(null);
  const fieldRef = useRef<HTMLInputElement>(null);
  const startedEditing = editing !== null;
  useEffect(() => {
    if (startedEditing) fieldRef.current?.select();
  }, [startedEditing]);
  return (
    <input
      ref={fieldRef}
      type="text"
      inputMode="decimal"
      data-own-escape=""
      aria-label={name}
      title={name}
      value={editing ?? String(shown)}
      onFocus={() => {
        onEdit();
        setEditing(String(shown));
      }}
      onChange={(e) => {
        setEditing(e.target.value);
        const n = parseDecimal(e.target.value);
        if (Number.isFinite(n)) onType(n);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        else if (e.key === "Escape") {
          e.stopPropagation();
          onRevert();
          e.currentTarget.blur();
        }
      }}
      onBlur={() => {
        setEditing(null);
        onDone();
      }}
      className="sl-slider-value w-[calc(32em/10)] shrink-0 rounded bg-transparent px-1 text-center text-[10px] tabular-nums text-text-secondary outline-none focus:bg-surface-2 focus:text-text-primary"
    />
  );
}

// ── The wheel ──

interface Press {
  x: number;
  y: number;
  moved: boolean;
  /** Its click count is known and its first click has acted. */
  begun: boolean;
  /** The second click or later of a multi-click: it sets nothing unless it
   *  turns into a drag. */
  repeat: boolean;
}

interface Anchor {
  x: number;
  y: number;
  vx: number;
  vy: number;
  shift: boolean;
}

/** A hue and saturation wheel. Drag or click to set the colour, with Shift
 *  for fine control; double-click to reset; the arrows step hue (Left and
 *  Right) and saturation (Up and Down), 10 with Shift. Needs Safelight 3.2.10. */
export function ColourWheel(props: ColourWheelProps) {
  const { label, hue, saturation, lightness = 50, level, maxSize, hideValue = false, title } = props;
  const t = useT();
  const toRgb = props.toRgb ?? hslToRgb;
  const latest = useRef(props);
  useLayoutEffect(() => {
    latest.current = props;
  });
  const [owner] = useState(() => ({}));
  const press = useRef<Press | null>(null);
  const anchor = useRef<Anchor | null>(null);
  const lastPressMoved = useRef(false);
  const typed = useRef(false);
  /** The value as a field took the focus, for Escape to put back. */
  const typedFrom = useRef<ColourWheelValue | null>(null);
  const keyed = useRef(false);
  useCursorStore((s) => s.cursors.crosshair);

  useEffect(
    () => () => {
      if (waiting?.owner === owner) endWaiting();
    },
    [owner],
  );

  const commit = () => latest.current.onCommit?.();
  /** Every edit first makes a waiting click its own step. */
  const change = (v: ColourWheelValue) => {
    if (waiting) endWaiting();
    latest.current.onChange(v);
  };

  const geometry = (el: HTMLElement) => {
    const rect = el.getBoundingClientRect();
    return {
      cx: rect.left + rect.width / 2,
      cy: rect.top + rect.height / 2,
      radius: Math.max(1, rect.width / 2 - GUTTER * shownScale(el, rect)),
    };
  };

  /** The pointer, in visual px from the centre. */
  const fromCentre = (e: PointerEvent<HTMLDivElement>) => {
    const g = geometry(e.currentTarget);
    return { x: e.clientX - g.cx, y: e.clientY - g.cy, radius: g.radius };
  };

  const valueVec = (radius: number) => {
    const { hue: h, saturation: s } = latest.current;
    const a = (h * Math.PI) / 180;
    const r = (s / 100) * radius;
    return { vx: Math.cos(a) * r, vy: Math.sin(a) * r };
  };

  const applyVec = (vx: number, vy: number, radius: number) =>
    change({
      hue: ((Math.atan2(vy, vx) * 180) / Math.PI + 360) % 360,
      saturation: Math.min(Math.sqrt(vx * vx + vy * vy) / radius, 1) * 100,
    });

  // A press starts once its click count is known. A first click commits a
  // typed value as its own step, then sets the colour under the pointer; the
  // double-click it may begin decides its step.
  const begin = (count: number, radius: number) => {
    const p = press.current;
    if (!p || p.begun) return;
    p.begun = true;
    p.repeat = count >= 2;
    if (p.repeat) {
      pauseWaiting();
      return;
    }
    if (typed.current) {
      typed.current = false;
      commit();
    }
    if (!anchor.current?.shift) applyVec(p.x, p.y, radius);
  };

  const radiusOf = (el: HTMLElement) => geometry(el).radius;

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const { x, y, radius } = fromCentre(e);
    anchor.current = { x, y, ...valueVec(radius), shift: e.shiftKey };
    press.current = { x, y, moved: false, begun: false, repeat: false };
    // Chromium's pointer events carry no click count (detail 0); the mousedown
    // right after a mouse or pen press does. Touch sends its mousedown only
    // after the tap, so a tap is always a first click.
    if (e.pointerType === "touch") begin(1, radius);
  };

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const p = press.current;
    const a = anchor.current;
    if (!p || !a) return;
    const { x, y, radius } = fromCentre(e);
    if (!p.begun) begin(1, radius);
    if (!p.moved && Math.hypot(x - p.x, y - p.y) > CLICK_SLOP) {
      p.moved = true;
      p.repeat = false;
    }
    if (p.repeat) return;
    if (e.shiftKey !== a.shift) {
      Object.assign(a, { x, y, ...valueVec(radius), shift: e.shiftKey });
    }
    if (e.shiftKey) applyVec(a.vx + (x - a.x) * FINE, a.vy + (y - a.y) * FINE, radius);
    else applyVec(x, y, radius);
  };

  const onPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    const p = press.current;
    if (!p) return;
    if (!p.begun) begin(1, radiusOf(e.currentTarget));
    press.current = null;
    anchor.current = null;
    lastPressMoved.current = p.moved;
    // A drag's step is an edit of its own and stays, even when a quick click
    // after it makes a double-click.
    if (p.repeat) resumeWaiting();
    else if (p.moved) commit();
    else holdClick(owner, commit);
  };

  const onDoubleClick = () => {
    if (lastPressMoved.current) return;
    dropWaiting(owner);
    latest.current.onChange(latest.current.defaultValue ?? { hue: 0, saturation: 0 });
    commit();
  };

  const commitKeys = () => {
    if (!keyed.current) return;
    keyed.current = false;
    commit();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const n = e.shiftKey ? 10 : 1;
    const { hue: h, saturation: s } = latest.current;
    const next =
      e.key === "ArrowRight" ? { hue: wrapHue(h + n), saturation: s }
      : e.key === "ArrowLeft" ? { hue: wrapHue(h - n), saturation: s }
      : e.key === "ArrowUp" ? { hue: h, saturation: clampSat(s + n) }
      : e.key === "ArrowDown" ? { hue: h, saturation: clampSat(s - n) }
      : null;
    if (!next) return;
    e.preventDefault();
    keyed.current = true;
    change(next);
  };

  const onBlur = (e: FocusEvent<HTMLDivElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget)) commitKeys();
  };

  const typedChange = (v: ColourWheelValue) => {
    typed.current = true;
    change(v);
  };

  const typedDone = () => {
    if (!typed.current) return;
    typed.current = false;
    commit();
  };

  const typedEdit = () => {
    typedFrom.current = { hue: latest.current.hue, saturation: latest.current.saturation };
  };

  const typedRevert = () => {
    const from = typedFrom.current;
    if (!typed.current || !from) return;
    typed.current = false;
    latest.current.onChange(from);
  };

  const a = (hue * Math.PI) / 180;
  const along = (v: number) => `calc(50% + (50% - ${GUTTER}px) * ${v})`;

  return (
    <div className="sl-colour-wheel flex w-full min-w-0 flex-col items-center gap-1">
      {label !== "" && (
        <span className="sl-colour-wheel-label text-[10px] text-text-muted" title={title}>
          {label}
        </span>
      )}
      <div
        role="slider"
        tabIndex={0}
        aria-label={t("colourWheel.disc", { label })}
        aria-valuemin={0}
        aria-valuemax={360}
        aria-valuenow={Math.round(hue) % 360}
        aria-valuetext={`Hue ${Math.round(hue) % 360}°, saturation ${Math.round(saturation)}%`}
        data-keyboard-capture=""
        title={t("colourWheel.gestures")}
        className="sl-colour-wheel-disc relative aspect-square w-full touch-none select-none rounded-full"
        style={{ maxWidth: maxSize, cursor: resolveCursorCss("crosshair") }}
        onPointerDown={onPointerDown}
        onMouseDown={(e) => begin(e.detail, radiusOf(e.currentTarget))}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onPointerLeave={() => {
          if (!press.current && waiting?.owner === owner) endWaiting();
        }}
        onDoubleClick={onDoubleClick}
        onKeyDown={onKeyDown}
        onKeyUp={(e) => {
          if (e.key.startsWith("Arrow")) commitKeys();
        }}
        onBlur={onBlur}
      >
        <div
          aria-hidden="true"
          className="sl-colour-wheel-face absolute rounded-full ring-1 ring-inset ring-black/15"
          style={{ inset: GUTTER, background: discBackground(lightness, toRgb) }}
        />
        <span
          aria-hidden="true"
          className={PUCK}
          style={{
            left: along((saturation / 100) * Math.cos(a)),
            top: along((saturation / 100) * Math.sin(a)),
          }}
        />
      </div>
      {!hideValue && (
        <div className="sl-colour-wheel-values flex items-center justify-center gap-1 text-[10px] tabular-nums text-text-muted">
          <ValueField
            name={t("colourWheel.hue", { label })}
            shown={Math.round(hue) % 360}
            onType={(n) => typedChange({ hue: wrapHue(n), saturation: latest.current.saturation })}
            onEdit={typedEdit}
            onRevert={typedRevert}
            onDone={typedDone}
          />
          <span>°</span>
          <ValueField
            name={t("colourWheel.saturation", { label })}
            shown={Math.round(saturation)}
            onType={(n) => typedChange({ hue: latest.current.hue, saturation: clampSat(n) })}
            onEdit={typedEdit}
            onRevert={typedRevert}
            onDone={typedDone}
          />
          <span>%</span>
        </div>
      )}
      {level && (
        <div className="w-full">
          <Slider
            label=""
            ariaLabel={t("colourWheel.level", { label, level: level.label })}
            title={t("colourWheel.level", { label, level: level.label })}
            compact
            value={level.value}
            min={level.min}
            max={level.max}
            step={level.step}
            defaultValue={level.defaultValue}
            onChange={(v) => {
              if (waiting) endWaiting();
              latest.current.level?.onChange(v);
            }}
            onCommit={() => latest.current.level?.onCommit?.()}
          />
        </div>
      )}
    </div>
  );
}
