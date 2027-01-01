// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import type { UniformDeclaration, GlslType, ParamDisplay } from "./types";
import { paramDisplayOf } from "./param-display";

export interface ParamDescriptor {
  qualifiedKey: string;
  localKey: string;
  stageId: string;
  /** Human-facing name of the owning stage (ProcessingStageContribution.name). */
  stageName: string;
  extensionId: string;
  /** Human-facing name of the owning extension (its manifest name), so tools that
   *  list these can say WHERE a slider comes from instead of showing a raw id. */
  extensionName: string;
  glslType: GlslType;
  /** UniformDeclaration.length: the uniform is an array of this many, its value a flat number array. */
  length?: number;
  default: number | number[] | boolean;
  range?: { min: number; max: number; step?: number };
  label?: string;
  /** The extension works this value out for each photo (UniformDeclaration.computed):
   *  never an edit, so Copy Settings, presets and blends leave it out. */
  computed: boolean;
  /** UniformDeclaration.display, its sound fields only (paramDisplayOf). */
  display?: ParamDisplay;
}

const descriptors = new Map<string, ParamDescriptor>();

// The bag keys of uniforms declared `computed` (UniformDeclaration.computed),
// inline and in passes, with the stage and extension that own them.
const computed = new Map<string, { stageId: string; extensionId: string }>();

// Display names for extensions, captured by the loader just before each
// extension activates (built-ins from BUILTIN_EXTENSIONS, externals from their
// manifest). Used to label a stage's params with the owning extension's name.
const extensionNames = new Map<string, string>();
export function setExtensionName(id: string, name: string): void {
  extensionNames.set(id, name);
}
// How a name shows in its extension's language. The app's registry provides
// it, so `slu`, which reads names here too, never loads the language store.
let translateName = (_id: string, name: string): string => name;
export function provideNameTranslation(translate: (id: string, name: string) => string): void {
  translateName = translate;
}

/** Extension `id`'s name, in its own language when its locale files translate
 *  the manifest's name (#326). */
export function getExtensionName(id: string, fallback = id): string {
  const name = extensionNames.get(id);
  return name === undefined ? fallback : translateName(id, name);
}

/** Extension `id`'s name as its manifest gives it, untranslated. */
export const manifestExtensionName = (id: string): string | undefined => extensionNames.get(id);

export function registerStageParams(
  stageId: string,
  stageName: string,
  extensionId: string,
  uniforms: UniformDeclaration[],
): void {
  for (const u of uniforms) {
    const qk = `${stageId}.${u.key}`;
    const display = paramDisplayOf(u.display);
    descriptors.set(qk, {
      qualifiedKey: qk,
      localKey: u.key,
      stageId,
      stageName,
      extensionId,
      extensionName: getExtensionName(extensionId),
      glslType: u.glslType,
      length: u.length,
      default: u.default,
      range: u.range,
      label: u.label,
      computed: computed.has(qk),
      ...(display && { display }),
    });
  }
}

/** Mark stage `stageId`'s uniforms `keys` as values its extension computes for
 *  each photo. */
export function registerComputedParams(stageId: string, extensionId: string, keys: Iterable<string>): void {
  for (const key of keys) {
    const qk = `${stageId}.${key}`;
    computed.set(qk, { stageId, extensionId });
    const descriptor = descriptors.get(qk);
    if (descriptor) descriptors.set(qk, { ...descriptor, computed: true });
  }
}

/** Whether bag key `qualifiedKey` holds a value its extension computes for each
 *  photo, which never counts as an edit. */
export function isComputedParam(qualifiedKey: string): boolean {
  return computed.has(qualifiedKey);
}

/** `bag` without its computed values: the user's own settings. The very `bag`
 *  when it holds none. */
export function withoutComputedParams(bag: Record<string, unknown>): Record<string, unknown> {
  if (!Object.keys(bag).some((key) => computed.has(key))) return bag;
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(bag)) if (!computed.has(key)) out[key] = value;
  return out;
}

/** Just `bag`'s computed values. */
export function computedParamsOf(bag: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(bag)) if (computed.has(key)) out[key] = value;
  return out;
}

export function unregisterStageParams(stageId: string): void {
  for (const [key, d] of descriptors) {
    if (d.stageId === stageId) descriptors.delete(key);
  }
  for (const [key, c] of computed) {
    if (c.stageId === stageId) computed.delete(key);
  }
}

export function unregisterExtensionParams(extensionId: string): void {
  for (const [key, d] of descriptors) {
    if (d.extensionId === extensionId) descriptors.delete(key);
  }
  for (const [key, c] of computed) {
    if (c.extensionId === extensionId) computed.delete(key);
  }
}

export function getParamDescriptor(qualifiedKey: string): ParamDescriptor | undefined {
  return descriptors.get(qualifiedKey);
}

export function getAllDescriptors(): ReadonlyMap<string, ParamDescriptor> {
  return descriptors;
}

export function getDefaults(): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, d] of descriptors) {
    out[key] = d.default;
  }
  return out;
}

function valueMatchesType(value: unknown, type: GlslType, length: number | undefined): boolean {
  if (length !== undefined) return Array.isArray(value);
  switch (type) {
    case "float":
    case "int":
      return typeof value === "number";
    case "bool":
      return typeof value === "boolean";
    default: // vecN / ivecN / matN / sampler — represented as a number array
      return Array.isArray(value);
  }
}

/** Sanitize a persisted/preset param bag before it drives the GPU. For keys with
 *  a registered descriptor we keep only type-valid values (a wrong type falls
 *  back to the uniform's default at bind time, so it's simply omitted here).
 *  Keys with NO descriptor are preserved untouched: an extension may be
 *  temporarily disabled, and silently discarding its saved params would destroy
 *  the user's edits the next time the photo is committed. */
export function normalizeParamBag(
  bag: Record<string, unknown> | undefined,
): Record<string, unknown> {
  if (!bag || typeof bag !== "object") return {};
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(bag)) {
    const d = descriptors.get(key);
    if (!d) {
      out[key] = value; // unknown (extension absent) — preserve
      continue;
    }
    if (valueMatchesType(value, d.glslType, d.length)) out[key] = value;
  }
  return out;
}
