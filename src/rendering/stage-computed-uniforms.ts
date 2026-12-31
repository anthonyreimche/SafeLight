// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A stage's computed uniforms (UniformDeclaration.computed) are worked out by
// its extension for the photo open in Develop and stored on that photo as it is
// left. A photo never opened there has none stored, and one pasted onto holds
// its old ones, so a render of a stored photo asks each stage's computeUniforms
// for them afresh, from the decode it draws from.

import type { CatalogPhoto } from "@/catalog/types";
import type { DecodedImage } from "@/catalog/load-image";
import { guardCallback } from "@/extensions/guard";
import { PhotoWork } from "@/extensions/photo-work";
import { fitsUniform } from "@/extensions/pipeline-validation";
import { declaredUniforms } from "@/extensions/stage-validation";
import type { ComputeUniformsInput, ProcessingStageContribution, UniformValue } from "@/extensions/types";
import { cutSourceSample, unpackSourceSample, type SourceSample } from "./source-sample";

type Stage = ProcessingStageContribution & { extensionId?: string };
type Answer = Awaited<ReturnType<NonNullable<ProcessingStageContribution["computeUniforms"]>>>;

/** What a render draws a photo from, as computeUniforms is told of it. */
export type ComputeSource = Pick<ComputeUniformsInput, "sourceSize" | "readSourceSample">;

/** How long a render waits for a stage's computeUniforms before drawing the
 *  photo's stored values for it. */
export const COMPUTE_UNIFORMS_TIMEOUT_MS = 30_000;

/** The photos whose computed uniforms each extension is working out. */
export const computing = new PhotoWork();

const warned = new WeakSet<Stage>();
// What a call that threw answers: guardCallback has logged it already.
const THREW = Symbol("threw");

function warnOnce(stage: Stage, message: string): void {
  if (warned.has(stage)) return;
  warned.add(stage);
  console.warn(`[extensions] stage "${stage.id}": computeUniforms ${message}; the photo's stored values stand for those`);
}

/** The decoded image as computeUniforms sees it: the frame's full size, and its
 *  native centre where it has one. A float decode is cut as the live renderer
 *  cuts it (source-sample.ts), and only when asked. */
export function decodedSource(image: DecodedImage): ComputeSource {
  if (image.kind === "bitmap") {
    return { sourceSize: { width: image.bitmap.width, height: image.bitmap.height }, readSourceSample: async () => null };
  }
  if (image.kind === "float16") {
    const { sample } = image;
    return {
      sourceSize: { width: image.fullWidth ?? image.width, height: image.fullHeight ?? image.height },
      readSourceSample: async () => (sample ? unpackSourceSample(sample) : null),
    };
  }
  const { data, width, height, isFallbackPreview } = image;
  return {
    sourceSize: { width, height },
    readSourceSample: async () => (isFallbackPreview ? null : unpackSourceSample(cutSourceSample(data, width, height))),
  };
}

// The stage's answer, kept to the values that fit one of its computed uniforms.
function fitting(stage: Stage, answer: Answer | typeof THREW): Record<string, UniformValue> {
  const out: Record<string, UniformValue> = {};
  if (answer === null || answer === undefined || answer === THREW) return out;
  // Extension code: what it returns is only trusted once checked.
  if (typeof answer !== "object") {
    warnOnce(stage, `returned ${typeof answer}, not an object`);
    return out;
  }
  const computed = new Map(declaredUniforms(stage).filter((u) => u.computed === true).map((u) => [u.key, u]));
  for (const [key, value] of Object.entries(answer)) {
    const u = computed.get(key);
    if (u && fitsUniform(value, u)) out[`${stage.id}.${key}`] = Array.isArray(value) ? value.slice() : value;
    else warnOnce(stage, u ? `returned no ${u.glslType} for "${key}"` : `returned "${key}", which isn't one of its computed uniforms`);
  }
  return out;
}

async function answerOf(stage: Stage, input: ComputeUniformsInput): Promise<Answer | typeof THREW> {
  const fn = stage.computeUniforms;
  if (typeof fn !== "function") return null;
  const extensionId = stage.extensionId ?? stage.id;
  const call = guardCallback<[ComputeUniformsInput], ReturnType<typeof fn> | typeof THREW>(
    extensionId,
    "stage computeUniforms",
    fn,
    THREW,
    stage,
  );
  const done = computing.begin(extensionId, input.photo.id);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<Answer | typeof THREW>((resolve) => {
    timer = setTimeout(() => {
      warnOnce(stage, `took too long (over ${COMPUTE_UNIFORMS_TIMEOUT_MS / 1000} s)`);
      resolve(THREW);
    }, COMPUTE_UNIFORMS_TIMEOUT_MS);
  });
  try {
    return await Promise.race<Answer | typeof THREW>([call(input), late]);
  } catch (e) {
    console.error(`[extensions] ${extensionId}: stage "${stage.id}" computeUniforms rejected:`, e);
    return THREW;
  } finally {
    done();
    clearTimeout(timer);
  }
}

/** The computed uniforms of every stage in `stages` with a computeUniforms, as
 *  it works them out for `photo` from its stored `bag` and `source`, under the
 *  qualified keys the bag holds them by. A stage that answers nothing, fails,
 *  or takes longer than COMPUTE_UNIFORMS_TIMEOUT_MS adds none, so the photo's
 *  stored ones stand. */
export async function computedUniformEntries(
  stages: readonly Stage[],
  photo: CatalogPhoto,
  bag: Readonly<Record<string, unknown>>,
  source: ComputeSource,
): Promise<Record<string, UniformValue>> {
  const asking = stages.filter((stage) => typeof stage.computeUniforms === "function");
  if (asking.length === 0) return {};
  let sample: Promise<SourceSample | null> | undefined;
  const input: ComputeUniformsInput = Object.freeze({
    photo,
    paramBag: bag,
    sourceSize: { ...source.sourceSize },
    readSourceSample: () => (sample ??= source.readSourceSample()),
  });
  const answers = await Promise.all(asking.map((stage) => answerOf(stage, input)));
  return Object.assign({}, ...asking.map((stage, i) => fitting(stage, answers[i])));
}
