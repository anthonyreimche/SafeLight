// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The dot in a dock panel's header while the panel's effect changes the photo
// (#371): the photo open in Develop, or at least one photo selected in the
// Library. It stays in the header, so a collapsed panel shows it too.

import { useMemo, useSyncExternalStore } from "react";
import { storedLook } from "@/catalog/param-patches";
import { photoById, useCatalogStore } from "@/state/catalog-store";
import { useDevelopStore } from "@/state/develop-store";
import { useSettings } from "@/state/settings-store";
import { panelChangesPhoto } from "@/modules/develop/panel-active";
import { usePanelSwitchHeld } from "@/modules/develop/panel-switch";
import type { PanelEdit } from "@/modules/develop/panel-bypass";
import { useT } from "@/i18n";
import { useRegistry } from "../registry";
import { useDockStore } from "./store";

interface SelectedLook extends PanelEdit {
  asShot: number;
}

/** The most selected photos whose looks the Library's dots read. */
export const MAX_SELECTED_LOOKS = 1000;

// The looks of the selected photos, read once for every header in the Library
// and again when the selection or a selected photo's edit changes (its preview
// is drawn anew from each new edit, so previewEdit follows it).
let looks: readonly SelectedLook[] = [];
let looksKey = "";
let generation = 0;
const listeners = new Set<() => void>();
let detach: (() => void) | null = null;

function selectionKey(): { key: string; ids: string[] } {
  const { photos, selectedIds } = useCatalogStore.getState();
  const ids = [...selectedIds].slice(0, MAX_SELECTED_LOOKS);
  const key = ids.map((id) => `${id}:${photoById(photos, id)?.previewEdit ?? ""}`).join("|");
  return { key, ids };
}

function refresh(): void {
  const { key, ids } = selectionKey();
  if (key === looksKey) return;
  looksKey = key;
  const mine = ++generation;
  void Promise.all(
    ids.map((id) =>
      storedLook(id).then(
        (look): SelectedLook | null => ({
          params: look.params,
          paramBag: look.paramBag,
          asShot: photoById(useCatalogStore.getState().photos, id)?.exif.colorTemperature ?? 0,
        }),
        () => null,
      ),
    ),
  ).then((read) => {
    if (mine !== generation) return;
    looks = read.filter((l): l is SelectedLook => l !== null);
    for (const listener of listeners) listener();
  });
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (!detach) {
    detach = useCatalogStore.subscribe(refresh);
    refresh();
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      detach?.();
      detach = null;
      looksKey = "";
      looks = [];
      generation++;
    }
  };
}

const NO_LOOKS: readonly SelectedLook[] = [];
const noSubscription = () => () => {};

/** The looks of the photos selected in the Library, while `on`. */
function useSelectedLooks(on: boolean): readonly SelectedLook[] {
  return useSyncExternalStore(on ? subscribe : noSubscription, () => (on ? looks : NO_LOOKS));
}

/** Whether panel `id`'s effect changes the open photo (Develop) or a selected
 *  one (Library). Not in Develop while the panel holds its own switch off
 *  for the open photo. */
function useChangesPhoto(id: string, library: boolean): boolean {
  const registry = useRegistry();
  const held = usePanelSwitchHeld(id);
  const develop = useDevelopStore((s) =>
    library ? false : panelChangesPhoto(id, { params: s.params, paramBag: s.paramBag }, s.asShotTemperature, registry),
  );
  const selected = useSelectedLooks(library);
  const inSelection = useMemo(
    () => library && selected.some((look) => panelChangesPhoto(id, look, look.asShot, registry)),
    [id, library, selected, registry],
  );
  return library ? inSelection : develop && !held;
}

export function PanelEffectDot({ id, title }: { id: string; title: string }) {
  const shown = useSettings((s) => s.panelEffectDots);
  const library = useDockStore((s) => s.module === "library");
  if (!shown) return null;
  return <Dot id={id} title={title} library={library} />;
}

function Dot({ id, title, library }: { id: string; title: string; library: boolean }) {
  const on = useChangesPhoto(id, library);
  const t = useT();
  if (!on) return null;
  const tip = t(library ? "dock.effectDot.selection" : "dock.effectDot.photo", { title });
  return (
    <span
      role="img"
      aria-label={tip}
      title={tip}
      data-panel-effect-dot=""
      className="mr-1 inline-block h-1.5 w-1.5 shrink-0 rounded-full bg-text-secondary"
    />
  );
}
