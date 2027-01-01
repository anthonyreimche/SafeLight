// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A develop program too big for the GPU's limits, drawn as a chain of programs
// ("links"). Each link is the whole develop template with only its own stages
// written in; it draws what the colour and its companions are at its exit into
// a carry target, and the next link reads them back at the same pixel. See
// docs/superpowers/specs/2026-12-04-pipeline-split-design.md.

import { MAX_MASKS } from "@/catalog/types";
import type { InterStageVariable, ProcessingStageContribution } from "@/extensions/types";
import type { InjectionStep } from "./stage-injection";
import { stageOfCopy } from "./mask-stage-instances";
import { LAYERS_UNIFORM_ROWS, layersTexture } from "./stage-layers";

/** Where a link ends and the next begins: right ahead of a stage's block, or at
 *  the end of an injection group's text. */
export type CutPoint = { before: string } | { endOf: "noiseReduction" | "sceneLinear" };

/** The stretches of main() the planner cuts between. "R3" holds the white
 *  balance, tone and masks anchors with the core work between them, "R5" the
 *  display conversion, the display anchors and mask stage 2: neither is cut. */
export type UnitRegion = "noise" | "R3" | "scene" | "R5" | "effects";

export interface ChainUnit {
  region: UnitRegion;
  /** Its stages in main()'s order, each mask copy after its stage. */
  stageIds: string[];
  /** Where a link that starts with this unit is cut from the one before. */
  cut: CutPoint;
}

export interface ChainUnits {
  /** Stages every link writes: the geometry anchor and geometry stages, which
   *  map the view every link draws through. */
  context: string[];
  /** Stages only the first link writes: the retouch anchor's, whose patch pass
   *  is drawn with the first link. */
  first: string[];
  units: ChainUnit[];
}

const R3_ANCHORS: ReadonlySet<string> = new Set(["white-balance", "tone", "masks"]);
const isCopy = (id: string): boolean => /@\d+$/.test(id);

/** The units of a stage set, from the steps its whole-set injection wrote.
 *  `transformPrepass`: the id of the display transform's pre-pass stage, which
 *  writes what the display conversion reads and so goes with R5. */
export function chainUnits(steps: readonly InjectionStep[], transformPrepass?: string): ChainUnits {
  const context: string[] = [];
  const first: string[] = [];
  const noise: ChainUnit[] = [];
  const scene: ChainUnit[] = [];
  const effects: ChainUnit[] = [];
  const r3: ChainUnit = { region: "R3", stageIds: [], cut: { endOf: "noiseReduction" } };
  const r5: ChainUnit = { region: "R5", stageIds: [], cut: { endOf: "sceneLinear" } };
  const byStage = new Map<string, ChainUnit>();
  const join = (unit: ChainUnit, id: string): void => {
    unit.stageIds.push(id);
    byStage.set(id, unit);
  };
  for (const step of steps) {
    if (step.kind !== "stage") continue;
    const id = step.stageId;
    const owner = isCopy(id) ? byStage.get(stageOfCopy(id)) : undefined;
    if (owner) {
      join(owner, id);
      continue;
    }
    if (step.anchor === "geometry" || step.group === "srcUv") context.push(id);
    else if (step.anchor === "retouch") first.push(id);
    else if (step.anchor !== undefined) join(R3_ANCHORS.has(step.anchor) ? r3 : r5, id);
    else if (step.group === "sceneLinear" && id === transformPrepass) {
      r5.stageIds.unshift(id);
      byStage.set(id, r5);
      r5.cut = { before: id };
    } else {
      const region: UnitRegion =
        step.group === "noiseReduction" ? "noise" : step.group === "sceneLinear" ? "scene" : "effects";
      const unit: ChainUnit = { region, stageIds: [], cut: { before: id } };
      join(unit, id);
      (region === "noise" ? noise : region === "scene" ? scene : effects).push(unit);
    }
  }
  return { context, first, units: [...noise, r3, ...scene, r5, ...effects] };
}

/** What a unit or a link costs the fragment shader's limits. */
export interface ShaderCost {
  samplers: number;
  /** Characters of stage GLSL, which a link's build time grows with faster
   *  than linearly on Direct3D 11. Unbounded where left out. */
  text?: number;
  /** vec4 rows of uniforms. */
  rows: number;
}

const ROWS_PER_ELEMENT: Readonly<Record<string, number>> = { mat2: 2, mat3: 3, mat4: 4 };

/** An estimate of what `s` costs the develop program: a sampler per texture it
 *  reads (its result unless `layered`, and each lut, dynamic, paint or layers texture),
 *  and the rows of the uniforms its inline code names, an array a row an
 *  element as Direct3D packs it. Uniforms only its passes read cost nothing
 *  here: a shader counts only what it uses. */
export function stageCost(s: ProcessingStageContribution, layered: boolean): ShaderCost {
  const text = [s.glsl, s.helpers ?? "", ...(s.produces ?? []).map((v) => v.producer ?? "")].join("\n");
  const names = (name: string): boolean => new RegExp(`\\b${name}\\b`).test(text);
  let samplers = 0;
  if ((s.passes?.length ?? 0) > 0 && (!layered || /\bstageResultSampler\b/.test(text))) samplers++;
  for (const t of s.textures ?? []) if (t.kind !== "coverage" && names(t.key)) samplers++;
  let rows = layersTexture(s) ? LAYERS_UNIFORM_ROWS : 0;
  for (const u of s.uniforms) {
    if (u.glslType.startsWith("sampler") || !names(u.key)) continue;
    rows += (ROWS_PER_ELEMENT[u.glslType] ?? 1) * (u.length ?? 1);
  }
  return { samplers, rows, text: text.length };
}

/** The units each link starts with, by index (the first link starts with unit
 *  0): units are added to a link while its cost stays within `budget`, and a
 *  unit that would take it past starts the next, where `cuts` allows a cut
 *  ahead of it. A unit over the budget alone gets a link of its own. */
export function planLinks(
  costs: readonly ShaderCost[],
  budget: ShaderCost,
  cuts: (unit: number) => boolean = () => true,
): number[] {
  const starts = [0];
  let samplers = 0;
  let rows = 0;
  let text = 0;
  costs.forEach((cost, i) => {
    const over =
      samplers + cost.samplers > budget.samplers ||
      rows + cost.rows > budget.rows ||
      text + (cost.text ?? 0) > (budget.text ?? Infinity);
    if (i > 0 && over && (samplers > 0 || rows > 0 || text > 0) && cuts(i)) {
      starts.push(i);
      samplers = 0;
      rows = 0;
      text = 0;
    }
    samplers += cost.samplers;
    rows += cost.rows;
    text += cost.text ?? 0;
  });
  return starts;
}

/** `starts` with the link from `starts[link]` split in two at the cut `cuts`
 *  allows nearest its middle by cost, or null when it has none. */
export function splitLink(
  starts: readonly number[],
  link: number,
  costs: readonly ShaderCost[],
  cuts: (unit: number) => boolean = () => true,
): number[] | null {
  const from = starts[link];
  const to = starts[link + 1] ?? costs.length;
  const weight = (c: ShaderCost): number => c.samplers * 64 + c.rows + 1;
  const total = costs.slice(from, to).reduce((n, c) => n + weight(c), 0);
  let run = 0;
  let at: number | null = null;
  let off = Infinity;
  for (let i = from + 1; i < to; i++) {
    run += weight(costs[i - 1]);
    if (!cuts(i)) continue;
    const distance = Math.abs(run * 2 - total);
    if (distance < off) {
      off = distance;
      at = i;
    }
  }
  return at === null ? null : [...starts.slice(0, link + 1), at, ...starts.slice(link + 1)];
}

/** One value a link hands the next: a GLSL lvalue and its components. The
 *  colour goes as two parts, its value to half precision and what that
 *  leaves, which the next link adds back: one half-float carry rounds it to
 *  11 bits, and a chain of links rounds it again at every cut (Direct3D 11
 *  truncates, so the error built up downward to 0.4% over a dozen links).
 *  Whole where the low part would take the carry past the draw buffers. */
export interface CarryField {
  name: string;
  components: 1 | 2 | 3 | 4;
  part?: "high" | "low";
}

/** The values crossing one cut, packed four to a layer in order. */
export interface CarryLayout {
  fields: CarryField[];
  /** The layers every frame needs; the masks' coverage, last, needs more. */
  baseLayers: number;
  /** Where mcovs[0] sits, as a component index; absent without masks. */
  maskSlot?: number;
}

export const carryLayers = (layout: CarryLayout, maskCount: number): number =>
  layout.maskSlot === undefined || maskCount <= 0
    ? layout.baseLayers
    : Math.max(layout.baseLayers, Math.ceil((layout.maskSlot + Math.min(maskCount, MAX_MASKS)) / 4));

/** The most layers a layout ever needs. */
export const maxCarryLayers = (layout: CarryLayout): number => carryLayers(layout, MAX_MASKS);

/** What decides a cut's carry, from the stage set. */
export interface CarryContext {
  /** Masking is in the set: its coverage crosses cuts after R3. */
  masks: boolean;
  /** An R3 stage declares slShoulderGain (Basic's tone block). */
  shoulderGain: boolean;
  /** An R5 stage declares sharpenViz (Detail's sharpening block). */
  sharpenViz: boolean;
  /** The inter-stage variables, by producing stage. */
  variables: readonly { producer: string; consumers: readonly string[]; variable: InterStageVariable }[];
  /** The stages that read slFillGain (edgeResult's colour), where a stage of
   *  the set fills the frame. */
  fillGain?: readonly string[];
  /** The context's MAX_DRAW_BUFFERS, which a carry's layers can't pass. */
  drawBuffers?: number;
}

const COMPONENTS: Readonly<Record<InterStageVariable["glslType"], CarryField["components"]>> = {
  float: 1,
  vec2: 2,
  vec3: 3,
  vec4: 4,
};

/** The colour a cut ahead of unit `at` hands over: `lin` until R5, `c` after. */
export const carriedColour = (units: readonly ChainUnit[], at: number): "lin" | "c" =>
  units[at].region === "effects" ? "c" : "lin";

/** What crosses the cut ahead of unit `at`. */
export function carryAt(units: readonly ChainUnit[], at: number, ctx: CarryContext): CarryLayout {
  const colour = carriedColour(units, at);
  const split = carryWith(units, at, ctx, [
    { name: colour, components: 3, part: "high" },
    { name: colour, components: 3, part: "low" },
  ]);
  if (maxCarryLayers(split) <= (ctx.drawBuffers ?? Infinity)) return split;
  return carryWith(units, at, ctx, [{ name: colour, components: 3 }]);
}

function carryWith(units: readonly ChainUnit[], at: number, ctx: CarryContext, colour: CarryField[]): CarryLayout {
  const region = units[at].region;
  const afterR3 = region === "scene" || region === "R5" || region === "effects";
  const fields: CarryField[] = [...colour];
  if (afterR3 && ctx.masks) fields.push({ name: "vizCov", components: 1 });
  if ((region === "scene" || region === "R5") && ctx.shoulderGain) fields.push({ name: "slShoulderGain", components: 1 });
  if (region === "effects") {
    fields.push({ name: "slSceneLuma", components: 1 });
    if (ctx.sharpenViz) fields.push({ name: "sharpenViz", components: 1 });
  }
  const unitOf = new Map<string, number>();
  units.forEach((u, i) => u.stageIds.forEach((id) => unitOf.set(id, i)));
  if (ctx.fillGain?.some((id) => (unitOf.get(id) ?? -1) >= at)) fields.push({ name: "slFillGain", components: 3 });
  for (const { producer, consumers, variable } of ctx.variables) {
    const from = unitOf.get(producer) ?? -1;
    if (from >= at || !consumers.some((id) => (unitOf.get(id) ?? -1) >= at)) continue;
    fields.push({ name: `isv_${variable.name}`, components: COMPONENTS[variable.glslType] });
  }
  const base = fields.reduce((n, f) => n + f.components, 0);
  if (!(afterR3 && ctx.masks)) return { fields, baseLayers: Math.ceil(base / 4) };
  return {
    fields: [...fields, ...Array.from({ length: MAX_MASKS }, (_, i): CarryField => ({ name: `mcovs[${i}]`, components: 1 }))],
    baseLayers: Math.max(1, Math.ceil(base / 4)),
    maskSlot: base,
  };
}

/** The sampler a link reads its carry from, and how many layers it holds. */
export const CARRY_SAMPLER = "uSlCarry";
export const CARRY_LAYERS_UNIFORM = "uSlCarryLayers";
/** Where the carry's texel (0, 0) sits in the draw's own pixels: a frame drawn
 *  in bands (when a carry of the whole frame can't be had) keeps one band's
 *  carry, which the last link reads at its band's offset. */
export const CARRY_ORIGIN_UNIFORM = "uSlCarryOrigin";
const SWIZZLE = "xyzw";

// The names the save gives a split colour's two parts.
const PART_NAMES: Readonly<Record<NonNullable<CarryField["part"]>, string>> = { high: "slHigh", low: "slLow" };

/** Each component of `layout`, as GLSL naming the field's component. */
function components(layout: CarryLayout): string[] {
  return layout.fields.flatMap((f) => {
    const name = f.part ? PART_NAMES[f.part] : f.name;
    return f.components === 1 ? [name] : Array.from({ length: f.components }, (_, i) => `${name}.${SWIZZLE[i]}`);
  });
}

/** The save's split of a colour: its value as half precision holds it, which
 *  the carry then keeps exactly, and the rest. */
const splitColourGlsl = (name: string): string =>
  `vec3 slHigh = vec3(unpackHalf2x16(packHalf2x16(${name}.xy)), unpackHalf2x16(packHalf2x16(${name}.zz)).x);\n` +
  `vec3 slLow = ${name} - slHigh;`;

/** The save at a link's exit: every layer written, then the draw ends. Layer 0
 *  is fragColor; the rest go to slCarryOut1…, which the link declares. */
export function carrySaveGlsl(layout: CarryLayout): string {
  const comps = components(layout);
  const layers = Math.ceil(comps.length / 4);
  const split = layout.fields.find((f) => f.part === "high");
  const lines: string[] = split ? [splitColourGlsl(split.name)] : [];
  for (let l = 0; l < layers; l++) {
    const four = Array.from({ length: 4 }, (_, i) => comps[l * 4 + i] ?? "0.0");
    lines.push(`${l === 0 ? "fragColor" : `slCarryOut${l}`} = vec4(${four.join(", ")});`);
  }
  return `{\n${lines.join("\n")}\nreturn;\n}`;
}

/** The outputs a saving link declares past fragColor, and fragColor's own
 *  location, which every output then needs. */
export function carryOutputDeclarations(layout: CarryLayout): string[] {
  const layers = Math.ceil(components(layout).length / 4);
  return Array.from({ length: layers - 1 }, (_, i) => `layout(location = ${i + 1}) out vec4 slCarryOut${i + 1};`);
}

/** The restore at a link's entry: each layer fetched at this pixel (layers the
 *  carry doesn't hold this frame read as zero), each field assigned. */
export function carryRestoreGlsl(layout: CarryLayout): string {
  const comps = components(layout);
  const layers = Math.ceil(comps.length / 4);
  const lines = [`ivec2 slAt = ivec2(gl_FragCoord.xy) - ${CARRY_ORIGIN_UNIFORM};`];
  for (let l = 0; l < layers; l++) {
    const fetch = `texelFetch(${CARRY_SAMPLER}, ivec3(slAt, ${l}), 0)`;
    lines.push(`vec4 slIn${l} = ${l === 0 ? fetch : `${CARRY_LAYERS_UNIFORM} > ${l} ? ${fetch} : vec4(0.0)`};`);
  }
  let at = 0;
  for (const f of layout.fields) {
    const parts = Array.from({ length: f.components }, (_, i) => `slIn${(at + i) >> 2}.${SWIZZLE[(at + i) & 3]}`);
    const value = f.components === 1 ? parts[0] : `vec${f.components}(${parts.join(", ")})`;
    lines.push(`${f.name} ${f.part === "low" ? "+=" : "="} ${value};`);
    at += f.components;
  }
  return `{\n${lines.join("\n")}\n}`;
}

/** The names a restoring link declares as globals because the stage that
 *  declares them is in an earlier link, in place of their stand-ins. */
export const CARRIED_TOOL_LOCALS: readonly string[] = ["slShoulderGain", "sharpenViz"];

/** Whether a build failed because the program passed one of the shader's
 *  limits, rather than over anything in its text. */
export const isLimitFailure = (log: string): boolean =>
  /exceeds MAX_(?:TEXTURE_IMAGE_UNITS|FRAGMENT_UNIFORM_VECTORS|COMBINED_TEXTURE_IMAGE_UNITS)|too many (?:uniforms|samplers)/i.test(log);

/** What one link's injection writes (buildStageInjection's `link`). */
export interface LinkSpec {
  /** The stages whose blocks and declarations it writes, mask copies by their
   *  own ids: its own, and the context every link or this one needs. */
  emits: ReadonlySet<string>;
  /** Whether the whole set reads its stage results from the shared array, so
   *  every link names them alike. */
  layered: boolean;
  /** Where it takes over from the link before, and what it restores there. */
  entry?: { at: CutPoint; carry: CarryLayout };
  /** Where it hands over to the next link, and what it saves there. */
  exit?: { at: CutPoint; carry: CarryLayout };
  /** Tells its program apart from the set's others in the program cache. */
  tag: string;
}
