// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { useState } from "react";
import { readWebGLInfo } from "@/diagnostics/environment";
import { integratedGpuName } from "@/diagnostics/integrated-gpu";
import {
  DEVELOP_MAX_ZOOMS,
  DEVELOP_ZOOM_STOPS,
  formatZoom,
  updateSettings,
  useSettings,
  type AppSettings,
  type DevelopMaxZoom,
  type FujifilmRawDecode,
} from "@/state/settings-store";
import { btnCls, Field, MultiOptionRow, OptionRow, ToggleField } from "@/ui/preferences/fields";
import type { PrefSection } from "@/ui/preferences/section-model";
import { t, useT } from "@/i18n";

type DevelopMaxEdge = AppSettings["developMaxEdge"];
type RenderResolution = DevelopMaxEdge | "dynamic";

// Graphics that share the processor's memory pay for every full-size target
// Develop draws through: a smaller render buffer, a smaller GPU cache, no
// background decode of the next photo and a histogram that waits for edits to
// settle.
const INTEGRATED_GRAPHICS = {
  developMaxEdge: 2560,
  developDynamicDetail: false,
  gpuSourceCacheBytes: 256 * 1024 * 1024,
  developPrefetchNeighbors: false,
  liveHistogram: false,
} satisfies Partial<AppSettings>;

// integratedGpuName's name for a renderer drawing without the graphics card.
const SOFTWARE_RENDERING = "Software rendering";

function IntegratedGraphicsField() {
  const t = useT();
  const s = useSettings();
  // Once per mount: the probe makes a WebGL context, so not on every re-render.
  const [found] = useState(() => {
    const renderer = readWebGLInfo()?.renderer;
    return renderer ? integratedGpuName(renderer) : null;
  });
  const inUse = (Object.keys(INTEGRATED_GRAPHICS) as (keyof typeof INTEGRATED_GRAPHICS)[]).every(
    (k) => s[k] === INTEGRATED_GRAPHICS[k],
  );
  const hint =
    found === SOFTWARE_RENDERING
      ? t("prefs.performance.integrated.hintSoftware")
      : found
        ? t("prefs.performance.integrated.hintFound", { gpu: found })
        : t("prefs.performance.integrated.hint");
  return (
    <Field label={t("prefs.performance.integrated")} hint={hint}>
      <div className="flex items-center gap-2">
        <button className={`${btnCls} disabled:cursor-default disabled:opacity-45`} disabled={inUse} onClick={() => updateSettings(INTEGRATED_GRAPHICS)}>
          {t("prefs.performance.integrated.use")}
        </button>
        {inUse && <span className="text-[10px] text-text-secondary">{t("prefs.performance.integrated.inUse")}</span>}
      </div>
    </Field>
  );
}

export function PerformanceSection() {
  const t = useT();
  const s = useSettings();
  return (
    <div className="flex flex-col gap-4">
      <IntegratedGraphicsField />
      <Field
        label={t("prefs.performance.renderResolution")}
        hint={t("prefs.performance.renderResolution.hint")}
      >
        <OptionRow<RenderResolution>
          value={s.developDynamicDetail ? "dynamic" : s.developMaxEdge}
          options={[
            { value: 2560, label: "2560 px" },
            { value: 3072, label: "3072 px" },
            { value: 4096, label: "4096 px" },
            { value: 6144, label: "6144 px" },
            { value: 8192, label: "8192 px" },
            { value: "dynamic", label: t("prefs.performance.renderResolution.dynamic") },
          ]}
          onChange={(v) =>
            updateSettings(
              v === "dynamic"
                ? { developDynamicDetail: true, developMaxEdge: 4096 }
                : { developDynamicDetail: false, developMaxEdge: v },
            )
          }
        />
      </Field>
      <Field
        label={t("prefs.performance.openZoom")}
        hint={t("prefs.performance.openZoom.hint")}
      >
        <OptionRow
          value={s.developOpenZoom}
          options={[
            { value: "fit", label: t("prefs.performance.openZoom.fit") },
            { value: "100", label: t("common.percent", { value: 100 }) },
          ]}
          onChange={(v) =>
            updateSettings({ developOpenZoom: v as "fit" | "100" })
          }
        />
      </Field>
      <Field
        label={t("prefs.performance.maxZoom")}
        hint={t("prefs.performance.maxZoom.hint")}
      >
        <OptionRow<DevelopMaxZoom>
          value={s.developMaxZoom}
          options={DEVELOP_MAX_ZOOMS.map((z) => ({ value: z, label: formatZoom(z) }))}
          onChange={(v) => updateSettings({ developMaxZoom: v })}
        />
      </Field>
      <Field
        label={t("prefs.performance.zoomButtons")}
        hint={t("prefs.performance.zoomButtons.hint")}
      >
        <MultiOptionRow<number>
          values={s.developZoomStops}
          options={DEVELOP_ZOOM_STOPS.map((z) => ({
            value: z,
            label: formatZoom(z),
            disabled: z > s.developMaxZoom,
            title: z > s.developMaxZoom ? t("prefs.performance.zoomButtons.pastMax") : undefined,
          }))}
          onChange={(v) => updateSettings({ developZoomStops: v })}
        />
      </Field>
      <Field
        label={t("prefs.performance.gpuCache")}
        hint={t("prefs.performance.gpuCache.hint")}
      >
        <OptionRow
          value={s.gpuSourceCacheBytes}
          options={[
            { value: 256 * 1024 * 1024, label: "256 MB" },
            { value: 512 * 1024 * 1024, label: "512 MB" },
            { value: 1024 * 1024 * 1024, label: "1 GB" },
            { value: 2048 * 1024 * 1024, label: "2 GB" },
          ]}
          onChange={(v) => updateSettings({ gpuSourceCacheBytes: v })}
        />
      </Field>
      <ToggleField
        label={t("prefs.performance.prefetch")}
        hint={t("prefs.performance.prefetch.hint")}
        checked={s.developPrefetchNeighbors}
        onChange={(v) => updateSettings({ developPrefetchNeighbors: v })}
      />
      <Field
        label={t("prefs.performance.fujifilm")}
        hint={t("prefs.performance.fujifilm.hint")}
      >
        <OptionRow<FujifilmRawDecode>
          value={s.fujifilmRawDecode}
          options={[
            { value: "best", label: t("prefs.performance.fujifilm.best") },
            { value: "faster", label: t("prefs.performance.fujifilm.faster") },
          ]}
          onChange={(v) => updateSettings({ fujifilmRawDecode: v })}
        />
      </Field>
      <ToggleField
        label={t("prefs.performance.highBitDepth")}
        hint={t("prefs.performance.highBitDepth.hint")}
        checked={s.highBitDepth}
        onChange={(v) => updateSettings({ highBitDepth: v })}
      />
      <ToggleField
        label={t("prefs.performance.liveHistogram")}
        hint={t("prefs.performance.liveHistogram.hint")}
        checked={s.liveHistogram}
        onChange={(v) => updateSettings({ liveHistogram: v })}
      />
    </div>
  );
}

export const performanceSection: PrefSection = {
  id: "Performance",
  get label() {
    return t("prefs.section.performance");
  },
  group: "General",
  keywords: ["integrated graphics", "slow", "gpu memory", "laptop", "dynamic", "zoom", "fujifilm", "x-trans", "raf", "decode", "export"],
  render: () => <PerformanceSection />,
};
