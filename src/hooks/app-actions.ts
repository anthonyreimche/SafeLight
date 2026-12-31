// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// What each built-in action outside the photo culling set does. The keyboard
// shortcuts and the command palette both run actions from here.

import { usesSignedOutput } from "@/catalog/types";
import { reopenClosedDockPanel, toggleDockSide, toggleDockVisibility } from "@/extensions/dock";
import { hasModule } from "@/extensions/registry";
import { openPalette } from "@/palette/palette-store";
import { useProjectStore } from "@/project/project-store";
import { useCatalogStore } from "@/state/catalog-store";
import { useDevelopStore } from "@/state/develop-store";
import { redoTakesMetadata, undoTakesMetadata } from "@/state/metadata-undo";
import { getSettings, stepCanvasSurround } from "@/state/settings-store";
import { useUIStore } from "@/state/ui-store";
import { viewportZoomCommands } from "@/state/viewport-zoom-commands";
import { toggleExtensions } from "@/ui/components/extensions-dialog-store";
import { toggleReportIssue } from "@/ui/components/report-issue-store";
import { focusNextArea } from "@/ui/focus-areas";
import { openHelp } from "@/ui/help-target";
import { togglePreferences } from "@/ui/preferences/preferences-store";

interface AppAction {
  run(): void;
  /** Whether it applies now; its key goes through to the browser or the OS
   *  when it doesn't. Always, when left out. */
  applies?(): boolean;
}

const develop = () => useDevelopStore.getState();
const catalog = () => useCatalogStore.getState();

const goTo = (module: string) => () => {
  if (hasModule(module)) useUIStore.getState().setActiveModule(module);
};

// Zoom needs a mounted, unlocked viewport to act on; with none (crop mode, no
// image) the combos stay with the browser/OS.
const zoomable = () => !!viewportZoomCommands();

// The surround steppers only act when the canvas surround is enabled in
// Preferences; otherwise the surround follows the theme and there's nothing to
// step.
const surroundSet = () => getSettings().canvasSurroundOverride;

const ACTIONS: Readonly<Record<string, AppAction>> = {
  "app.commands": { run: () => openPalette("commands") },
  "app.goTo": { run: () => openPalette("places") },
  "app.preferences": { run: togglePreferences },
  "app.extensions": { run: toggleExtensions },
  "app.reportIssue": { run: () => toggleReportIssue() },
  "app.help": { run: () => void openHelp() },
  "app.openFolder": {
    run: () => {
      const project = useProjectStore.getState();
      if (!project.opening) void project.openProjectPicker();
    },
  },
  "module.library": { run: goTo("library") },
  "module.develop": { run: goTo("develop") },
  "focus.nextArea": { run: () => focusNextArea(1) },
  "focus.previousArea": { run: () => focusNextArea(-1) },
  // Hides or shows every dock panel; positions are restored exactly.
  "panels.toggle": { run: toggleDockVisibility },
  "panels.toggleLeft": { run: () => toggleDockSide("left") },
  "panels.toggleRight": { run: () => toggleDockSide("right") },
  "panels.toggleBottom": { run: () => toggleDockSide("bottom") },
  "panels.reopenClosed": { run: () => void reopenClosedDockPanel() },
  "view.fullscreen": { run: () => void document.documentElement.requestFullscreen?.() },
  // Develop's history keeps priority over the catalogue's metadata steps (the
  // rule is in metadata-undo.ts).
  "develop.undo": {
    run: () => {
      if (undoTakesMetadata(develop().canUndo())) void catalog().undoMetadata();
      else develop().undo();
    },
  },
  "develop.redo": {
    run: () => {
      if (redoTakesMetadata(develop().canRedo())) void catalog().redoMetadata();
      else develop().redo();
    },
  },
  "library.undo": { run: () => void catalog().undoMetadata() },
  "library.redo": { run: () => void catalog().redoMetadata() },
  "develop.reset": {
    run: () => {
      if (develop().photoId) void develop().reset();
    },
  },
  "develop.zoomIn": { applies: zoomable, run: () => viewportZoomCommands()?.zoomStep(1) },
  "develop.zoomOut": { applies: zoomable, run: () => viewportZoomCommands()?.zoomStep(-1) },
  "develop.zoomFit": { applies: zoomable, run: () => viewportZoomCommands()?.zoomFit() },
  "develop.zoom100": { applies: zoomable, run: () => viewportZoomCommands()?.zoom100() },
  "develop.toggleClipping": { run: () => develop().toggleClipping() },
  // Only a photo with the version 3 output stage has a proof, as with the Proof
  // button; on any other the key stays untouched and so does the flag.
  "develop.toggleProof": {
    applies: () => usesSignedOutput(develop().params),
    run: () => develop().toggleProof(),
  },
  "develop.colorAssessment": { run: () => develop().toggleColorAssessment() },
  "develop.surroundDarker": { applies: surroundSet, run: () => stepCanvasSurround(-1) },
  "develop.surroundLighter": { applies: surroundSet, run: () => stepCanvasSurround(1) },
};

/** What `action` does, or null when it isn't one of these or doesn't apply now. */
export function appAction(action: string): (() => void) | null {
  if (!Object.hasOwn(ACTIONS, action)) return null;
  const { applies, run } = ACTIONS[action];
  return !applies || applies() ? run : null;
}
