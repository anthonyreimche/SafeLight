// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// View-only stage values (api.develop.setViewValues): what an extension asks
// the live view to draw over its own stages' values, such as a hovered
// layer's highlight. Never part of the edit.

import { afterEach, describe, expect, it } from "vitest";
import { dropStageViewValues, ownStageValues, setStageViewValues, useStageViewValues } from "./stage-view-values";

const stages = [
  { id: "paint.composite", extensionId: "paint" },
  { id: "other.glow", extensionId: "other" },
];

afterEach(() => {
  dropStageViewValues("paint");
  dropStageViewValues("other");
});

describe("ownStageValues", () => {
  it("keeps only the keys of the extension's own stages", () => {
    const values = { "paint.composite.highlight": 1, "other.glow.amount": 9, "paint.compositeX.y": 2, loose: 3 };
    expect(ownStageValues("paint", values, stages)).toEqual({ "paint.composite.highlight": 1 });
  });
});

describe("setStageViewValues", () => {
  it("merges every extension's values for the live view", () => {
    setStageViewValues("paint", { "paint.composite.highlight": 1 });
    setStageViewValues("other", { "other.glow.amount": 2 });
    expect(useStageViewValues.getState().merged).toEqual({
      "paint.composite.highlight": 1,
      "other.glow.amount": 2,
    });
  });

  it("replaces an extension's values, and null clears only its own", () => {
    setStageViewValues("paint", { "paint.composite.highlight": 1 });
    setStageViewValues("paint", { "paint.composite.strength": 0.5 });
    setStageViewValues("other", { "other.glow.amount": 2 });
    setStageViewValues("paint", null);
    expect(useStageViewValues.getState().merged).toEqual({ "other.glow.amount": 2 });
  });

  it("keeps the same empty object while nothing is set", () => {
    const empty = useStageViewValues.getState().merged;
    setStageViewValues("paint", {});
    setStageViewValues("paint", null);
    expect(useStageViewValues.getState().merged).toBe(empty);
    expect(empty).toEqual({});
  });
});

// A mask's panel shows its own copy of a stage: the values go to that mask
// alone, and the photo's view stays as it was.
describe("setStageViewValues for a mask", () => {
  it("keeps a mask's values apart from the photo's, by mask", () => {
    setStageViewValues("paint", { "paint.composite.highlight": 1 });
    setStageViewValues("paint", { "paint.composite.highlight": 2 }, "m1");
    setStageViewValues("other", { "other.glow.amount": 3 }, "m1");
    setStageViewValues("paint", { "paint.composite.highlight": 4 }, "m2");
    const { merged, masks } = useStageViewValues.getState();
    expect(merged).toEqual({ "paint.composite.highlight": 1 });
    expect(masks).toEqual({
      m1: { "paint.composite.highlight": 2, "other.glow.amount": 3 },
      m2: { "paint.composite.highlight": 4 },
    });
  });

  it("clears one mask's values with null, leaving the photo's and other masks'", () => {
    setStageViewValues("paint", { "paint.composite.highlight": 1 });
    setStageViewValues("paint", { "paint.composite.highlight": 2 }, "m1");
    setStageViewValues("paint", { "paint.composite.highlight": 4 }, "m2");
    setStageViewValues("paint", null, "m1");
    const { merged, masks } = useStageViewValues.getState();
    expect(merged).toEqual({ "paint.composite.highlight": 1 });
    expect(masks).toEqual({ m2: { "paint.composite.highlight": 4 } });
  });

  it("keeps the same empty object while no mask has any", () => {
    const empty = useStageViewValues.getState().masks;
    setStageViewValues("paint", { "paint.composite.highlight": 2 }, "m1");
    setStageViewValues("paint", null, "m1");
    expect(useStageViewValues.getState().masks).toBe(empty);
    expect(empty).toEqual({});
  });
});

describe("dropStageViewValues", () => {
  it("clears every value an extension set, the photo's and each mask's", () => {
    setStageViewValues("paint", { "paint.composite.highlight": 1 });
    setStageViewValues("paint", { "paint.composite.highlight": 2 }, "m1");
    setStageViewValues("other", { "other.glow.amount": 3 }, "m1");
    dropStageViewValues("paint");
    const { merged, masks } = useStageViewValues.getState();
    expect(merged).toEqual({});
    expect(masks).toEqual({ m1: { "other.glow.amount": 3 } });
  });
});
