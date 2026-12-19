// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A panel's own on/off switch (PanelContribution.switch) as drawn: the power
// button in its dock header and on its card in a mask, and the body it
// governs. One look in both places; usePanelSwitch supplies the state.

import type { PanelSwitchBodyProps, PanelSwitchButtonProps } from "@/extensions/api/components";
import { Button, effectSwitchTitle } from "@/extensions/ui-kit";
import { useSettings } from "@/state/settings-store";
import { useT } from "@/i18n";

const ICON = {
  width: 13,
  height: 13,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": true,
} as const;

function PowerIcon() {
  return (
    <svg {...ICON}>
      <path d="M12 2v10" />
      <path d="M18.4 6.6a9 9 0 1 1-12.77.04" />
    </svg>
  );
}

function PowerOffIcon() {
  return (
    <svg {...ICON}>
      <path d="M18.36 6.64A9 9 0 0 1 20.77 15" />
      <path d="M6.16 6.16a9 9 0 1 0 12.68 12.68" />
      <path d="M12 2v4" />
      <path d="m2 2 20 20" />
    </svg>
  );
}

const isOff = (panelSwitch: PanelSwitchBodyProps["panelSwitch"]): boolean =>
  !!panelSwitch && (!panelSwitch.enabled || panelSwitch.switchDisabled !== undefined);

const BRIGHT = { color: "var(--color-text-primary)" } as const;

/** The power button every panel's header draws, Panel Switches' too. A panel
 *  at its defaults shows dimmed, as untouched. One switched off with its
 *  settings kept is crossed out in the brighter text colour, so it stands
 *  out, or, as Preferences ▸ Interface ▸ Panel switches says, dimmed while a
 *  switch that's on is bright. */
export function PanelSwitchButton({ panelSwitch, title }: PanelSwitchButtonProps) {
  const t = useT();
  const crossedLook = useSettings((s) => s.panelSwitchLook === "crossed");
  if (!panelSwitch) return null;
  const held = panelSwitch.switchDisabled !== undefined;
  const on = !isOff(panelSwitch);
  const crossedOut = !on && crossedLook && !panelSwitch.atDefaults;
  const bright = crossedOut || (on && !crossedLook);
  return (
    <Button
      variant="header"
      size="icon"
      role="switch"
      aria-checked={on}
      aria-label={title}
      title={panelSwitch.switchDisabled ?? effectSwitchTitle(t, title, on)}
      disabled={held}
      onClick={() => panelSwitch.onEnabledChange(!on)}
      className={on || crossedOut ? "" : "opacity-45"}
      style={bright ? BRIGHT : undefined}
    >
      {crossedOut ? <PowerOffIcon /> : <PowerIcon />}
    </Button>
  );
}

/** The body while the switch is off: the panel's off content in its place
 *  when it has some, else left out, or greyed out and out of reach, as
 *  Preferences ▸ Interface ▸ Switched-off effects says. It stays in one
 *  wrapper whichever state it's in, so greying it out or bringing it back
 *  doesn't remount the extension's controls. */
export function PanelSwitchBody({ panelSwitch, children }: PanelSwitchBodyProps) {
  const offControls = useSettings((s) => s.offEffectControls);
  if (!panelSwitch) return <>{children}</>;
  const off = isOff(panelSwitch);
  const OffBody = panelSwitch.offBody;
  if (off && OffBody) return <OffBody />;
  if (off && offControls === "hide") return null;
  return (
    <div inert={off} className={off ? "h-full opacity-45" : "h-full"}>
      {children}
    </div>
  );
}
