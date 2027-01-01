// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Preferences ▸ Interface ▸ Dim around an expanded panel (#542), as the engine
// Electron ships draws it with the app's stylesheet: the other panels and both
// bars fade, while the panel in use, the photo and its surround never do.

import "@/index.css";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createElement as h } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { registerPanel } from "@/extensions/registry";
import { setActivePanel, toggleDockPanelFloating } from "@/extensions/dock/actions";
import { resetSettings, updateSettings } from "@/state/settings-store";
import { AppShell } from "./components/AppShell";

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  localStorage.clear();
  document.documentElement.classList.add("sl-reduce-motion");
  for (const name of ["A", "B", "Float"]) {
    registerPanel("t", {
      id: `t.${name}`,
      title: name,
      component: () => h("p", { "data-body": name }, name),
      defaultDock: name === "Float" ? undefined : { module: "develop", direction: "left" },
    });
  }
  host = document.createElement("div");
  host.style.height = "600px";
  document.body.appendChild(host);
  root = createRoot(host);
  flushSync(() =>
    root.render(
      h(AppShell, {
        module: "develop",
        statusBar: h("div", { "data-status": "" }, "100%"),
        children: h("canvas", { "data-photo": "" }),
      }),
    ),
  );
  flushSync(() => toggleDockPanelFloating("t.Float"));
});

afterEach(() => {
  flushSync(() => root.unmount());
  host.remove();
  resetSettings();
});

/** The opacity `selector` is seen at: its own times its ancestors'. */
function seenAt(selector: string): number {
  let opacity = 1;
  for (let el = document.querySelector(selector); el; el = el.parentElement)
    opacity *= Number(getComputedStyle(el).opacity);
  return Math.round(opacity * 100) / 100;
}

const AROUND = ["[data-status]", '[role="banner"] button'];

function use(id: string) {
  flushSync(() => {
    updateSettings({ panelDim: 0.6, reduceMotion: true });
    setActivePanel(id);
  });
}

describe("dimming around an expanded panel", () => {
  it("dims nothing at 0%", () => {
    flushSync(() => setActivePanel("t.A"));
    for (const s of [...AROUND, '[data-body="B"]', "[data-photo]"]) expect(seenAt(s), s).toBe(1);
  });

  it("fades the other panels and both bars around a panel in a column", () => {
    use("t.A");
    for (const s of [...AROUND, '[data-body="B"]', '[data-body="Float"]']) expect(seenAt(s), s).toBe(0.4);
    expect(seenAt('[data-body="A"]')).toBe(1);
    expect(seenAt("[data-photo]")).toBe(1);
  });

  it("fades the columns around a floating panel, never the photo under it", () => {
    use("t.Float");
    for (const s of [...AROUND, '[data-body="A"]', '[data-body="B"]']) expect(seenAt(s), s).toBe(0.4);
    expect(seenAt('[data-body="Float"]')).toBe(1);
    expect(seenAt("[data-photo]")).toBe(1);
  });

  it("keeps a floating panel's background solid over the photo", () => {
    use("t.A");
    expect(seenAt(".sl-floating-panel")).toBe(1);
  });

  it("brings a bar back while one of its menus is open", () => {
    use("t.A");
    const view = document.querySelector<HTMLElement>('[data-topbar-menu]')!;
    flushSync(() => view.click());
    expect(seenAt('[role="menu"]')).toBe(1);
  });
});
