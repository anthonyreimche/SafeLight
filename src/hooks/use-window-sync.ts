// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { useEffect } from "react";
import type { AppModule } from "@/catalog/types";
import { broadcast, onBroadcast, WINDOW_ID } from "@/state/broadcast";
import { useCatalogStore } from "@/state/catalog-store";
import { useUIStore } from "@/state/ui-store";
import { reloadThumbnail } from "@/state/thumbnail-loader";
import { detachedModule, goToModule, markModuleDetached } from "@/state/detach";
import { followCatalogRecords } from "@/state/catalog-sync";
import { hasModule } from "@/extensions/registry";
import { privilegedWindow } from "@/native/privileged";

// Keeps every window (main + detached) in sync: the active photo follows across
// windows, catalogue records another window writes reach this window's stores, and
// the main window reflects detach/attach of modules and carries out a detached
// window's navigation. A detached window announces itself when it opens and its
// return when it unloads, so a closed one's module is reclaimed and a reloaded
// one's is taken again. The main process also says when a pop-out's window has
// closed, for a window that went without unloading (a crash).
/** The main window shows `module` here again, as it was before it popped out. */
function takeBack(module: AppModule): void {
  const ui = useUIStore.getState();
  ui.markAttached(module);
  // A module this window can't show would only drop it into Library.
  if (hasModule(module)) ui.setActiveModule(module);
}

export function useWindowSync() {
  useEffect(() => {
    const dm = detachedModule();
    const stopFollowing = followCatalogRecords();
    // The module a pop-out last handed back and what this window showed before it.
    let lastAttach: { module: AppModule; previous: AppModule } | null = null;

    const off = onBroadcast((msg) => {
      if (msg.type === "selection-change") {
        // Apply the remote change locally but don't echo it back — re-broadcasting
        // a received selection makes windows ping-pong forever (see setActivePhoto).
        useCatalogStore
          .getState()
          .setActivePhoto(msg.payload.activePhotoId, { broadcast: false });
      } else if (
        msg.type === "catalog-change" &&
        msg.payload.action === "update" &&
        msg.payload.id &&
        msg.payload.origin !== WINDOW_ID
      ) {
        // Another window edited a photo and wrote its new <id>.jpg. Reload that
        // one preview from disk so this window's grid reflects the edit. Skipping
        // our own echo (origin === WINDOW_ID) keeps the single-window path — which
        // already applied the blob in-memory — from re-reading it from disk.
        void reloadThumbnail(msg.payload.id);
      } else if (!dm && msg.type === "attach") {
        lastAttach = { module: msg.payload.module, previous: useUIStore.getState().activeModule };
        takeBack(msg.payload.module);
      } else if (!dm && msg.type === "navigate") {
        goToModule(msg.payload.module);
      } else if (!dm && msg.type === "detach") {
        const { module } = msg.payload;
        // A reloading pop-out hands its module back on unload, then takes it again.
        const previous = lastAttach?.module === module ? lastAttach.previous : undefined;
        lastAttach = null;
        markModuleDetached(module, previous);
      }
    });

    // A window that already handed its module back on unload is done with.
    const offClosed = dm
      ? undefined
      : privilegedWindow()?.onAppClosed((kind, module) => {
          if (kind === "module" && useUIStore.getState().detached.has(module)) takeBack(module);
        });

    let onUnload: (() => void) | undefined;
    if (dm) {
      broadcast({ type: "detach", payload: { module: dm } });
      onUnload = () => broadcast({ type: "attach", payload: { module: dm } });
      window.addEventListener("beforeunload", onUnload);
    }

    return () => {
      off();
      offClosed?.();
      stopFollowing();
      if (onUnload) window.removeEventListener("beforeunload", onUnload);
    };
  }, []);
}
