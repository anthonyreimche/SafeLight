// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// What the live develop view last drew: the frame's overflowed stages and
// timing, the program the worker said it holds, and the last render error. The
// bridge that serves the Develop view writes it; DevelopCanvas's overflow notice
// and Developer Tools read it.

import { create } from "zustand";
import type { LiveRenderStatus, ProcessVersion } from "@/extensions/api/devtools";

/** What the live view is drawing, which the bridge's messages don't say. */
export interface LiveViewSource {
  photoId(): string | null;
  processVersion(): ProcessVersion;
  /** Whether the source bound now is the photo's own decode, not a preview
   *  standing in until it lands. */
  finalSource?(): boolean;
}

interface ProgramStatus {
  programStages: readonly string[];
  dormant: readonly string[];
}

// A frame that changes nothing but its time is written no more often than this.
const TIMING_WRITE_MS = 1_000;

export const useLiveStatus = create<{
  live: LiveRenderStatus | null;
  /** Whether the last frame went without stages whose program is still building. */
  building: boolean;
}>(() => ({ live: null, building: false }));

let view: LiveViewSource | null = null;
let program: ProgramStatus = { programStages: [], dormant: [] };
let lastWriteAt = -Infinity;

const sameIds = (a: readonly string[], b: readonly string[]): boolean =>
  a.length === b.length && a.every((id, i) => id === b[i]);

function sameApartFromTiming(a: LiveRenderStatus, b: LiveRenderStatus): boolean {
  return (
    a.photoId === b.photoId &&
    a.processVersion === b.processVersion &&
    sameIds(a.programStages, b.programStages) &&
    sameIds(a.dormant, b.dormant) &&
    sameIds(a.overflowed, b.overflowed) &&
    a.lastError?.at === b.lastError?.at &&
    a.lastError?.message === b.lastError?.message
  );
}

const keepIfSame = (held: readonly string[] | undefined, next: readonly string[]): readonly string[] =>
  held && sameIds(held, next) ? held : next;

// A frame left out by the timing limit, written when it is up: the last frame drawn
// must still be the one readers see, or a wait for a frame of the last edit never ends.
let held: LiveRenderStatus | null = null;
let heldTimer: ReturnType<typeof setTimeout> | null = null;

/** The status as it stands, with a frame still held back. */
function current(): LiveRenderStatus | null {
  return held ?? useLiveStatus.getState().live;
}

function dropHeld(): void {
  if (heldTimer) clearTimeout(heldTimer);
  heldTimer = null;
  held = null;
}

function write(given: LiveRenderStatus): void {
  const { live } = useLiveStatus.getState();
  const wait = live && sameApartFromTiming(live, given) ? lastWriteAt + TIMING_WRITE_MS - Date.now() : 0;
  if (wait > 0) {
    held = given;
    heldTimer ??= setTimeout(() => {
      if (held) commit(held);
    }, wait);
    return;
  }
  commit(given);
}

function commit(given: LiveRenderStatus): void {
  dropHeld();
  const { live } = useLiveStatus.getState();
  lastWriteAt = Date.now();
  // A list that came out the same stays the one readers hold, so they don't redraw for it.
  const next: LiveRenderStatus = {
    ...given,
    programStages: keepIfSame(live?.programStages, given.programStages),
    dormant: keepIfSame(live?.dormant, given.dormant),
    overflowed: keepIfSame(live?.overflowed, given.overflowed),
  };
  useLiveStatus.setState({ live: next });
}

/** The Develop view says what it is drawing; null when it goes. Nothing is
 *  written while there is none. */
export function setLiveViewSource(source: LiveViewSource | null): void {
  view = source;
  if (!source) setBuilding(false);
}

function setBuilding(building: boolean): void {
  if (useLiveStatus.getState().building !== building) useLiveStatus.setState({ building });
}

/** Whether a Develop view is drawing in this window now. */
export function hasLiveView(): boolean {
  return view !== null;
}

/** Whether the live view draws from the photo's own decode now: false with
 *  no view, or while a preview stands in for it. */
export function liveSourceIsFinal(): boolean {
  return view?.finalSource?.() === true;
}

function fresh(view: LiveViewSource): LiveRenderStatus {
  return {
    at: Date.now(),
    photoId: view.photoId(),
    processVersion: view.processVersion(),
    ...program,
    overflowed: [],
    frameMs: null,
    lastError: null,
  };
}

/** A live frame was drawn: `overflowed` is the stages it was drawn without,
 *  `frameMs` how long the render took, or null when that isn't known, and
 *  `building` whether it went without stages whose program is still building. */
export function noteLiveFrame({
  overflowed,
  frameMs,
  building = false,
}: {
  overflowed: readonly string[];
  frameMs: number | null;
  building?: boolean;
}): void {
  if (!view) return;
  setBuilding(building);
  write({ ...fresh(view), overflowed, frameMs });
}

/** The worker's program changed: the stages it holds and those it was built without. */
export function noteProgramStatus(status: ProgramStatus): void {
  program = status;
  if (!view) return;
  const live = current();
  if (live) write({ ...live, ...status });
}

/** A render failed; it stands until a later frame succeeds. */
export function noteRenderError(message: string): void {
  if (!view) return;
  write({ ...(current() ?? fresh(view)), lastError: { at: Date.now(), message } });
}

/** The view moved to another photo, whose frames have not drawn yet: the last
 *  one's overflowed stages no longer apply. */
export function clearLiveOverflowed(): void {
  const live = current();
  if (live && live.overflowed.length > 0) write({ ...live, overflowed: [] });
}

/** Forget everything: the renderer was disposed, so what it drew no longer stands. */
export function resetLiveStatus(): void {
  dropHeld();
  program = { programStages: [], dormant: [] };
  lastWriteAt = -Infinity;
  useLiveStatus.setState({ live: null, building: false });
}
