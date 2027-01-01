// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { describe, expect, it } from "vitest";
import type { PixelLayer } from "@/catalog/pixel-layers";
import { V2_VARIANT, buildFragmentShader } from "./shaders";
import { mat3Apply } from "../transform";
import { buildStageInjection, dormantRule } from "./stage-injection";
import { isDormant } from "./stage-coverage";
import { checkStageContract } from "@/extensions/stage-validation";
import { layerPlace, uploadLayers } from "./stage-layers";
import { ranOutOfMemory } from "./gl-resources";
import { LAYERS_STAGE, LAYERS_TEXTURE } from "./stage-layers.fixtures";

const layer = (over: Partial<PixelLayer> = {}): Pick<PixelLayer, "place" | "turn"> => ({ turn: 0, ...over });

describe("layerPlace", () => {
  const at = (l: Pick<PixelLayer, "place" | "turn">, rotation: number, x: number, y: number) => {
    const p = mat3Apply(layerPlace(l, rotation), x, y);
    return [p.x, p.y].map((v) => Math.round(v * 1e6) / 1e6 + 0);
  };

  it("leaves a picture of the whole photo where it is", () => {
    expect(at(layer(), 0, 0.2, 0.7)).toEqual([0.2, 0.7]);
  });

  // The photo's top left corner goes to the top right, bottom right, bottom left.
  it.each([
    [90, 1, 0],
    [180, 1, 1],
    [270, 0, 1],
    [360, 0, 0],
    [-90, 0, 1],
  ])("takes the picture round with a photo turned by %i degrees", (turned, x, y) => {
    expect(at(layer(), turned, x, y)).toEqual([0, 0]);
  });

  it("counts the turn from the one the picture was made at", () => {
    expect(at(layer({ turn: 90 }), 90, 0.2, 0.7)).toEqual([0.2, 0.7]);
    expect(at(layer({ turn: 270 }), 0, 1, 0)).toEqual([0, 0]);
  });

  it("turns a placed picture ahead of its place", () => {
    // The right half of the photo.
    const half = layer({ place: [2, 0, -1, 0, 1, 0, 0, 0, 1] });
    expect(at(half, 0, 0.5, 0)).toEqual([0, 0]);
    expect(at(half, 90, 1, 0.5)).toEqual([0, 0]);
  });
});

describe("a stage that draws the layers", () => {
  const textOf = (stages: Parameters<typeof buildStageInjection>[0]): string =>
    buildFragmentShader(null, buildStageInjection(stages, V2_VARIANT).injection, V2_VARIANT);

  it("adds to the program's text only where the stage is in it", () => {
    const without = textOf([]);
    const text = textOf([LAYERS_STAGE]);
    expect(without).not.toMatch(/layers/i);
    expect(text).toMatch(/uniform highp sampler2DArray u_\w+_layers_tex;/);
  });

  it("is dormant while the frame draws none", () => {
    const rule = dormantRule(LAYERS_STAGE);
    expect(rule && isDormant(rule, {})).toBe(true);
    expect(rule && isDormant(rule, { [`${LAYERS_TEXTURE}.count`]: 1 })).toBe(false);
  });

  it("is taken as it is, and refused where its layers couldn't be drawn", () => {
    const error = (over: Partial<typeof LAYERS_STAGE>) => checkStageContract({ ...LAYERS_STAGE, ...over }, "acme").error;
    expect(error({})).toBeNull();
    expect(error({ phase: "scene-linear" })).toMatch(/only a display phase reads/);
    expect(error({ mask: { maskable: true } })).toMatch(/can't be maskable/);
    expect(error({ textures: [...LAYERS_STAGE.textures!, { key: "more", kind: "layers" }] })).toMatch(/at most one/);
    expect(error({ dormantWhen: { layers: 1 } })).toMatch(/dormant at 0/);
  });
});

it("has an export hear of layers larger than the graphics card takes", () => {
  const gl = { NO_ERROR: 0, getParameter: () => 4096, getError: () => 0, isContextLost: () => false } as unknown as WebGL2RenderingContext;
  const data = { data: new Uint8Array(0), width: 5016, height: 3344, layers: 1, format: "rgba8", version: 1 } as const;
  expect(uploadLayers(gl, data)).toBeNull();
  expect(ranOutOfMemory(gl)).toBe(true);
});
