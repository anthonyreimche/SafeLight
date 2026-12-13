// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The official brush's settings as every painting tool lays them out
// (api.develop.BrushControls): Masking's box of Size, Feather, Opacity and
// Flow as whole percentages, each naming its shortcuts as they are bound, with
// the Erase switch and the tool's own controls in a row beneath.

import type { ReactNode } from "react";
import { Row, Stack, Toggle } from "@/extensions/ui-kit";
import { getBinding, useKeybindings } from "@/state/keybindings-store";
import { BRUSH_WHEEL_ACTION } from "./brush-wheel";
import { Slider } from "@/ui/components/Slider";
import { useT, type CoreKey, type Translate } from "@/i18n";
import { BRUSH_DEFAULTS, BRUSH_RANGES, type BrushSetting, type BrushSettings } from "./brush";

const ROWS: readonly { key: BrushSetting; label: CoreKey; inline: CoreKey; down: string; up: string; wheel?: string }[] = [
  { key: "size", label: "brush.size", inline: "brush.inline.size", down: "brush.smaller", up: "brush.larger", wheel: BRUSH_WHEEL_ACTION },
  { key: "feather", label: "brush.feather", inline: "brush.inline.feather", down: "brush.featherDown", up: "brush.featherUp" },
  { key: "opacity", label: "brush.opacity", inline: "brush.inline.opacity", down: "brush.opacityDown", up: "brush.opacityUp" },
  { key: "flow", label: "brush.flow", inline: "brush.inline.flow", down: "brush.flowDown", up: "brush.flowUp" },
];

const percent = (v: number) => Math.round(v * 100);

function shortcutsTip(t: Translate, down: string, up: string, setting: string, wheel?: string): string | undefined {
  const combos = [getBinding(down), getBinding(up)].filter(Boolean);
  const roll = wheel ? getBinding(wheel) : "";
  if (combos.length === 0) return roll ? t("brush.tip.wheel", { wheel: roll, setting }) : undefined;
  const keys = combos.length > 1 ? t("brush.tip.and", { a: combos[0], b: combos[1] }) : combos[0];
  const values = { keys, setting, count: combos.length };
  return roll ? t("brush.tip.keysAndWheel", { ...values, wheel: roll }) : t("brush.tip.keys", values);
}

export interface BrushControlsProps {
  /** The brush's settings as the tool holds them. */
  settings: Readonly<BrushSettings>;
  /** Called as a slider moves, with the settings it leaves. */
  onChange(settings: BrushSettings): void;
  /** Called with true as a slider moves and false as it lets go: show
   *  BrushCursor at "centre" meanwhile. */
  onPreview?(on: boolean): void;
  /** The Erase switch's state. Leave it and `onEraseChange` out for a brush
   *  that can't erase, which then has no switch. */
  erase?: boolean;
  onEraseChange?(erase: boolean): void;
  /** The tool's own controls, such as a Show mask switch, in the row beside
   *  Erase. */
  extras?: ReactNode;
}

export function BrushControls({ settings, onChange, onPreview, erase, onEraseChange, extras }: BrushControlsProps) {
  useKeybindings((s) => s.overrides);
  const t = useT();
  const canErase = erase !== undefined && onEraseChange !== undefined;
  return (
    <div
      className="rounded p-1.5"
      style={{ background: "color-mix(in srgb, var(--color-surface-2) 50%, transparent)" }}
    >
      <Stack gap={6}>
        <Stack gap={2}>
          {ROWS.map(({ key, label, inline, down, up, wheel }) => (
            <Slider
              key={key}
              label={t(label)}
              value={percent(settings[key])}
              min={percent(BRUSH_RANGES[key].min)}
              max={percent(BRUSH_RANGES[key].max)}
              step={1}
              defaultValue={percent(BRUSH_DEFAULTS[key])}
              title={shortcutsTip(t, down, up, t(inline), wheel)}
              onChange={(v) => {
                onChange({ ...settings, [key]: v / 100 });
                onPreview?.(true);
              }}
              onCommit={() => onPreview?.(false)}
            />
          ))}
        </Stack>
        {(canErase || extras != null) && (
          <Row gap={12}>
            {canErase && (
              <Toggle label={t("brush.erase")} checked={erase} onChange={onEraseChange} title={t("brush.erase.tooltip")} />
            )}
            {extras}
          </Row>
        )}
      </Stack>
    </div>
  );
}
