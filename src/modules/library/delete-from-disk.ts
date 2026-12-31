// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Delete photos from disk — files go to the OS trash (recoverable), never a
// hard delete. Catalogue removal only follows a successful trash, so a locked or
// write-protected file (memory card) stays in the catalogue with its error
// reported. Virtual copies share their master's file, so they are never
// trashed from here; removing the master carries its copies away instead.

import { useCatalogStore } from "@/state/catalog-store";
import { nativeFs, nativePathOf } from "@/project/native-fs";
import { unavailableReason } from "@/catalog/missing-originals";
import { t } from "@/i18n";
import { deletePhotoDecodes } from "@/raw/photo-cache-key";
import { SIDECAR_SUFFIX } from "@/project/folder-ops";
import { alertDialog, confirmDialog } from "@/ui/components/ConfirmDialog";
import { fsErrorText } from "@/project/fs-errors";
import { projectPassSignal, useProjectStore } from "@/project/project-store";

/** Trashed photos taken out of the catalogue at a time. */
const REMOVE_BATCH = 10;

export interface DeleteFromDiskResult {
  /** Photos whose file went to the OS trash (and left the catalogue). */
  deleted: number;
  /** Virtual copies in the selection — no file of their own, left untouched. */
  skippedCopies: number;
  failed: { filename: string; message: string }[];
}

/** True when the privileged bridge can trash files (Electron build; the
 *  method is feature-detected so an older preload degrades to unavailable). */
export function diskTrashAvailable(): boolean {
  return typeof nativeFs()?.trash === "function";
}

/** OS-correct name for where trashed files go. */
export function trashLabel(): string {
  const platform = typeof navigator === "undefined" ? "" : navigator.platform;
  return /^win/i.test(platform) ? t("photos.delete.recycleBin") : t("photos.delete.trash");
}

export async function deletePhotosFromDisk(
  ids: string[],
): Promise<DeleteFromDiskResult> {
  const fs = nativeFs();
  const signal = projectPassSignal();
  const idSet = new Set(ids);
  const targets = useCatalogStore
    .getState()
    .photos.filter((p) => idSet.has(p.id));

  const result: DeleteFromDiskResult = { deleted: 0, skippedCopies: 0, failed: [] };
  const pending: string[] = [];
  // In batches as it goes: once the project is left, the catalogue in the store
  // is another project's, and the trashed photos stay in theirs as missing.
  const flush = async () => {
    if (pending.length === 0 || signal?.aborted) return;
    // Removing a master also removes its virtual copies (withVirtualCopies).
    await useCatalogStore.getState().removePhotos(pending.splice(0));
  };

  try {
    for (const photo of targets) {
      if (photo.copyOf) {
        result.skippedCopies++;
        continue;
      }
      // Its path may hold another file by now.
      if (photo.missing) {
        result.failed.push({ filename: photo.filename, message: unavailableReason(1) });
        continue;
      }
      if (signal?.aborted) {
        result.failed.push({
          filename: photo.filename,
          message: t("photos.delete.projectClosed"),
        });
        continue;
      }
      if (typeof fs?.trash !== "function") {
        result.failed.push({
          filename: photo.filename,
          message: t("photos.delete.notInBuild"),
        });
        continue;
      }
      const path = nativePathOf(photo.fileHandle);
      if (!path) {
        result.failed.push({
          filename: photo.filename,
          message: t("photos.delete.unknownPlace"),
        });
        continue;
      }
      try {
        await fs.trash(path);
      } catch (e) {
        console.error("[library] couldn't move to trash:", photo.filename, e);
        result.failed.push({
          filename: photo.filename,
          message: fsErrorText(e, { target: "file" }),
        });
        continue;
      }
      pending.push(photo.id);
      result.deleted++;
      // Best-effort cleanup of what belongs to the file: its exported sidecar
      // and its cached RAW decode. Neither failure should keep the removal back.
      try {
        const sidecar = `${path}${SIDECAR_SUFFIX}`;
        if (await fs.exists(sidecar)) await fs.trash(sidecar);
      } catch {
        /* sidecar is gone or locked — the photo itself is already trashed */
      }
      try {
        await deletePhotoDecodes(photo);
      } catch (e) {
        console.warn("[library] couldn't drop the cached decode:", photo.filename, e);
      }
      if (pending.length >= REMOVE_BATCH) await flush();
    }
  } finally {
    await flush();
  }
  // The folder tree keeps its own photo counts; rescan so they drop too.
  if (result.deleted > 0 && !signal?.aborted)
    await useProjectStore.getState().refreshTree();
  return result;
}

let confirmOpen = false;

/** Confirm, trash, then report anything that didn't go cleanly. Shared by the
 *  grid context menu and the keyboard action so the wording never drifts. A
 *  request made while the confirmation is already open is dropped, not queued
 *  behind it. Resolves with what was done, or null when nothing ran (cancelled,
 *  unavailable, or a confirmation already open). */
export async function confirmAndDeleteFromDisk(
  ids: string[],
): Promise<DeleteFromDiskResult | null> {
  if (ids.length === 0 || !diskTrashAvailable() || confirmOpen) return null;
  const bin = trashLabel();
  confirmOpen = true;
  const ok = await confirmDialog({
    title: t("photos.delete.title"),
    message: t("photos.delete.ask", { count: ids.length, bin }),
    confirmLabel: t("photos.delete.confirm", { bin }),
    variant: "danger",
  }).finally(() => {
    confirmOpen = false;
  });
  if (!ok) return null;
  const r = await deletePhotosFromDisk(ids);
  const notes: string[] = [];
  if (r.skippedCopies > 0)
    notes.push(t("photos.delete.skippedCopies", { count: r.skippedCopies }));
  if (r.failed.length > 0)
    notes.push(
      [
        t("photos.delete.failed", { count: r.failed.length }),
        ...r.failed.map((f) => `• ${t("photos.fileReason", { file: f.filename, reason: f.message })}`),
        t("photos.delete.stay", { count: r.failed.length }),
      ].join("\n"),
    );
  if (notes.length > 0)
    await alertDialog({ title: t("photos.delete.title"), message: notes.join("\n\n") });
  return r;
}
