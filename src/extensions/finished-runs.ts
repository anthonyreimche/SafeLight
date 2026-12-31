// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.
// What extensions did, told to the ones that keep it (api.export.onExport,
// api.commands.onRun). A listener gets the settings and names of a run, never
// the folder handle it wrote through, which would let it write there too.

import { exportPhotos } from "@/modules/export/export-image";
import { nativePathOf } from "@/project/native-fs";
import type { FinishedCommand } from "./api/commands";
import type { ExportJob, FinishedExport } from "./api/export";
import type { SafelightAPI } from "./api/scoped-api";
import { trackSubscription } from "./guard";

function teller<T>(what: string) {
  const listeners = new Set<{ extensionId: string; cb: (value: T) => void }>();
  return {
    subscribeFor: (extensionId: string) =>
      trackSubscription(extensionId, (cb: (value: T) => void) => {
        const listener = { extensionId, cb };
        listeners.add(listener);
        return () => void listeners.delete(listener);
      }),
    tell: (make: () => T): void => {
      for (const { extensionId, cb } of [...listeners]) {
        try {
          cb(make());
        } catch (e) {
          console.warn(`[extensions] ${extensionId}: its ${what} listener threw:`, e);
        }
      }
    },
  };
}

const exports = teller<FinishedExport>("export");
const commands = teller<FinishedCommand>("command");

export const onExport = exports.subscribeFor;
export const onCommandRun = commands.subscribeFor;
export const tellCommandRun = (run: FinishedCommand): void =>
  commands.tell(() => ({ ...run, words: [...run.words], photoIds: [...run.photoIds] }));

/** exportPhotos as `extensionId` calls it: a run that ends is told to the
 *  onExport listeners. */
export function exportPhotosFor(extensionId: string): SafelightAPI["export"]["exportPhotos"] {
  return (async (...args: Parameters<typeof exportPhotos>) => {
    const [photos, settingsOrJobs, , destDir] = args;
    const outcome = await exportPhotos(...args);
    const jobs: ExportJob[] = Array.isArray(settingsOrJobs)
      ? settingsOrJobs
      : [{ settings: settingsOrJobs, destDir: destDir as FileSystemDirectoryHandle | undefined }];
    exports.tell(() => ({
      extensionId,
      photoIds: photos.map((p) => p.id),
      jobs: jobs.map((job) => ({ settings: structuredClone(job.settings), folder: nativePathOf(job.destDir) })),
      results: Array.isArray(outcome) ? [...outcome] : [outcome],
    }));
    return outcome;
  }) as SafelightAPI["export"]["exportPhotos"];
}
