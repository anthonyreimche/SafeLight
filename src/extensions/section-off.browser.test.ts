// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A switched-off Section greyed out by Preferences ▸ Interface ▸ Switched-off
// effects, in the engine Electron ships: its controls can't be hit by the
// pointer or the wheel nor take keyboard focus, while its header switch can.
// jsdom has no inert, so only a real engine shows this.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { resetSettings, updateSettings } from "@/state/settings-store";
import { Section } from "./ui-kit";

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  resetSettings();
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(() => {
  root.unmount();
  host.remove();
  resetSettings();
});

function show(enabled: boolean): { control: HTMLButtonElement; effectSwitch: HTMLButtonElement } {
  flushSync(() =>
    root.render(
      createElement(Section, {
        title: "Retinex",
        enabled,
        onEnabledChange: () => {},
        children: createElement("button", { type: "button", style: { width: 80, height: 20 } }, "Strength"),
      }),
    ),
  );
  const control = [...host.querySelectorAll("button")].find((b) => b.textContent === "Strength");
  const effectSwitch = host.querySelector<HTMLButtonElement>("[role=switch]");
  if (!control || !effectSwitch) throw new Error("section not drawn");
  return { control, effectSwitch };
}

const hit = (el: HTMLElement): Element | null => {
  const box = el.getBoundingClientRect();
  return document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
};

describe("a switched-off Section, greyed out", () => {
  it("keeps its controls from the pointer, wheel and keyboard", () => {
    updateSettings({ offEffectControls: "dim" });
    const { control, effectSwitch } = show(false);
    expect(hit(control)).not.toBe(control);
    control.focus();
    expect(document.activeElement).not.toBe(control);
    expect(hit(effectSwitch)).toBe(effectSwitch);
  });

  it("gives them back once switched on", () => {
    updateSettings({ offEffectControls: "dim" });
    const { control } = show(true);
    expect(hit(control)).toBe(control);
    control.focus();
    expect(document.activeElement).toBe(control);
  });
});
