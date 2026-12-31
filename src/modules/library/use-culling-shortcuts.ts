// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Culling shortcuts, live while a photo surface is mounted: the Library module mounts
// them for the grid, and the Develop module and an extension photo browser (the
// Filmstrip) mount them in Develop through api.catalog.useCullingShortcuts, so a
// shoot can be culled without leaving the editor. All combos are rebindable in
// Preferences ▸ Shortcuts; the defaults match Lightroom:
//
//   1-5 rating   0 clear   P pick   X reject   U unflag
//   6-9 colour label        [ ] rotate
//   ← → prev / next         ↑ ↓ up / down a grid row
//   - = thumbnail size
//
// Rating/flag/label apply to the whole current selection (or the active photo
// when nothing is multi-selected). Navigation walks the same filtered+sorted
// list the grid displays, so it never lands on a hidden photo.

import { useEffect } from "react";
import type { CatalogPhoto, ColorLabel, FlagStatus } from "@/catalog/types";
import { sentences, t } from "@/i18n";
import { useCatalogStore } from "@/state/catalog-store";
import { targetPhotoIds } from "@/state/target-photos";
import { canvasToolClaims } from "@/modules/develop/canvas-tool";
import { shownModule } from "@/state/detach";
import { useUIStore } from "@/state/ui-store";
import {
  inNativeDialog,
  matchAction,
  ownsKey,
  shortcutsSuspended,
  typesIntoField,
} from "@/state/keybindings-store";
import { confirmAndDeleteFromDisk } from "./delete-from-disk";
import { noteOriginalsUnavailable, originalMissing, withOriginals } from "@/catalog/missing-originals";
import { confirmDialog, isDialogOpen } from "@/ui/components/ConfirmDialog";
import { gridList, moveActivePhoto, moveActiveRow } from "./photo-navigation";
import { revealPhoto } from "@/project/folder-ops";
import { recountMissingPhotos } from "@/project/project-store";
import { isNativeFS } from "@/project/native-fs";
import { getSettings } from "@/state/settings-store";
import { pasteSettings } from "@/catalog/paste-settings";
import { useDevelopClipboard } from "@/state/develop-clipboard";

const LABELS: Record<string, ColorLabel> = {
  "label.red": "red",
  "label.yellow": "yellow",
  "label.green": "green",
  "label.blue": "blue",
};

const FLAGS: Record<string, FlagStatus> = {
  "flag.pick": "pick",
  "flag.reject": "reject",
  "flag.unflag": "none",
};

/** The window event the Focus keyword input shortcut (K) dispatches. The
 *  keyword field listens for it and takes focus. */
export const FOCUS_KEYWORD_INPUT_EVENT = "sl-focus-keyword-input";

export interface CullingShortcutOptions {
  /** Handle the thumbnail-size actions (- / =), which step the Library grid's
   *  cell size. Surfaces whose cells are sized by their container (a filmstrip
   *  follows its rail) pass false and leave the keys alone. Default true. */
  sizeSteps?: boolean;
  /** Handle ↑/↓, which step a grid row at the Library grid's column count.
   *  A surface with no rows (Develop's canvas) passes false and leaves the keys
   *  alone. Default true. */
  rowSteps?: boolean;
}

// One shared listener, ref-counted across surfaces: the grid and a Filmstrip can
// be on screen together (a develop panel floated into Library), and a listener
// per surface would rotate twice and step two photos per press. Size and row
// steps stay live while any mounted surface wants them.
let surfaces = 0;
let sizeStepSurfaces = 0;
let rowStepSurfaces = 0;

/** Develop's global handler owns prev/next and rotate on its own, so those keys
 *  keep working with no photo surface open. While one IS mounted it owns them. */
export function cullingShortcutsMounted(): boolean {
  return surfaces > 0;
}

/** Delete/Backspace is the held canvas tool's while it would take it. Develop's
 *  handler hands a tool keys only while Develop shows; a tool left held as the
 *  Library opens takes none, so the key removes photos there. */
const canvasToolTakes = (e: KeyboardEvent): boolean =>
  shownModule() === "develop" && canvasToolClaims(e);

let removeConfirmOpen = false;

/** What Remove from catalogue asks before removing `photos`. The originals on
 *  disk are said to stay; a missing photo's original isn't there to stay. */
export function removeConfirmMessage(photos: readonly Pick<CatalogPhoto, "missing">[]): string {
  const onDisk = photos.filter((photo) => !photo.missing).length;
  const ask = t("photos.remove.ask", { count: photos.length });
  return onDisk === 0 ? ask : sentences([ask, t("photos.remove.kept", { count: onDisk })]);
}

/** Remove photos from the catalogue, after the confirmation when it's turned on.
 *  Shared by the Delete key and the photo menu's Remove, so both say the same.
 *  The ids are the selection when it was asked; only the store's removePhotos
 *  is read after the user answers. At most one
 *  confirmation is pending: a second request while it's open (a held or
 *  repeated key) is dropped, not queued. */
export async function removeFromCatalog(ids: string[]): Promise<void> {
  const held = new Map(useCatalogStore.getState().photos.map((photo) => [photo.id, photo] as const));
  if (getSettings().confirmRemovePhotos) {
    if (removeConfirmOpen) return;
    removeConfirmOpen = true;
    const ok = await confirmDialog({
      title: t("photos.remove.title"),
      message: removeConfirmMessage(ids.map((id) => held.get(id) ?? {})),
      confirmLabel: t("common.remove"),
      variant: "danger",
    }).finally(() => {
      removeConfirmOpen = false;
    });
    if (!ok) return;
  }
  await useCatalogStore.getState().removePhotos(ids);
  if (ids.some((id) => held.get(id)?.missing)) recountMissingPhotos();
}

function handleCullingKey(e: KeyboardEvent): void {
  // Develop's handler shares the window's capture phase and may run first: a
  // key it took (a canvas tool's Delete, which drops the tool's selection) is
  // never acted on twice.
  if (e.defaultPrevented) return;
  if (shortcutsSuspended() || inNativeDialog(e.target)) return;
  // A native confirm froze the window's key handlers; the in-app card doesn't,
  // so every culling key (not only Delete) waits until it's answered.
  if (isDialogOpen()) return;

  // Shortcuts take priority except over typing into a text field (Ctrl/Cmd
  // combos still fire there) and over a key the focused element owns: a list
  // row's F2, a focused slider's or tab strip's arrows.
  if (typesIntoField(e) || ownsKey(e)) return;

  // Ctrl/Cmd+A selects every photo currently shown (active folder + filters, less
  // the groups closed in the Library), not the whole catalogue. A text field kept its own select-all above
  // (typesIntoField); a control that types no text (a dropdown, a curve
  // canvas) gives it to the photos.
  if (
    (e.ctrlKey || e.metaKey) &&
    !e.altKey &&
    !e.shiftKey &&
    (e.key === "a" || e.key === "A")
  ) {
    e.preventDefault();
    useCatalogStore.getState().selectAll(gridList().map((p) => p.id));
    return;
  }

  // ↑/↓ move a whole grid row (←/→ via photo.prev/next move one). The row
  // stride is the grid's live column count; it's 1 in list view, so ↑/↓ there
  // walk one row at a time, exactly like ←/→.
  const bare = !e.ctrlKey && !e.metaKey && !e.altKey;
  if (bare && rowStepSurfaces > 0 && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
    e.preventDefault();
    moveActiveRow(e.key === "ArrowUp" ? -1 : 1, Math.max(1, useUIStore.getState().gridColumns));
    return;
  }

  // photo.remove carries altDef "Backspace", so matchAction resolves the
  // bare-Backspace alias (respecting any rebind) without a local fallback.
  const action = matchAction(e, ["Library"]);
  if (!action) return;

  // A held key's repeats remove nothing: the press that took a tool's part
  // leaves the tool wanting none, and its repeats would remove the photo.
  if ((action === "photo.remove" || action === "photo.deleteDisk") && (e.repeat || canvasToolTakes(e))) return;

  const run = cullingAction(action);
  if (!run) return;
  e.preventDefault();
  run();
}

/** What Library action `action` does to the selection (or the active photo),
 *  or null when it has nothing to act on now. The command palette runs these
 *  too. */
export function cullingAction(action: string): (() => void) | null {
  const catalog = useCatalogStore.getState();
  const targetIds = targetPhotoIds(catalog);
  const onTargets = (run: () => void) => (targetIds.length > 0 ? run : null);

  if (action.startsWith("rate.")) return onTargets(() => catalog.applyRating(targetIds, Number(action.slice(5))));

  if (action in LABELS)
    return onTargets(() => {
      const color = LABELS[action];
      // Pressing the same colour again clears it (toggle off).
      const ids = new Set(targetIds);
      const allHaveColor = catalog.photos.filter((p) => ids.has(p.id)).every((p) => p.colorLabel === color);
      catalog.applyColorLabel(targetIds, allHaveColor ? "none" : color);
    });

  if (action in FLAGS) return onTargets(() => catalog.applyFlag(targetIds, FLAGS[action]));

  switch (action) {
    case "photo.remove":
      return onTargets(() => void removeFromCatalog(targetIds));
    case "photo.deleteDisk":
      return onTargets(() => {
        const onDisk = withOriginals(targetIds);
        if (onDisk.length === 0) noteOriginalsUnavailable(targetIds.length);
        else void confirmAndDeleteFromDisk(onDisk);
      });
    case "photo.rotateCCW":
    case "photo.rotateCW":
      return onTargets(() => void catalog.rotatePhotos(targetIds, action === "photo.rotateCCW" ? -90 : 90));
    case "grid.smaller":
    case "grid.larger":
      if (sizeStepSurfaces === 0) return null;
      return () => useUIStore.getState().stepGridSize(action === "grid.smaller" ? -1 : 1);
    case "keyword.focus":
      return () => window.dispatchEvent(new CustomEvent(FOCUS_KEYWORD_INPUT_EVENT));
    case "photo.rename": {
      const id = catalog.activePhotoId ?? targetIds[0];
      if (!id) return null;
      if (originalMissing(id)) return () => noteOriginalsUnavailable(1);
      // The photo surface owns the rename dialogue; hand it the photo to edit.
      return () => window.dispatchEvent(new CustomEvent("sl-rename-photo", { detail: { id } }));
    }
    case "photo.copySettings":
      if (targetIds.length !== 1) return null;
      // The photo surface owns the checklist dialogue, as it does for rename.
      return () => window.dispatchEvent(new CustomEvent("sl-copy-settings", { detail: { id: targetIds[0] } }));
    case "photo.pasteSettings": {
      const clip = useDevelopClipboard.getState().clipboard;
      return clip ? onTargets(() => void pasteSettings(targetIds, clip)) : null;
    }
    case "photo.reveal": {
      const id = catalog.activePhotoId ?? targetIds[0];
      if (!id || !isNativeFS()) return null;
      return () => {
        if (originalMissing(id)) noteOriginalsUnavailable(1);
        else void revealPhoto(id);
      };
    }
    case "photo.prev":
    case "photo.next":
      return () => moveActivePhoto(action === "photo.prev" ? -1 : 1);
    default:
      return null;
  }
}

export function useCullingShortcuts(options: CullingShortcutOptions = {}): void {
  const sizeSteps = options.sizeSteps ?? true;
  const rowSteps = options.rowSteps ?? true;

  useEffect(() => {
    if (sizeSteps) sizeStepSurfaces++;
    if (rowSteps) rowStepSurfaces++;
    // Capture phase: shortcuts see the event before any component can
    // stopPropagation it away.
    if (surfaces++ === 0)
      window.addEventListener("keydown", handleCullingKey, true);
    return () => {
      if (sizeSteps) sizeStepSurfaces--;
      if (rowSteps) rowStepSurfaces--;
      if (--surfaces === 0)
        window.removeEventListener("keydown", handleCullingKey, true);
    };
  }, [sizeSteps, rowSteps]);
}
