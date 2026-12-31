// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Global shortcut handler. All combos come from the rebindable keybindings
// store (Preferences ▸ Shortcuts). Library-scoped culling shortcuts live in
// use-culling-shortcuts.ts, mounted by the Library module's view.

import { useEffect } from "react";
import { useUIStore } from "@/state/ui-store";
import { useDevelopStore } from "@/state/develop-store";
import { useCatalogStore } from "@/state/catalog-store";
import { redoTakesMetadata, undoTakesMetadata } from "@/state/metadata-undo";
import { usesSignedOutput } from "@/catalog/types";
import { reopenClosedDockPanel, toggleDockSide, toggleDockVisibility } from "@/extensions/dock";
import { hasModule } from "@/extensions/registry";
import { guardCallback } from "@/extensions/guard";
import { getSettings, stepCanvasSurround } from "@/state/settings-store";
import { shownModule } from "@/state/detach";
import { targetPhotoIds } from "@/state/target-photos";
import {
  getBinding,
  holdUntilKeyUp,
  inNativeDialog,
  isBareKey,
  matchAction,
  matchExtensionAction,
  movesFocus,
  ownsKey,
  releaseAllHeldKeys,
  releaseHeldKey,
  shortcutsSuspended,
  typesIntoField,
} from "@/state/keybindings-store";
import { moveActivePhoto } from "@/modules/library/photo-navigation";
import { cullingShortcutsMounted } from "@/modules/library/use-culling-shortcuts";
import { viewportZoomCommands } from "@/state/viewport-zoom-commands";
import { useProjectStore } from "@/project/project-store";
import { togglePreferences } from "@/ui/preferences/preferences-store";
import { toggleExtensions } from "@/ui/components/extensions-dialog-store";
import { toggleReportIssue } from "@/ui/components/report-issue-store";
import { openHelp, trackPointer } from "@/ui/help-target";
import { popEscapeHandler } from "@/ui/escape-stack";
import { focusNextArea } from "@/ui/focus-areas";
import { usePickDragStore } from "@/modules/develop/pick-drag";
import { canvasToolAction, escapeCanvasTool } from "@/modules/develop/canvas-tool";
import { TOOL_ACTIONS, claimAction } from "@/modules/develop/action-claim";

// Single-letter bindings for these are gated by the singleKeyShortcuts pref.
const GATED = new Set(["module.library", "module.develop", "view.fullscreen"]);

/** Outside Develop, the Library's undo or redo of a metadata change. Its other
 *  keys belong to the culling handler a photo surface mounts. */
function metadataUndoAction(e: KeyboardEvent): string | null {
  const action = matchAction(e, ["Library"]);
  return action === "library.undo" || action === "library.redo" ? action : null;
}

export function useKeyboardShortcuts() {
  const setActiveModule = useUIStore((s) => s.setActiveModule);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (shortcutsSuspended() || inNativeDialog(e.target)) return;

      // Esc = universal "exit": close the topmost modal, else leave the active
      // develop tool mode (the panel "Done" buttons). Runs before the editable-
      // target gate so it still closes a dialogue from a focused field; when there
      // is nothing to exit it doesn't consume the key (so a rename input's own
      // Esc-to-cancel still works). A field that marks itself data-own-escape
      // (the slider's value field), or lists Escape in data-own-keys, keeps Esc
      // for its own revert, even when something is open to exit.
      if (e.key === "Escape") {
        if (ownsKey(e) || (e.target instanceof Element && e.target.closest("[data-own-escape]"))) return;
        if (popEscapeHandler()) {
          e.preventDefault();
          return;
        }
        if (escapeCanvasTool()) {
          // An extension's on-image tool (crop mode, Guided Upright's lines, the
          // heal and mask tools).
          e.preventDefault();
        } else if (usePickDragStore.getState().held) {
          // An extension's on-image pick tool (White Balance's eyedropper, HSL's target).
          e.preventDefault();
          usePickDragStore.setState({ held: null });
        }
        return;
      }

      // Shortcuts take priority everywhere except over typing into a text
      // field (Ctrl/Cmd combos fire even while an input has focus), over a key
      // the focused element owns (its data-own-keys, or a key its role moves
      // with, as a slider's arrows), and over Tab moving focus between controls.
      if (typesIntoField(e) || ownsKey(e) || movesFocus(e)) return;

      const inDevelop = shownModule() === "develop";

      // [ / ] rotate the active photo in Develop too (Library mounts its own
      // handler; Develop only has this global one). Bare brackets bind solely to
      // rotate, so there's no conflict with the Shift+[ ] feather shortcuts.
      if (inDevelop) {
        // Prev/next and rotate also belong to the culling handler, which a photo
        // surface docked in Develop (a Filmstrip) mounts. While one is up it owns
        // them — running both would step or rotate twice per press.
        const culling = cullingShortcutsMounted();

        // ←/→ step to the prev/next photo (same order the grid shows), so you
        // can cull through a shoot without leaving Develop.
        if (
          !culling &&
          (e.key === "ArrowLeft" || e.key === "ArrowRight") &&
          !e.ctrlKey &&
          !e.metaKey &&
          !e.altKey &&
          !e.shiftKey
        ) {
          e.preventDefault();
          moveActivePhoto(e.key === "ArrowLeft" ? -1 : 1);
          return;
        }

        const rot = culling ? null : matchAction(e, ["Library"]);
        if (rot === "photo.rotateCCW" || rot === "photo.rotateCW") {
          const cat = useCatalogStore.getState();
          const ids = targetPhotoIds(cat);
          if (ids.length > 0) {
            e.preventDefault();
            void cat.rotatePhotos(ids, rot === "photo.rotateCCW" ? -90 : 90);
          }
          return;
        }
      }

      const action =
        matchAction(e, ["General"]) ??
        (inDevelop ? matchAction(e, ["Develop"]) : metadataUndoAction(e));
      if (!action) {
        // Extension-registered shortcuts fire after built-ins. A hold action
        // runs once per press: a repeat, or a key already down as the window
        // took focus, starts nothing.
        const ext = matchExtensionAction(e);
        if (ext) {
          e.preventDefault();
          if (ext.kind === "hold" && e.repeat) return;
          if (ext.onRelease) {
            holdUntilKeyUp(e, ext, guardCallback(ext.extensionId, "keyboard shortcut release", ext.onRelease, undefined));
          }
          guardCallback(ext.extensionId, "keyboard shortcut", ext.handler, undefined)();
        }
        return;
      }

      if (
        GATED.has(action) &&
        isBareKey(getBinding(action)) &&
        !getSettings().singleKeyShortcuts
      ) {
        return;
      }

      // The canvas tool an extension holds (the heal and mask brushes) takes the
      // actions it handles ahead of core, then an extension's claim on them for
      // its selection (action-claim.ts). The brush and mask actions are only
      // ever a tool's: with none to take one, the key goes through.
      if (inDevelop && (canvasToolAction(action) || claimAction(action))) {
        e.preventDefault();
        return;
      }
      if (TOOL_ACTIONS.has(action)) return;

      const ds = useDevelopStore.getState();
      // Tool-scoped Develop actions only fire while their mode is active; when
      // it isn't, let the key through instead of swallowing it.
      const modeActive: Record<string, boolean> = {
        // Only a photo with the version 3 output stage has a proof, as with the
        // Proof button; on any other the key stays untouched and so does the flag.
        "develop.toggleProof": usesSignedOutput(ds.params),
        // Surround steppers only act when the canvas surround is enabled in
        // Preferences; otherwise the surround follows the theme and there's
        // nothing to step, so let the key through.
        "develop.surroundDarker": getSettings().canvasSurroundOverride,
        "develop.surroundLighter": getSettings().canvasSurroundOverride,
        // The zoom quartet needs a mounted, unlocked viewport to act on; with
        // none (crop mode, no image) the combos stay with the browser/OS.
        "develop.zoomIn": !!viewportZoomCommands(),
        "develop.zoomOut": !!viewportZoomCommands(),
        "develop.zoomFit": !!viewportZoomCommands(),
        "develop.zoom100": !!viewportZoomCommands(),
      };
      if (action in modeActive && !modeActive[action]) return;

      // Matched = handled: beat the browser/OS default for the combo.
      e.preventDefault();

      switch (action) {
        case "app.preferences":
          togglePreferences();
          break;
        case "app.extensions":
          toggleExtensions();
          break;
        case "app.reportIssue":
          toggleReportIssue();
          break;
        case "app.help":
          void openHelp();
          break;
        case "app.openFolder": {
          const ps = useProjectStore.getState();
          if (!ps.opening) void ps.openProjectPicker();
          break;
        }
        case "module.library":
          if (hasModule("library")) setActiveModule("library");
          break;
        case "module.develop":
          if (hasModule("develop")) setActiveModule("develop");
          break;
        case "panels.toggle":
          // Hide/show every dock panel; positions are restored exactly.
          toggleDockVisibility();
          break;
        case "panels.toggleLeft":
          toggleDockSide("left");
          break;
        case "panels.toggleRight":
          toggleDockSide("right");
          break;
        case "panels.toggleBottom":
          toggleDockSide("bottom");
          break;
        case "panels.reopenClosed":
          reopenClosedDockPanel();
          break;
        case "focus.nextArea":
          focusNextArea(1);
          break;
        case "focus.previousArea":
          focusNextArea(-1);
          break;
        case "view.fullscreen":
          document.documentElement.requestFullscreen?.();
          break;
        // Develop's history keeps priority over the catalogue's metadata steps
        // (the rule is in metadata-undo.ts).
        case "develop.undo":
          if (undoTakesMetadata(ds.canUndo())) void useCatalogStore.getState().undoMetadata();
          else ds.undo();
          break;
        case "develop.redo":
          if (redoTakesMetadata(ds.canRedo())) void useCatalogStore.getState().redoMetadata();
          else ds.redo();
          break;
        case "library.undo":
          void useCatalogStore.getState().undoMetadata();
          break;
        case "library.redo":
          void useCatalogStore.getState().redoMetadata();
          break;
        case "develop.reset":
          if (ds.photoId) void ds.reset();
          break;
        case "develop.zoomIn":
          viewportZoomCommands()?.zoomStep(1);
          break;
        case "develop.zoomOut":
          viewportZoomCommands()?.zoomStep(-1);
          break;
        case "develop.zoomFit":
          viewportZoomCommands()?.zoomFit();
          break;
        case "develop.zoom100":
          viewportZoomCommands()?.zoom100();
          break;
        case "develop.toggleClipping":
          ds.toggleClipping();
          break;
        case "develop.toggleProof":
          ds.toggleProof();
          break;
        case "develop.colorAssessment":
          ds.toggleColorAssessment();
          break;
        case "develop.surroundDarker":
          stepCanvasSurround(-1);
          break;
        case "develop.surroundLighter":
          stepCanvasSurround(1);
          break;
      }
    };

    // A held extension shortcut is let go on its key-up whatever holds the
    // keyboard by then, and on focus or visibility loss, where the key-up
    // goes to another window and would leave it stuck.
    const keyUp = (e: KeyboardEvent) => releaseHeldKey(e);
    const hidden = () => {
      if (document.visibilityState === "hidden") releaseAllHeldKeys();
    };

    // Capture phase: shortcuts see the event before any component can
    // stopPropagation it away.
    const stopPointer = trackPointer();
    window.addEventListener("keydown", handler, true);
    window.addEventListener("keyup", keyUp, true);
    window.addEventListener("blur", releaseAllHeldKeys);
    document.addEventListener("visibilitychange", hidden);
    return () => {
      stopPointer();
      window.removeEventListener("keydown", handler, true);
      window.removeEventListener("keyup", keyUp, true);
      window.removeEventListener("blur", releaseAllHeldKeys);
      document.removeEventListener("visibilitychange", hidden);
      releaseAllHeldKeys();
    };
  }, [setActiveModule]);
}
