// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { BUILTIN_DENOISE_ID } from "@/rendering/webgl/builtin-denoise";
import { isBuiltInStage, writesRawNames } from "@/rendering/webgl/builtin-stage";
import { OPEN_ANCHORS, STAGE_ANCHORS, isStageAnchor } from "@/rendering/webgl/stage-anchors";
import { CORE_EXTENSION_ID } from "./core-extension";
import { fitsUniform } from "./pipeline-validation";
import { paramDisplayOf } from "./param-display";
import {
  MASKABLE_PHASES,
  PROCESSING_PHASE_ORDER,
  type DataKeyDeclaration,
  type InterStageVariable,
  type ProcessingPhase,
  type ProcessingStageContribution,
  type StagePass,
  type StageSpace,
  type TextureRequirement,
  type UniformDeclaration,
} from "./types";

interface StageContractCheck {
  /** Why the stage can't be registered, or null. */
  error: string | null;
  /** Why `reads: "current"` will be ignored, or null. */
  readsIgnored: string | null;
  /** Non-fatal notes for the author: parts of the contract the core will ignore. */
  warnings: string[];
}

// Compiler-checked tables for allowed values, so "toString" etc. never count as members.
const ENCODINGS: Record<StageSpace["encoding"], true> = { linear: true, perceptual: true };
const PRIMARIES: Record<NonNullable<StageSpace["primaries"]>, true> = { rec709: true, rec2020: true };
const READS: Record<NonNullable<ProcessingStageContribution["reads"]>, true> = { source: true, current: true };

const ISV_TYPES: Record<InterStageVariable["glslType"], true> = { float: true, vec2: true, vec3: true, vec4: true };
// No double underscore: GLSL ES reserves identifiers that contain one.
const ISV_NAME = /^[A-Za-z](?:[A-Za-z0-9]|_(?!_))*$/;

/** The most draws a bag-driven pass may take in one frame. */
export const MAX_PASS_DRAWS = 1024;

/** What a message quotes for a value no formatting path can print. */
const UNPRINTABLE = "[unprintable]";

/** `String(v)`, or the object's tag when it has no toString to call (an object made
 *  with Object.create(null) has none, and String() throws on it), or UNPRINTABLE when
 *  it refuses its tag too (a revoked or throwing Proxy, a throwing Symbol.toStringTag
 *  getter). Never throws: the messages quote untyped values from plain JavaScript. */
function describeValue(v: unknown): string {
  try {
    return String(v);
  } catch {
    try {
      return Object.prototype.toString.call(v);
    } catch {
      return UNPRINTABLE;
    }
  }
}

/** Safely format a value for error messages, handling JSON.stringify failures. */
function formatValue(v: unknown): string {
  // JSON.stringify throws on BigInt and circular values; this check takes arbitrary plain-JS input.
  try {
    return JSON.stringify(v) ?? String(v);
  } catch {
    return describeValue(v);
  }
}

/** Why `edgeResult` can't be honoured, or null. */
function edgeResultError(c: ProcessingStageContribution): string | null {
  const value: unknown = c.edgeResult;
  if (value === undefined) return null;
  if (typeof value !== "object" || value === null) return `edgeResult must be an object, got ${formatValue(value)}`;
  const { as, fade } = value as Record<string, unknown>;
  if (as !== "colour" && as !== "offset" && as !== "factor")
    return `edgeResult as must be "colour", "offset" or "factor", got ${formatValue(as)}`;
  if (as === "colour") {
    if (typeof fade === "string") {
      if (c.uniforms.find((u) => u.key === fade)?.glslType !== "float")
        return `edgeResult fade must name a float uniform of the stage, got ${formatValue(fade)}`;
    } else if (typeof fade !== "number" || !Number.isFinite(fade) || fade < 0) {
      return `edgeResult fade must be a share of the photo's long edge or a uniform's key, got ${formatValue(fade)}`;
    }
  }
  if ((c.passes?.length ?? 0) === 0) return "edgeResult is about what the stage's passes give, and it has none";
  return null;
}

/** Why `produces` or `consumes` can't be honoured, or null. */
function interStageError(c: ProcessingStageContribution): string | null {
  const produces: unknown = c.produces;
  if (produces !== undefined) {
    if (!Array.isArray(produces)) return "produces must be an array";
    const names = new Set<string>();
    for (const entry of produces as unknown[]) {
      if (typeof entry !== "object" || entry === null) return "each produces entry must be an object";
      const { name, glslType, producer } = entry as Record<string, unknown>;
      if (typeof name !== "string" || !ISV_NAME.test(name)) {
        return `produces name must be letters, digits and underscores starting with a letter, without "__", got ${formatValue(name)}`;
      }
      if (typeof glslType !== "string" || !Object.hasOwn(ISV_TYPES, glslType)) {
        return `produces "${name}" glslType must be "float", "vec2", "vec3" or "vec4", got ${formatValue(glslType)}`;
      }
      if (producer !== undefined && (typeof producer !== "string" || producer.trim() === "")) {
        return `produces "${name}" producer must be a non-empty GLSL expression`;
      }
      if (names.has(name)) return `produces "${name}" twice`;
      names.add(name);
    }
  }
  const consumes: unknown = c.consumes;
  if (consumes !== undefined) {
    if (!Array.isArray(consumes)) return "consumes must be an array of variable names";
    for (const name of consumes as unknown[]) {
      if (typeof name !== "string" || !ISV_NAME.test(name)) {
        return `consumes must hold variable names (letters, digits and underscores starting with a letter, without "__"), got ${formatValue(name)}`;
      }
    }
  }
  return null;
}

const GLSL_COMMENT = /\/\*[\s\S]*?\*\/|\/\/[^\n]*/g;
const ISV_REFERENCE = /\bisv_([A-Za-z0-9_]+)/g;

/** The names `source` reads as `isv_<name>`, outside its comments. Whichever
 *  comment opener comes first wins, so `/*` inside a line comment opens nothing. */
function isvReads(source: unknown): string[] {
  if (typeof source !== "string") return [];
  return [...source.replace(GLSL_COMMENT, " ").matchAll(ISV_REFERENCE)].map((m) => m[1]);
}

/** The stage's passes that are objects, with their index; plain JavaScript may hand over anything else. */
function* eachPass(c: ProcessingStageContribution): Generator<[number, Record<string, unknown>]> {
  const passes: unknown = c.passes;
  if (!Array.isArray(passes)) return;
  for (const [index, pass] of (passes as unknown[]).entries()) {
    if (typeof pass !== "object" || pass === null) continue;
    yield [index, pass as Record<string, unknown>];
  }
}

/** Why the stage reads an inter-stage variable it doesn't list, or a pass reads
 *  one at all, or null. A read the stage doesn't list works while another stage
 *  produces the variable and fails the whole develop program once that stage
 *  goes, because only `consumes` tells the injection who needs a producer.
 *  Runs after interStageError, so `produces` and `consumes` are well formed. */
function isvReferenceError(c: ProcessingStageContribution): string | null {
  const produces = c.produces ?? [];
  const listed = new Set([...produces.map((v) => v.name), ...(c.consumes ?? [])]);
  const inline: [string, unknown][] = [
    ["glsl", c.glsl],
    ["helpers", c.helpers],
    ...produces.map((v): [string, unknown] => [`produces "${v.name}" producer`, v.producer]),
  ];
  for (const [where, source] of inline) {
    const name = isvReads(source).find((n) => !listed.has(n));
    if (name !== undefined) return `${where} reads isv_${name} but neither produces nor consumes "${name}"`;
  }
  for (const [index, pass] of eachPass(c)) {
    const { glsl, helpers } = pass;
    const [name] = [...isvReads(glsl), ...isvReads(helpers)];
    if (name !== undefined) return `passes[${index}] reads isv_${name}; inter-stage variables are not visible to passes`;
  }
  return null;
}

/** Why a pass's bag-driven draw count can't be honoured, or null. */
function passCountError(c: ProcessingStageContribution): string | null {
  const stageUniforms: unknown = c.uniforms;
  const inline = Array.isArray(stageUniforms) ? (stageUniforms as UniformDeclaration[]) : [];
  for (const [index, pass] of eachPass(c)) {
    const { iterations, uniforms } = pass;
    if (iterations === undefined || typeof iterations === "number") continue;
    const at = `passes[${index}].iterations`;
    if (typeof iterations !== "object" || iterations === null) return `${at} must be a number or { key, max }`;
    const { key, max } = iterations as Record<string, unknown>;
    if (typeof max !== "number" || !Number.isInteger(max) || max < 1 || max > MAX_PASS_DRAWS) {
      return `${at}.max must be an integer from 1 to ${MAX_PASS_DRAWS}, got ${formatValue(max)}`;
    }
    const own = Array.isArray(uniforms) ? (uniforms as UniformDeclaration[]) : [];
    const declared = [...inline, ...own].find((u) => u.key === key);
    if (typeof key !== "string" || !declared) {
      return `${at}.key must name a uniform the stage declares, got ${formatValue(key)}`;
    }
    if (declared.glslType !== "int" && declared.glslType !== "float") {
      return `${at}.key "${key}" must name an int or float uniform`;
    }
  }
  return null;
}

/** Why a pass's `channels` can't be built, or null. */
function passChannelsError(c: ProcessingStageContribution): string | null {
  for (const [index, pass] of eachPass(c)) {
    const { channels } = pass;
    if (channels !== undefined && channels !== 3 && channels !== 4) return `passes[${index}].channels must be 3 or 4, got ${formatValue(channels)}`;
  }
  return null;
}

/** Why a pass's `region` can't be built, or null. */
function passRegionError(c: ProcessingStageContribution): string | null {
  for (const [index, pass] of eachPass(c)) {
    const { region } = pass;
    if (region !== undefined && (typeof region !== "string" || region.trim() === ""))
      return `passes[${index}].region must be GLSL text, got ${formatValue(region)}`;
  }
  return null;
}

/** Why a pass's `keep` can't be built, or null. */
function passKeepError(c: ProcessingStageContribution): string | null {
  for (const [index, pass] of eachPass(c)) {
    const { keep } = pass;
    if (keep !== undefined && typeof keep !== "boolean") return `passes[${index}].keep must be true or false, got ${formatValue(keep)}`;
  }
  return null;
}

/** The most native pixels one draw of a pass may say it moves information by. */
export const MAX_PASS_REACH = 4096;

/** Why a pass's `reach` can't be honoured, or null. */
function passReachError(c: ProcessingStageContribution): string | null {
  const stageUniforms: unknown = c.uniforms;
  const inline = Array.isArray(stageUniforms) ? (stageUniforms as UniformDeclaration[]) : [];
  for (const [index, pass] of eachPass(c)) {
    const { reach, uniforms } = pass;
    if (reach === undefined) continue;
    if (typeof reach === "object" && reach !== null) {
      const { key, unit } = reach as Record<string, unknown>;
      if (unit !== undefined && unit !== "pixels" && unit !== "longEdge")
        return `passes[${index}].reach.unit must be "pixels" or "longEdge", got ${formatValue(unit)}`;
      const own = Array.isArray(uniforms) ? (uniforms as UniformDeclaration[]) : [];
      const declared = [...inline, ...own].find((u) => u.key === key);
      if (typeof key !== "string" || !declared)
        return `passes[${index}].reach.key must name a uniform the stage declares, got ${formatValue(key)}`;
      if (declared.glslType !== "int" && declared.glslType !== "float")
        return `passes[${index}].reach.key "${key}" must name an int or float uniform`;
      continue;
    }
    if (typeof reach !== "number" || !Number.isInteger(reach) || reach < 0 || reach > MAX_PASS_REACH)
      return `passes[${index}].reach must be a whole number from 0 to ${MAX_PASS_REACH}, or { key }, got ${formatValue(reach)}`;
  }
  return null;
}

/** Notes on the fixed draw counts the renderer clamps to 1…MAX_PASS_DRAWS (a
 *  count that isn't finite becomes 1). They stay registrable: refusing them
 *  would stop an extension written before the bound from loading. */
function fixedCountWarnings(c: ProcessingStageContribution, stagePrefix: string): string[] {
  const warnings: string[] = [];
  for (const [index, pass] of eachPass(c)) {
    const { iterations } = pass;
    if (typeof iterations !== "number") continue;
    if (Number.isFinite(iterations) && iterations >= 1 && iterations <= MAX_PASS_DRAWS) continue;
    warnings.push(
      `${stagePrefix}: passes[${index}].iterations ${iterations} is out of range; it is clamped to 1…${MAX_PASS_DRAWS}`,
    );
  }
  return warnings;
}

const FRAGMENT_ONLY = ["gl_FragCoord", "discard", "dFdx", "dFdy", "fwidth"];
const CONST_ARRAY = /\bconst\s+(?:\w+\s+)*\w+\s*\[/;

function withoutComments(source: unknown): string {
  return typeof source === "string" ? source.replace(GLSL_COMMENT, " ") : "";
}

/** A region pass's helpers and region also compile into the vertex program that
 *  places the region, where the fragment-only built-ins don't exist. The stage
 *  stays registrable; the build is what fails. */
function regionBuiltinWarnings(c: ProcessingStageContribution, stagePrefix: string): string[] {
  const warnings: string[] = [];
  for (const [index, pass] of eachPass(c)) {
    const { region, helpers } = pass;
    if (typeof region !== "string") continue;
    const text = `${withoutComments(helpers)}\n${withoutComments(region)}`;
    const found = FRAGMENT_ONLY.filter((name) => new RegExp(`\\b${name}\\b`).test(text));
    if (found.length === 0) continue;
    warnings.push(
      `${stagePrefix}: passes[${index}] uses ${found.join(", ")} in its helpers or region, which also compile ` +
        `into the vertex program that places the region, where that built-in doesn't exist, so the stage will fail to build`,
    );
  }
  return warnings;
}

/** Direct3D 11 copies a constant array into every pixel's scratch memory on
 *  every draw. */
function constArrayWarnings(c: ProcessingStageContribution, stagePrefix: string): string[] {
  const texts: [string, unknown][] = [
    ["glsl", c.glsl],
    ["helpers", c.helpers],
  ];
  for (const [index, pass] of eachPass(c)) {
    const { glsl, helpers, region } = pass;
    texts.push([`passes[${index}].glsl`, glsl], [`passes[${index}].helpers`, helpers], [`passes[${index}].region`, region]);
  }
  return texts
    .filter(([, source]) => CONST_ARRAY.test(withoutComments(source)))
    .map(
      ([where]) =>
        `${stagePrefix}: ${where} declares a constant array, which Direct3D 11 copies into every pixel's scratch memory on every draw; compute the values in the shader or pass them as a uniform array`,
    );
}

const UNARRAYABLE: ReadonlySet<string> = new Set(["mat3", "mat4", "sampler2D"]);
const MAX_UNIFORM_LENGTH = 64;
/** An official stage's arrays may run longer (Masking's HSL bands, 96 vec4s). */
const MAX_OFFICIAL_UNIFORM_LENGTH = 256;

/** An array uniform the program can't declare: one of a matrix or sampler, or a
 *  length that isn't a whole number from 1 to MAX_UNIFORM_LENGTH. */
function uniformShapeError(c: ProcessingStageContribution, extensionId?: string): string | null {
  const uniforms: unknown = c.uniforms;
  if (!Array.isArray(uniforms)) return null;
  for (const u of uniforms as UniformDeclaration[]) {
    const length: unknown = u?.length;
    if (length === undefined) continue;
    if (UNARRAYABLE.has(u.glslType)) return `uniform "${u.key}" is a ${u.glslType}, which can't be an array`;
    const official = typeof c.id === "string" && writesRawNames({ id: c.id, extensionId });
    const max = official ? MAX_OFFICIAL_UNIFORM_LENGTH : MAX_UNIFORM_LENGTH;
    if (typeof length !== "number" || !Number.isInteger(length) || length < 1 || length > max) {
      return `uniform "${u.key}" has length ${formatValue(length)}, which must be a whole number from 1 to ${max}`;
    }
  }
  return null;
}

/** A photo texture nothing would fill: only a stage of Safelight's own or an
 *  official extension's has a derive that runs. */
function photoTextureError(c: ProcessingStageContribution, extensionId?: string): string | null {
  const textures: unknown = c.textures;
  if (!Array.isArray(textures)) return null;
  const fills = typeof c.derive === "function" && writesRawNames({ id: c.id, extensionId });
  const photo = (textures as TextureRequirement[]).find((t) => t?.kind === "photo" || t?.kind === "atlas");
  if (!photo || fills) return null;
  return `texture "${photo.key}" is a ${photo.kind} texture, which only a stage of Safelight's own fills (derive)`;
}

/** perPhoto on a texture that isn't supplied as variants, or not a boolean. */
function perPhotoTextureError(c: ProcessingStageContribution): string | null {
  const textures: unknown = c.textures;
  if (!Array.isArray(textures)) return null;
  for (const t of textures as TextureRequirement[]) {
    const perPhoto: unknown = t?.perPhoto;
    if (perPhoto === undefined) continue;
    if (typeof perPhoto !== "boolean") return `texture "${t.key}": perPhoto must be true or false, got ${formatValue(perPhoto)}`;
    if (perPhoto && t.kind !== "lut" && t.kind !== "dynamic")
      return `texture "${t.key}" is a ${t.kind} texture; perPhoto is for lut and dynamic textures, supplied as variants`;
  }
  return null;
}

/** computed on a uniform, inline or in a pass, that isn't a boolean, or a
 *  computeUniforms that isn't a function. */
function computedUniformError(c: ProcessingStageContribution): string | null {
  const fn: unknown = c.computeUniforms;
  if (fn !== undefined && typeof fn !== "function") return `computeUniforms must be a function, got ${formatValue(fn)}`;
  for (const u of declaredUniforms(c)) {
    const flag: unknown = u.computed;
    if (flag !== undefined && typeof flag !== "boolean")
      return `uniform "${u.key}": computed must be true or false, got ${formatValue(flag)}`;
  }
  return null;
}

/** A derived uniform (UniformDeclaration.derived) nothing would fill, or that
 *  can't be one, or a deriveUniforms that isn't a function. */
function derivedUniformError(c: ProcessingStageContribution): string | null {
  const fn: unknown = c.deriveUniforms;
  if (fn !== undefined && typeof fn !== "function") return `deriveUniforms must be a function, got ${formatValue(fn)}`;
  for (const u of declaredUniforms(c)) {
    const flag: unknown = u.derived;
    if (flag === undefined) continue;
    if (typeof flag !== "boolean") return `uniform "${u.key}": derived must be true or false, got ${formatValue(flag)}`;
    if (!flag) continue;
    if (u.glslType === "sampler2D") return `uniform "${u.key}" can't be derived: it is a sampler`;
    if (u.computed === true) return `uniform "${u.key}" can't be both derived and computed`;
    if (fn === undefined) return `uniform "${u.key}" is derived, which needs deriveUniforms to work it out`;
  }
  return null;
}

/** A uniform's display mapping only changes how tools show the value, so a
 *  field core can't use is dropped (paramDisplayOf) with a warning. */
function displayWarnings(c: ProcessingStageContribution, stagePrefix: string): string[] {
  const warnings: string[] = [];
  const described = [
    ...declaredUniforms(c).map((u) => ({ u, kind: "uniform" })),
    ...describedDataKeys(c).map((u) => ({ u, kind: "dataKeys entry" })),
  ];
  for (const { u, kind } of described) {
    const declared: unknown = u.display;
    if (declared === undefined) continue;
    const where = `${stagePrefix}: ${kind} "${u.key}": display`;
    if (typeof declared !== "object" || declared === null || Array.isArray(declared)) {
      warnings.push(`${where} must be an object, so it is ignored`);
      continue;
    }
    const kept = paramDisplayOf(declared) ?? {};
    const dropped = Object.keys(declared).filter((field) => !(field in kept));
    if (dropped.length > 0) warnings.push(`${where} ${dropped.join(", ")} can't be used, so they are ignored`);
  }
  return warnings;
}

/** The key of a dataKeys entry relative to the stage, or null when it names none. */
export function dataKeyOf(c: ProcessingStageContribution, entry: unknown): string | null {
  const key: unknown = typeof entry === "object" && entry !== null && "key" in entry ? entry.key : entry;
  if (typeof key !== "string" || key === "") return null;
  return key.startsWith(`${c.id}.`) ? key.slice(c.id.length + 1) : key;
}

/** Whether a dataKeys entry gives a type a descriptor can hold and a default of it. */
function describesData(entry: object): entry is DataKeyDeclaration {
  const { glslType, default: value }: { glslType?: unknown; default?: unknown } = entry;
  if (glslType === "bool") return typeof value === "boolean";
  return (glslType === "float" || glslType === "int") && typeof value === "number" && Number.isFinite(value);
}

/** The stage's described dataKeys (DataKeyDeclaration), as the uniforms they
 *  read like, by their key relative to the stage. */
export function describedDataKeys(c: ProcessingStageContribution): UniformDeclaration[] {
  const entries: unknown = c.dataKeys;
  if (!Array.isArray(entries)) return [];
  return entries.flatMap((entry: unknown): UniformDeclaration[] => {
    const key = dataKeyOf(c, entry);
    if (key === null || typeof entry !== "object" || entry === null || !describesData(entry)) return [];
    const { glslType, default: value, range, label, display } = entry;
    return [{ key, glslType, default: value, range, label, display }];
  });
}

/** A described dataKeys entry core can't describe stays a plain data key, and
 *  one without a key is dropped, each with a warning. */
function dataKeyWarnings(c: ProcessingStageContribution, stagePrefix: string): string[] {
  const entries: unknown = c.dataKeys;
  if (!Array.isArray(entries)) return [];
  return entries.flatMap((entry: unknown): string[] => {
    if (typeof entry !== "object" || entry === null) return [];
    const key = dataKeyOf(c, entry);
    if (key === null) return [`${stagePrefix}: a dataKeys entry has no key, so it is ignored`];
    if (describesData(entry)) return [];
    return [
      `${stagePrefix}: dataKeys entry "${key}" needs a glslType of float, int or bool and a default of that type, so it is a plain data key`,
    ];
  });
}

/** More than one paint texture on a stage: its layers already share one. */
function paintTextureError(c: ProcessingStageContribution): string | null {
  const textures: unknown = c.textures;
  if (!Array.isArray(textures)) return null;
  const paint = (textures as TextureRequirement[]).filter((t) => t?.kind === "paint");
  if (paint.length < 2) return null;
  return `declares ${paint.length} paint textures; a stage has at most one paint texture, whose layers hold every stroke`;
}

/** A layers texture the renderer can't draw with: one holds every layer, its
 *  colour is display-encoded, and its masks are the layers' own. */
function layersTextureError(c: ProcessingStageContribution): string | null {
  const textures: unknown = c.textures;
  if (!Array.isArray(textures)) return null;
  const layers = (textures as TextureRequirement[]).filter((t) => t?.kind === "layers");
  if (layers.length === 0) return null;
  if (layers.length > 1) return `declares ${layers.length} layers textures; a stage has at most one, which holds every layer`;
  if (!DISPLAY_PHASES.includes(c.phase)) return `texture "${layers[0].key}" is a layers texture, which only a display phase reads (${DISPLAY_PHASES.join(", ")})`;
  if (c.mask?.maskable === true) return `texture "${layers[0].key}" is a layers texture, whose layers have masks of their own, so the stage can't be maskable`;
  return null;
}

/** The uniforms a stage declares, inline and in its passes, as plain JS hands them over. */
export function declaredUniforms(c: ProcessingStageContribution): UniformDeclaration[] {
  const inline: unknown = c.uniforms;
  const passes: unknown = c.passes;
  const own = Array.isArray(inline) ? (inline as UniformDeclaration[]) : [];
  const passUniforms = Array.isArray(passes)
    ? (passes as unknown[]).flatMap((p) => {
        const uniforms: unknown = typeof p === "object" && p !== null ? (p as StagePass).uniforms : undefined;
        return Array.isArray(uniforms) ? (uniforms as UniformDeclaration[]) : [];
      })
    : [];
  return [...own, ...passUniforms].filter((u) => typeof u === "object" && u !== null);
}

const namesLayers = (c: ProcessingStageContribution, key: string): boolean =>
  Array.isArray(c.textures) && c.textures.some((t) => t?.kind === "layers" && t.key === key);

/** Why `dormantWhen` can't be read, or null. */
function dormantWhenError(c: ProcessingStageContribution): string | null {
  const rule: unknown = c.dormantWhen;
  if (rule === undefined) return null;
  if (typeof rule !== "object" || rule === null || Array.isArray(rule)) {
    return "dormantWhen must be an object of uniform keys and values";
  }
  const entries = Object.entries(rule);
  if (entries.length === 0) return "dormantWhen must name at least one uniform";
  const uniforms = declaredUniforms(c);
  for (const [key, value] of entries) {
    if (namesLayers(c, key)) {
      if (value !== 0) return `dormantWhen "${key}": a layers texture is dormant at 0, when no layer shows, not at ${formatValue(value)}`;
      continue;
    }
    const u = uniforms.find((d) => d.key === key);
    if (!u) return `dormantWhen names "${key}", which isn't a uniform the stage declares`;
    if (!fitsUniform(value, u)) {
      const what = u.length === undefined ? describeValue(u.glslType) : `${u.length} × ${u.glslType}, flattened`;
      return `dormantWhen "${key}": ${formatValue(value)} doesn't fit ${what}`;
    }
  }
  return null;
}

const DISPLAY_PHASES: readonly ProcessingPhase[] = ["display-adjust", "effects", "output-encode"];

/** Why the renderer can't leave the stage out while `dormantWhen` holds,
 *  because the frame would change without it all the same, or null when it
 *  can. The renderer reads its rule only when this is null. `extensionId`: who
 *  registered it; a stage that writes raw names (core's, an official
 *  extension's) never has its input clipped, so its absence clips nothing. */
export function dormancyIgnored(
  c: ProcessingStageContribution & { extensionId?: unknown },
  extensionId: unknown = c.extensionId,
): string | null {
  // Turned off, a stage that fills the frame moves no pixel.
  if ((c.phase === "geometry" && c.fillsFrame !== true) || c.geometry !== undefined) {
    return "geometry stages decide where every pixel is read from";
  }
  if (c.phase === "noise-reduction") {
    return "noise-reduction stages decide whether the built-in denoiser runs";
  }
  if (DISPLAY_PHASES.includes(c.phase) && !c.space && !writesRawNames({ id: c.id, extensionId })) {
    return "a display stage without space has its input clipped on version 2 photos";
  }
  if ((c.produces?.length ?? 0) > 0) return "stages after it read what it produces";
  if (c.patch !== undefined) return "a stage that patches the source decides what every pass reads";
  return null;
}

/** What a stage that redraws the source can't declare, or null. It is drawn
 *  ahead of the develop program, so nothing that lives in the program fits it. */
function redrawsSourceError(c: ProcessingStageContribution): string | null {
  const redraws: unknown = c.redrawsSource;
  if (redraws === undefined) return null;
  if (typeof redraws !== "boolean") return `redrawsSource must be true or false, got ${formatValue(redraws)}`;
  if (!redraws) return null;
  if (c.phase !== "decode") return "a stage that redraws the source must be in the decode phase";
  const passes = c.passes ?? [];
  if (passes.length === 0) return "a stage that redraws the source draws it with its passes, and this one has none";
  if (c.glsl.trim() !== "") return "a stage that redraws the source has no inline glsl: its passes do the work";
  const named = passes.map((p) => `${p.glsl}${p.helpers ?? ""}`).join("\n");
  const refused: [string, boolean][] = [
    ["a mask", c.mask !== undefined],
    ["a space", c.space !== undefined],
    ["produces", (c.produces?.length ?? 0) > 0],
    ["consumes", (c.consumes?.length ?? 0) > 0],
    ["viewOnly", c.viewOnly === true],
    ["an anchor", c.anchor !== undefined],
    ['reads "current"', c.reads === "current"],
    ["a pass with keep", passes.some((p) => p.keep === true)],
    ["a pass with a region", passes.some((p) => p.region !== undefined)],
    ["a pass that calls fetchInput", /\bfetchInput\b/.test(named)],
    ["a pass that calls readDecoded", /\breadDecoded\b/.test(named)],
  ];
  const what = refused.find(([, declared]) => declared)?.[0];
  return what ? `a stage that redraws the source can't declare ${what}` : null;
}

/** Runtime check of the stage's contract, and of who may register it: ids under
 *  "core." and the built-in denoiser's belong to the core extension, so any other
 *  `extensionId` is refused them. Without one, the stage is checked as an
 *  extension's. */
export function checkStageContract(
  c: ProcessingStageContribution,
  extensionId?: string,
): StageContractCheck {
  const stagePrefix = `stage "${describeValue(c.id)}"`;
  const fail = (why: string): StageContractCheck => ({
    error: `${stagePrefix}: ${why}`,
    readsIgnored: null,
    warnings: [],
  });
  // Plain JavaScript can pass any id; one that isn't text can't be a reserved one.
  if (typeof c.id === "string" && isBuiltInStage(c) && extensionId !== CORE_EXTENSION_ID) {
    return fail(
      `ids under "core." and "${BUILTIN_DENOISE_ID}" are reserved for Safelight's own stages`,
    );
  }
  // Mask copies are named "{stageId}@{n}" (mask-stage-instances.ts), and their
  // GLSL names follow: a stage named so would share a copy's.
  const copySuffix = typeof c.id === "string" ? /@(\d+)$/.exec(c.id) : null;
  if (copySuffix) {
    return fail(`the id ends in "@${copySuffix[1]}", which mask copies of stages are named with`);
  }
  const warnings: string[] = [];

  if (c.anchor !== undefined) {
    if (!isStageAnchor(c.anchor)) {
      return fail(
        `anchor ${formatValue(c.anchor)} is not one of ${Object.keys(STAGE_ANCHORS).join(", ")}`,
      );
    }
    const own = writesRawNames({ id: c.id, extensionId });
    if (!own && OPEN_ANCHORS.has(c.anchor)) {
      if (c.phase !== "scene-linear") return fail("a stage at the tone anchor must be in the scene-linear phase");
      const refused: [string, boolean][] = [
        ["passes", (c.passes?.length ?? 0) > 0],
        ["a space", c.space !== undefined],
        ["a mask", c.mask !== undefined],
        ["reads", c.reads !== undefined],
        ["produces", (c.produces?.length ?? 0) > 0],
      ];
      const what = refused.find(([, declared]) => declared)?.[0];
      if (what) return fail(`a stage at the tone anchor can't declare ${what}`);
    } else if (!own) {
      warnings.push(`${stagePrefix}: anchor is for Safelight's own stages, so it is ignored`);
    }
  }
  if (c.derive !== undefined && !writesRawNames({ id: c.id, extensionId })) {
    warnings.push(`${stagePrefix}: derive is for Safelight's own stages, so it is ignored`);
  }

  // Extensions are plain JavaScript, so these fields arrive untyped.
  const space: unknown = c.space;
  if (space !== undefined) {
    if (typeof space !== "object" || space === null) return fail("space must be an object");
    const spaceObj = space as Record<string, unknown>;
    const { encoding, primaries } = spaceObj;
    if (typeof encoding !== "string" || !Object.hasOwn(ENCODINGS, encoding))
      return fail(`space.encoding must be "linear" or "perceptual", got ${formatValue(encoding)}`);
    if (primaries !== undefined && (typeof primaries !== "string" || !Object.hasOwn(PRIMARIES, primaries)))
      return fail(`space.primaries must be "rec709" or "rec2020", got ${formatValue(primaries)}`);
    for (const key of Object.keys(spaceObj)) {
      if (key !== "encoding" && key !== "primaries") {
        warnings.push(`${stagePrefix}: unknown key "space.${key}" will be ignored`);
      }
    }
    if (c.phase === "geometry") {
      warnings.push(`${stagePrefix}: geometry stages run before the image is sampled, so space is ignored`);
    }
  }
  const shape =
    uniformShapeError(c, extensionId) ??
    photoTextureError(c, extensionId) ??
    paintTextureError(c) ??
    layersTextureError(c) ??
    perPhotoTextureError(c) ??
    computedUniformError(c) ??
    derivedUniformError(c);
  if (shape) return fail(shape);
  const reads: unknown = c.reads;
  if (reads !== undefined && (typeof reads !== "string" || !Object.hasOwn(READS, reads)))
    return fail(`reads must be "source" or "current", got ${formatValue(reads)}`);
  const readsCurrentFrom: unknown = c.readsCurrentFrom;
  if (readsCurrentFrom !== undefined) {
    if (typeof readsCurrentFrom !== "number" || !Number.isInteger(readsCurrentFrom) || readsCurrentFrom < 1)
      return fail(`readsCurrentFrom must be a whole process version from 1, got ${formatValue(readsCurrentFrom)}`);
    if (reads !== "current")
      warnings.push(`${stagePrefix}: readsCurrentFrom only applies with reads "current", so it is ignored`);
  }
  const contractError =
    interStageError(c) ??
    isvReferenceError(c) ??
    passCountError(c) ??
    passChannelsError(c) ??
    passRegionError(c) ??
    passKeepError(c) ??
    passReachError(c);
  if (contractError) return fail(contractError);
  warnings.push(...fixedCountWarnings(c, stagePrefix));
  warnings.push(...regionBuiltinWarnings(c, stagePrefix), ...constArrayWarnings(c, stagePrefix));

  let readsIgnored: string | null = null;
  if (reads === "current") {
    if (c.phase === "geometry")
      readsIgnored = `${stagePrefix}: geometry stages run before the image is sampled, so reads "current" is ignored`;
    else if (!c.passes || c.passes.length === 0)
      readsIgnored = `${stagePrefix}: reads "current" only feeds passes and this stage has none, so it is ignored`;
  }

  const viewOnly: unknown = c.viewOnly;
  if (viewOnly !== undefined) {
    if (typeof viewOnly !== "boolean") return fail(`viewOnly must be true or false, got ${formatValue(viewOnly)}`);
    if (viewOnly && c.phase === "geometry")
      return fail("geometry stages move what every frame samples, so they can't be viewOnly");
    if (viewOnly && (c.produces?.length ?? 0) > 0)
      return fail("a viewOnly stage can't produce values: exports would hand other stages different ones");
    if (viewOnly && c.mask !== undefined) return fail("a viewOnly stage can't run inside masks");
    if (viewOnly && c.phase === "noise-reduction")
      return fail("a noise-reduction stage replaces the built-in denoiser in exports too, so it can't be viewOnly");
    if (viewOnly && c.anchor !== undefined) return fail("an anchored stage can't be viewOnly");
    if (viewOnly && c.reads === "current")
      return fail('a viewOnly stage can\'t set reads: "current": the point it reads at is written into exports too');
  }

  const transform: unknown = c.transform;
  if (transform !== undefined) {
    if (typeof transform !== "string" || transform === "")
      return fail(`transform must be a display transform's id, got ${formatValue(transform)}`);
    if (c.phase === "geometry")
      return fail("geometry stages move what the crop and overlays are drawn over, so they can't belong to a transform");
    if ((c.produces?.length ?? 0) > 0)
      return fail("a stage that belongs to a transform can't produce values: photos with another would hand other stages none");
  }

  const keepsDetail: unknown = c.keepsDetail;
  if (keepsDetail !== undefined && typeof keepsDetail !== "boolean")
    return fail(`keepsDetail must be true or false, got ${formatValue(keepsDetail)}`);

  const fillsFrame: unknown = c.fillsFrame;
  if (fillsFrame !== undefined) {
    if (typeof fillsFrame !== "boolean") return fail(`fillsFrame must be true or false, got ${formatValue(fillsFrame)}`);
    if (fillsFrame && c.phase !== "geometry")
      return fail("only a geometry stage decides where a pixel is read from, so only one can set fillsFrame");
  }

  const redraws = redrawsSourceError(c);
  if (redraws) return fail(redraws);

  const edgeResult = edgeResultError(c);
  if (edgeResult) return fail(edgeResult);

  const windowSafe: unknown = c.windowSafe;
  if (windowSafe !== undefined && typeof windowSafe !== "boolean")
    return fail(`windowSafe must be true or false, got ${formatValue(windowSafe)}`);

  const plainSource: unknown = c.plainSource;
  if (plainSource !== undefined && typeof plainSource !== "boolean")
    return fail(`plainSource must be true or false, got ${formatValue(plainSource)}`);
  if (plainSource === true && c.dormantWhen === undefined)
    return fail("plainSource needs dormantWhen: without it the stage would take the baseline off every photo");

  const mask: unknown = c.mask;
  if (mask !== undefined) {
    if (typeof mask !== "object" || mask === null || (mask as { maskable?: unknown }).maskable !== true) {
      warnings.push(`${stagePrefix}: mask must be { maskable: true }, so it is ignored`);
    } else if (!MASKABLE_PHASES.includes(c.phase)) {
      warnings.push(
        `${stagePrefix}: ${describeValue(c.phase)} stages run before mask coverage is known, so mask is ignored`,
      );
    }
  }
  const dormant = dormantWhenError(c);
  if (dormant) return fail(dormant);
  const dormancy = c.dormantWhen === undefined ? null : dormancyIgnored(c, extensionId);
  if (dormancy) warnings.push(`${stagePrefix}: ${dormancy}, so dormantWhen is ignored`);
  if (c.deriveUniforms !== undefined && !declaredUniforms(c).some((u) => u.derived === true))
    warnings.push(`${stagePrefix}: deriveUniforms has no derived uniform to fill, so it is ignored`);
  if (c.computeUniforms !== undefined && !declaredUniforms(c).some((u) => u.computed === true))
    warnings.push(`${stagePrefix}: computeUniforms has no computed uniform to fill, so it is ignored`);
  warnings.push(...displayWarnings(c, stagePrefix), ...dataKeyWarnings(c, stagePrefix));
  // The ordering reads `after` as a list of ids; whatever else is there is skipped.
  const after: unknown = c.after;
  if (after !== undefined && !Array.isArray(after)) {
    warnings.push(`${stagePrefix}: after must be an array of stage ids, so it is ignored`);
  } else if (Array.isArray(after) && after.some((id: unknown) => typeof id !== "string")) {
    warnings.push(
      `${stagePrefix}: after must hold stage ids (strings) only, so the other entries are ignored`,
    );
  }
  const phase: unknown = c.phase;
  if (!PROCESSING_PHASE_ORDER.some((p) => p === phase)) {
    const listed = PROCESSING_PHASE_ORDER.join(", ");
    warnings.push(
      `${stagePrefix}: phase ${formatValue(phase)} is not one of ${listed}, ` +
        `so the stage is placed after all of them`,
    );
  }

  return { error: null, readsIgnored, warnings };
}
