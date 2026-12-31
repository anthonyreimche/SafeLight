// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Core's own models, read-only through api.develop, so an extension that needs
// the white-balance curve, the photo's geometry, the develop controls' ranges
// or a history label core writes reads core's rather than keeping a copy that
// drifts. In the dom project because host.tsx's import graph reaches stores
// that expect a window.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { makeScopedAPI } from "./host";
import { registerProcessingStage, unregisterExtension } from "./registry";
import type { ProcessingStageContribution } from "./types";
import { normalizeParams } from "@/catalog/types";
import { UPDATE_PROCESSING_LABEL } from "@/catalog/process-version";
import {
  TEMPERATURE_MAX_K,
  TEMPERATURE_MIN_K,
  TINT_RANGE,
  blackbodyLinear,
  kelvinForGainRatio,
  kelvinFromWhiteBalanceGains,
  tintForGreenGain,
  tintGain,
  whiteBalanceGain,
  whiteBalanceGains,
} from "@/rendering/blackbody";
import { maxCropForTransform } from "@/rendering/crop-fit";
import { imageSpaceMatrix } from "@/rendering/geometry";
import { photoGeometry } from "@/rendering/photo-geometry";
import { mat3Invert, type Mat3 } from "@/rendering/transform";
import * as photoAutoAdjust from "@/state/photo-auto-adjust";
import { useDevelopStore } from "@/state/develop-store";

class SilentChannel {
  postMessage(): void {}
  addEventListener(): void {}
  removeEventListener(): void {}
  close(): void {}
}

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal("BroadcastChannel", SilentChannel);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const api = () => makeScopedAPI("ext.models");
const I: Mat3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const close = (a: readonly number[], b: readonly number[]) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i], 12));

describe("api.develop.whiteBalance", () => {
  it("is core's blackbody model, the one the shader and the Auto buttons use", () => {
    const wb = api().develop.whiteBalance;
    expect(wb.blackbodyLinear).toBe(blackbodyLinear);
    expect(wb.gain).toBe(whiteBalanceGain);
    expect(wb.gains).toBe(whiteBalanceGains);
    expect(wb.tintGain).toBe(tintGain);
    expect(wb.tintForGreenGain).toBe(tintForGreenGain);
    expect(wb.kelvinForGainRatio).toBe(kelvinForGainRatio);
    expect(wb.kelvinFromGains).toBe(kelvinFromWhiteBalanceGains);
    expect([wb.TEMPERATURE_MIN, wb.TEMPERATURE_MAX, wb.TINT_RANGE]).toEqual([TEMPERATURE_MIN_K, TEMPERATURE_MAX_K, TINT_RANGE]);
  });

  it("can't be changed by an extension", () => {
    expect(Object.isFrozen(api().develop.whiteBalance)).toBe(true);
  });
});

describe("api.develop.labels", () => {
  it("names the history step core writes for Update processing", () => {
    expect(api().develop.labels.updateProcessing).toBe(UPDATE_PROCESSING_LABEL);
    expect(Object.isFrozen(api().develop.labels)).toBe(true);
  });
});

describe("api.develop.controls", () => {
  afterEach(() => useDevelopStore.setState({ asShotTemperature: 6500 }));

  it("lists core's develop values with the ranges, steps and defaults their panels use", () => {
    expect(api().develop.controls.get("exposure")).toEqual({
      key: "exposure",
      label: "Exposure",
      group: "Basic",
      toolId: "safelight.basic",
      kind: "number",
      min: -5,
      max: 5,
      step: 0.1,
      decimals: 2,
      unit: "EV",
      default: 0,
    });
    expect(api().develop.controls.get("transform.flipH")).toMatchObject({ kind: "switch", default: false });
    expect(api().develop.controls.get("uprightMode")?.choices?.map((c) => c.value)).toContain("level");
    expect(api().develop.controls.list().map((c) => c.key)).toEqual(expect.arrayContaining(["vignette.amount", "hsl.hue.red"]));
  });

  it("starts Temp at the open photo's as-shot temperature", () => {
    useDevelopStore.setState({ asShotTemperature: 4800 });
    expect(api().develop.controls.get("temperature")).toMatchObject({ default: 4800, defaultFrom: "asShot", unit: "K" });
  });

  it("is undefined for a key core doesn't hold", () => {
    expect(api().develop.controls.get("acme.amount")).toBeUndefined();
  });

  it("hands out copies, so a change to one never reaches core's table", () => {
    const [first] = api().develop.controls.list();
    first.label = "Changed";
    first.choices = [];
    expect(api().develop.controls.list()[0].label).not.toBe("Changed");
    const upright = api().develop.controls.get("uprightMode");
    expect(Object.isFrozen(upright?.choices)).toBe(true);
  });
});

describe("api.develop.geometry", () => {
  const geometryStage: ProcessingStageContribution = {
    id: "safelight.crop.geometry",
    name: "Crop & Straighten",
    phase: "geometry",
    anchor: "geometry",
    glsl: "",
    uniforms: [
      { key: "uCrop", glslType: "vec4", default: [0, 0, 1, 1] },
      { key: "uInvTransform", glslType: "mat3", space: "image", default: I },
    ],
    geometry: { region: "uCrop", inverse: "uInvTransform" },
    derive: (p) => {
      const t = (p.straighten * Math.PI) / 180;
      return {
        uCrop: [p.crop.x, p.crop.y, p.crop.width, p.crop.height],
        uInvTransform: { square: [Math.cos(t), -Math.sin(t), 0, Math.sin(t), Math.cos(t), 0, 0, 0, 1], normalized: I },
      };
    },
  };

  afterEach(() => unregisterExtension("safelight.crop"));

  it("is the whole image, unchanged, with no geometry stage", () => {
    expect(api().develop.geometry(normalizeParams({ straighten: 12 }), 1.5)).toEqual({
      region: { x: 0, y: 0, width: 1, height: 1 },
      inverse: I,
      forward: I,
    });
  });

  it("is what the geometry stage derives from the params given, for the image's aspect", () => {
    registerProcessingStage("safelight.crop", geometryStage);
    const crop = { x: 0.1, y: 0.2, width: 0.5, height: 0.6 };
    const g = api().develop.geometry(normalizeParams({ straighten: 8, crop }), 1.5);
    const t = (8 * Math.PI) / 180;
    const expected = imageSpaceMatrix(
      { square: [Math.cos(t), -Math.sin(t), 0, Math.sin(t), Math.cos(t), 0, 0, 0, 1], normalized: I },
      1.5,
    );
    expect(g.region).toEqual(crop);
    close(g.inverse, expected);
    close(g.forward, mat3Invert(expected));
  });

  it("hands out copies, so changing one never moves the photo", () => {
    registerProcessingStage("safelight.crop", geometryStage);
    const params = normalizeParams({ straighten: 5 });
    const first = api().develop.geometry(params, 1.5);
    const kept = [...first.inverse];
    first.inverse[0] = 99;
    first.region.width = 0;
    const again = api().develop.geometry(params, 1.5);
    expect(again.inverse).toEqual(kept);
    expect(again.region.width).toBe(1);
  });

  it("leaves the canvas's geometry the same object, so what is drawn from it stays put", () => {
    registerProcessingStage("safelight.crop", geometryStage);
    const live = normalizeParams({ straighten: 3 });
    const drawn = photoGeometry(live, 1.5);
    api().develop.geometry(normalizeParams({ straighten: 20 }), 1.5);
    expect(photoGeometry(live, 1.5)).toBe(drawn);
  });
});

describe("api.develop.maxCropForTransform", () => {
  it("is core's", () => {
    expect(api().develop.maxCropForTransform).toBe(maxCropForTransform);
  });
});

describe("api.develop.autoAdjust.forPhoto", () => {
  it("is core's headless Auto Tone and Auto White Balance", async () => {
    const run = vi.spyOn(photoAutoAdjust, "autoAdjustPhoto").mockResolvedValue({ exposure: 0.5 });
    await expect(api().develop.autoAdjust.forPhoto("p", { tone: true })).resolves.toEqual({ exposure: 0.5 });
    expect(run).toHaveBeenCalledWith("p", expect.objectContaining({ tone: true }));
  });
});
