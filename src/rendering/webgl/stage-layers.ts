// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Layers-kind stage textures (TextureRequirement "layers"): the photo's pixel
// layers (catalog/pixel-layers.ts), read through one array texture. What a frame
// draws them with besides their pixels, their order, opacity, blend mode, place
// and mask, goes in uniforms, so a slider over one never makes the texture again.

import { MAX_LAYER_PIXELS, MAX_PIXEL_LAYERS, layerMaskSlot, layersIn, type PixelLayer } from "@/catalog/pixel-layers";
import type { Mask } from "@/catalog/types";
import type { ProcessingStageContribution, StageTextureData, TextureRequirement } from "@/extensions/types";
import { mat3Mul, type Mat3 } from "../transform";
import { created, noteOutOfMemory, ranOutOfMemory, setSampling } from "./gl-resources";
import type { ContributedBinding } from "./stage-injection";

/** Layer pixels as the renderer takes them: `layers` pictures of one size, one
 *  after the other, their colour multiplied by their alpha. */
export interface LayersTextureData extends StageTextureData {
  layers: number;
}

/** The most a photo's layers take, each as large as one may be. */
export const MAX_LAYERS_BYTES = MAX_PIXEL_LAYERS * MAX_LAYER_PIXELS * 4;

export const isLayersTexture = (tex: StageTextureData): tex is LayersTextureData => "layers" in tex;

/** The "layers" texture a stage declares, if it does. */
export function layersTexture(s: Pick<ProcessingStageContribution, "textures">): TextureRequirement | undefined {
  return s.textures?.find((t) => t.kind === "layers");
}

/** Of `stages`, the one that draws the photos' layers: where several could, the
 *  first registered, as two would lay each layer over the photo twice. */
export const drawingStageOf = <S extends Pick<ProcessingStageContribution, "textures">>(stages: Readonly<Record<string, S>>): S | undefined =>
  Object.values(stages).find((s) => layersTexture(s) !== undefined);

/** The qualified key of the texture that stage draws them from, if one does. */
export function layersTextureKey(stages: Readonly<Record<string, Pick<ProcessingStageContribution, "id" | "textures">>>): string | undefined {
  const stage = drawingStageOf(stages);
  return stage && `${stage.id}.${layersTexture(stage)!.key}`;
}

/** The names a stage reads its "layers" texture `key` by. */
export const layersNames = (key: string): string[] => [key, `${key}Count`, `${key}Blend`];

/** The bag keys of what goes with the pixels of stage texture `qualifiedKey`. */
export const layersUniformKeys = (qualifiedKey: string) => ({
  count: `${qualifiedKey}.count`,
  info: `${qualifiedKey}.info`,
  place: `${qualifiedKey}.place`,
});

/** Filled from the photo's layers alone, never by what its bag holds under them. */
export function layersBindings(qualifiedKey: string, glslName: string): { count: ContributedBinding; info: ContributedBinding; place: ContributedBinding } {
  const keys = layersUniformKeys(qualifiedKey);
  const zeros = (n: number): number[] => Array.from({ length: n }, () => 0);
  return {
    count: { qualifiedKey: keys.count, glslName: `${glslName}Count`, glslType: "int", default: 0 },
    info: { qualifiedKey: keys.info, glslName: `${glslName}_info`, glslType: "vec4", length: MAX_PIXEL_LAYERS, default: zeros(MAX_PIXEL_LAYERS * 4) },
    place: { qualifiedKey: keys.place, glslName: `${glslName}_place`, glslType: "vec3", length: MAX_PIXEL_LAYERS * 3, default: zeros(MAX_PIXEL_LAYERS * 9) },
  };
}

/** How many rows of uniforms a "layers" texture takes. */
export const LAYERS_UNIFORM_ROWS = 1 + MAX_PIXEL_LAYERS * 4;

export function layersDeclarations(name: string): string[] {
  return [
    `uniform highp sampler2DArray ${name}_tex;`,
    `uniform int ${name}Count;`,
    // Per layer: its picture's place in the array, its opacity, its blend mode and
    // the mask that limits it, -1 for none.
    `uniform highp vec4 ${name}_info[${MAX_PIXEL_LAYERS}];`,
    `uniform highp vec3 ${name}_place[${MAX_PIXEL_LAYERS * 3}];`,
  ];
}

/** The helpers a stage reads the layers through: `key(layer, uv)`, the layer's
 *  straight colour and how much it covers there, and `keyBlend(layer)`. A
 *  picture's size on the frame comes from the pixel's own derivatives, taken once
 *  ahead of the stage (layersPrelude): an implicit one inside the stage's loop has
 *  Direct3D run every turn of it. */
export function layersHelperGlsl(name: string): string {
  return `vec2 ${name}_dx;
vec2 ${name}_dy;
float ${name}_cov[${MAX_PIXEL_LAYERS}];
int ${name}Blend(int layer) {
  return layer < 0 || layer >= ${name}Count ? 0 : int(${name}_info[layer].z + 0.5);
}
vec2 ${name}_at(int layer, vec2 uv) {
  vec3 from = vec3(uv, 1.0);
  float w = dot(${name}_place[layer * 3 + 2], from);
  vec2 at = vec2(dot(${name}_place[layer * 3], from), dot(${name}_place[layer * 3 + 1], from));
  return w > 0.0 ? at / w : vec2(-1.0);
}
vec4 ${name}(int layer, vec2 uv) {
  if (layer < 0 || layer >= ${name}Count) return vec4(0.0);
  vec2 at = ${name}_at(layer, uv);
  if (any(lessThan(at, vec2(0.0))) || any(greaterThan(at, vec2(1.0)))) return vec4(0.0);
  vec4 held = ${name}_info[layer];
  vec2 dx = ${name}_at(layer, uv + ${name}_dx) - at;
  vec2 dy = ${name}_at(layer, uv + ${name}_dy) - at;
  vec4 texel = textureGrad(${name}_tex, vec3(at, held.x), dx, dy);
  return texel.a > 0.0 ? vec4(texel.rgb / texel.a, texel.a * held.y * ${name}_cov[layer]) : vec4(0.0);
}`;
}

/** What runs ahead of the stage's own block, where main()'s names are in reach:
 *  the pixel's derivatives, of its own place where a stage fills the frame
 *  (`filled`), since srcUv jumps where a copy begins, and each layer's mask. */
export function layersPrelude(name: string, filled: boolean): string {
  const uv = filled ? "slPlaceUv" : "srcUv";
  return `${name}_dx = dFdx(${uv});
${name}_dy = dFdy(${uv});
for (int slLayer = 0; slLayer < ${MAX_PIXEL_LAYERS}; slLayer++) {
  float slMask = ${name}_info[slLayer].w;
  ${name}_cov[slLayer] = slMask < 0.0 ? 1.0 : mcovs[int(slMask + 0.5)];
}
`;
}

const IDENTITY: Mat3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];

// A place in the turned photo to where it was before, by the clockwise turn: a
// quarter turn takes (x, y) to (1 - y, x).
const BEFORE_TURN: Record<number, Mat3> = {
  0: IDENTITY,
  90: [0, 1, 0, -1, 0, 1, 0, 0, 1],
  180: [-1, 0, 1, 0, -1, 1, 0, 0, 1],
  270: [0, -1, 1, 1, 0, 0, 0, 0, 1],
};

/** The matrix from a place in the photo, turned to `rotation`, to one in the
 *  layer's picture. */
export function layerPlace(layer: Pick<PixelLayer, "place" | "turn">, rotation: number): Mat3 {
  const turned = (((Math.round((rotation - layer.turn) / 90) * 90) % 360) + 360) % 360;
  return mat3Mul(layer.place ?? IDENTITY, BEFORE_TURN[turned]);
}

/** What a frame draws layers texture `qualifiedKey` with, by bag key: the layers
 *  of `bag` that show, bottom to top. `slotOf` gives the place of a layer's
 *  pixels in the array. */
export function layersUniforms(
  qualifiedKey: string,
  bag: Readonly<Record<string, unknown>>,
  masks: readonly Mask[],
  rotation: number,
  slotOf: (pixels: string) => number,
): Record<string, unknown> {
  const keys = layersUniformKeys(qualifiedKey);
  const info: number[] = [];
  const place: number[] = [];
  for (const layer of layersIn(bag)) {
    const mask = layerMaskSlot(layer, masks);
    if (!layer.visible || layer.opacity <= 0 || mask === null) continue;
    info.push(slotOf(layer.pixels.id), layer.opacity, layer.blend, mask);
    place.push(...layerPlace(layer, rotation));
  }
  const count = info.length / 4;
  const padded = (values: number[], length: number): number[] => [...values, ...Array.from({ length: length - values.length }, () => 0)];
  return {
    [keys.count]: count,
    [keys.info]: padded(info, MAX_PIXEL_LAYERS * 4),
    [keys.place]: padded(place, MAX_PIXEL_LAYERS * 9),
  };
}

/** An array texture of `data`, bound on the active unit, with mip levels where
 *  the card has room for them: a photo drawn small reads a layer through them as
 *  it reads its own. Null when it can't hold the pixels at all; an export's own
 *  check for memory hears of that too, so its file isn't written without them. */
export function uploadLayers(gl: WebGL2RenderingContext, data: LayersTextureData): WebGLTexture | null {
  const { width, height, layers } = data;
  const max: number = gl.getParameter(gl.MAX_TEXTURE_SIZE);
  if (width > max || height > max) {
    noteOutOfMemory(gl);
    return null;
  }
  for (const levels of new Set([1 + Math.floor(Math.log2(Math.max(width, height))), 1])) {
    const before = ranOutOfMemory(gl);
    const tex = created(gl.createTexture());
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, levels, gl.RGBA8, width, height, layers);
    gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, 0, width, height, layers, gl.RGBA, gl.UNSIGNED_BYTE, data.data);
    if (levels > 1) gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    setSampling(gl, gl.TEXTURE_2D_ARRAY, gl.LINEAR, levels > 1 ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    const refused = ranOutOfMemory(gl);
    if (before || (refused && levels === 1)) noteOutOfMemory(gl);
    if (!refused) return tex;
    gl.deleteTexture(tex);
  }
  return null;
}
