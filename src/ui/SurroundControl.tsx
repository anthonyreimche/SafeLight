// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Develop status-bar widget to adjust the neutral surround behind the image,
// mirroring darktable's background brighten/darken controls. The −/+ buttons
// step through CANVAS_SURROUND_SHADES; the centre swatch opens a popover to pick
// any shade directly. Writes the same setting as the Preferences control. Only
// present when the canvas surround is enabled in Preferences ▸ Interface ▸
// Canvas surround — when it's off (surround follows the theme) there's nothing
// to adjust, so the widget hides.
import { useEffect, useRef, useState } from "react";
import { useT } from "@/i18n";
import {
  CANVAS_SURROUND_SHADES,
  DEFAULT_CANVAS_SURROUND_INDEX,
  stepCanvasSurround,
  updateSettings,
  useSettings,
} from "@/state/settings-store";
import { pushEscapeHandler } from "@/ui/escape-stack";
import { focusInitialMenuItem, handleMenuKeyDown } from "@/ui/menu-keys";
import { STATUS_HIT } from "@/ui/status-button";
import { MENU_SURFACE } from "@/ui/floating";

const LAST = CANVAS_SURROUND_SHADES.length - 1;

export function SurroundControl() {
  const t = useT();
  const enabled = useSettings((s) => s.canvasSurroundOverride);
  const surround = useSettings((s) => s.canvasSurround);
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const closeToTrigger = () => {
    setOpen(false);
    triggerRef.current?.focus();
  };

  // Close the picker on outside click or Escape.
  useEffect(() => {
    if (!open) return;
    focusInitialMenuItem(menuRef.current);
    const onDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener("pointerdown", onDown, true);
    const popEsc = pushEscapeHandler(closeToTrigger);
    return () => {
      window.removeEventListener("pointerdown", onDown, true);
      popEsc();
    };
  }, [open]);

  if (!enabled) return null;

  const found = CANVAS_SURROUND_SHADES.findIndex((s) => s.value === surround);
  const idx = found === -1 ? DEFAULT_CANVAS_SURROUND_INDEX : found; // → Middle grey
  const cur = CANVAS_SURROUND_SHADES[idx];

  const btn = `${STATUS_HIT} text-[11px] text-text-muted hover:text-text-primary disabled:opacity-30 disabled:hover:text-text-muted`;

  return (
    <div ref={rootRef} className="relative flex items-center gap-1.5">
      <button
        className={btn}
        title={t("develop.surround.darker")}
        aria-label={t("develop.surround.darker")}
        onClick={() => stepCanvasSurround(-1)}
        disabled={idx === 0}
      >
        −
      </button>
      <button
        ref={triggerRef}
        className={`group ${STATUS_HIT}`}
        title={t("develop.surround.tooltip", { shade: t(cur.labelKey) })}
        aria-label={t("develop.surround.choose")}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <span
          className="block h-3 w-3 rounded-sm border border-border group-hover:border-text-muted"
          style={{ background: cur.value }}
        />
      </button>
      <button
        className={btn}
        title={t("develop.surround.lighter")}
        aria-label={t("develop.surround.lighter")}
        onClick={() => stepCanvasSurround(1)}
        disabled={idx === LAST}
      >
        +
      </button>

      {open && (
        <div
          ref={menuRef}
          role="menu"
          onKeyDown={(e) => handleMenuKeyDown(menuRef.current, e, "horizontal")}
          className={`absolute bottom-full left-1/2 mb-1.5 flex -translate-x-1/2 gap-1 p-1 ${MENU_SURFACE}`}
        >
          {CANVAS_SURROUND_SHADES.map((shade) => (
            <button
              key={shade.value}
              role="menuitemradio"
              aria-checked={shade.value === cur.value}
              title={t(shade.labelKey)}
              aria-label={t(shade.labelKey)}
              onClick={() => {
                updateSettings({ canvasSurround: shade.value });
                closeToTrigger();
              }}
              className={`h-4 w-4 rounded-sm border ${
                shade.value === cur.value
                  ? "border-slider-fill ring-1 ring-slider-fill"
                  : "border-border hover:border-text-muted"
              }`}
              style={{ background: shade.value }}
            />
          ))}
        </div>
      )}
    </div>
  );
}
