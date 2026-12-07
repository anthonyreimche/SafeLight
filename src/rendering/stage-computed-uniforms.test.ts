// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A stage's computed uniforms (UniformDeclaration.computed) are worked out by
// its extension for each photo, and stored on the photo only once Develop has
// opened it. A render of a stored photo asks each stage's computeUniforms for
// them, from the photo, its stored bag and the decode the render draws from.

import { afterEach, describe, expect, it, vi } from "vitest";
import type { CatalogPhoto } from "@/catalog/types";
import type { DecodedImage } from "@/catalog/load-image";
import type { ComputeUniformsInput, ProcessingStageContribution } from "@/extensions/types";
import { encodeHalf } from "@/raw/half-float";
import { registerProcessingStage, unregisterExtension } from "@/extensions/registry";
import { stagesForWorker } from "./render-bridge/wiring";
import { COMPUTE_UNIFORMS_TIMEOUT_MS, computedUniformEntries, decodedSource } from "./stage-computed-uniforms";
import type { SourceSample } from "./source-sample";

type Stage = ProcessingStageContribution & { extensionId?: string };

const PHOTO = { id: "p1", filename: "p1.ARW", exif: { iso: 400 } } as unknown as CatalogPhoto;
const SAMPLE: SourceSample = {
  data: new Float32Array(4),
  width: 1,
  height: 1,
  x: 0,
  y: 0,
  sourceWidth: 1,
  sourceHeight: 1,
};
const SOURCE = { sourceSize: { width: 6000, height: 4000 }, readSourceSample: async () => SAMPLE };

function lens(computeUniforms?: Stage["computeUniforms"]): Stage {
  return {
    id: "acme.lens",
    extensionId: "acme",
    name: "Lens",
    phase: "scene-linear",
    glsl: "lin *= 1.0 + k1 + k2 * amount;",
    uniforms: [
      { key: "k1", glslType: "float", default: 0, computed: true },
      { key: "amount", glslType: "float", default: 0 },
    ],
    passes: [{ glsl: "c = c;", uniforms: [{ key: "k2", glslType: "float", default: 0, computed: true }] }],
    computeUniforms,
  };
}

afterEach(() => {
  unregisterExtension("acme");
  vi.restoreAllMocks();
});

describe("computedUniformEntries", () => {
  it("works out each stage's computed uniforms, inline and in its passes, under their bag keys", async () => {
    const entries = await computedUniformEntries([lens(() => ({ k1: 0.25, k2: -0.5 }))], PHOTO, {}, SOURCE);
    expect(entries).toEqual({ "acme.lens.k1": 0.25, "acme.lens.k2": -0.5 });
  });

  it("hands the stage the photo, its stored bag and the decode's size and sample", async () => {
    const seen: ComputeUniformsInput[] = [];
    const bag = { "acme.lens.amount": 1, "acme:state": { mode: "profile" } };
    await computedUniformEntries(
      [
        lens(async (input) => {
          seen.push(input);
          return { k1: (await input.readSourceSample()) === SAMPLE ? 1 : 0 };
        }),
      ],
      PHOTO,
      bag,
      SOURCE,
    );
    expect(seen).toHaveLength(1);
    expect(seen[0].photo).toBe(PHOTO);
    expect(seen[0].paramBag).toEqual(bag);
    expect(seen[0].sourceSize).toEqual({ width: 6000, height: 4000 });
  });

  // Several stages of one extension may share one piece of work, as a lens
  // profile all of its stages draw from: one input object for the photo lets
  // them keep it, and the sample is read once.
  it("gives every stage the same input, and reads the sample once however many ask", async () => {
    const read = vi.fn(async () => SAMPLE);
    const inputs: ComputeUniformsInput[] = [];
    const asking = (id: string): Stage => ({
      ...lens(async (input) => {
        inputs.push(input);
        await input.readSourceSample();
        return { k1: 1 };
      }),
      id,
    });
    const entries = await computedUniformEntries([asking("acme.a"), asking("acme.b")], PHOTO, {}, { ...SOURCE, readSourceSample: read });
    expect(entries).toEqual({ "acme.a.k1": 1, "acme.b.k1": 1 });
    expect(inputs[0]).toBe(inputs[1]);
    expect(read).toHaveBeenCalledTimes(1);
  });

  it("keeps only values that fit a computed uniform of the stage, with a warning", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const stage = lens(() => ({ k1: "far", k2: 0.5, amount: 3, other: 1 }) as never);
    const entries = await computedUniformEntries([stage], PHOTO, {}, SOURCE);
    expect(entries).toEqual({ "acme.lens.k2": 0.5 });
    expect(warn).toHaveBeenCalled();
    expect(warn.mock.calls.flat().join(" ")).toContain("acme.lens");
  });

  it("leaves the stored values alone for a stage that answers nothing", async () => {
    const entries = await computedUniformEntries([lens(() => null), lens(async () => undefined), lens()], PHOTO, {}, SOURCE);
    expect(entries).toEqual({});
  });

  it("leaves a stage's stored values alone when it throws or rejects, and still asks the others", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const throws: Stage = { ...lens(() => { throw new Error("no lens database"); }), id: "acme.throws" };
    const rejects: Stage = { ...lens(async () => { throw new Error("offline"); }), id: "acme.rejects" };
    const fine: Stage = { ...lens(() => ({ k1: 2 })), id: "acme.fine" };
    const entries = await computedUniformEntries([throws, rejects, fine], PHOTO, {}, SOURCE);
    expect(entries).toEqual({ "acme.fine.k1": 2 });
    expect(error).toHaveBeenCalled();
  });

  // Every render of a stored photo (thumbnail, export, histogram) waits for
  // these answers: one that never comes must not hold up the others' effects.
  it("stops waiting for a stage that never answers, leaving its stored values, and keeps the others'", async () => {
    vi.useFakeTimers();
    try {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      const hangs: Stage = { ...lens(() => new Promise(() => undefined)), id: "acme.hangs" };
      const fine: Stage = { ...lens(() => ({ k1: 2 })), id: "acme.fine" };
      const entries = computedUniformEntries([hangs, fine], PHOTO, {}, SOURCE);
      await vi.advanceTimersByTimeAsync(COMPUTE_UNIFORMS_TIMEOUT_MS);
      expect(await entries).toEqual({ "acme.fine.k1": 2 });
      expect(warn.mock.calls.flat().join(" ")).toMatch(/acme\.hangs.*too long/);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("decodedSource", () => {
  it("cuts the native centre of a float decode, as the live view does", async () => {
    const data = new Float32Array(4 * 3 * 2).map((_, i) => i / 100);
    const source = decodedSource({ kind: "float", data, width: 3, height: 2 });
    expect(source.sourceSize).toEqual({ width: 3, height: 2 });
    const sample = await source.readSourceSample();
    expect(sample).toMatchObject({ width: 3, height: 2, x: 0, y: 0, sourceWidth: 3, sourceHeight: 2 });
    expect(sample!.data[5]).toBeCloseTo(0.05, 3);
  });

  it("has no sample for the camera's preview decoded in its place", async () => {
    const source = decodedSource({ kind: "float", data: new Float32Array(4), width: 1, height: 1, isFallbackPreview: true });
    expect(await source.readSourceSample()).toBeNull();
  });

  it("gives a cached preview's stored sample and the decoded frame's full size", async () => {
    const stored = { data: encodeHalf(new Float32Array([0.5, 0.25, 0.125, 1])), width: 1, height: 1, x: 10, y: 20, sourceWidth: 6000, sourceHeight: 4000 };
    const cached: DecodedImage = { kind: "float16", data: new Uint16Array(4), width: 2048, height: 1365, fullWidth: 6000, fullHeight: 4000, sample: stored };
    const source = decodedSource(cached);
    expect(source.sourceSize).toEqual({ width: 6000, height: 4000 });
    const sample = await source.readSourceSample();
    expect(sample).toMatchObject({ x: 10, y: 20, sourceWidth: 6000 });
    expect(Array.from(sample!.data)).toEqual([0.5, 0.25, 0.125, 1]);
  });

  it("has no sample for a bitmap", async () => {
    const bitmap = { width: 600, height: 400 } as ImageBitmap;
    const source = decodedSource({ kind: "bitmap", bitmap });
    expect(source.sourceSize).toEqual({ width: 600, height: 400 });
    expect(await source.readSourceSample()).toBeNull();
  });
});

describe("registration", () => {
  it("sends the worker the stage without its computeUniforms, its computed uniforms still marked", () => {
    const { extensionId: _, ...contribution } = lens(() => ({ k1: 1 }));
    registerProcessingStage("acme", contribution);
    const sent = stagesForWorker().find((s) => s.id === "acme.lens");
    expect(sent).toBeDefined();
    expect(sent).not.toHaveProperty("computeUniforms");
    expect(sent?.uniforms.find((u) => u.key === "k1")?.computed).toBe(true);
    expect(() => structuredClone(sent)).not.toThrow();
  });
});
