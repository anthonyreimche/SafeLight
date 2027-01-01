// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Runs the extensions that finish grid previews (api.registerThumbnailFinisher),
// in the background and one photo at a time. Their work can be heavy, a program
// run on the picture, so it starts only once Develop has been still for a
// moment, and stops when the person goes on working there, to start over after.

import type { CatalogPhoto, DevelopParams } from "@/catalog/types";
import { editFingerprint } from "@/catalog/edit-fingerprint";
import type { ThumbnailPicture } from "@/extensions/api/contributions";
import { useRegistry } from "@/extensions/registry";
import { getRenderBridge } from "@/rendering/render-bridge";
import { useDevelopStore } from "./develop-store";
import {
  finishedPreviewEdit,
  noteComingPreview,
  noteFinishFailed,
  noteFinisherBusy,
  previewParts,
  type PreviewPart,
} from "./finished-preview";
import { encodePicture, isPicture, readPicture } from "./preview-picture";

/** How long Develop must have drawn nothing before work starts. */
const QUIET_MS = 300;
/** How long one finisher gets for one photo. */
export const FINISH_TIMEOUT_MS = 60_000;
/** How long a finisher told to stop gets before it counts as still at work. */
const STOP_MS = 2_000;

export interface FinishRequest {
  photo: CatalogPhoto;
  params: DevelopParams;
  paramBag: Record<string, unknown>;
  maxEdge: number;
  /** Ahead of the others: its project is being left. */
  leaving: boolean;
  /** The picture the finishers start from, losslessly encoded, or null when
   *  the photo can't be drawn. */
  draw(): Promise<Blob | null>;
  /** Whether the preview still has a place to go. */
  wanted(): boolean;
}

export interface FinishedPreview {
  blob: Blob;
  previewEdit: string;
}

/** What became of a preview: finished, `null` with no finisher's part in it
 *  done, or "dropped" for one a newer edit took the place of. */
export type FinishOutcome = FinishedPreview | null | "dropped";

interface Job extends FinishRequest {
  dropped: AbortController;
  settle(outcome: FinishOutcome): void;
}

const jobs = new Map<string, Job>();
const waiting: Job[] = [];
let working = false;

/** Finish the preview of a photo's edit when its turn comes, in place of one
 *  under way for an earlier edit of it. Never rejects. */
export function finishPreview(request: FinishRequest): Promise<FinishOutcome> {
  const { photo, params, paramBag } = request;
  dropFinish(photo.id);
  return new Promise((resolve) => {
    const job: Job = {
      ...request,
      dropped: new AbortController(),
      settle(outcome) {
        if (jobs.get(photo.id) === job) {
          jobs.delete(photo.id);
          noteComingPreview(photo.id, null);
        }
        resolve(outcome);
      },
    };
    jobs.set(photo.id, job);
    noteComingPreview(photo.id, finishedPreviewEdit(editFingerprint(params, paramBag), previewParts(photo.id, params, paramBag)));
    waiting.push(job);
    void work();
  });
}

/** The edit of `photoId` changed: what is being finished for it no longer counts. */
export function dropFinish(photoId: string): void {
  const job = jobs.get(photoId);
  if (!job) return;
  job.dropped.abort();
  const at = waiting.indexOf(job);
  if (at >= 0) waiting.splice(at, 1);
  job.settle("dropped");
}

function developQuiet(): Promise<void> {
  try {
    return getRenderBridge().whenRenderQuiet(QUIET_MS);
  } catch {
    return Promise.resolve();
  }
}

/** The next to work on: a photo of a project being left, the one open in
 *  Develop, then the one asked for first. */
function nextJob(): Job | undefined {
  const open = useDevelopStore.getState().photoId;
  const at = [waiting.findIndex((j) => j.leaving), waiting.findIndex((j) => j.photo.id === open), 0].find((i) => i >= 0);
  return waiting.splice(at ?? 0, 1)[0];
}

async function work(): Promise<void> {
  if (working) return;
  working = true;
  try {
    while (waiting.length > 0) {
      await developQuiet();
      const job = nextJob();
      if (!job) continue;
      const outcome = await attempt(job);
      if (outcome === "interrupted") waiting.push(job);
      else job.settle(outcome);
    }
  } finally {
    working = false;
  }
}

/** One go at `job`, ended early by a newer edit of its photo, or by any change
 *  to the edit open in Develop ("interrupted"), a photo opened there included. */
async function attempt(job: Job): Promise<FinishOutcome | "interrupted"> {
  const interrupted = new AbortController();
  const unsubscribe = useDevelopStore.subscribe((now, before) => {
    if (now.params !== before.params || now.paramBag !== before.paramBag) interrupted.abort();
  });
  const signal = AbortSignal.any([job.dropped.signal, interrupted.signal]);
  try {
    if (!job.wanted()) return null;
    const finished = await finish(job, signal);
    if (job.dropped.signal.aborted) return "dropped";
    return interrupted.signal.aborted ? "interrupted" : finished;
  } catch (error) {
    if (!signal.aborted) console.warn(`[thumbnails] couldn't finish the preview of ${job.photo.id}:`, error);
    return job.dropped.signal.aborted ? "dropped" : interrupted.signal.aborted ? "interrupted" : null;
  } finally {
    unsubscribe();
  }
}

async function finish(job: Job, signal: AbortSignal): Promise<FinishedPreview | null> {
  const { photo, params, paramBag } = job;
  const parts = previewParts(photo.id, params, paramBag);
  const drawn = parts.length > 0 ? await job.draw() : null;
  if (!drawn || signal.aborted) return null;
  let picture = await readPicture(drawn);
  const done: PreviewPart[] = [];
  for (const part of parts) {
    const next = await runPart(part, picture, job, signal);
    if (signal.aborted) return null;
    if (!next) continue;
    picture = next;
    done.push(part);
  }
  const registered = useRegistry.getState().thumbnailFinishers;
  if (done.length === 0 || done.some(({ finisher }) => registered[finisher.id] !== finisher)) return null;
  return {
    blob: await encodePicture(picture, job.maxEdge),
    previewEdit: finishedPreviewEdit(editFingerprint(params, paramBag), done),
  };
}

const STOPPED = Symbol("stopped");

const stopped = (signal: AbortSignal): Promise<typeof STOPPED> =>
  new Promise((resolve) => {
    if (signal.aborted) resolve(STOPPED);
    else signal.addEventListener("abort", () => resolve(STOPPED), { once: true });
  });

const warned = new Set<string>();

function warnOnce(extensionId: string, error: unknown): void {
  const line = `${extensionId}\n${error instanceof Error ? error.message : String(error)}`;
  if (warned.has(line)) return;
  warned.add(line);
  console.warn(`[ext:${extensionId}] couldn't finish a thumbnail, which is shown without its part:`, error);
}

/** `part`'s go at `picture`: what it made of it, or null when it was stopped or
 *  failed. It works on a copy, so half a change never stays. */
async function runPart(
  { finisher, ...part }: PreviewPart,
  picture: ThumbnailPicture,
  { photo, params, paramBag }: Job,
  signal: AbortSignal,
): Promise<ThumbnailPicture | null> {
  const late = new AbortController();
  const clock = setTimeout(() => late.abort(), FINISH_TIMEOUT_MS);
  const stop = AbortSignal.any([signal, late.signal]);
  const given: ThumbnailPicture = { ...picture, data: picture.data.slice() };
  const run = new Promise<unknown>((resolve) => {
    resolve(finisher.finish(given, { photo, edit: { params, paramBag }, signal: stop }));
  });
  try {
    const out = await Promise.race([stopped(stop), run]);
    if (out === STOPPED) {
      const ended = run.then(() => true, () => true);
      const stuck = new Promise<boolean>((resolve) => setTimeout(() => resolve(false), STOP_MS));
      if (!(await Promise.race([ended, stuck]))) noteFinisherBusy(finisher, run);
      if (signal.aborted) return null;
      throw new Error(`${finisher.id} did not finish within ${FINISH_TIMEOUT_MS / 1000} s`);
    }
    if (out === undefined || out === null) return given;
    if (!isPicture(out)) throw new Error(`${finisher.id} returned something other than a picture`);
    return out;
  } catch (error) {
    if (signal.aborted) return null;
    noteFinishFailed({ finisher, ...part }, photo.id, editFingerprint(params, paramBag));
    warnOnce(finisher.extensionId, error);
    return null;
  } finally {
    clearTimeout(clock);
  }
}
