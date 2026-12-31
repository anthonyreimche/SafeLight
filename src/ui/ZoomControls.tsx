// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Zoom controls for the image viewports, rendered in the status bar (off the
// image). `null` is fit-to-frame; numbers are scale factors of the buffer. The
// stops are the ones picked in Preferences, as far in as the maximum zoom.
import { useT } from "@/i18n";
import { formatZoom, useSettings } from "@/state/settings-store";
import { STATUS_HIT } from "./status-button";
import { radioGroupKeyDown, radioTabIndex } from "./radio-group";

export function ZoomControls({
  zoom,
  onChange,
}: {
  zoom: number | null;
  onChange: (zoom: number | null) => void;
}) {
  const t = useT();
  const stops = useSettings((s) => s.developZoomStops);
  const maxZoom = useSettings((s) => s.developMaxZoom);
  const btn = (active: boolean) =>
    `${STATUS_HIT} text-[10px] ${active ? "text-text-primary" : "text-text-muted hover:text-text-primary"}`;

  const shown = stops.filter((stop) => stop <= maxZoom);
  const anyChecked = zoom == null || shown.includes(zoom);

  return (
    <div role="radiogroup" aria-label={t("develop.zoom")} onKeyDown={radioGroupKeyDown} className="flex gap-2">
      <button
        type="button"
        role="radio"
        onClick={() => onChange(null)}
        title={t("develop.zoom.fit.tooltip")}
        aria-checked={zoom == null}
        tabIndex={radioTabIndex(zoom == null, 0, anyChecked)}
        className={btn(zoom == null)}
      >
        {t("prefs.performance.openZoom.fit")}
      </button>
      {shown.map((stop) => {
        const label = formatZoom(stop);
        return (
          <button
            key={stop}
            type="button"
            role="radio"
            onClick={() => onChange(stop)}
            title={t("develop.zoom.to", { zoom: label })}
            aria-checked={zoom === stop}
            tabIndex={radioTabIndex(zoom === stop, 1, anyChecked)}
            className={btn(zoom === stop)}
          >
            {label}
          </button>
        );
      })}
    </div>
  );
}
