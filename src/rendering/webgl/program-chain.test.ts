import { describe, expect, it } from "vitest";
import type { ProcessingStageContribution } from "@/extensions/types";
import type { InjectionStep } from "./stage-injection";
import {
  carryAt,
  carryLayers,
  carryOutputDeclarations,
  carryRestoreGlsl,
  carrySaveGlsl,
  chainUnits,
  isLimitFailure,
  maxCarryLayers,
  planLinks,
  splitLink,
  stageCost,
  type CarryContext,
} from "./program-chain";

type StageStep = Extract<InjectionStep, { kind: "stage" }>;

const stage = (stageId: string, group: StageStep["group"], anchor?: StageStep["anchor"]): InjectionStep => ({
  kind: "stage",
  group,
  stageId,
  ...(anchor ? { anchor } : {}),
});

const STEPS: InjectionStep[] = [
  stage("crop", "srcUv", "geometry"),
  stage("warp", "srcUv"),
  stage("heal", "noiseReduction", "retouch"),
  stage("nr.a", "noiseReduction"),
  { kind: "convert", group: "noiseReduction", domain: "scene", from: undefined, to: undefined },
  stage("nr.b", "noiseReduction"),
  stage("wb", "sceneLinear", "white-balance"),
  stage("tone", "sceneLinear", "tone"),
  stage("masks", "sceneLinear", "masks"),
  stage("sl.a", "sceneLinear"),
  stage("sl.a@0", "sceneLinear"),
  stage("sl.b", "sceneLinear"),
  stage("display", "effects", "display-basic"),
  stage("sharpen", "effects", "sharpen"),
  stage("fx.a", "effects"),
  stage("fx.b", "effects"),
];

describe("chainUnits", () => {
  it("lays the stages out as main() runs them", () => {
    const { context, first, units } = chainUnits(STEPS);
    expect(context).toEqual(["crop", "warp"]);
    expect(first).toEqual(["heal"]);
    expect(units.map((u) => [u.region, u.stageIds])).toEqual([
      ["noise", ["nr.a"]],
      ["noise", ["nr.b"]],
      ["R3", ["wb", "tone", "masks"]],
      ["scene", ["sl.a", "sl.a@0"]],
      ["scene", ["sl.b"]],
      ["R5", ["display", "sharpen"]],
      ["effects", ["fx.a"]],
      ["effects", ["fx.b"]],
    ]);
  });

  it("cuts ahead of a stage, or at the end of the group before an atomic region", () => {
    const { units } = chainUnits(STEPS);
    expect(units.map((u) => u.cut)).toEqual([
      { before: "nr.a" },
      { before: "nr.b" },
      { endOf: "noiseReduction" },
      { before: "sl.a" },
      { before: "sl.b" },
      { endOf: "sceneLinear" },
      { before: "fx.a" },
      { before: "fx.b" },
    ]);
  });

  it("puts a transform's pre-pass with the display conversion it feeds", () => {
    const steps = [...STEPS.slice(0, 12), stage("tm", "sceneLinear"), ...STEPS.slice(12)];
    const { units } = chainUnits(steps, "tm");
    const r5 = units.find((u) => u.region === "R5")!;
    expect(r5.stageIds).toEqual(["tm", "display", "sharpen"]);
    expect(r5.cut).toEqual({ before: "tm" });
  });
});

describe("planLinks", () => {
  it("fills each link up to the budget", () => {
    const costs = [3, 3, 3, 3, 3].map((samplers) => ({ samplers, rows: 10 }));
    expect(planLinks(costs, { samplers: 7, rows: 1000 })).toEqual([0, 2, 4]);
  });

  it("counts rows as well as samplers", () => {
    const costs = [0, 0, 0].map(() => ({ samplers: 0, rows: 400 }));
    expect(planLinks(costs, { samplers: 10, rows: 900 })).toEqual([0, 2]);
  });

  it("gives a unit over the budget alone a link of its own", () => {
    const costs = [{ samplers: 1, rows: 0 }, { samplers: 20, rows: 0 }, { samplers: 1, rows: 0 }];
    expect(planLinks(costs, { samplers: 10, rows: 1000 })).toEqual([0, 1, 2]);
  });

  it("holds a link's stage text to the budget given", () => {
    const costs = [0, 0, 0].map(() => ({ samplers: 0, rows: 0, text: 5000 }));
    expect(planLinks(costs, { samplers: 10, rows: 900, text: 12000 })).toEqual([0, 2]);
    expect(planLinks(costs, { samplers: 10, rows: 900 })).toEqual([0]);
  });

  it("cuts only where it may", () => {
    const costs = [3, 3, 3, 3].map((samplers) => ({ samplers, rows: 0 }));
    expect(planLinks(costs, { samplers: 7, rows: 100 }, (unit) => unit !== 2)).toEqual([0, 3]);
  });

  it("keeps everything in one link when it fits", () => {
    expect(planLinks([{ samplers: 2, rows: 5 }, { samplers: 2, rows: 5 }], { samplers: 10, rows: 100 })).toEqual([0]);
  });
});

describe("splitLink", () => {
  const costs = [1, 1, 1, 1].map((samplers) => ({ samplers, rows: 0 }));
  it("halves a link by cost", () => {
    expect(splitLink([0], 0, costs)).toEqual([0, 2]);
    expect(splitLink([0, 2], 1, costs)).toEqual([0, 2, 3]);
  });
  it("splits where it may nearest the middle", () => {
    expect(splitLink([0], 0, costs, (unit) => unit !== 2)).toEqual([0, 1]);
    expect(splitLink([0], 0, costs, () => false)).toBeNull();
  });
  it("can't split a single unit", () => {
    expect(splitLink([0, 1], 0, costs)).toBeNull();
  });
});

describe("stageCost", () => {
  const base: ProcessingStageContribution = { id: "x", name: "x", phase: "effects", glsl: "c *= k;", uniforms: [] };
  it("counts the uniforms the inline code names, a row an element", () => {
    const s: ProcessingStageContribution = {
      ...base,
      glsl: "c *= k + t[0].x;",
      uniforms: [
        { key: "k", glslType: "float", default: 1 },
        { key: "t", glslType: "vec4", length: 8, default: 0 },
        { key: "m", glslType: "mat3", default: [1, 0, 0, 0, 1, 0, 0, 0, 1] },
        { key: "unused", glslType: "float", length: 64, default: 0 },
      ],
    };
    expect(stageCost(s, false)).toMatchObject({ samplers: 0, rows: 9 });
  });
  it("counts a result sampler unless the results are layered, and the textures read", () => {
    const s: ProcessingStageContribution = {
      ...base,
      glsl: "c = stageResult + texture(lut, c.rg).rgb;",
      passes: [{ glsl: "" }],
      textures: [
        { key: "lut", kind: "lut", width: 4, height: 4, format: "rgba8" },
        { key: "cov", kind: "coverage" },
      ],
    };
    expect(stageCost(s, false).samplers).toBe(2);
    expect(stageCost(s, true).samplers).toBe(1);
    expect(stageCost({ ...s, glsl: `${s.glsl} c += texelFetch(stageResultSampler, ivec2(0), 0).rgb;` }, true).samplers).toBe(2);
  });
});

describe("carryAt", () => {
  const { units } = chainUnits(STEPS);
  const at = (id: string): number => units.findIndex((u) => u.stageIds.includes(id) || u.stageIds[0] === id);
  const none: CarryContext = { masks: false, shoulderGain: false, sharpenViz: false, variables: [] };
  const names = (ctx: CarryContext, i: number): string[] =>
    carryAt(units, i, ctx).fields.flatMap((f) => (f.part === "low" ? [] : [f.name]));
  const LIN = ["lin"];

  it("hands over lin up to the display conversion and c after it", () => {
    expect(names(none, at("nr.b"))).toEqual(LIN);
    expect(names(none, at("wb"))).toEqual(LIN);
    expect(names(none, at("sl.b"))).toEqual(LIN);
    expect(names(none, at("display"))).toEqual(LIN);
    expect(names(none, at("fx.a"))).toEqual(["c", "slSceneLuma"]);
  });

  it("hands over the colour in two parts, its half-precision value and the rest", () => {
    const fields = carryAt(units, at("sl.b"), none).fields;
    expect(fields.map((f) => [f.name, f.part])).toEqual([
      ["lin", "high"],
      ["lin", "low"],
    ]);
  });

  it("hands over the masks' coverage once it is known", () => {
    const masks = { ...none, masks: true };
    expect(names(masks, at("wb"))).toEqual(LIN);
    const scene = carryAt(units, at("sl.b"), masks);
    expect(names(masks, at("sl.b")).slice(0, 2)).toEqual(["lin", "vizCov"]);
    expect(scene.fields.at(-1)!.name).toBe("mcovs[15]");
    expect(scene.maskSlot).toBe(7);
    expect(carryLayers(scene, 0)).toBe(2);
    expect(carryLayers(scene, 1)).toBe(2);
    expect(carryLayers(scene, 2)).toBe(3);
    expect(carryLayers(scene, 5)).toBe(3);
    expect(carryLayers(scene, 6)).toBe(4);
    expect(maxCarryLayers(scene)).toBe(6);
  });

  // SwiftShader draws to 6 buffers: the low part would take a cut after the
  // display conversion with every mask past them.
  it("hands over the colour whole where its low part would pass the draw buffers", () => {
    const tools = { ...none, masks: true, sharpenViz: true };
    expect(maxCarryLayers(carryAt(units, at("fx.b"), tools))).toBe(7);
    const fitted = carryAt(units, at("fx.b"), { ...tools, drawBuffers: 6 });
    expect(fitted.fields.slice(0, 2).map((f) => [f.name, f.part])).toEqual([
      ["c", undefined],
      ["vizCov", undefined],
    ]);
    expect(maxCarryLayers(fitted)).toBe(6);
    expect(carryAt(units, at("sl.b"), { ...tools, drawBuffers: 6 }).fields[1].part).toBe("low");
  });

  it("hands over a filling stage's light while a later stage reads it", () => {
    const filled = { ...none, fillGain: ["sl.b"] };
    expect(names(filled, at("sl.b"))).toEqual(["lin", "slFillGain"]);
    expect(names(filled, at("fx.a"))).toEqual(["c", "slSceneLuma"]);
  });

  it("hands over the tone block's shoulder gain until the display conversion, and the sharpening preview after it", () => {
    const tools = { ...none, shoulderGain: true, sharpenViz: true };
    expect(names(tools, at("nr.b"))).toEqual(LIN);
    expect(names(tools, at("sl.b"))).toEqual(["lin", "slShoulderGain"]);
    expect(names(tools, at("display"))).toEqual(["lin", "slShoulderGain"]);
    expect(names(tools, at("fx.b"))).toEqual(["c", "slSceneLuma", "sharpenViz"]);
  });

  it("hands over an inter-stage variable only between its producer and a consumer", () => {
    const ctx: CarryContext = {
      ...none,
      variables: [{ producer: "nr.a", consumers: ["fx.a"], variable: { name: "v", glslType: "vec2" } }],
    };
    expect(names(ctx, at("nr.b"))).toEqual(["lin", "isv_v"]);
    expect(names(ctx, at("fx.a"))).toEqual(["c", "slSceneLuma", "isv_v"]);
    expect(names(ctx, at("fx.b"))).toEqual(["c", "slSceneLuma"]);
  });
});

describe("carry GLSL", () => {
  const layout = carryAt(chainUnits(STEPS).units, 6, {
    masks: true,
    shoulderGain: false,
    sharpenViz: true,
    variables: [],
  });

  it("saves every layer and ends the draw", () => {
    const glsl = carrySaveGlsl(layout);
    expect(glsl).toContain("vec3 slHigh = vec3(unpackHalf2x16(packHalf2x16(c.xy)), unpackHalf2x16(packHalf2x16(c.zz)).x);");
    expect(glsl).toContain("vec3 slLow = c - slHigh;");
    expect(glsl).toContain("fragColor = vec4(slHigh.x, slHigh.y, slHigh.z, slLow.x);");
    expect(glsl).toContain("slCarryOut1 = vec4(slLow.y, slLow.z, vizCov, slSceneLuma);");
    expect(glsl).toContain("slCarryOut2 = vec4(sharpenViz, mcovs[0], mcovs[1], mcovs[2]);");
    expect(glsl).toContain("slCarryOut6 = vec4(mcovs[15], 0.0, 0.0, 0.0);");
    expect(glsl.trim().endsWith("return;\n}")).toBe(true);
    expect(carryOutputDeclarations(layout)).toEqual(
      [1, 2, 3, 4, 5, 6].map((i) => `layout(location = ${i}) out vec4 slCarryOut${i};`),
    );
  });

  it("restores each field from its layer, reading the layers a frame left out as zero", () => {
    const glsl = carryRestoreGlsl(layout);
    expect(glsl).toContain("ivec2 slAt = ivec2(gl_FragCoord.xy) - uSlCarryOrigin;");
    expect(glsl).toContain("vec4 slIn0 = texelFetch(uSlCarry, ivec3(slAt, 0), 0);");
    expect(glsl).toContain("vec4 slIn2 = uSlCarryLayers > 2 ? texelFetch(uSlCarry, ivec3(slAt, 2), 0) : vec4(0.0);");
    expect(glsl).toContain("c = vec3(slIn0.x, slIn0.y, slIn0.z);");
    expect(glsl).toContain("c += vec3(slIn0.w, slIn1.x, slIn1.y);");
    expect(glsl).toContain("vizCov = slIn1.z;");
    expect(glsl).toContain("mcovs[15] = slIn6.x;");
  });
});

describe("isLimitFailure", () => {
  it("tells the shader's limits from a broken stage", () => {
    expect(isLimitFailure("Program link failed: FRAGMENT shader texture image units count exceeds MAX_TEXTURE_IMAGE_UNITS(16)")).toBe(true);
    expect(isLimitFailure("Program link failed: FRAGMENT shader uniforms count exceeds MAX_FRAGMENT_UNIFORM_VECTORS(1024)")).toBe(true);
    expect(isLimitFailure("Shader compile failed: ERROR: 0:12: 'foo' : undeclared identifier")).toBe(false);
  });
});
