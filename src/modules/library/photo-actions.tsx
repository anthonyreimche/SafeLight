// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The photo right-click menu and the dialogues it opens (rename, copy settings),
// shared by every surface that lists photos: the Library grid, the list view,
// and extension surfaces such as the Filmstrip (via api.catalog.usePhotoActions).
// One implementation means a strip's menu can never drift from the grid's, and
// extension-contributed items (registerGridMenuItem) appear in both.

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { DevelopParams } from "@/catalog/types";
import { useCatalogStore } from "@/state/catalog-store";
import { useUIStore } from "@/state/ui-store";
import { ContextMenu, type ContextMenuItem } from "@/ui/components/ContextMenu";
import { splitFilename } from "@/catalog/copy-name";
import { CopySettingsDialog } from "./CopySettingsDialog";
import { RenamePhotoDialog } from "./RenamePhotoDialog";
import { useGridMenuItems } from "@/extensions/registry";
import { guardCallback } from "@/extensions/guard";
import { exportPhotoDataReport, renamePhoto, revealPhoto } from "@/project/folder-ops";
import { confirmAndDeleteFromDisk, diskTrashAvailable } from "./delete-from-disk";
import { sentences, t, useT, type Translate } from "@/i18n";
import { originalMissing, unavailableReason, withOriginals } from "@/catalog/missing-originals";
import { removeFromCatalog } from "./use-culling-shortcuts";
import { visibleStack, visibleStackMembers } from "./photo-navigation";
import { alertDialog } from "@/ui/components/ConfirmDialog";
import { isNativeFS } from "@/project/native-fs";
import { projectPassSignal } from "@/project/project-store";
import { readFilesAgain } from "./read-files-again";
import { canLocate, locateMissingPhoto } from "@/project/locate-missing";
import { copySettingsSource, pasteSettings } from "@/catalog/paste-settings";
import { updateProcessing } from "@/catalog/update-processing";
import { useDevelopClipboard } from "@/state/develop-clipboard";

export interface PhotoActions {
  /** Right-click handler for a photo cell. Right-clicking a photo that's part
   *  of the current selection targets the whole selection; right-clicking an
   *  unselected one targets just it, and outside Develop selects it first
   *  (mirrors the drag behaviour). */
  onContextMenu: (id: string, e: React.MouseEvent) => void;
  /** The menu and its dialogues. Render them inside the surface. */
  overlays: ReactNode;
}

/** An item of the photo menu. `id` is the keyboard action's (KEY_ACTIONS) when
 *  there is one that does the same. */
export interface PhotoMenuItem extends ContextMenuItem {
  id: string;
  /** The extension that contributed it. */
  extensionId?: string;
}

/** The photo menu on `ids`, opened from photo `target`, worded by `tr`. */
type PhotoMenuFor = (ids: string[], target: string, tr: Translate) => (PhotoMenuItem | "separator")[];

// F2 and Copy settings ask by event, since the surface owns the dialogue. Only the
// most recently mounted surface answers, so a Filmstrip open beside the grid
// raises one dialogue, not two.
const surfaces: { current: PhotoMenuFor }[] = [];

/** The items the photo menu would show on `ids`, for the command palette; none
 *  while no photo surface is mounted. */
export function photoMenuItems(ids: string[], target: string, tr: Translate): PhotoMenuItem[] {
  const items = surfaces.at(-1)?.current(ids, target, tr) ?? [];
  return items.filter((item) => item !== "separator");
}

/** `ids` with the members a collapsed stack hides: its cover stands for the whole
 *  stack on the grid. A member of an expanded stack stands for itself. */
function withHiddenMembers(ids: readonly string[]): string[] {
  const all = new Set<string>();
  for (const id of ids) {
    const collapsed = visibleStack(id)?.expanded === false;
    for (const member of collapsed ? visibleStackMembers(id) : [id]) all.add(member);
  }
  return [...all];
}

/** What Re-import says when it ends, or null when every photo was read again
 *  from disk. A library source's photos (`refetched`) took what their server
 *  lists now, and their previews download again as they come into view. */
export function reimportReport({ ok, failed, refetched }: { ok: number; failed: number; refetched?: number }): string | null {
  if (refetched) {
    const done = t("photos.reimport.source", { count: ok });
    return failed > 0 ? sentences([done, t("photos.reimport.sourceFailed", { count: failed })]) : done;
  }
  return failed > 0
    ? sentences([t("photos.reimport.done", { count: ok }), t("photos.reimport.failed", { count: failed })])
    : null;
}

export function usePhotoActions(): PhotoActions {
  const tr = useT();
  const select = useCatalogStore((s) => s.select);
  const rotatePhotos = useCatalogStore((s) => s.rotatePhotos);
  const setActivePhoto = useCatalogStore((s) => s.setActivePhoto);
  const setActiveModule = useUIStore((s) => s.setActiveModule);
  const clipboard = useDevelopClipboard((s) => s.clipboard);
  const setClipboard = useDevelopClipboard((s) => s.copy);
  const gridMenuItems = useGridMenuItems();

  // The targeted ids are captured when the menu opens so later actions don't
  // depend on the live selection. `target` is the photo that was right-clicked:
  // the single-photo items act on it, whatever else is selected.
  const [menu, setMenu] = useState<{
    x: number;
    y: number;
    ids: string[];
    target: string;
  } | null>(null);
  // Drawn again when one of them joins or leaves a stack while the menu is open.
  useCatalogStore((s) => menu !== null && s.photos.some((p) => p.stackId !== undefined && menu.ids.includes(p.id)));
  const onContextMenu = useCallback(
    (id: string, e: React.MouseEvent) => {
      e.preventDefault();
      const sel = useCatalogStore.getState().selectedIds;
      let ids: string[];
      if (sel.has(id)) {
        ids = [...sel];
      } else {
        // In Develop, selecting a photo opens it: a right-click only opens the menu.
        if (useUIStore.getState().activeModule !== "develop") select(id);
        ids = [id];
      }
      setMenu({ x: e.clientX, y: e.clientY, ids, target: id });
    },
    [select],
  );

  const handleExportData = useCallback(async (ids: string[]) => {
    if (ids.length === 0) return;
    const selected = ids.length === 1 ? "one" : "many";
    let report = { written: 0, failed: ids.length };
    try {
      report = await exportPhotoDataReport(ids);
    } catch (e) {
      console.error("[photo-actions] export data failed:", e);
    }
    const { written, failed } = report;
    const parts = [t(`photos.data.wrote.${selected}`, { count: written })];
    if (failed > 0) parts.push(t("photos.data.someFailed", { count: failed }));
    parts.push(t("photos.data.guidance"));
    await alertDialog({
      title: t("photos.data.title"),
      message:
        failed > 0 && written === 0 ? t(`photos.data.failed.${selected}`, { count: failed }) : sentences(parts),
    });
  }, []);

  // Rename the targeted photo's file on disk (in place, extension preserved).
  // Acts on the right-clicked photo; opens a small dialogue, then renames.
  const [renameTarget, setRenameTarget] = useState<{
    id: string;
    filename: string;
    copyName: string;
    isCopy: boolean;
  } | null>(null);

  // Names the rename dialogue must refuse. A master competes with the other real
  // files in its folder (virtual copies mirror a master's filename, so counting
  // them would flag the master's own name); a copy competes with its siblings'
  // distinguishers.
  const takenRenameNames = useMemo(() => {
    if (!renameTarget) return [];
    const { photos } = useCatalogStore.getState();
    const target = photos.find((p) => p.id === renameTarget.id);
    if (!target) return [];
    const siblings = photos.filter((p) => p.id !== target.id);
    return renameTarget.isCopy
      ? siblings
          .filter((p) => p.copyOf === target.copyOf)
          .map((p) => p.copyName ?? "")
      : siblings
          .filter((p) => !p.copyOf && p.folder === target.folder)
          .map((p) => splitFilename(p.filename)[0]);
  }, [renameTarget]);

  // A virtual copy shares its master's file, so "renaming" it edits the display
  // distinguisher (copyName); a master renames the actual file on disk.
  const handleRename = useCallback(
    async (target: { id: string; isCopy: boolean }, value: string) => {
      setRenameTarget(null);
      if (target.isCopy) {
        await useCatalogStore.getState().setCopyName(target.id, value);
        return;
      }
      const res = await renamePhoto(target.id, value);
      if (!res.ok)
        await alertDialog({ title: t("photos.rename.title"), message: res.reason });
    },
    [],
  );

  const openRename = useCallback((id: string) => {
    const p = useCatalogStore.getState().photos.find((x) => x.id === id);
    if (p)
      setRenameTarget({
        id: p.id,
        filename: p.filename,
        copyName: p.copyName ?? "copy",
        isCopy: !!p.copyOf,
      });
  }, []);

  const surface = useRef<PhotoMenuFor>(() => []);
  useEffect(() => {
    surfaces.push(surface);
    const handler = (e: Event) => {
      if (surfaces.at(-1) !== surface) return;
      const id = (e as CustomEvent<{ id: string }>).detail?.id;
      if (id) openRename(id);
    };
    window.addEventListener("sl-rename-photo", handler);
    return () => {
      window.removeEventListener("sl-rename-photo", handler);
      const i = surfaces.lastIndexOf(surface);
      if (i >= 0) surfaces.splice(i, 1);
    };
  }, [openRename]);

  // Reveal the right-clicked photo's file in the OS file manager (native
  // builds), mirroring the platform "show this file in its folder" action.
  const handleReveal = useCallback(async (id: string) => {
    const result = await revealPhoto(id);
    if (!result.ok)
      await alertDialog({
        title: t("photos.show.title"),
        message: t("photos.show.failed", { reason: result.reason }),
      });
  }, []);

  // Re-read the targeted photos from disk: rebuild their previews, refresh
  // metadata, and invalidate the develop cache. Ratings/labels/edits are kept.
  // Cells refresh live as each completes; only a failure raises an alert.
  const handleReimport = useCallback(async (ids: string[]) => {
    if (ids.length === 0) return;
    const idSet = new Set(ids);
    const targets = useCatalogStore.getState().photos.filter((p) => idSet.has(p.id));
    const result = await readFilesAgain(targets, projectPassSignal());
    const message = reimportReport(result);
    if (message) await alertDialog({ title: t("photos.reimport"), message });
  }, []);

  const handleRemove = useCallback(async (ids: string[]) => {
    if (ids.length > 0) await removeFromCatalog(ids);
  }, []);

  // Copy/paste develop settings. Copy reads one photo's saved edit and opens the
  // checklist dialogue; paste merges the clipboard's chosen adjustments onto every
  // targeted photo (see paste-settings).
  const [copyDialog, setCopyDialog] = useState<{
    params: DevelopParams;
    paramBag: Record<string, unknown>;
    sourceName: string;
  } | null>(null);

  const handleCopySettings = useCallback(async (id: string) => {
    const photo = useCatalogStore.getState().photos.find((p) => p.id === id);
    if (!photo) return;
    const source = await copySettingsSource(id);
    if (!source) return;
    setCopyDialog({
      params: source.params,
      paramBag: source.paramBag,
      sourceName: photo.filename,
    });
  }, []);

  useEffect(() => {
    const handler = (e: Event) => {
      if (surfaces.at(-1) !== surface) return;
      const id = (e as CustomEvent<{ id: string }>).detail?.id;
      if (id) void handleCopySettings(id);
    };
    window.addEventListener("sl-copy-settings", handler);
    return () => window.removeEventListener("sl-copy-settings", handler);
  }, [handleCopySettings]);

  const handlePasteSettings = useCallback(async (ids: string[]) => {
    const clip = useDevelopClipboard.getState().clipboard;
    if (!clip) return;
    await pasteSettings(ids, clip);
  }, []);

  const menuFor = useCallback<PhotoMenuFor>((ids, target, tr) => {
    const { photos, setStack, clearStack, selectAll } = useCatalogStore.getState();
    const targeted = new Set(ids);
    const inStack = photos.some((p) => targeted.has(p.id) && p.stackId !== undefined);
    const n = ids.length;
    const counted = (action: string, count = n) => (count > 1 ? tr("photos.menu.counted", { action, count }) : action);
    const missing = originalMissing(target);
    // The actions on files act on the photos whose originals are there.
    const onDisk = withOriginals(ids);
    const diskCount = onDisk.length > 0 ? onDisk.length : n;
    const unavailable = (none: boolean, count: number) =>
      none ? { disabled: true, title: unavailableReason(count) } : {};
    const targetGone = unavailable(missing, 1);
    const allGone = unavailable(onDisk.length === 0, n);
    return [
      ...(missing && canLocate()
        ? [
            {
              id: "photo.locate",
              label: tr("project.locate"),
              onClick: () => void locateMissingPhoto(target),
            } satisfies PhotoMenuItem,
            "separator" as const,
          ]
        : []),
      {
        id: "photo.openInDevelop",
        label: tr("photos.menu.openInDevelop"),
        onClick: () => {
          setActivePhoto(target);
          setActiveModule("develop");
        },
      },
      {
        id: "photo.rename",
        label: tr("photos.menu.rename"),
        ...targetGone,
        onClick: () => openRename(target),
      },
      {
        id: "photo.reveal",
        label: tr("photos.show.title"),
        disabled: !isNativeFS(),
        ...targetGone,
        onClick: () => void handleReveal(target),
      },
      "separator",
      {
        id: "photo.copySettings",
        label: tr("photos.menu.copySettings"),
        onClick: () => void handleCopySettings(target),
      },
      {
        id: "photo.pasteSettings",
        label: clipboard
          ? counted(tr("photos.menu.pasteSettings"))
          : tr("photos.menu.pasteNothing"),
        disabled: !clipboard,
        onClick: () => void handlePasteSettings(ids),
      },
      {
        id: "photo.updateProcessing",
        label: counted(tr("photos.menu.updateProcessing")),
        disabled: n === 0,
        onClick: () => void updateProcessing(ids),
      },
      "separator",
      { id: "photo.rotateCW", label: counted(tr("photos.menu.rotateClockwise")), onClick: () => rotatePhotos(ids, 90) },
      {
        id: "photo.rotateCCW",
        label: counted(tr("photos.menu.rotateCounterClockwise")),
        onClick: () => rotatePhotos(ids, -90),
      },
      "separator",
      {
        id: "photo.stack",
        label: counted(tr("photos.menu.stack")),
        disabled: n < 2,
        onClick: () => void setStack(ids, { cover: target }),
      },
      {
        id: "photo.unstack",
        label: counted(tr("photos.menu.unstack")),
        disabled: !inStack,
        onClick: () => void clearStack(withHiddenMembers(ids)),
      },
      {
        id: "photo.selectStack",
        label: tr("photos.menu.selectStack"),
        disabled: !visibleStack(target),
        onClick: () => selectAll(visibleStackMembers(target)),
      },
      "separator",
      {
        id: "photo.reimport",
        label: counted(tr("photos.reimport"), diskCount),
        ...allGone,
        onClick: () => void handleReimport(onDisk),
      },
      { id: "photo.exportData", label: counted(tr("photos.menu.exportData")), onClick: () => void handleExportData(ids) },
      "separator",
      { id: "photo.remove", label: counted(tr("common.remove")), danger: true, onClick: () => void handleRemove(ids) },
      // Files go to the OS trash, so this stays recoverable; unavailable in
      // the plain-browser build, which has no path-level fs access.
      ...(diskTrashAvailable()
        ? [
            {
              id: "photo.deleteDisk",
              label: counted(tr("photos.menu.deleteFromDisk"), diskCount),
              danger: true,
              ...allGone,
              onClick: () => void confirmAndDeleteFromDisk(onDisk),
            } satisfies PhotoMenuItem,
          ]
        : []),
      // Extension-contributed actions (e.g. "Create virtual copy"), grouped
      // below the built-ins behind a separator.
      ...(gridMenuItems.length > 0
        ? [
            "separator" as const,
            ...gridMenuItems.map((item): PhotoMenuItem => {
              const { label, enabled, onClick } = item;
              // The extension's own functions are guarded, not a closure per
              // render, so their throws add up to switching them off.
              const guard = <R,>(kind: string, fn: (photoIds: string[]) => R, fallback: R) =>
                guardCallback(item.extensionId, `grid menu item ${kind}`, fn, fallback)(ids);
              return {
                id: item.id,
                extensionId: item.extensionId,
                label: typeof label === "function" ? guard("label", label, item.id) : label,
                danger: item.danger,
                disabled: enabled ? !guard("enabled", enabled, false) : false,
                onClick: () => guard("click", onClick, undefined),
              };
            }),
          ]
        : []),
    ];
  }, [
    clipboard,
    gridMenuItems,
    openRename,
    handleCopySettings,
    handlePasteSettings,
    rotatePhotos,
    handleReveal,
    handleReimport,
    handleExportData,
    handleRemove,
    setActivePhoto,
    setActiveModule,
  ]);
  surface.current = menuFor;
  const menuItems = menu ? menuFor(menu.ids, menu.target, tr) : [];

  const overlays = (
    <>
      {menu && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          items={menuItems}
          onClose={() => setMenu(null)}
        />
      )}
      {copyDialog && (
        <CopySettingsDialog
          params={copyDialog.params}
          paramBag={copyDialog.paramBag}
          sourceName={copyDialog.sourceName}
          onCopy={(clip) => {
            setClipboard(clip);
            setCopyDialog(null);
          }}
          onCancel={() => setCopyDialog(null)}
        />
      )}
      {renameTarget &&
        (renameTarget.isCopy ? (
          <RenamePhotoDialog
            title={tr("photos.rename.titleCopy")}
            value={renameTarget.copyName}
            prefix={`${splitFilename(renameTarget.filename)[0]}_`}
            suffix={splitFilename(renameTarget.filename)[1]}
            placeholder={tr("photos.rename.copyName")}
            takenNames={takenRenameNames}
            onSubmit={(v) =>
              void handleRename({ id: renameTarget.id, isCopy: true }, v)
            }
            onCancel={() => setRenameTarget(null)}
          />
        ) : (
          <RenamePhotoDialog
            title={tr("photos.rename.title")}
            value={splitFilename(renameTarget.filename)[0]}
            suffix={splitFilename(renameTarget.filename)[1]}
            placeholder={tr("photos.rename.fileName")}
            takenNames={takenRenameNames}
            onSubmit={(v) =>
              void handleRename({ id: renameTarget.id, isCopy: false }, v)
            }
            onCancel={() => setRenameTarget(null)}
          />
        ))}
    </>
  );

  return { onContextMenu, overlays };
}
