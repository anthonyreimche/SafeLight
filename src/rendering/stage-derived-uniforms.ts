// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A stage's derived uniforms (UniformDeclaration.derived) come from extension
// code, which only the window can run. They are worked out from the stage's
// other values wherever a frame's bag is made (frameStageBag) and drawn with it
// under the stage's own keys, and under each mask copy's for the mask's values,
// so the photo's bag never stores them and every renderer, the worker's
// included, binds them as it binds any value.

import type { Mask } from "@/catalog/types";
import { guardCallback } from "@/extensions/guard";
import { fitsUniform } from "@/extensions/pipeline-validation";
import type { ProcessingStageContribution, UniformDeclaration, UniformValue } from "@/extensions/types";
import { isMaskableStage, maskCopiesOf } from "./webgl/mask-stage-instances";

type Stage = ProcessingStageContribution & { extensionId?: string };
type DeriveUniforms = NonNullable<ProcessingStageContribution["deriveUniforms"]>;
type Results = ReadonlyMap<string, UniformValue>;

// The last few results of each stage as registered, by the values they came
// from: the photo, its mask copies and a thumbnail's other photo each ask in
// turn. A stage registered again, with other derived uniforms, starts afresh.
const RESULTS_PER_STAGE = 16;
const resultsOf = new WeakMap<Stage, Map<string, Results>>();
const warned = new WeakSet<Stage>();
// What a call that threw answers: guardCallback has logged it already.
const THREW = Symbol("threw");

function warnOnce(stage: Stage, message: string): void {
  if (warned.has(stage)) return;
  warned.add(stage);
  console.warn(`[extensions] stage "${stage.id}": deriveUniforms ${message}; those uniforms take their defaults`);
}

/** The stage's uniforms, inline and in its passes, each key once. */
function uniformsOf(stage: Stage): UniformDeclaration[] {
  const byKey = new Map<string, UniformDeclaration>();
  for (const u of [...stage.uniforms, ...(stage.passes ?? []).flatMap((p) => p.uniforms ?? [])]) {
    if (!byKey.has(u.key)) byKey.set(u.key, u);
  }
  return [...byKey.values()];
}

/** What `fn` returned for `values`, from a recent call with the same values. */
function results(
  stage: Stage,
  fn: DeriveUniforms,
  derived: readonly UniformDeclaration[],
  values: Readonly<Record<string, UniformValue>>,
): Results {
  const memo = resultsOf.get(stage) ?? new Map<string, Results>();
  resultsOf.set(stage, memo);
  const key = JSON.stringify(values);
  const hit = memo.get(key);
  if (hit) {
    memo.delete(key);
    memo.set(key, hit);
    return hit;
  }
  const call = guardCallback<[Readonly<Record<string, UniformValue>>], unknown>(
    stage.extensionId ?? stage.id,
    "stage deriveUniforms",
    fn,
    THREW,
    stage,
  );
  const returned = call(values);
  const fitting = new Map<string, UniformValue>();
  // Extension code: what it returns is only trusted once checked.
  if (typeof returned === "object" && returned !== null) {
    const out = returned as Record<string, unknown>;
    for (const u of derived) {
      const v = out[u.key];
      if (fitsUniform(v, u)) fitting.set(u.key, Array.isArray(v) ? v.slice() : v);
      else warnOnce(stage, `returned no ${u.glslType}${u.length === undefined ? "" : `[${u.length}]`} for "${u.key}"`);
    }
  } else if (returned !== THREW) {
    warnOnce(stage, `returned ${returned === null ? "null" : typeof returned}, not an object`);
  }
  memo.set(key, fitting);
  if (memo.size > RESULTS_PER_STAGE) memo.delete(memo.keys().next().value!);
  return fitting;
}

/** The derived uniforms of every stage in `stages` that has them, for a frame
 *  drawn from `bag` with `masks`, under the qualified keys the renderer binds
 *  them by: "{stageId}.{key}" from the bag's values, and "{copyId}.{key}" from
 *  each mask copy's. A derived key's own value in a bag is never read. */
export function derivedUniformEntries(
  stages: readonly Stage[],
  masks: readonly Mask[],
  bag: Readonly<Record<string, unknown>>,
): Record<string, UniformValue> {
  const entries: Record<string, UniformValue> = {};
  for (const stage of stages) {
    const fn = stage.deriveUniforms;
    if (typeof fn !== "function") continue;
    const uniforms = uniformsOf(stage).filter((u) => u.glslType !== "sampler2D");
    const derived = uniforms.filter((u) => u.derived === true);
    if (derived.length === 0) continue;
    const inputs = uniforms.filter((u) => u.derived !== true);
    const draw = (id: string, held: Readonly<Record<string, unknown>>): void => {
      const values: Record<string, UniformValue> = {};
      for (const u of inputs) {
        const v = held[`${stage.id}.${u.key}`];
        values[u.key] = fitsUniform(v, u) ? v : u.default;
      }
      const out = results(stage, fn, derived, values);
      for (const u of derived) entries[`${id}.${u.key}`] = out.get(u.key) ?? u.default;
    };
    draw(stage.id, bag);
    if (!isMaskableStage(stage)) continue;
    for (const copy of maskCopiesOf(stage, masks)) draw(copy.id, copy.mask.bag ?? {});
  }
  return entries;
}
