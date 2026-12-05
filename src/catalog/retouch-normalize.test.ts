// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A retouch spot keeps the data an extension files on it (Heal's fill) through
// normalizeParams, as a mask keeps its bag: a load, a paste, a preset and a
// sync all pass through it, and the spot must arrive with what draws it.

import { describe, expect, it } from "vitest";
import { normalizeParams, type RetouchSpot } from "./types";

// Raw saved data, any field of any type, as a stored edit can hold.
const spot = (over: Record<string, unknown> = {}) => ({
  id: "s1",
  shape: "circle",
  mode: "heal",
  visible: true,
  dstX: 0.5,
  dstY: 0.5,
  srcX: 0.3,
  srcY: 0.3,
  radius: 0.05,
  feather: 50,
  opacity: 100,
  ...over,
});

const normalized = (raw: unknown): RetouchSpot =>
  normalizeParams({ retouch: [raw] } as unknown as Parameters<typeof normalizeParams>[0]).retouch[0];

describe("normalizeParams: a retouch spot's bag", () => {
  it("keeps the bag an extension filed on a spot, as it was", () => {
    const bag = { "safelight.heal.retouch.fill": { v: 1, w: 3, data: "AAEC" }, other: [1, 2, 3] };
    expect(normalized(spot({ bag })).bag).toEqual(bag);
  });

  it("leaves a spot without one without one", () => {
    expect(normalized(spot())).not.toHaveProperty("bag");
    expect(normalized(spot({ bag: {} }))).not.toHaveProperty("bag");
  });

  it("drops a bag that isn't a plain object", () => {
    for (const bag of [[1, 2], "x", 3, null]) expect(normalized(spot({ bag }))).not.toHaveProperty("bag");
  });

  it("still drops fields nothing knows outside the bag", () => {
    expect(normalized(spot({ stray: 1 }))).not.toHaveProperty("stray");
  });
});
