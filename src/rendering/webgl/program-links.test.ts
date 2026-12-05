import { describe, expect, it } from "vitest";
import type { ProcessingStageContribution } from "@/extensions/types";
import { essentialStages } from "./essential-stages.fixtures";
import { chainLayout, exitUnit, linkOfUnit, linkSpec, planChain } from "./program-links";
import { buildFragmentShader, V2_VARIANT } from "./shaders";
import { buildStageInjection } from "./stage-injection";

const ext = (id: string, phase: ProcessingStageContribution["phase"], glsl: string, extra: Partial<ProcessingStageContribution> = {}): ProcessingStageContribution => ({
  id,
  name: id,
  phase,
  glsl,
  uniforms: [{ key: "amount", glslType: "float", default: 0 }],
  ...extra,
});

const STAGES: ProcessingStageContribution[] = [
  ...essentialStages(3),
  ext("t.decode", "decode", "lin *= 1.0 + amount;"),
  ext("t.scene", "scene-linear", "lin += amount;", {
    produces: [{ name: "tSceneMark", glslType: "float", producer: "amount" }],
  }),
  ext("t.display", "display-adjust", "c *= 1.0 - amount;", { space: { encoding: "perceptual" } }),
  ext("t.fx", "effects", "c += isv_tSceneMark * amount;", { consumes: ["tSceneMark"] }),
];

const layout = chainLayout(STAGES, V2_VARIANT, 10);
const units = layout.units.units;
const unitOf = (id: string): number => units.findIndex((u) => u.stageIds.includes(id));
const linkText = (starts: number[], i: number): string => {
  const spec = linkSpec(layout, starts, i);
  return buildFragmentShader(null, buildStageInjection(STAGES, V2_VARIANT, 10, undefined, undefined, spec).injection, V2_VARIANT);
};

describe("chainLayout", () => {
  it("leaves the single program's text as it was", () => {
    const whole = buildFragmentShader(null, buildStageInjection(STAGES, V2_VARIANT, 10).injection, V2_VARIANT);
    expect(buildFragmentShader(null, layout.whole.injection, V2_VARIANT)).toBe(whole);
    expect(whole).not.toContain("slCarry");
  });

  it("finds Masking, the tone block's shoulder gain and the sharpening preview", () => {
    expect(layout.masks).toBe("safelight.masks.coverage");
    expect(layout.ctx.shoulderGain).toBe(true);
    expect(layout.ctx.sharpenViz).toBe(true);
  });

  it("plans one link while everything fits", () => {
    expect(planChain(layout, { samplers: 16, rows: 4096 })).toEqual([0]);
  });
});

describe("a link's text", () => {
  // Cut ahead of the scene-linear stage and ahead of the effects stage.
  const starts = [0, unitOf("t.scene"), unitOf("t.fx")];

  it("writes its own stages and the context, not the others'", () => {
    const first = linkText(starts, 0);
    const middle = linkText(starts, 1);
    const last = linkText(starts, 2);
    expect(first).toMatch(/lin \*= 1\.0 \+ u_\w+_amount;/);
    expect(middle).not.toMatch(/lin \*= 1\.0 \+ u_\w+_amount;/);
    expect(middle).toMatch(/lin \+= u_\w+_amount;/);
    expect(last).toMatch(/c \+= isv_tSceneMark \* u_\w+_amount;/);
    expect(last).not.toMatch(/lin \+= u_\w+_amount;/);
    for (const text of [first, middle, last]) expect(text).toContain("cropTransformUV");
  });

  it("saves at its exit and restores at its entry", () => {
    const first = linkText(starts, 0);
    const middle = linkText(starts, 1);
    const last = linkText(starts, 2);
    expect(first).toContain("layout(location = 0) out vec4 fragColor;");
    expect(first).toContain("fragColor = vec4(slHigh.x, slHigh.y, slHigh.z, slLow.x);");
    expect(first).toContain("slCarryOut1 = vec4(slLow.y, slLow.z, vizCov, slShoulderGain);");
    expect(first).not.toContain("uSlCarry");
    expect(middle).toContain("uniform highp sampler2DArray uSlCarry;");
    expect(middle).toContain("lin = vec3(slIn0.x, slIn0.y, slIn0.z);");
    expect(middle).toContain("float slShoulderGain;");
    expect(middle).toContain("vec3 slLow = c - slHigh;");
    expect(middle).toContain("isv_tSceneMark");
    expect(last).toContain("c = vec3(slIn0.x, slIn0.y, slIn0.z);");
    expect(last).toContain("isv_tSceneMark = slIn");
    expect(last).toContain("out vec4 fragColor;");
    expect(last).not.toContain("layout(location = 0) out vec4 fragColor;");
  });

  it("writes Masking where mask stage 2 runs apart from the coverage", () => {
    const r5 = unitOf("safelight.basic.display");
    expect(linkText([0, r5], 1)).toContain("uMaskAdj0");
    expect(linkSpec(layout, [0, r5], 1).emits.has("safelight.masks.coverage")).toBe(true);
    expect(linkSpec(layout, [0, unitOf("t.fx")], 1).emits.has("safelight.masks.coverage")).toBe(false);
  });

  it("restores ahead of the stage's block and its split exit", () => {
    const middle = linkText(starts, 1);
    expect(middle.indexOf("lin = vec3(slIn0.x")).toBeLessThan(middle.search(/lin \+= u_\w+_amount;/));
  });
});

describe("exitUnit", () => {
  it("puts each measurement exit in the unit it stops in", () => {
    const r3 = units.findIndex((u) => u.region === "R3");
    const r5 = units.findIndex((u) => u.region === "R5");
    expect(exitUnit(layout, "decode")).toBe(r3);
    expect(exitUnit(layout, "mask")).toBe(r3);
    expect(exitUnit(layout, "scene")).toBe(r5);
    const fx = STAGES.find((s) => s.id === "t.fx")!;
    expect(exitUnit(layout, "stage-input:x", fx)).toBe(unitOf("t.fx"));
    expect(linkOfUnit([0, 3, 7], 5)).toBe(1);
    expect(linkOfUnit([0, 3, 7], 7)).toBe(2);
  });

  it("puts a dormant stage's input exit where the stage would run", () => {
    const dormant = (id: string, phase: ProcessingStageContribution["phase"], priority: number) =>
      ext(id, phase, "lin *= 1.0;", { priority });
    const without = (s: ProcessingStageContribution) => {
      const set = STAGES.filter((t) => t.id !== s.id);
      return chainLayout(set, V2_VARIANT, 10, s, [...STAGES, s]);
    };
    // After the scene-linear stage of its group.
    const late = dormant("t.late", "scene-linear", 500);
    const lateLayout = without(late);
    expect(lateLayout.whole.inputAfter).toBe("t.scene");
    expect(exitUnit(lateLayout, "stage-input:x", late)).toBe(lateLayout.units.units.findIndex((u) => u.stageIds.includes("t.scene")));
    // First of its group: after R3, ahead of the group's first stage.
    const early = dormant("t.early", "scene-linear", 1);
    const earlyLayout = without(early);
    expect(earlyLayout.whole.inputAfter).toBeNull();
    expect(exitUnit(earlyLayout, "stage-input:x", early)).toBe(earlyLayout.units.units.findIndex((u) => u.region === "R3"));
  });
});
