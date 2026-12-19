// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { useEffect, useRef, useState } from "react";
import type { KeyboardEvent, MouseEvent, PointerEvent } from "react";
import type { MarkerStripProps } from "@/extensions/api/components";
import { useT } from "@/i18n";
import { useDevelopStore } from "@/state/develop-store";
import { useSettings } from "@/state/settings-store";

export type { MarkerStripProps };

/** A press this close to a handle takes the handle rather than the span. */
const GRAB_PX = 6;
const SHIFT_FACTOR = 10;

const OWN_KEYS = [
  "ArrowLeft",
  "ArrowRight",
  "ArrowUp",
  "ArrowDown",
  "Shift+ArrowLeft",
  "Shift+ArrowRight",
  "Shift+ArrowUp",
  "Shift+ArrowDown",
  "Home",
  "End",
  "PageUp",
  "PageDown",
].join(" ");

const STEP_KEYS: Record<string, number> = {
  ArrowRight: 1,
  ArrowUp: 1,
  ArrowLeft: -1,
  ArrowDown: -1,
  PageUp: SHIFT_FACTOR,
  PageDown: -SHIFT_FACTOR,
};
const VALUE_KEYS = new Set([...Object.keys(STEP_KEYS), "Home", "End"]);

// As the Slider: a gesture belongs to the photo open in Develop when it began.
const openPhoto = () => useDevelopStore.getState().photoId;

type Drag =
  | { kind: "handle"; index: number; photoId: string | null }
  | { kind: "span"; from: number; start: number[]; photoId: string | null };

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const sameValues = (a: readonly number[], b: readonly number[]) =>
  a.length === b.length && a.every((v, i) => v === b[i]);

/** gimp_handle_bar_button_press's rule: the nearest handle, and of stacked
 *  ones the later when the press is right of them, so they open towards it. */
function nearest(values: readonly number[], v: number): number {
  let index = -1;
  let best = Infinity;
  values.forEach((at, i) => {
    const dist = v - at;
    if (Math.abs(dist) < best || (Math.abs(dist) === best && dist > 0)) {
      index = i;
      best = Math.abs(dist);
    }
  });
  return index;
}

export function MarkerStrip({
  label,
  values,
  min = 0,
  max = 100,
  step = 0,
  keyStep,
  minGap,
  handleLabels,
  formatValue,
  gradient,
  backdrop,
  span,
  spanJumps = false,
  spanLabel,
  title,
  disabled = false,
  onChange,
  onCommit,
  pick,
  pressMoves = true,
  onGrab,
  handleShown,
  revealOnHover = false,
  onHandleKeyDown,
  ownKeys,
  onContextMenu,
  onWheel,
}: MarkerStripProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<Drag | null>(null);
  const valuesRef = useRef(values);
  valuesRef.current = values;
  const [hot, setHot] = useState<number | null>(null);
  const t = useT();
  const wheelRef = useRef(onWheel);
  wheelRef.current = onWheel;
  const hasWheel = onWheel !== undefined;
  const colourBand = useSettings((s) => s.colourInControls);

  // Attached natively: React's onWheel is passive and can't keep the panel
  // from scrolling.
  useEffect(() => {
    const el = rootRef.current;
    if (!el || !hasWheel) return;
    const listener = (e: WheelEvent) => wheelRef.current?.(e);
    el.addEventListener("wheel", listener, { passive: false });
    return () => el.removeEventListener("wheel", listener);
  }, [hasWheel]);

  const range = max - min;
  const pct = (v: number) => (range > 0 ? clamp(((v - min) / range) * 100, 0, 100) : 0);
  const toStep = (v: number) => {
    if (!(step > 0)) return v;
    const decimals = (String(step).split(".")[1] ?? "").length;
    return Number((Math.round((v - min) / step) * step + min).toFixed(decimals));
  };
  const bounds = (current: readonly number[], i: number): [number, number] => {
    if (minGap === undefined) return [min, max];
    const lo = i > 0 ? current[i - 1] + minGap : min;
    const hi = i < current.length - 1 ? current[i + 1] - minGap : max;
    return [Math.max(min, lo), Math.min(max, hi)];
  };
  const place = (current: readonly number[], i: number, v: number): number[] => {
    const [lo, hi] = bounds(current, i);
    const next = [...current];
    next[i] = clamp(toStep(v), lo, hi);
    return next;
  };
  const shiftSpan = (start: readonly number[], delta: number): number[] => {
    if (!span) return [...start];
    const [a, b] = span;
    const width = start[b] - start[a];
    const lo = toStep(clamp(start[a] + delta, min, max - width));
    const next = [...start];
    next[a] = lo;
    next[b] = toStep(lo + width);
    return next;
  };
  const emit = (next: number[], moved: number | "span") => {
    if (!sameValues(next, valuesRef.current)) onChange(next, moved);
  };

  const focusPart = (selector: string) =>
    trackRef.current?.querySelector<HTMLElement>(selector)?.focus({ preventScroll: true });

  const valueAt = (clientX: number): { value: number; perPx: number } | null => {
    const rect = trackRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return null;
    return {
      value: min + clamp((clientX - rect.left) / rect.width, 0, 1) * range,
      perPx: range / rect.width,
    };
  };

  const pickAt = (v: number): number | null => {
    const index = pick ? pick(v) : nearest(values, v);
    return index !== null && index >= 0 && index < values.length ? index : null;
  };

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || disabled) return;
    const at = valueAt(e.clientX);
    if (!at || values.length === 0) return;
    e.preventDefault();
    const photoId = openPhoto();
    const index = pickAt(at.value);
    const takesSpan = span !== undefined && (spanJumps || (at.value > values[span[0]] && at.value < values[span[1]]));
    if (index === null && !takesSpan) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    if (span) {
      const lo = values[span[0]];
      const hi = values[span[1]];
      const grab = GRAB_PX * at.perPx;
      const onHandle = values.some((v) => Math.abs(at.value - v) <= grab);
      if (!onHandle && at.value > lo && at.value < hi) {
        dragRef.current = { kind: "span", from: at.value, start: [...values], photoId };
        focusPart("[data-strip-span]");
        return;
      }
      if (!onHandle && spanJumps) {
        const centred = shiftSpan(values, at.value - (lo + hi) / 2);
        emit(centred, "span");
        dragRef.current = { kind: "span", from: at.value, start: centred, photoId };
        focusPart("[data-strip-span]");
        return;
      }
    }
    if (index === null) return;
    dragRef.current = { kind: "handle", index, photoId };
    setHot(index);
    onGrab?.(index);
    if (pressMoves) emit(place(values, index, at.value), index);
    focusPart(`[data-handle="${index}"]`);
  };

  const endDrag = () => {
    const d = dragRef.current;
    if (!d) return;
    dragRef.current = null;
    setHot(null);
    if (d.photoId === openPhoto()) onCommit?.();
  };

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d) {
      const at = disabled ? null : valueAt(e.clientX);
      setHot(at ? pickAt(at.value) : null);
      return;
    }
    if (d.photoId !== openPhoto()) {
      dragRef.current = null;
      return;
    }
    const at = valueAt(e.clientX);
    if (!at) return;
    if (d.kind === "span") emit(shiftSpan(d.start, at.value - d.from), "span");
    else emit(place(valuesRef.current, d.index, at.value), d.index);
  };

  const unit = keyStep ?? (step > 0 ? step : range / 100);
  const keyDelta = (e: KeyboardEvent) => (STEP_KEYS[e.key] ?? 0) * unit * (e.shiftKey ? SHIFT_FACTOR : 1);
  const commitKey = (e: KeyboardEvent) => {
    if (!disabled && VALUE_KEYS.has(e.key)) onCommit?.();
  };

  const handleKeys = (i: number) => (e: KeyboardEvent<HTMLSpanElement>) => {
    if (disabled) return;
    onHandleKeyDown?.(i, e);
    if (e.defaultPrevented || !VALUE_KEYS.has(e.key)) return;
    e.preventDefault();
    const [lo, hi] = bounds(values, i);
    const target = e.key === "Home" ? lo : e.key === "End" ? hi : values[i] + keyDelta(e);
    emit(place(values, i, target), i);
  };

  const spanKeys = (e: KeyboardEvent<HTMLSpanElement>) => {
    if (disabled || !span || !VALUE_KEYS.has(e.key)) return;
    e.preventDefault();
    const [a, b] = span;
    const delta = e.key === "Home" ? min - values[a] : e.key === "End" ? max - values[b] : keyDelta(e);
    emit(shiftSpan(values, delta), "span");
  };

  const spanBox = span
    ? {
        left: `${pct(values[span[0]])}%`,
        width: `${pct(values[span[1]]) - pct(values[span[0]])}%`,
      }
    : null;
  const read = (v: number) => (formatValue ? formatValue(v) : undefined);
  const shown = (i: number) => !handleShown || handleShown(i) || (revealOnHover && i === hot);
  const handleKeysOwned = ownKeys ? `${OWN_KEYS} ${ownKeys}` : OWN_KEYS;
  const hint = t(span ? "markers.tip.span" : "markers.tip");

  return (
    <div
      ref={rootRef}
      role="group"
      aria-label={label}
      title={title ?? (disabled ? undefined : hint)}
      className={`sl-marker-strip w-full touch-none select-none ${disabled ? "opacity-45" : "cursor-pointer"}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onLostPointerCapture={endDrag}
      onPointerLeave={() => {
        if (!dragRef.current) setHot(null);
      }}
      onContextMenu={
        onContextMenu
          ? (e: MouseEvent<HTMLDivElement>) => {
              const at = valueAt(e.clientX);
              if (at) onContextMenu(at.value, e);
            }
          : undefined
      }
    >
      <div ref={trackRef} data-strip-area="" className="relative w-full">
        <div className="sl-marker-strip-graph relative overflow-hidden rounded bg-surface-0">
          {backdrop}
          {gradient !== undefined && (
            <div className="sl-marker-strip-band h-2" style={colourBand ? { background: gradient } : undefined} />
          )}
          {backdrop == null && gradient === undefined && <div className="h-4" />}
          {spanBox && (
            <div
              aria-hidden="true"
              data-strip-span-tint=""
              className="pointer-events-none absolute inset-y-0 bg-slider-fill opacity-20"
              style={spanBox}
            />
          )}
        </div>
        <div className="h-1.5" />
        {span && spanBox && (
          <span
            role="slider"
            tabIndex={disabled ? -1 : 0}
            aria-label={spanLabel ?? label}
            aria-valuemin={min}
            aria-valuemax={max}
            aria-valuenow={values[span[0]]}
            aria-valuetext={t("markers.span", { from: read(values[span[0]]) ?? values[span[0]], to: read(values[span[1]]) ?? values[span[1]] })}
            aria-disabled={disabled || undefined}
            data-strip-span=""
            data-own-keys={OWN_KEYS}
            className="pointer-events-none absolute inset-y-0 rounded"
            style={spanBox}
            onKeyDown={spanKeys}
            onKeyUp={commitKey}
          />
        )}
        {values.map((v, i) =>
          !shown(i) ? null : (
            <span
              key={i}
              role="slider"
              tabIndex={disabled ? -1 : 0}
              aria-label={handleLabels?.[i] ?? `${label} ${i + 1}`}
              aria-valuemin={min}
              aria-valuemax={max}
              aria-valuenow={v}
              aria-valuetext={read(v)}
              aria-disabled={disabled || undefined}
              data-handle={i}
              data-hot={i === hot ? "" : undefined}
              data-own-keys={handleKeysOwned}
              className="sl-marker-strip-handle absolute inset-y-0 w-[9px] -translate-x-1/2"
              style={{ left: `${pct(v)}%` }}
              onKeyDown={handleKeys(i)}
              onKeyUp={commitKey}
            />
          ),
        )}
      </div>
    </div>
  );
}
