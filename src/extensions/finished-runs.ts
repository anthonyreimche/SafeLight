// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.
// What extensions did, told to the ones that keep it (api.export.onExport,
// api.commands.onRun). A listener gets the settings and names of a run, never
// the folder handle it wrote through, which would let it write there too.

import type { CatalogPhoto } from "@/catalog/types";
import { exportPhotos } from "@/modules/export/export-image";
import { nativePathOf } from "@/project/native-fs";
import type { FinishedCommand } from "./api/commands";
import type { ExportJob, ExportPhotosOptions, ExportProgress, ExportResult, ExportSettings, FinishedExport } from "./api/export";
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

/** exportPhotos as `extensionId` calls it: the run knows who started it, and
 *  one that ends is told to the onExport listeners. */
export function exportPhotosFor(extensionId: string): SafelightAPI["export"]["exportPhotos"] {
  const startedBy = extensionId;
  return (async (
    photos: CatalogPhoto[],
    settingsOrJobs: ExportSettings | ExportJob[],
    onProgress?: (p: ExportProgress) => void,
    destDirOrOptions?: FileSystemDirectoryHandle | ExportPhotosOptions,
    options?: ExportPhotosOptions,
  ) => {
    let jobs: ExportJob[];
    let outcome: ExportResult | ExportResult[];
    if (Array.isArray(settingsOrJobs)) {
      jobs = settingsOrJobs;
      // The jobs form takes its options fourth.
      const jobOptions = destDirOrOptions as ExportPhotosOptions | undefined;
      outcome = await exportPhotos(photos, jobs, onProgress, { ...jobOptions, startedBy });
    } else {
      const destDir = destDirOrOptions as FileSystemDirectoryHandle | undefined;
      jobs = [{ settings: settingsOrJobs, destDir }];
      outcome = await exportPhotos(photos, settingsOrJobs, onProgress, destDir, { ...options, startedBy });
    }
    exports.tell(() => ({
      extensionId,
      photoIds: photos.map((p) => p.id),
      jobs: jobs.map((job) => ({ settings: structuredClone(job.settings), folder: nativePathOf(job.destDir) })),
      results: Array.isArray(outcome) ? [...outcome] : [outcome],
    }));
    return outcome;
  }) as SafelightAPI["export"]["exportPhotos"];
}
