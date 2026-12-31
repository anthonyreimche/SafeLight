// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The settings the command palette lists by name: each core Preferences
// section's, by the catalogue key of its label. A test holds it to what the
// sections show.

import type { CoreKey } from "@/i18n";

export const CORE_SETTINGS: Readonly<Record<string, readonly CoreKey[]>> = {
  Interface: [
    "settings.theme",
    "prefs.interface.layout",
    "prefs.interface.saveCollapsed",
    "prefs.interface.soloPanels",
    "prefs.interface.floatPanelHeight",
    "prefs.interface.panelEffectDots",
    "settings.uiScale",
    "settings.canvasSurround",
    "prefs.interface.assessBorder",
    "prefs.interface.windowDim",
    "settings.sliderJumpToCursor",
    "prefs.interface.colourInControls",
    "prefs.interface.dropdownWheel",
    "prefs.interface.topSuggestion",
    "settings.restoreLastProject",
    "prefs.interface.welcomeSetup",
    "language.label",
    "settings.uiFont",
    "prefs.interface.offEffects",
    "prefs.interface.panelSwitchLook",
    "prefs.interface.chipStyle",
    "prefs.interface.selectedRow",
  ],
  Library: [
    "prefs.library.gridSize",
    "prefs.library.sort",
    "prefs.library.subfolders",
    "prefs.library.markEdited",
    "prefs.library.fileType",
    "prefs.library.cropped",
    "prefs.library.recentEdits",
    "prefs.library.confirmRemove",
  ],
  Previews: [
    "prefs.previews.source",
    "prefs.previews.quality",
    "prefs.previews.storeOnDisk",
    "prefs.previews.gridThumbnails",
    "prefs.previews.rawCache",
    "prefs.previews.cacheResolution",
    "prefs.previews.cacheStorage",
    "prefs.previews.offlineCopies",
    "prefs.previews.storedCatalogues",
    "prefs.previews.earlier",
    "prefs.previews.catalogueLocation",
    "prefs.previews.separateLocation",
    "prefs.previews.history.name",
    "prefs.previews.history.email",
    "prefs.previews.history.onClose",
    "prefs.previews.history.beforeBatch",
    "prefs.previews.history.dataFileLimit",
  ],
  Rendering: [
    "prefs.rendering.displayTransform",
    "prefs.rendering.graphicsBackend",
  ],
  Performance: [
    "prefs.performance.integrated",
    "prefs.performance.renderResolution",
    "prefs.performance.openZoom",
    "prefs.performance.maxZoom",
    "prefs.performance.zoomButtons",
    "prefs.performance.gpuCache",
    "prefs.performance.prefetch",
    "prefs.performance.fujifilm",
    "prefs.performance.highBitDepth",
    "prefs.performance.liveHistogram",
  ],
  Export: [
    "prefs.export.format",
    "prefs.export.tiffBitDepth",
    "prefs.export.pngBitDepth",
    "prefs.export.quality",
    "prefs.export.resolution",
    "prefs.export.colourSpace",
    "prefs.export.metadata",
    "prefs.export.location",
    "prefs.export.zip",
    "prefs.export.ifExists",
  ],
  Shortcuts: [
    "settings.singleKeyShortcuts",
  ],
  Extensions: [
    "prefs.extensions.topic",
    "prefs.extensions.checkUpdates",
    "prefs.extensions.autoUpdate",
    "prefs.extensions.onlyVerified",
    "prefs.extensions.workspaceSwap",
    "prefs.extensions.workspaceScope",
    "prefs.extensions.manage",
  ],
  Updates: [
    "prefs.updates.checkOnStartup",
    "prefs.updates.channel",
    "prefs.updates.manualCheck",
    "prefs.updates.history",
  ],
  About: [
    "prefs.about.project",
    "prefs.about.releaseNotes",
    "prefs.about.feedback",
    "prefs.about.legal",
  ],
};
