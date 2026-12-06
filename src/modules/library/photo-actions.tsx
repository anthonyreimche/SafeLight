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
import { ContextMenu, type ContextMenuEntry } from "@/ui/components/ContextMenu";
import { splitFilename } from "@/catalog/copy-name";
import { CopySettingsDialog } from "./CopySettingsDialog";
import { RenamePhotoDialog } from "./RenamePhotoDialog";
import { useGridMenuItems } from "@/extensions/registry";
import { guardCallback } from "@/extensions/guard";
import { exportPhotoDataReport, renamePhoto, revealPhoto } from "@/project/folder-ops";
import { confirmAndDeleteFromDisk, diskTrashAvailable } from "./delete-from-disk";
import { originalMissing, unavailableReason, withOriginals } from "@/catalog/missing-originals";
import { removeFromCatalog } from "./use-culling-shortcuts";
import { visibleStack, visibleStackMembers } from "./photo-navigation";
import { alertDialog } from "@/ui/components/ConfirmDialog";
import { isNativeFS } from "@/project/native-fs";
import { projectPassSignal } from "@/project/project-store";
import { reimportPhotos } from "./import-photos";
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

// F2 and Copy settings ask by event, since the surface owns the dialogue. Only the
// most recently mounted surface answers, so a Filmstrip open beside the grid
// raises one dialogue, not two.
const renameOwners: symbol[] = [];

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
  const photos = (n: number) => `${n} photo${n === 1 ? "" : "s"}`;
  if (refetched)
    return (
      (ok === 1
        ? `Re-imported 1 photo from what its server lists now. Its preview downloads again when it comes into view.`
        : `Re-imported ${photos(ok)} from what their server lists now. Their previews download again as they come into view.`) +
      (failed > 0 ? ` ${failed} couldn't be re-imported.` : "")
    );
  return failed > 0 ? `Re-imported ${photos(ok)}. ${failed} couldn't be read or decoded from disk.` : null;
}

export function usePhotoActions(): PhotoActions {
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
  const inStack = useCatalogStore((s) => {
    if (!menu) return false;
    const targeted = new Set(menu.ids);
    return s.photos.some((p) => targeted.has(p.id) && p.stackId !== undefined);
  });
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
    const photos = `photo${ids.length === 1 ? "" : "s"}`;
    let report = { written: 0, failed: ids.length };
    try {
      report = await exportPhotoDataReport(ids);
    } catch (e) {
      console.error("[photo-actions] export data failed:", e);
    }
    const { written, failed } = report;
    const wrote = `Wrote ${written} sidecar file${written === 1 ? "" : "s"} (“<name>.safelight.json”) next to the selected ${photos}.`;
    const guidance =
      "Move the photos with their sidecars and the next project to scan them will pick up the ratings, labels and edits.";
    await alertDialog({
      title: "Export data",
      message:
        failed === 0
          ? `${wrote} ${guidance}`
          : written === 0
            ? `Couldn't write the sidecar file${failed === 1 ? "" : "s"} next to the selected ${photos}. Check that the folder isn't read-only or full, then try again.`
            : `${wrote} Couldn't write ${failed}. ${guidance}`,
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
        await alertDialog({ title: "Rename photo", message: res.reason });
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

  const ownerToken = useRef<symbol | null>(null);
  ownerToken.current ??= Symbol("photo-surface");
  useEffect(() => {
    const token = ownerToken.current!;
    renameOwners.push(token);
    const handler = (e: Event) => {
      if (renameOwners[renameOwners.length - 1] !== token) return;
      const id = (e as CustomEvent<{ id: string }>).detail?.id;
      if (id) openRename(id);
    };
    window.addEventListener("sl-rename-photo", handler);
    return () => {
      window.removeEventListener("sl-rename-photo", handler);
      const i = renameOwners.lastIndexOf(token);
      if (i >= 0) renameOwners.splice(i, 1);
    };
  }, [openRename]);

  // Reveal the right-clicked photo's file in the OS file manager (native
  // builds), mirroring the platform "show this file in its folder" action.
  const handleReveal = useCallback(async (id: string) => {
    const result = await revealPhoto(id);
    if (!result.ok)
      await alertDialog({
        title: "Show in folder",
        message: `Couldn't open the folder. ${result.reason}`,
      });
  }, []);

  // Re-read the targeted photos from disk: rebuild their previews, refresh
  // metadata, and invalidate the develop cache. Ratings/labels/edits are kept.
  // Cells refresh live as each completes; only a failure raises an alert.
  const handleReimport = useCallback(async (ids: string[]) => {
    if (ids.length === 0) return;
    const idSet = new Set(ids);
    const targets = useCatalogStore.getState().photos.filter((p) => idSet.has(p.id));
    const result = await reimportPhotos(
      targets,
      undefined,
      (p, change) => useCatalogStore.getState().mergeRebuiltPhoto(p.id, change),
      projectPassSignal(),
    );
    const message = reimportReport(result);
    if (message) await alertDialog({ title: "Re-import", message });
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
    const token = ownerToken.current!;
    const handler = (e: Event) => {
      if (renameOwners[renameOwners.length - 1] !== token) return;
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

  const menuItems = useMemo<ContextMenuEntry[]>(() => {
    if (!menu) return [];
    const { ids, target } = menu;
    const { setStack, clearStack, selectAll } = useCatalogStore.getState();
    const n = ids.length;
    const suffix = n > 1 ? ` (${n})` : "";
    const missing = originalMissing(target);
    // The actions on files act on the photos whose originals are there.
    const onDisk = withOriginals(ids);
    const diskCount = onDisk.length > 0 ? onDisk.length : n;
    const diskSuffix = diskCount > 1 ? ` (${diskCount})` : "";
    const unavailable = (none: boolean, count: number) =>
      none ? { disabled: true, title: unavailableReason(count) } : {};
    const targetGone = unavailable(missing, 1);
    const allGone = unavailable(onDisk.length === 0, n);
    return [
      ...(missing && canLocate()
        ? [
            { label: "Locate…", onClick: () => void locateMissingPhoto(target) } satisfies ContextMenuEntry,
            "separator" as const,
          ]
        : []),
      {
        label: "Open in Develop",
        onClick: () => {
          setActivePhoto(target);
          setActiveModule("develop");
        },
      },
      {
        label: "Rename…",
        ...targetGone,
        onClick: () => openRename(target),
      },
      {
        label: "Show in folder",
        disabled: !isNativeFS(),
        ...targetGone,
        onClick: () => void handleReveal(target),
      },
      "separator",
      {
        label: "Copy settings…",
        onClick: () => void handleCopySettings(target),
      },
      {
        label: clipboard
          ? `Paste settings${suffix}`
          : "Paste settings (nothing copied)",
        disabled: !clipboard,
        onClick: () => void handlePasteSettings(ids),
      },
      {
        label: `Update processing${suffix}`,
        disabled: n === 0,
        onClick: () => void updateProcessing(ids),
      },
      "separator",
      { label: `Rotate clockwise${suffix}`, onClick: () => rotatePhotos(ids, 90) },
      {
        label: `Rotate counter-clockwise${suffix}`,
        onClick: () => rotatePhotos(ids, -90),
      },
      "separator",
      {
        label: `Stack${suffix}`,
        disabled: n < 2,
        onClick: () => void setStack(ids, { cover: target }),
      },
      {
        label: `Unstack${suffix}`,
        disabled: !inStack,
        onClick: () => void clearStack(withHiddenMembers(ids)),
      },
      {
        label: "Select stack",
        disabled: !visibleStack(target),
        onClick: () => selectAll(visibleStackMembers(target)),
      },
      "separator",
      { label: `Re-import${diskSuffix}`, ...allGone, onClick: () => void handleReimport(onDisk) },
      { label: `Export data…${suffix}`, onClick: () => void handleExportData(ids) },
      "separator",
      { label: `Remove${suffix}`, danger: true, onClick: () => void handleRemove(ids) },
      // Files go to the OS trash, so this stays recoverable; unavailable in
      // the plain-browser build, which has no path-level fs access.
      ...(diskTrashAvailable()
        ? [
            {
              label: `Delete from disk…${diskSuffix}`,
              danger: true,
              ...allGone,
              onClick: () => void confirmAndDeleteFromDisk(onDisk),
            } satisfies ContextMenuEntry,
          ]
        : []),
      // Extension-contributed actions (e.g. "Create virtual copy"), grouped
      // below the built-ins behind a separator.
      ...(gridMenuItems.length > 0
        ? [
            "separator" as const,
            ...gridMenuItems.map((item): ContextMenuEntry => {
              const { label, enabled, onClick } = item;
              // The extension's own functions are guarded, not a closure per
              // render, so their throws add up to switching them off.
              const guard = <R,>(kind: string, fn: (photoIds: string[]) => R, fallback: R) =>
                guardCallback(item.extensionId, `grid menu item ${kind}`, fn, fallback)(ids);
              return {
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
    menu,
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
    inStack,
  ]);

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
            title="Rename copy"
            value={renameTarget.copyName}
            prefix={`${splitFilename(renameTarget.filename)[0]}_`}
            suffix={splitFilename(renameTarget.filename)[1]}
            placeholder="copy"
            takenNames={takenRenameNames}
            onSubmit={(v) =>
              void handleRename({ id: renameTarget.id, isCopy: true }, v)
            }
            onCancel={() => setRenameTarget(null)}
          />
        ) : (
          <RenamePhotoDialog
            title="Rename photo"
            value={splitFilename(renameTarget.filename)[0]}
            suffix={splitFilename(renameTarget.filename)[1]}
            placeholder="File name"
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
