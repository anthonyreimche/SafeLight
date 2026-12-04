// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A stage's derived uniforms (UniformDeclaration.derived) are worked out in the
// window from its other values whenever a frame's bag is made, the photo's and
// each mask copy's, and never stored: a value under a derived key in a bag is
// ignored. Array uniforms may be named in dormantWhen, compared element by
// element.

import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_DEVELOP_PARAMS, defaultMaskAdjustments, type Mask } from "@/catalog/types";
import { getAllDescriptors } from "@/extensions/param-registry";
import { resolvePipelineFor } from "@/extensions/pipelines";
import { registerProcessingStage, unregisterExtension } from "@/extensions/registry";
import type { ProcessingStageContribution, UniformValue } from "@/extensions/types";
import type { WorkerRequest } from "./render-protocol";
import { ParamSync } from "./render-bridge/param-sync";
import { stagesForWorker } from "./render-bridge/wiring";
import { frameStageBag } from "./stage-bag";
import { derivedUniformEntries } from "./stage-derived-uniforms";
import { maskInstances } from "./webgl/mask-stage-instances";
import { V2_VARIANT } from "./webgl/shaders";
import { isDormant } from "./webgl/stage-coverage";
import { dormantRule } from "./webgl/stage-injection";

type Values = Readonly<Record<string, UniformValue>>;

const drawsFor = (values: Values): Record<string, UniformValue> => ({
  draws: values.amount === 0 ? 0 : Math.ceil(Number(values.size) / 10),
});

const glow = (deriveUniforms: (values: Values) => Record<string, UniformValue> = drawsFor): ProcessingStageContribution => ({
  id: "acme.glow",
  name: "Glow",
  phase: "scene-linear",
  glsl: "lin += amount;",
  uniforms: [
    { key: "amount", glslType: "float", default: 0 },
    { key: "draws", glslType: "float", default: 0, derived: true },
  ],
  passes: [
    {
      glsl: "c = c;",
      iterations: { key: "draws", max: 10 },
      uniforms: [{ key: "size", glslType: "float", default: 20 }],
    },
  ],
  mask: { maskable: true },
  deriveUniforms,
});

const mask = (id: string, bag?: Record<string, unknown>): Mask => ({
  id,
  name: id,
  visible: true,
  invert: false,
  opacity: 100,
  adj: defaultMaskAdjustments(),
  panels: [],
  components: [],
  ...(bag ? { bag } : {}),
});

afterEach(() => {
  unregisterExtension("acme");
  vi.restoreAllMocks();
});

describe("derivedUniformEntries", () => {
  it("works the derived uniforms out from the stage's other values, inline and in its passes", () => {
    const bag = { "acme.glow.amount": 1, "acme.glow.size": 45 };
    expect(derivedUniformEntries([glow()], [], bag)).toEqual({ "acme.glow.draws": 5 });
  });

  it("hands the function each value as the uniform binds it: the default where the bag has none or one that doesn't fit", () => {
    const seen: Values[] = [];
    const stage = glow((values) => {
      seen.push(values);
      return { draws: 1 };
    });
    derivedUniformEntries([stage], [], { "acme.glow.amount": "loud", "acme.glow.draws": 9 });
    expect(seen).toEqual([{ amount: 0, size: 20 }]);
  });

  it("ignores a value stored under a derived key, as input and as output", () => {
    const bag = { "acme.glow.amount": 0, "acme.glow.draws": 7 };
    expect(derivedUniformEntries([glow()], [], bag)).toEqual({ "acme.glow.draws": 0 });
  });

  it("hands array uniforms over whole and takes arrays back", () => {
    const stage: ProcessingStageContribution = {
      id: "acme.curve",
      name: "Curve",
      phase: "scene-linear",
      glsl: "",
      uniforms: [
        { key: "nodes", glslType: "vec2", length: 2, default: [0, 0, 1, 1] },
        { key: "table", glslType: "float", length: 3, default: [0, 0, 0], derived: true },
      ],
      deriveUniforms: (values) => {
        const n = values.nodes as number[];
        return { table: [n[0], n[1] + n[2], n[3]] };
      },
    };
    expect(derivedUniformEntries([stage], [], { "acme.curve.nodes": [0, 0.5, 0.5, 1] })).toEqual({
      "acme.curve.table": [0, 1, 1],
    });
  });

  it("gives a result that doesn't fit, or is missing, the uniform's default", () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    // Extensions are plain JavaScript, so a result may be anything.
    const wrong = { ...glow(), deriveUniforms: (): Record<string, unknown> => ({ draws: "many" }) } as ProcessingStageContribution;
    expect(derivedUniformEntries([wrong], [], { "acme.glow.amount": 1 })).toEqual({ "acme.glow.draws": 0 });
    const none = glow(() => ({}));
    expect(derivedUniformEntries([none], [], { "acme.glow.amount": 1 })).toEqual({ "acme.glow.draws": 0 });
  });

  it("gives every derived uniform its default when the function throws, and the frame goes on", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const stage = {
      ...glow(() => {
        throw new Error("no");
      }),
      extensionId: "acme",
    };
    expect(derivedUniformEntries([stage], [], { "acme.glow.amount": 1 })).toEqual({ "acme.glow.draws": 0 });
    expect(console.error).toHaveBeenCalled();
  });

  it("runs the function again only when the values it reads change", () => {
    const fn = vi.fn(drawsFor);
    const stage = glow(fn);
    derivedUniformEntries([stage], [], { "acme.glow.amount": 1, "acme.glow.size": 30, other: 1 });
    derivedUniformEntries([stage], [], { "acme.glow.amount": 1, "acme.glow.size": 30, other: 2 });
    expect(fn).toHaveBeenCalledTimes(1);
    derivedUniformEntries([stage], [], { "acme.glow.amount": 1, "acme.glow.size": 40 });
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it("derives each mask copy from its mask's values, numbered as the renderer numbers the copies", () => {
    const masks = [
      mask("a", { "acme.glow.amount": 1, "acme.glow.size": 15 }),
      mask("b"),
      mask("c", { "acme.glow.amount": 1 }),
    ];
    expect(derivedUniformEntries([glow()], masks, { "acme.glow.amount": 0 })).toEqual({
      "acme.glow.draws": 0,
      "acme.glow@0.draws": 2,
      "acme.glow@1.draws": 2,
    });
    const copies = maskInstances([glow()], masks, V2_VARIANT);
    expect([...copies.slots.keys()]).toEqual(["acme.glow@0", "acme.glow@1"]);
  });

  it("leaves out a stage without deriveUniforms", () => {
    const { deriveUniforms: _, ...plain } = glow();
    expect(derivedUniformEntries([plain], [], { "acme.glow.amount": 1 })).toEqual({});
  });
});

describe("mask copies of a stage with derived uniforms", () => {
  it("never take a derived value from the mask's bag, and a mask holding only one runs no copy", () => {
    const masks = [mask("a", { "acme.glow.draws": 4 }), mask("b", { "acme.glow.amount": 1, "acme.glow.draws": 4 })];
    const copies = maskInstances([glow()], masks, V2_VARIANT);
    expect([...copies.slots.entries()]).toEqual([["acme.glow@0", 1]]);
    expect(copies.bag).toEqual({ "acme.glow@0.amount": 1 });
  });
});

describe("frameStageBag", () => {
  it("draws a registered stage's derived uniforms over what the bag stores", () => {
    registerProcessingStage("acme", glow());
    const params = { ...DEFAULT_DEVELOP_PARAMS, masks: [mask("a", { "acme.glow.amount": 1, "acme.glow.size": 31 })] };
    const bag = frameStageBag(params, { "acme.glow.amount": 1, "acme.glow.size": 45, "acme.glow.draws": 1 });
    expect(bag["acme.glow.draws"]).toBe(5);
    expect(bag["acme.glow@0.draws"]).toBe(4);
  });
});

describe("registration", () => {
  it("keeps derived uniforms out of the photo's params", () => {
    registerProcessingStage("acme", glow());
    expect(getAllDescriptors().has("acme.glow.amount")).toBe(true);
    expect(getAllDescriptors().has("acme.glow.draws")).toBe(false);
  });

  it("sends the worker the stage without its function, its derived uniforms still marked", () => {
    registerProcessingStage("acme", glow());
    const sent = stagesForWorker().find((s) => s.id === "acme.glow");
    expect(sent).toBeDefined();
    expect(sent).not.toHaveProperty("deriveUniforms");
    expect(sent?.uniforms.find((u) => u.key === "draws")?.derived).toBe(true);
    expect(() => structuredClone(sent)).not.toThrow();
  });
});

describe("dormantWhen on an array uniform", () => {
  const stage: ProcessingStageContribution = {
    id: "acme.sat",
    name: "Saturation curve",
    phase: "scene-linear",
    space: { encoding: "linear" },
    glsl: "",
    uniforms: [{ key: "gains", glslType: "float", length: 3, default: [1, 1, 1] }],
    dormantWhen: { gains: [1, 1, 1] },
  };

  it("holds while every element equals the rule's", () => {
    const rule = dormantRule(stage);
    expect(rule).not.toBeNull();
    expect(isDormant(rule!, {})).toBe(true);
    expect(isDormant(rule!, { "acme.sat.gains": [1, 1, 1] })).toBe(true);
    expect(isDormant(rule!, { "acme.sat.gains": [1, 1.2, 1] })).toBe(false);
  });

  it("reads a value of the wrong length as the default", () => {
    expect(isDormant(dormantRule(stage)!, { "acme.sat.gains": [2, 2] })).toBe(true);
  });
});

describe("a capture's bag patch", () => {
  it("carries the derived uniforms of the live bag with the patch over it, for the capture's masks", () => {
    registerProcessingStage("acme", glow());
    const sync = new ParamSync({ availability: "ready", disposed: false, heardAt: 0, post: () => {} });
    sync.setLiveBag(frameStageBag(DEFAULT_DEVELOP_PARAMS, { "acme.glow.amount": 1, "acme.glow.size": 45 }));
    const pipeline = resolvePipelineFor(DEFAULT_DEVELOP_PARAMS.displayTransform);
    const masks = [mask("a", { "acme.glow.amount": 1, "acme.glow.size": 71 })];
    const patch = sync.capturePatch(pipeline, { "acme.glow.size": 12 }, masks);
    expect(patch).toMatchObject({ "acme.glow.size": 12, "acme.glow.draws": 2, "acme.glow@0.draws": 8 });
    sync.dispose();
  });
});

describe("the live bag", () => {
  it("draws the derived uniforms of a stage registered after it was handed over, for the live masks", () => {
    let held: Record<string, unknown> = {};
    const sync = new ParamSync({
      availability: "ready",
      disposed: false,
      heardAt: 0,
      post: (m: WorkerRequest) => {
        if (m.cmd === "setContributedParams") held = m.bag;
        if (m.cmd !== "patchContributedParams") return;
        held = { ...held, ...m.set };
        for (const key of m.remove) delete held[key];
      },
    });
    const params = { ...DEFAULT_DEVELOP_PARAMS, masks: [mask("a", { "acme.glow.amount": 1, "acme.glow.size": 71 })] };
    sync.setLiveBag(frameStageBag(params, { "acme.glow.amount": 1, "acme.glow.size": 45 }));
    sync.setParams(params);
    expect(held["acme.glow.draws"]).toBeUndefined();
    registerProcessingStage("acme", glow());
    sync.refreshDerived();
    expect(held).toMatchObject({ "acme.glow.draws": 5, "acme.glow@0.draws": 8 });
    sync.dispose();
  });
});
