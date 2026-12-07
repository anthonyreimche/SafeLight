// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { memo, type ReactNode, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { useRegistry } from "@/extensions/registry";
import { useShallow } from "zustand/react/shallow";
import { useSettings } from "@/state/settings-store";
import { useDevelopStore } from "@/state/develop-store";
import { DISCRETE_WINDOW_MS, EASE_OUT, MOTION_FAST_MS, recentDiscreteChange } from "@/ui/motion";
import { parseDecimal } from "@/ui/parse-decimal";
import { textWidth, useFontsVersion } from "@/ui/text-width";
import { useLabelColumn, useLabelColumnStyle } from "./SliderLabelColumn";

interface SliderProps {
  label: string;
  /** What the label shows in place of its text, such as a search highlight.
   *  The accessible name stays `label`. */
  labelNode?: ReactNode;
  /** Accessible name when `label` is intentionally empty (e.g. compact colour-
   *  wheel / grid-size sliders that show no visible label). */
  ariaLabel?: string;
  /** Slider-icon contribution id (e.g. "core.exposure"); themes/extensions
   *  may register an SVG for it. Renders nothing if unregistered. */
  icon?: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  defaultValue?: number; // double-clicking the track resets to this
  hideValue?: boolean; // hide the editable numeric field
  compact?: boolean; // narrow label + value, for tight columns (e.g. colour wheels)
  // CSS background for the track (e.g. a hue/lightness gradient, see
  // track-gradients.ts), drawn only with Preferences ▸ Interface ▸ Colour in
  // slider tracks on. Then it takes the filled bar's place on the same track.
  trackBackground?: string;
  // Core's colour pickers: the track's colour is the value being chosen, so it
  // shows whatever that preference says.
  colourIsValue?: boolean;
  onChange: (value: number) => void;
  onCommit?: () => void;
  // Fired with `true` when a drag is held with Alt or Ctrl down (and `false`
  // when that ends), for Lightroom-style "show me the effect" previews. The
  // modifier state is tracked live, so toggling Alt/Ctrl mid-drag re-fires.
  onModifierPreview?: (active: boolean) => void;
  // Shift+double-click sets this one value automatically (a plain double-click
  // still resets). The caller makes its own undo step.
  onAuto?: () => void;
  // On the row, not the range input: the input keeps its own drag-hint title,
  // which hides this one over the track.
  title?: string;
  // Dimmed, with the track and value field disabled. The row keeps its title,
  // and the track drops its drag hint so that title shows over the track too.
  disabled?: boolean;
  // A value typed into the box may go past min and max, shown red, as
  // Exposure past +5 is. Otherwise a typed value is clamped to the track.
  allowOverRange?: boolean;
}

// Fine-control factor while Shift is held during a drag.
const FINE = 0.2;

// Shift+wheel moves this fraction of the track per notch (at least one step),
// and commits once the notches have been still this long.
const WHEEL_FRACTION = 0.01;
const WHEEL_COMMIT_MS = 400;

// Keys that actually move a focused range input's value. onKeyUp commits only
// after one of these; any other key released over a focused slider (Ctrl+Z,
// Ctrl+Y, Ctrl+Shift+Z) moved nothing worth a commit.
const VALUE_KEYS = new Set([
  "ArrowLeft",
  "ArrowRight",
  "ArrowUp",
  "ArrowDown",
  "Home",
  "End",
  "PageUp",
  "PageDown",
]);

const GLIDE = `${MOTION_FAST_MS}ms ${EASE_OUT}`;

// In em of the label's and value's own font, which Larger text raises, so both
// widen with it: 80 and 48 px at the normal 11 px, 36 and 32 px compact at 10 px.
// In a panel the label column widens to its longest label (SliderLabelColumn),
// up to half the row; past that a label is cut and its tooltip gives it in full.
// ColourField lines its label up with the same column.
export const SLIDER_LABEL_WIDTH = "w-[max(calc(80em/11),var(--sl-slider-label-column,0px))]";
export const SLIDER_VALUE_WIDTH = "w-[calc(48em/11)]";
const COMPACT_LABEL_WIDTH = "w-[calc(36em/10)]";
const COMPACT_VALUE_WIDTH = "w-[calc(32em/10)]";

// The track and knob an input-styling stylesheet reshapes. A colour track's
// veil covers it from the value on, its left margin set to the value, so the
// ramp up to the value reads as the filled bar.
const SLIDER_TRACK = "sl-slider-track h-1.5 w-full overflow-hidden rounded-full";
const SLIDER_VEIL = "sl-slider-veil h-full";
const SLIDER_THUMB = "sl-slider-thumb pointer-events-none absolute top-1/2 -translate-x-1/2 -translate-y-1/2";
const GRADIENT_THUMB = `${SLIDER_THUMB} sl-slider-marker`;

// A gesture belongs to the photo open in Develop when it began. Develop commits
// a photo's uncommitted change as it moves to the next one, so a gesture still
// going after that writes and commits nothing, or the next photo would get it.
const openPhoto = () => useDevelopStore.getState().photoId;

// A panel that subscribes to every param re-renders all its sliders on each
// tick of one. The body only re-renders for what it shows; the callbacks reach
// it through stable proxies that call the latest ones, since callers pass
// inline closures bound to a mask or key.
const SliderView = memo(function SliderView({
  hasAuto,
  label,
  labelNode,
  ariaLabel,
  icon,
  value,
  min = -100,
  max = 100,
  step = 1,
  defaultValue = 0,
  hideValue = false,
  compact = false,
  trackBackground,
  colourIsValue = false,
  title,
  disabled = false,
  allowOverRange = false,
  onChange,
  onCommit,
  onModifierPreview,
  onAuto,
}: Omit<SliderProps, "onAuto"> & { hasAuto: boolean; onAuto: () => void }) {
  const iconSvg = useRegistry((s) =>
    icon ? s.sliderIcons[icon]?.svg : undefined,
  );
  // Opt-in: a click snaps the value to the cursor instead of grabbing the
  // current value (see onPointerDown). Off keeps the default relative drag.
  const { jumpToCursor, largerText, colourTracks } = useSettings(
    useShallow((s) => ({
      jumpToCursor: s.sliderJumpToCursor,
      largerText: s.largerText,
      colourTracks: s.colourInControls,
    })),
  );
  const colour = colourIsValue || colourTracks ? trackBackground : undefined;
  const fontsVersion = useFontsVersion();
  const sliderId = useId();
  const labelRef = useRef<HTMLLabelElement>(null);
  const column = useLabelColumn();
  const sharesColumn = column !== null && !compact && label !== "";
  const columnStyle = useLabelColumnStyle();
  const [labelCut, setLabelCut] = useState(false);
  const labelCutRef = useRef(false);
  // Raw text while the numeric field is focused, so intermediate states
  // ("", "-", "1.") don't fight the controlled value.
  const [editing, setEditing] = useState<string | null>(null);
  // Local drag value drives the fill instantly (only this slider re-renders),
  // decoupled from the store update that re-renders every panel.
  const [dragValue, setDragValue] = useState<number | null>(null);

  const dragRef = useRef<{
    startX: number;
    startValue: number;
    shift: boolean;
    mod: boolean; // Alt/Ctrl held -> modifier preview active
    photoId: string | null;
  } | null>(null);
  const pendingRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const fieldRef = useRef<HTMLInputElement>(null);
  // The value as the field was focused, for Escape to put back.
  const typedFromRef = useRef<number | null>(null);
  const focusClickRef = useRef(false);
  const wheelTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wheelPhotoRef = useRef<string | null>(null);
  // When this slider last reset or reverted its own value: those writes aren't
  // noted as discrete changes, but the jump should still glide.
  const ownJumpAtRef = useRef(Number.NEGATIVE_INFINITY);
  const shownBeforeRef = useRef(value);
  const glideUntilRef = useRef(0);

  useEffect(
    () => () => {
      if (rafRef.current != null) cancelAnimationFrame(rafRef.current);
    },
    [],
  );

  // The label's one-line width, measured again only when its text or font
  // changes (largerText, fontsVersion), not on every value tick.
  const labelTextWidthRef = useRef(0);
  useLayoutEffect(() => {
    const el = labelRef.current;
    if (!el) return;
    labelTextWidthRef.current = textWidth(el, label);
    if (!sharesColumn) return;
    column.report(labelRef, labelTextWidthRef.current);
    return () => column.report(labelRef, null);
  }, [label, column, sharesColumn, largerText, fontsVersion]);

  // Cut short once the column, or the row it may take half of, is narrower.
  useLayoutEffect(() => {
    const el = labelRef.current;
    if (!el) return;
    // A set to the same value can still cost a render.
    const check = () => {
      const cut = labelTextWidthRef.current > el.clientWidth + 0.5;
      if (cut !== labelCutRef.current) setLabelCut((labelCutRef.current = cut));
    };
    check();
    const resize = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(check);
    resize?.observe(el);
    return () => resize?.disconnect();
  }, [label, largerText, fontsVersion, columnStyle]);

  // Focusing the field swaps the shown "+25" for the raw "25", which moves the
  // caret; select once that text is in, so typing replaces the whole value.
  const startedEditing = editing !== null;
  useEffect(() => {
    if (startedEditing) fieldRef.current?.select();
  }, [startedEditing]);

  // The wheel listener reads the latest props through a ref, so it is added
  // once and stays non-passive (React's onWheel is passive and can't stop the
  // panel scrolling).
  const wheelRef = useRef<(e: WheelEvent) => void>(() => {});
  const commitRef = useRef(onCommit);
  commitRef.current = onCommit;
  wheelRef.current = (e: WheelEvent) => {
    if (!e.shiftKey || disabled) return;
    // Shift turns the wheel horizontal on some systems.
    const delta = e.deltaY || e.deltaX;
    if (delta === 0) return;
    e.preventDefault();
    const notch = Math.max(step, (max - min) * WHEEL_FRACTION);
    onChange(snap(value + (delta < 0 ? notch : -notch)));
    if (wheelTimerRef.current != null) clearTimeout(wheelTimerRef.current);
    wheelPhotoRef.current = openPhoto();
    wheelTimerRef.current = setTimeout(() => {
      wheelTimerRef.current = null;
      if (wheelPhotoRef.current === openPhoto()) commitRef.current?.();
    }, WHEEL_COMMIT_MS);
  };

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => wheelRef.current(e);
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      el.removeEventListener("wheel", onWheel);
      // A commit still waiting on the wheel lands rather than being lost.
      if (wheelTimerRef.current != null) {
        clearTimeout(wheelTimerRef.current);
        wheelTimerRef.current = null;
        if (wheelPhotoRef.current === openPhoto()) commitRef.current?.();
      }
    };
  }, []);

  const shown = dragValue ?? value;
  // The bar only represents the track range; a typed override past it pins full.
  const pct = Math.max(0, Math.min(100, ((shown - min) / (max - min)) * 100));
  // Only a range with a negative side has a direction for "+" to show.
  const display = shown > 0 && min < 0 ? `+${shown}` : String(shown);
  // A value outside the normal range (only reachable by typing) reads red.
  const outOfRange = shown < min || shown > max;

  // Only a jump to a known end state glides: a drag, keys, typing or a live write
  // from elsewhere must follow the input exactly. Decided here, in render, so a
  // glide costs no state or extra render; it holds for its own duration so a
  // re-render mid-glide doesn't cut it short. The global reduce-motion rule sets
  // `transition: none !important`, which beats this inline style.
  if (shown !== shownBeforeRef.current) {
    const now = performance.now();
    const jumped = recentDiscreteChange(now) || now - ownJumpAtRef.current <= DISCRETE_WINDOW_MS;
    glideUntilRef.current = dragValue === null && jumped ? now + MOTION_FAST_MS : 0;
  }
  const glide = performance.now() < glideUntilRef.current;
  useLayoutEffect(() => {
    shownBeforeRef.current = shown;
  });

  const clamp = (v: number) => Math.min(max, Math.max(min, v));
  const toStep = (v: number) => {
    const snapped = Math.round((v - min) / step) * step + min;
    const decimals = (String(step).split(".")[1] ?? "").length;
    return Number(snapped.toFixed(decimals));
  };
  const snap = (v: number) => toStep(clamp(v));

  // Coalesce store updates to one per animation frame: a fast drag shouldn't
  // re-render every develop panel on every pointer event.
  const queueChange = (v: number) => {
    pendingRef.current = v;
    if (rafRef.current == null) {
      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = null;
        if (pendingRef.current != null) {
          if (dragRef.current?.photoId === openPhoto()) onChange(pendingRef.current);
          pendingRef.current = null;
        }
      });
    }
  };

  const flushPending = (apply: boolean) => {
    if (rafRef.current != null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (pendingRef.current != null) {
      if (apply) onChange(pendingRef.current);
      pendingRef.current = null;
    }
  };

  const reset = () => {
    ownJumpAtRef.current = performance.now();
    onChange(defaultValue);
    onCommit?.();
  };

  const onText = (raw: string) => {
    setEditing(raw);
    const n = parseDecimal(raw);
    // Typed values land on the step, so the edit holds what the box shows once
    // it leaves the field.
    if (Number.isFinite(n)) onChange(allowOverRange ? toStep(n) : snap(n));
  };

  const onPointerDown = (e: React.PointerEvent<HTMLInputElement>) => {
    // Chromium dispatches pointer events to disabled form controls.
    if (e.button !== 0 || disabled) return;
    e.preventDefault(); // take over from native position-to-value mapping
    e.currentTarget.focus();
    e.currentTarget.setPointerCapture(e.pointerId);
    const mod = e.altKey || e.ctrlKey;
    // Default drag anchors at the current value (movement alone changes it).
    // Jump-to-cursor anchors at the value under the pointer so the click snaps
    // there first. Either way onPointerMove drags relative to this anchor — and
    // its slope equals the absolute clientX→value mapping, so a seeded anchor
    // turns into correct absolute tracking with no other change. The fraction
    // (clientX − left)/width is zoom-invariant: all three are visual-space, so
    // the Interface-scale body-zoom factor cancels (unlike layout-space hits).
    let startValue = value;
    if (jumpToCursor) {
      const rect = e.currentTarget.getBoundingClientRect();
      if (rect.width > 0) {
        const frac = (e.clientX - rect.left) / rect.width;
        startValue = snap(min + frac * (max - min));
      }
    }
    dragRef.current = {
      startX: e.clientX,
      startValue,
      shift: e.shiftKey,
      mod,
      photoId: openPhoto(),
    };
    setDragValue(startValue);
    // A click that lands on a new value commits it even without a drag; endDrag
    // flushes the queued change and fires onCommit on pointer-up.
    if (startValue !== value) queueChange(startValue);
    if (mod) onModifierPreview?.(true);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLInputElement>) => {
    const d = dragRef.current;
    if (!d) return;
    if (d.photoId !== openPhoto()) {
      endDrag();
      return;
    }
    const width = e.currentTarget.getBoundingClientRect().width;
    if (width <= 0) return;
    // Re-anchor when Shift toggles mid-drag so sensitivity changes smoothly.
    if (e.shiftKey !== d.shift) {
      d.startX = e.clientX;
      d.startValue = dragValue ?? value;
      d.shift = e.shiftKey;
    }
    // Toggling Alt/Ctrl mid-drag flips the effect preview on/off.
    const mod = e.altKey || e.ctrlKey;
    if (mod !== d.mod) {
      d.mod = mod;
      onModifierPreview?.(mod);
    }
    const valuePerPx = ((max - min) / width) * (e.shiftKey ? FINE : 1);
    const next = snap(d.startValue + (e.clientX - d.startX) * valuePerPx);
    setDragValue(next);
    queueChange(next);
  };

  const endDrag = () => {
    const d = dragRef.current;
    if (!d) return;
    dragRef.current = null;
    const samePhoto = d.photoId === openPhoto();
    flushPending(samePhoto);
    setDragValue(null);
    if (d.mod) onModifierPreview?.(false);
    if (samePhoto) onCommit?.();
  };

  return (
    <div className={`flex items-center gap-2 py-0.5 ${disabled ? "opacity-45" : ""}`} title={title}>
      {iconSvg && (
        <span
          className="h-3 w-3 shrink-0 text-text-muted [&_svg]:h-full [&_svg]:w-full"
          dangerouslySetInnerHTML={{ __html: iconSvg }}
        />
      )}
      {label !== "" && (
        <label
          ref={labelRef}
          htmlFor={sliderId}
          title={labelCut ? (title ? `${label}\n${title}` : label) : undefined}
          style={sharesColumn ? columnStyle : undefined}
          className={`sl-slider-label ${compact ? COMPACT_LABEL_WIDTH : SLIDER_LABEL_WIDTH} max-w-[50%] shrink-0 truncate ${compact ? "text-[10px]" : "text-[11px]"} leading-4 text-text-secondary`}
        >
          {labelNode ?? label}
        </label>
      )}
      {/* sl-slider-wrap shows a focus ring (index.css) when the range input —
          which is opacity-0, so its own outline can't show — is keyboard-focused.
          The sl-slider-* classes are styling hooks for input-styling extensions. */}
      <div
        ref={wrapRef}
        className="sl-slider-wrap relative flex h-4 min-w-0 flex-1 select-none items-center rounded"
      >
        {/* A colour takes the fill's place on the same track: the ramp up to
            the value is the filled bar, and the veil dims it past there. */}
        <div
          className={colour ? SLIDER_TRACK : `${SLIDER_TRACK} bg-surface-3`}
          style={colour ? { background: colour } : undefined}
        >
          {colour ? (
            <div
              className={SLIDER_VEIL}
              style={{ marginLeft: `${pct}%`, transition: glide ? `margin-left ${GLIDE}` : undefined }}
            />
          ) : (
            <div
              className="sl-slider-fill h-full rounded-full bg-slider-fill"
              style={{ width: `${pct}%`, transition: glide ? `width ${GLIDE}` : undefined }}
            />
          )}
        </div>
        {/* The knob exists only for extension stylesheets to show and shape;
            index.css hides it, so the filled bar alone marks the value. */}
        <span
          aria-hidden="true"
          className={colour ? GRADIENT_THUMB : SLIDER_THUMB}
          style={{ left: `${pct}%`, transition: glide ? `left ${GLIDE}` : undefined }}
        />
        <input
          id={sliderId}
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          disabled={disabled}
          aria-label={label || ariaLabel || undefined}
          onChange={(e) => onChange(Number(e.target.value))} // keyboard arrows
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          onKeyUp={(e) => {
            if (VALUE_KEYS.has(e.key)) onCommit?.();
          }}
          onDoubleClick={(e) => (e.shiftKey && hasAuto ? onAuto() : reset())}
          title={
            disabled
              ? undefined
              : `${jumpToCursor ? "Click to set · drag" : "Drag"} to adjust · hold Shift for fine control · Shift+scroll to step · double-click to reset${hasAuto ? " · Shift+double-click for auto" : ""}`
          }
          className={`absolute inset-0 h-full w-full opacity-0 ${disabled ? "cursor-default" : "cursor-pointer"}`}
        />
      </div>
      {!hideValue && (
        <input
          ref={fieldRef}
          type="text"
          inputMode="decimal"
          disabled={disabled}
          data-own-escape=""
          aria-label={`${label || ariaLabel || ""} value`.trim()}
          value={editing ?? display}
          onFocus={() => {
            typedFromRef.current = value;
            focusClickRef.current = true;
            setEditing(String(value));
          }}
          // The mouseup that ends the focusing click would collapse the
          // selection back to a caret; later clicks place the caret as usual.
          onMouseUp={(e) => {
            if (focusClickRef.current) e.preventDefault();
            focusClickRef.current = false;
          }}
          onChange={(e) => onText(e.target.value)}
          onKeyDown={(e) => {
            focusClickRef.current = false;
            if (e.key === "Enter") {
              e.currentTarget.blur();
            } else if (e.key === "Escape") {
              // Ours alone (data-own-escape keeps the global Esc handler off it);
              // stopPropagation keeps ancestors' handlers off it too.
              e.stopPropagation();
              const from = typedFromRef.current;
              typedFromRef.current = null;
              if (from !== null && from !== value) {
                ownJumpAtRef.current = performance.now();
                onChange(from);
              }
              e.currentTarget.blur();
            }
          }}
          onBlur={() => {
            setEditing(null);
            // Escape cleared this: the value went back, so there's nothing to commit.
            if (typedFromRef.current === null) return;
            typedFromRef.current = null;
            onCommit?.();
          }}
          className={`sl-slider-value ${compact ? COMPACT_VALUE_WIDTH : SLIDER_VALUE_WIDTH} shrink-0 rounded bg-transparent px-1 text-right ${compact ? "text-[10px]" : "text-[11px]"} leading-4 tabular-nums outline-none focus:bg-surface-2 ${
            outOfRange
              ? "text-label-red"
              : "text-text-secondary focus:text-text-primary"
          }`}
        />
      )}
    </div>
  );
});

export function Slider({ onChange, onCommit, onModifierPreview, onAuto, ...shown }: SliderProps) {
  const latest = useRef({ onChange, onCommit, onModifierPreview, onAuto });
  useLayoutEffect(() => {
    latest.current = { onChange, onCommit, onModifierPreview, onAuto };
  });
  const proxies = useRef({
    onChange: (v: number) => latest.current.onChange(v),
    onCommit: () => latest.current.onCommit?.(),
    onModifierPreview: (active: boolean) => latest.current.onModifierPreview?.(active),
    onAuto: () => latest.current.onAuto?.(),
  }).current;
  return <SliderView {...shown} {...proxies} hasAuto={onAuto !== undefined} />;
}
