// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The brush tips a painter offers (api.develop.BrushTipPicker): the round
// brush, then each tip's thumbnail over the theme's text colour, tips with a
// group filed under its heading. The picked tile wears the selected-row tint
// Preferences ▸ Interface ▸ Selected row sets.

import type { BrushTipContribution } from "@/extensions/api/contributions";
import { labelCls } from "@/extensions/SettingsFieldList";
import { brushTipThumbnail } from "./brush-tip-thumbnail";
import { radioGroupKeyDown } from "@/ui/radio-group";
import { useT } from "@/i18n";

const TILE = "flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded p-0.5";

const tileState = (picked: boolean) => (picked ? " sl-row-selected" : " hover:bg-surface-2");

const MASK_FIT = {
  maskRepeat: "no-repeat",
  maskPosition: "center",
  maskSize: "contain",
  WebkitMaskRepeat: "no-repeat",
  WebkitMaskPosition: "center",
  WebkitMaskSize: "contain",
} as const;

interface TipGroup {
  group: string | undefined;
  tips: BrushTipContribution[];
}

function groupTips(tips: readonly BrushTipContribution[]): TipGroup[] {
  const groups: TipGroup[] = [];
  for (const tip of tips) {
    const found = groups.find((g) => g.group === tip.group);
    if (found) found.tips.push(tip);
    else groups.push({ group: tip.group, tips: [tip] });
  }
  return [...groups.filter((g) => g.group === undefined), ...groups.filter((g) => g.group !== undefined)];
}

export interface BrushTipPickerProps {
  /** The tips to offer, as api.develop.useBrushTips gives them. */
  tips: readonly BrushTipContribution[];
  /** The picked tip's id, or null for the round brush. An id none of `tips`
   *  holds shows as the round brush, as it paints. */
  value: string | null;
  /** Called with the tip picked, so its `brush` settings can be loaded, or
   *  null for the round brush. */
  onChange(id: string | null, tip: BrushTipContribution | null): void;
  /** The round brush's tooltip, such as where to find more tips while there
   *  are none; "Round" by default. */
  roundTitle?: string;
}

export function BrushTipPicker({ tips, value, onChange, roundTitle }: BrushTipPickerProps) {
  const t = useT();
  const picked = tips.find((t) => t.id === value) ?? null;
  const tile = (tip: BrushTipContribution) => {
    const url = brushTipThumbnail(tip);
    const on = tip === picked;
    return (
      <button
        key={tip.id}
        type="button"
        role="radio"
        title={tip.label}
        aria-label={tip.label}
        aria-checked={on}
        tabIndex={on ? 0 : -1}
        className={TILE + tileState(on)}
        onClick={() => onChange(tip.id, tip)}
      >
        {url && (
          <span
            aria-hidden="true"
            className="block h-full w-full bg-text-primary"
            style={{ ...MASK_FIT, maskImage: `url("${url}")`, WebkitMaskImage: `url("${url}")` }}
          />
        )}
      </button>
    );
  };
  const groups = groupTips(tips);
  return (
    <div role="radiogroup" aria-label={t("brush.tip")} onKeyDown={radioGroupKeyDown} className="flex flex-col gap-1.5">
      <div className="flex flex-wrap gap-0.5">
        <button
          type="button"
          role="radio"
          title={roundTitle ?? t("brush.round")}
          aria-label={t("brush.round")}
          aria-checked={picked === null}
          tabIndex={picked === null ? 0 : -1}
          className={TILE + tileState(picked === null)}
          onClick={() => onChange(null, null)}
        >
          <span
            aria-hidden="true"
            className="block h-full w-full rounded-sm"
            style={{ background: "radial-gradient(circle, var(--color-text-primary) 35%, transparent 68%)" }}
          />
        </button>
        {groups.flatMap((g) => (g.group === undefined ? g.tips.map(tile) : []))}
      </div>
      {groups
        .filter((g) => g.group !== undefined)
        .map((g) => (
          <div key={g.group} className="flex flex-col gap-1.5">
            <span className={labelCls}>{g.group}</span>
            <div className="flex flex-wrap gap-0.5">{g.tips.map(tile)}</div>
          </div>
        ))}
    </div>
  );
}
