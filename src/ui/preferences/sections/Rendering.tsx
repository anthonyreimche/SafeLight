// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { useRegistry } from "@/extensions/registry";
import { applyPipeline, DEFAULT_PIPELINE, usePipelineStore } from "@/extensions/pipelines";
import { Select } from "@/ui/components/Select";
import { Field } from "@/ui/preferences/fields";
import type { PrefSection } from "@/ui/preferences/section-model";
import { DisplayProfileField } from "./DisplayProfileField";
import { GraphicsBackendField } from "./GraphicsBackendField";
import { t, useT } from "@/i18n";

export function RenderingSection() {
  const pipelines = useRegistry((s) => s.pipelines);
  const activeId = usePipelineStore((s) => s.activeId);
  const active = pipelines[activeId];
  const t = useT();

  return (
    <div className="flex flex-col gap-4">
      <Field
        label={t("prefs.rendering.displayTransform")}
        hint={t("prefs.rendering.displayTransform.hint")}
      >
        <Select
          value={active ? activeId : DEFAULT_PIPELINE}
          onChange={applyPipeline}
          ariaLabel={t("prefs.rendering.displayTransform")}
          className="w-full"
          options={Object.values(pipelines).map((p) => ({ value: p.id, label: p.name }))}
        />
      </Field>
      {active?.description && (
        <p className="text-[10px] leading-relaxed text-text-muted">
          {active.description}
        </p>
      )}
      <p className="text-[10px] leading-relaxed text-text-muted">
        {t("prefs.rendering.replacementNote")}
      </p>
      <DisplayProfileField />
      <GraphicsBackendField />
    </div>
  );
}

export const renderingSection: PrefSection = {
  id: "Rendering",
  get label() {
    return t("prefs.section.rendering");
  },
  group: "General",
  keywords: [
    "tone map",
    "pipeline",
    "display transform",
    "icc",
    "monitor",
    "wayland",
    "wide gamut",
    "colour management",
    "color management",
    "gpu",
    "graphics card",
    "webgl",
    "virtual machine",
    "software rendering",
    "backend",
    "opengl",
    "vulkan",
    "direct3d",
    "swiftshader",
  ],
  render: () => <RenderingSection />,
};
