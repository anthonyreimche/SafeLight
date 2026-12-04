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
import { BRUSH_DEFAULTS, BRUSH_RANGES, type BrushSetting, type BrushSettings } from "./brush";

const ROWS: readonly { key: BrushSetting; label: string; down: string; up: string; wheel?: string }[] = [
  { key: "size", label: "Size", down: "brush.smaller", up: "brush.larger", wheel: BRUSH_WHEEL_ACTION },
  { key: "feather", label: "Feather", down: "brush.featherDown", up: "brush.featherUp" },
  { key: "opacity", label: "Opacity", down: "brush.opacityDown", up: "brush.opacityUp" },
  { key: "flow", label: "Flow", down: "brush.flowDown", up: "brush.flowUp" },
];

const percent = (v: number) => Math.round(v * 100);

function shortcutsTip(down: string, up: string, what: string, wheel?: string): string | undefined {
  const combos = [getBinding(down), getBinding(up)].filter(Boolean);
  const roll = wheel ? getBinding(wheel) : "";
  if (combos.length === 0) return roll ? `${roll} over the photo changes the ${what}` : undefined;
  const keys = `${combos.join(" and ")} ${combos.length > 1 ? "change" : "changes"} the ${what}`;
  return roll ? `${keys}, as does ${roll} over the photo` : keys;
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
  const canErase = erase !== undefined && onEraseChange !== undefined;
  return (
    <div
      className="rounded p-1.5"
      style={{ background: "color-mix(in srgb, var(--color-surface-2) 50%, transparent)" }}
    >
      <Stack gap={6}>
        <Stack gap={2}>
          {ROWS.map(({ key, label, down, up, wheel }) => (
            <Slider
              key={key}
              label={label}
              value={percent(settings[key])}
              min={percent(BRUSH_RANGES[key].min)}
              max={percent(BRUSH_RANGES[key].max)}
              step={1}
              defaultValue={percent(BRUSH_DEFAULTS[key])}
              title={shortcutsTip(down, up, key, wheel)}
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
              <Toggle label="Erase" checked={erase} onChange={onEraseChange} title="Hold Alt while painting to erase" />
            )}
            {extras}
          </Row>
        )}
      </Stack>
    </div>
  );
}
