// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { WelcomeCard, WelcomeStage } from "@/extensions/types";
import { clipAround, keepCardsClear } from "./clip";

const rome: WelcomeCard = { id: "/p/rome", kind: "project", x: 32, y: 38, width: 100, height: 60, radius: 8, coverUrl: null };
const html = document.documentElement;

function fakeStage(): WelcomeStage & { move(cards: WelcomeCard[]): void } {
  const listeners = new Set<() => void>();
  let cards: WelcomeCard[] = [rome];
  return {
    width: 300,
    height: 200,
    headerHeight: 38,
    pixelRatio: 1,
    get cards() {
      return cards;
    },
    onChange: (l) => (listeners.add(l), () => void listeners.delete(l)),
    onPointer: () => () => {},
    move(next) {
      cards = next;
      for (const l of listeners) l();
    },
  };
}

beforeEach(() => {
  html.style.setProperty("--color-surface-0", "#525252");
  html.style.setProperty("--color-surface-1", "#5e5e5e");
});
afterEach(() => html.removeAttribute("style"));

describe("clipAround", () => {
  it("cuts a round-cornered hole for each card out of the whole layer", () => {
    expect(clipAround([rome], 300, 200)).toBe(
      'path(evenodd, "M0 0h300v200h-300z' +
        'M40 38h84a8 8 0 0 1 8 8v44a8 8 0 0 1 -8 8h-84a8 8 0 0 1 -8 -8v-44a8 8 0 0 1 8 -8z")',
    );
  });
});

describe("keepCardsClear", () => {
  it("leaves the layer whole while the cards are opaque", () => {
    const layer = document.createElement("div");
    const stop = keepCardsClear(layer, fakeStage());
    expect(layer.style.clipPath).toBe("");
    stop();
  });

  it.each(["--color-surface-0", "--color-surface-1"])("cuts the cards out while %s is translucent, and follows them", (surface) => {
    html.style.setProperty(surface, "rgb(56 56 56 / 0.3)");
    const layer = document.createElement("div");
    const stage = fakeStage();
    const stop = keepCardsClear(layer, stage);
    expect(layer.style.clipPath).toBe(clipAround([rome], 300, 200));
    stage.move([{ ...rome, y: 10 }]);
    expect(layer.style.clipPath).toBe(clipAround([{ ...rome, y: 10 }], 300, 200));
    stop();
    expect(layer.style.clipPath).toBe("");
  });

  it("follows a change of theme", async () => {
    const layer = document.createElement("div");
    const stop = keepCardsClear(layer, fakeStage());
    html.style.setProperty("--color-surface-1", "rgb(56 56 56 / 0.3)");
    await Promise.resolve();
    expect(layer.style.clipPath).not.toBe("");
    stop();
  });
});
