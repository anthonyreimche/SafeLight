// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A geometry stage that declares fillsFrame draws the places past the photo's
// edge from inside it: its copies show where the frame was blank, they develop
// as the photo does, and masks measure them from where they sit.

import { describe, expect, it } from "vitest";
import { CURRENT_PROCESS_VERSION, DEFAULT_MASK_PANELS, LEGACY_PROCESS_VERSION, defaultMaskAdjustments, type Mask } from "@/catalog/types";
import type { ProcessingStageContribution } from "@/extensions/types";
import { OPEN_PROBE, builtinStages, floatImage, identityParams, pixelAt, withRenderer, type Frame } from "./webgl.test-support";

const W = 64;
const H = 48;
const ramp = (x: number) => 0.1 + (0.5 * x) / W;
const SOURCE = floatImage(W, H, (x) => [ramp(x), ramp(x), ramp(x)]);

/** Moves the view a quarter of the photo to the left: its left quarter is blank. */
const SHIFT: ProcessingStageContribution = {
  id: "acme.shift",
  name: "Shift",
  phase: "geometry",
  priority: 200,
  glsl: "srcUv.x -= 0.25;",
  uniforms: [],
};

/** Mirrors the photo across its left and right edges. */
const MIRROR: ProcessingStageContribution = {
  id: "acme.mirror",
  name: "Mirror",
  phase: "geometry",
  priority: 1,
  fillsFrame: true,
  glsl: "if (mirrorOn > 0.5) { slFilled = true; if (srcUv.x < 0.0) srcUv.x = -srcUv.x; }",
  uniforms: [{ key: "mirrorOn", glslType: "float", default: 0 }],
};

const frameOf = (over: {
  stages?: ProcessingStageContribution[];
  on?: number;
  masks?: Mask[];
  version?: number;
  straighten?: number;
}): Frame =>
  withRenderer(
    { stages: [...builtinStages(), ...(over.stages ?? [SHIFT, MIRROR])], pipeline: OPEN_PROBE, processVersionCap: 3 },
    (renderer) => {
      renderer.setImage(SOURCE);
      renderer.setContributedParams({ "acme.mirror.mirrorOn": over.on ?? 1 });
      renderer.setParams(
        identityParams({
          processVersion: over.version ?? CURRENT_PROCESS_VERSION,
          masks: over.masks ?? [],
          straighten: over.straighten ?? 0,
        }),
      );
      const frame = renderer.captureFloatFrame();
      if (!frame) throw new Error("captureFloatFrame returned null");
      return frame;
    },
  );

const at = (f: Frame, x: number, y = 24) => pixelAt(f, x, y)[1];

for (const version of [LEGACY_PROCESS_VERSION, CURRENT_PROCESS_VERSION, 3]) {
  describe(`a filling stage on process version ${version}`, () => {
    it("draws the blank part from where it sends it, whatever its priority", () => {
      const filled = frameOf({ version });
      const blank = frameOf({ version, on: 0 });
      // Frame column 4 sits 12 columns past the edge: source column 11.
      expect(at(filled, 4)).toBeCloseTo(at(filled, 27), 2);
      expect(Math.abs(at(blank, 4) - at(filled, 4))).toBeGreaterThan(0.02);
    });

    it("leaves the photo's own pixels as they were", () => {
      const filled = frameOf({ version });
      const plain = frameOf({ version, stages: [SHIFT] });
      for (let x = 17; x < W; x++) expect(at(filled, x)).toBeCloseTo(at(plain, x), 4);
    });
  });
}

it("fills the corners a straighten leaves, which the frame before the warp counts as outside", () => {
  const corners: ProcessingStageContribution = {
    ...MIRROR,
    glsl: "if (mirrorOn > 0.5) { slFilled = true; srcUv = abs(srcUv); srcUv = 1.0 - abs(1.0 - srcUv); }",
  };
  const filled = frameOf({ stages: [corners], straighten: 12 });
  const blank = frameOf({ stages: [corners], straighten: 12, on: 0 });
  expect(at(filled, 1, 1)).toBeGreaterThan(0.09);
  expect(Math.abs(at(filled, 1, 1) - at(blank, 1, 1))).toBeGreaterThan(0.01);
});

it("measures a mask from where the pixel is, not from where it is copied", () => {
  const right: Mask = {
    id: "m",
    name: "m",
    visible: true,
    invert: false,
    opacity: 100,
    adj: { ...defaultMaskAdjustments(), exposure: 100 },
    panels: [...DEFAULT_MASK_PANELS],
    // Covers everything from the photo's left edge on, nothing past it.
    components: [{ id: "c", kind: "linear", mode: "add", invert: false, linear: { x0: 0, y0: 0, x1: 0.001, y1: 0 } }],
  };
  const masked = frameOf({ masks: [right] });
  const plain = frameOf({});
  expect(at(masked, 40)).toBeGreaterThan(at(plain, 40) * 1.5);
  expect(at(masked, 4)).toBeCloseTo(at(plain, 4), 3);
});

it("gives any stage the pixel's own place as slPlaceUv", () => {
  const show: ProcessingStageContribution = {
    id: "acme.place",
    name: "Place",
    phase: "scene-linear",
    glsl: "lin = vec3(slPlaceUv.x < 0.0 ? 0.75 : 0.25);",
    uniforms: [],
  };
  const withFill = frameOf({ stages: [SHIFT, MIRROR, show] });
  expect(at(withFill, 4)).toBeGreaterThan(at(withFill, 40));
  const without = frameOf({ stages: [show] });
  expect(at(without, 4)).toBeCloseTo(at(without, 40), 4);
});

it("stays out of the live program until a photo turns it on, then fills as ever", () => {
  const dormant: ProcessingStageContribution = { ...MIRROR, dormantWhen: { mirrorOn: 0 } };
  const live = (values: number[]) =>
    withRenderer({ stages: [...builtinStages(), SHIFT, dormant], pipeline: OPEN_PROBE, processVersionCap: 3, skipDormantStages: true }, (renderer) => {
      renderer.setImage(SOURCE);
      renderer.setParams(identityParams({ processVersion: CURRENT_PROCESS_VERSION }));
      return values.map((on) => {
        renderer.setContributedParams({ "acme.mirror.mirrorOn": on });
        const f = renderer.captureFloatFrame();
        if (!f) throw new Error("captureFloatFrame returned null");
        return f;
      });
    });
  const [off, on, offAgain] = live([0, 1, 0]);
  expect(at(on, 4)).toBeCloseTo(at(frameOf({}), 4), 3);
  expect(at(off, 4)).toBeCloseTo(at(frameOf({ on: 0 }), 4), 3);
  expect(at(offAgain, 4)).toBeCloseTo(at(off, 4), 4);
});

// The copy's place jumps at the photo's edge. A mip level chosen from that
// jump reads the average of the whole photo along it.
it("keeps the mip level across the photo's edge", () => {
  const S = 512;
  const stripes = floatImage(S, S, (_x, y) => (y < S / 2 ? [0.1, 0.1, 0.1] : [0.9, 0.9, 0.9]));
  const far: ProcessingStageContribution = {
    ...MIRROR,
    glsl: "if (mirrorOn > 0.5) { slFilled = true; if (srcUv.x < 0.0) srcUv.x += 0.9; }",
  };
  const frame = withRenderer({ stages: [...builtinStages(), SHIFT, far], pipeline: OPEN_PROBE, processVersionCap: 3 }, (renderer) => {
    renderer.setImage(stripes);
    renderer.setContributedParams({ "acme.mirror.mirrorOn": 1 });
    renderer.setParams(identityParams({ processVersion: CURRENT_PROCESS_VERSION }));
    const f = renderer.captureFloatFrame();
    if (!f) throw new Error("captureFloatFrame returned null");
    return f;
  });
  const y = Math.floor(frame.height / 4);
  const seam = Math.round(frame.width / 4);
  for (let x = seam - 3; x <= seam + 3; x++) expect(pixelAt(frame, x, y)[1]).toBeCloseTo(pixelAt(frame, 5, y)[1], 3);
});
