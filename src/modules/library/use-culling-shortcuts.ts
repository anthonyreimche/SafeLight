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
import { moveActivePhoto, visibleList } from "./photo-navigation";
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
  const n = photos.length;
  const onDisk = photos.filter((photo) => !photo.missing).length;
  const kept = onDisk === 0 ? "" : ` The original file${onDisk === 1 ? "" : "s"} on disk won't be deleted.`;
  return `Remove ${n} photo${n === 1 ? "" : "s"} from the catalogue? ${n === 1 ? "Its" : "Their"} edits, ratings and labels are discarded.${kept}`;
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
      title: "Remove from catalogue",
      message: removeConfirmMessage(ids.map((id) => held.get(id) ?? {})),
      confirmLabel: "Remove",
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
  // combos still fire there, and a focused slider or checkbox never blocks
  // anything) and over a key the focused element owns, as a list row's F2.
  if (typesIntoField(e) || ownsKey(e)) return;

  // Ctrl/Cmd+A selects every photo currently shown (active folder + filters),
  // not the whole catalogue. A text field kept its own select-all above
  // (typesIntoField); a control that types no text (a dropdown, a curve
  // canvas) gives it to the photos.
  if (
    (e.ctrlKey || e.metaKey) &&
    !e.altKey &&
    !e.shiftKey &&
    (e.key === "a" || e.key === "A")
  ) {
    e.preventDefault();
    useCatalogStore.getState().selectAll(visibleList().map((p) => p.id));
    return;
  }

  // ↑/↓ move a whole grid row (←/→ via photo.prev/next move one). The row
  // stride is the grid's live column count; it's 1 in list view, so ↑/↓ there
  // walk one row at a time, exactly like ←/→.
  const bare = !e.ctrlKey && !e.metaKey && !e.altKey;
  if (bare && rowStepSurfaces > 0 && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
    e.preventDefault();
    const cols = Math.max(1, useUIStore.getState().gridColumns);
    moveActivePhoto(e.key === "ArrowUp" ? -cols : cols);
    return;
  }

  // photo.remove carries altDef "Backspace", so matchAction resolves the
  // bare-Backspace alias (respecting any rebind) without a local fallback.
  const action = matchAction(e, ["Library"]);
  if (!action) return;

  const catalog = useCatalogStore.getState();
  const targetIds = targetPhotoIds(catalog);

  if (action.startsWith("rate.")) {
    if (targetIds.length === 0) return;
    e.preventDefault();
    catalog.applyRating(targetIds, Number(action.slice(5)));
    return;
  }

  if (action in LABELS) {
    if (targetIds.length === 0) return;
    e.preventDefault();
    const color = LABELS[action];
    // Pressing the same colour again clears it (toggle off).
    const ids = new Set(targetIds);
    const allHaveColor = catalog.photos
      .filter((p) => ids.has(p.id))
      .every((p) => p.colorLabel === color);
    catalog.applyColorLabel(targetIds, allHaveColor ? "none" : color);
    return;
  }

  if (action in FLAGS) {
    if (targetIds.length === 0) return;
    e.preventDefault();
    catalog.applyFlag(targetIds, FLAGS[action]);
    return;
  }

  // A held key's repeats remove nothing: the press that took a tool's part
  // leaves the tool wanting none, and its repeats would remove the photo.
  if (action === "photo.remove") {
    if (targetIds.length === 0 || e.repeat || canvasToolTakes(e)) return;
    e.preventDefault();
    void removeFromCatalog(targetIds);
    return;
  }

  if (action === "photo.deleteDisk") {
    if (targetIds.length === 0 || e.repeat || canvasToolTakes(e)) return;
    e.preventDefault();
    const onDisk = withOriginals(targetIds);
    if (onDisk.length === 0) noteOriginalsUnavailable(targetIds.length);
    else void confirmAndDeleteFromDisk(onDisk);
    return;
  }

  if (action === "photo.rotateCCW" || action === "photo.rotateCW") {
    if (targetIds.length === 0) return;
    e.preventDefault();
    catalog.rotatePhotos(targetIds, action === "photo.rotateCCW" ? -90 : 90);
    return;
  }

  if (action === "grid.smaller" || action === "grid.larger") {
    if (sizeStepSurfaces === 0) return;
    e.preventDefault();
    useUIStore.getState().stepGridSize(action === "grid.smaller" ? -1 : 1);
    return;
  }

  if (action === "keyword.focus") {
    e.preventDefault();
    window.dispatchEvent(new CustomEvent(FOCUS_KEYWORD_INPUT_EVENT));
    return;
  }

  if (action === "photo.rename") {
    const id = catalog.activePhotoId ?? targetIds[0];
    if (!id) return;
    e.preventDefault();
    if (originalMissing(id)) {
      noteOriginalsUnavailable(1);
      return;
    }
    // The photo surface owns the rename dialogue; hand it the photo to edit.
    window.dispatchEvent(new CustomEvent("sl-rename-photo", { detail: { id } }));
    return;
  }

  if (action === "photo.copySettings") {
    if (targetIds.length !== 1) return;
    e.preventDefault();
    // The photo surface owns the checklist dialogue, as it does for rename.
    window.dispatchEvent(new CustomEvent("sl-copy-settings", { detail: { id: targetIds[0] } }));
    return;
  }

  if (action === "photo.pasteSettings") {
    const clip = useDevelopClipboard.getState().clipboard;
    if (!clip || targetIds.length === 0) return;
    e.preventDefault();
    void pasteSettings(targetIds, clip);
    return;
  }

  if (action === "photo.reveal") {
    const id = catalog.activePhotoId ?? targetIds[0];
    if (!id || !isNativeFS()) return;
    e.preventDefault();
    if (originalMissing(id)) noteOriginalsUnavailable(1);
    else void revealPhoto(id);
    return;
  }

  if (action === "photo.prev" || action === "photo.next") {
    // A focused slider owns its own arrow keys (isEditableTarget lets range
    // inputs through so Ctrl+Z still undoes after a drag).
    if (e.target instanceof HTMLInputElement && e.target.type === "range") return;
    e.preventDefault();
    moveActivePhoto(action === "photo.prev" ? -1 : 1);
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
