// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The links of a split develop program (program-chain.ts), built from a stage
// set: where each starts, what each writes and carries, and each one's
// injection.

import type { ProcessingStageContribution } from "@/extensions/types";
import {
  carryAt,
  chainUnits,
  maxCarryLayers,
  planLinks,
  stageCost,
  type CarryContext,
  type ChainUnits,
  type LinkSpec,
  type ShaderCost,
} from "./program-chain";
import { isMaskInstance } from "./mask-stage-instances";
import type { ProgramExit, ShaderVariant } from "./shaders";
import { anchorOf, openAnchorOf } from "./stage-anchors";
import { buildStageInjection, phaseInfo, type BuiltStageInjection } from "./stage-injection";
import { isTransformPrepass } from "./transform-prepass";

/** What a link spends before any of its units, as an allowance: Safelight's
 *  own samplers (the source, the detail gain, the window, the brush atlas, the
 *  masks' curves), the carry's, and its own uniform rows. An estimate that
 *  falls short only costs a failed link, which fails in about 100 ms and is
 *  split again. */
export const LINK_BASE_COST: ShaderCost = { samplers: 7, rows: 160 };

/** The stage set laid out for splitting. */
export interface ChainLayout {
  whole: BuiltStageInjection;
  units: ChainUnits;
  /** Each unit's estimated cost, with its mask copies. */
  costs: ShaderCost[];
  /** What every link pays besides its own units: LINK_BASE_COST, the context
   *  stages and the result array when the set is layered. */
  base: ShaderCost;
  layered: boolean;
  ctx: CarryContext;
  /** The Masking stage's id, when it is in the set. */
  masks?: string;
}

const sum = (costs: readonly ShaderCost[]): ShaderCost =>
  costs.reduce(
    (a, c) => ({ samplers: a.samplers + c.samplers, rows: a.rows + c.rows, text: (a.text ?? 0) + (c.text ?? 0) }),
    { samplers: 0, rows: 0, text: 0 },
  );

const declares = (glsl: string, name: string): boolean => new RegExp(`\\bfloat\\s+${name}\\b`).test(glsl);

/** Lays `stages` out for splitting, as buildStageInjection would place them. */
export function chainLayout(
  stages: readonly ProcessingStageContribution[],
  variant: ShaderVariant,
  samplerBudget: number,
  inputOf?: ProcessingStageContribution,
  registeredOrder?: readonly ProcessingStageContribution[],
  drawBuffers?: number,
): ChainLayout {
  const whole = buildStageInjection(stages, variant, samplerBudget, inputOf, registeredOrder);
  const byId = new Map(stages.map((s) => [s.id, s]));
  const layered = whole.prepass.some((p) => p.layerUniform !== undefined);
  const prepassStage = stages.find(isTransformPrepass);
  const units = chainUnits(whole.steps, prepassStage?.id);
  const cost = (id: string): ShaderCost => {
    const s = byId.get(id);
    return s ? stageCost(s, layered) : { samplers: 0, rows: 0 };
  };
  const costs = units.units.map((u) => sum(u.stageIds.map(cost)));
  const base = sum([
    LINK_BASE_COST,
    ...units.context.map(cost),
    ...(layered ? [{ samplers: 1, rows: 0 }] : []),
  ]);
  const anchoredIn = (region: "R3" | "R5"): ProcessingStageContribution[] =>
    units.units
      .filter((u) => u.region === region)
      .flatMap((u) => u.stageIds.map((id) => byId.get(id)))
      .filter((s): s is ProcessingStageContribution => s !== undefined);
  const masks = stages.find((s) => anchorOf(s) === "masks")?.id;
  const ctx: CarryContext = {
    masks: masks !== undefined,
    shoulderGain: anchoredIn("R3").some((s) => declares(s.glsl, "slShoulderGain")),
    sharpenViz: anchoredIn("R5").some((s) => declares(s.glsl, "sharpenViz")),
    variables: stages
      .filter((s) => !isMaskInstance(s))
      .flatMap((s) =>
        (s.produces ?? []).map((variable) => ({
          producer: s.id,
          consumers: stages.filter((c) => (c.consumes ?? []).includes(variable.name)).map((c) => c.id),
          variable,
        })),
      ),
    ...(stages.some((s) => s.fillsFrame === true)
      ? { fillGain: stages.filter((s) => s.edgeResult?.as === "colour").map((s) => s.id) }
      : {}),
    ...(drawBuffers !== undefined ? { drawBuffers } : {}),
  };
  return { whole, units, costs, base, layered, ctx, ...(masks ? { masks } : {}) };
}

/** The stage GLSL a link takes before the next starts, in characters: a
 *  link's build on Direct3D 11 grows faster than its text, so smaller links
 *  build sooner in all. The full rig set built cold in 28-41 s as 4 links, 20 s
 *  as 5, 11.5 s as 11 (this budget) and 14 s as 17. */
export const LINK_TEXT_BUDGET = 24_000;

/** Where links start, planned against the shader's limits and, unless
 *  `limits` says otherwise, LINK_TEXT_BUDGET, cut only where the carry fits
 *  in `drawBuffers` layers. */
export function planChain(layout: ChainLayout, limits: ShaderCost, drawBuffers = Infinity): number[] {
  const budget = {
    samplers: limits.samplers - layout.base.samplers,
    rows: limits.rows - layout.base.rows,
    text: limits.text ?? LINK_TEXT_BUDGET,
  };
  return planLinks(layout.costs, budget, chainCuts(layout, drawBuffers));
}

/** Whether a cut may go ahead of a unit: what crosses it fits in `drawBuffers`
 *  layers, written at once. */
export const chainCuts =
  (layout: ChainLayout, drawBuffers: number) =>
  (unit: number): boolean =>
    maxCarryLayers(carryAt(layout.units.units, unit, layout.ctx)) <= drawBuffers;

/** The unit an exit stops in: the decode exit at the end of the noise
 *  reduction, the mask exits inside R3, the scene exit after the scene-linear
 *  stages, a stage-input or stage-source exit at its stage. A dormant stage's input exit is
 *  written where the stage would run: after the stage of its group placed
 *  ahead of it (ChainLayout.whole.inputAfter), else ahead of its group's
 *  first stage, which is after the region before the group. Its anchor's
 *  region, for an anchored stage. */
export function exitUnit(layout: ChainLayout, exit: ProgramExit, inputOf?: ProcessingStageContribution): number {
  const units = layout.units.units;
  const region = (r: "R3" | "R5"): number => units.findIndex((u) => u.region === r);
  if (exit === "decode" || exit === "mask" || exit === "mask-source") return region("R3");
  if (exit === "scene") return region("R5");
  if (!inputOf) return units.length - 1;
  const unitOf = (id: string): number => units.findIndex((u) => u.stageIds.includes(id));
  const own = unitOf(inputOf.id);
  if (own >= 0) return own;
  const anchor = anchorOf(inputOf) ?? openAnchorOf(inputOf);
  if (anchor) return R3_ANCHORS.has(anchor) ? region("R3") : region("R5");
  const after = layout.whole.inputAfter;
  if (after) return Math.max(0, unitOf(after));
  const { group } = phaseInfo(inputOf.phase);
  if (group === "sceneLinear") return region("R3");
  if (group === "effects") return region("R5");
  return 0;
}

const R3_ANCHORS: ReadonlySet<string> = new Set(["white-balance", "tone", "masks"]);

/** The link holding unit `unit`. */
export const linkOfUnit = (starts: readonly number[], unit: number): number => {
  let link = 0;
  starts.forEach((start, i) => {
    if (start <= unit) link = i;
  });
  return link;
};

/** Link `index`'s spec: its own units, the context every link writes, the
 *  retouch in the first, Masking where mask stage 2 runs apart from it, and its
 *  cuts with what crosses them. */
export function linkSpec(layout: ChainLayout, starts: readonly number[], index: number): LinkSpec {
  const { units: all, context, first } = layout.units;
  const from = starts[index];
  const to = starts[index + 1] ?? all.length;
  const own = all.slice(from, to);
  const holds = (region: "R3" | "R5"): boolean => own.some((u) => u.region === region);
  const emits = new Set([...context, ...(index === 0 ? first : []), ...own.flatMap((u) => u.stageIds)]);
  if (layout.masks && holds("R5") && !holds("R3")) emits.add(layout.masks);
  const entry = index > 0 ? { at: all[from].cut, carry: carryAt(all, from, layout.ctx) } : undefined;
  const exit = to < all.length ? { at: all[to].cut, carry: carryAt(all, to, layout.ctx) } : undefined;
  const cutTag = (cut: LinkSpec["entry"]): string =>
    cut ? `${JSON.stringify(cut.at)}=${cut.carry.fields.map((f) => f.name).join(",")}` : "";
  return {
    emits,
    layered: layout.layered,
    ...(entry ? { entry } : {}),
    ...(exit ? { exit } : {}),
    tag: `${index}<${cutTag(entry)}>${cutTag(exit)}`,
  };
}
