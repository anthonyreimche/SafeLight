// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Extension host: builds the SafelightAPI handed to every extension (built-in
// and external) and boots the whole system. Called once from main.tsx before
// the first render.

import * as React from "react";
import { createPortal } from "react-dom";
import { create } from "zustand";
import { useShallow } from "zustand/react/shallow";
import type { SafelightAPI } from "./types";
import {
  clearableGridFilterNarrows,
  collectPresetStages,
  describePresetBag,
  usePresetImporters,
  useRegistry,
  registerCatalogHooks,
  registerExportProcessor,
  registerFilenameTemplate,
  registerGridFilter,
  registerGridMenuItem,
  unregisterGridMenuItem,
  registerLayout,
  registerLibraryGrouping,
  registerLibrarySort,
  registerThumbnailBadge,
  unregisterThumbnailBadge,
  registerThumbnailFinisher,
  unregisterThumbnailFinisher,
  registerModule,
  registerPanel,
  registerPanelHeaderAccessory,
  registerPipeline,
  registerPresetImporter,
  registerProcessingStage,
  unregisterProcessingStage,
  mayWriteStageTexture,
  registerSettings,
  registerSlot,
  unregisterSlot,
  registerSliderIcon,
  registerStylesheet,
  unregisterStylesheet,
  registerTheme,
  registerTopBarButton,
  registerWindow,
  registerLayoutMenu,
  unregisterLayoutMenu,
  unregisterPanel,
  unregisterTopBarButton,
  unregisterWindow,
  openWindow,
  closeWindow,
  toggleWindow,
} from "./registry";
import { isWindowOpen, useWindowOpen } from "./window-store";
import { initStylesheets } from "./stylesheets";
import { initStagePrewarm, prewarmExtension } from "./dock/prewarm";
import {
  applyPipeline,
  effectivePipelineId,
  initPipelines,
  transformParamKeys,
  transformPresetField,
  usePipelineStore,
} from "./pipelines";
import {
  dropStageTextureVariants,
  getRenderBridge,
  prepareStageVariant,
  setStageTexture,
  setStageTextureProvider,
  stageTextureProviderOwner,
} from "@/rendering/render-bridge";
import { variantTextureKey } from "@/rendering/webgl/stage-texture-variant";
import {
  getExtSetting,
  initExtSettings,
  onExtSettingChange,
  setExtSetting,
} from "./ext-settings";
import {
  getBinding,
  initKeybindings,
  listBindings,
  matchesAction,
  registerExtensionAction,
  unregisterExtensionAction,
  useKeybindings,
} from "@/state/keybindings-store";
import {
  applyDockLayout,
  captureModuleLayout,
  deleteUserLayout,
  duplicateUserLayout,
  initDockLayouts,
  moduleShowsLayout,
  recordWorkspaceVersions,
  saveUserLayout,
  setPanelCollapsed,
  showModuleLayout,
  useUserLayouts,
  toggleDockPanel,
  useDockPlacement,
  useDockStore,
  useLayoutStore,
} from "./dock";
import { useVisiblePhotos } from "@/modules/library/photo-navigation";
import { usePhotoActions } from "@/modules/library/photo-actions";
import {
  FOCUS_KEYWORD_INPUT_EVENT,
  removeFromCatalog,
  useCullingShortcuts,
} from "@/modules/library/use-culling-shortcuts";
import { LibraryListRow } from "@/modules/library/LibraryListRow";
import { applyTheme, initThemes, useThemeStore } from "./themes";
import {
  captureDevelopFloatFrame,
  developMaskInputKey,
  captureDevelopFrame,
  captureDevelopRegion,
  readDevelopSource,
  readDevelopSourceSample,
  renderDevelopPhotoFloatFrame,
  renderDevelopPhotoFrame,
  useDevelopOverlay,
} from "./develop-host";
import { MaskScopeProvider, useMaskScope, useParamScope } from "@/modules/develop/mask-scope";
import { showMaskCoverage } from "@/modules/develop/mask-coverage-view";
import { ownStageValues, setStageViewValues } from "@/modules/develop/stage-view-values";
import { brushTips, registerBrushTip, unregisterBrushTip, useBrushTips } from "@/rendering/brush-tip-registry";
import {
  maskComponentKinds,
  maskRasterChannels,
  refreshMaskCoverage,
  registerMaskComponentKind,
  unregisterMaskComponentKind,
  useMaskComponentKinds,
} from "@/rendering/mask-component-kinds";
import { BRUSH_ACTIONS, BRUSH_DEFAULTS, lineDabs, shouldStamp, stepBrush, tipDabs, tipSpacing } from "@/modules/develop/brush";
import { strokeDabs, withPressure } from "@/modules/develop/brush-pressure";
import { BRUSH_EDGE_DEFAULTS, edgeStencil } from "@/modules/develop/edge-stencil";
import { BrushCursor } from "@/modules/develop/BrushCursor";
import { BrushControls } from "@/modules/develop/BrushControls";
import { BrushMaskTint } from "@/modules/develop/BrushMaskTint";
import { BrushTipPicker } from "@/modules/develop/BrushTipPicker";
import { brushTipThumbnail } from "@/modules/develop/brush-tip-thumbnail";
import { HandleDot, HandleLabel, HandleLine, HandleRing, HandleShape } from "@/modules/develop/OverlayHandles";
import { createWheelSteps } from "@/ui/wheel-steps";
import { frameLocalPoint } from "@/ui/frame-point";
import { trackGradients } from "@/ui/track-gradients";
import { pluginFileUrl } from "./plugin-url";
import {
  extensionLanguage,
  extensionTranslate,
  onExtensionLanguageChange,
  useExtensionLanguage,
  useExtensionT,
} from "@/i18n/extension-messages";
import { inputProfileOwner, invalidateInputProfiles, registerInputProfiles } from "@/catalog/input-profiles";
import { setInputProfiles, watchInputProfiles } from "@/state/input-profile-redraw";
import { useMaskPanels } from "@/modules/develop/mask-panels";
import { usePanelSwitch } from "@/modules/develop/panel-switch";
import { PanelSwitchBody, PanelSwitchButton } from "@/modules/develop/PanelSwitchControls";
import {
  exportStatus,
  getDefaultExportSettings,
  proPhotoAt8Bit,
  renderPhotosToBlobs,
} from "@/modules/export/export-image";
import { getLocalPhotoData, getPhotoData, putLocalPhotoData, putPhotoData } from "@/state/photo-blob-store";
import { readEmbeddedPreview } from "@/catalog/embedded-preview";
import { applyBagPatch } from "@/catalog/stored-edit";
import { applyParamPatches, settledLook } from "@/catalog/param-patches";
import { watchReturnedParts } from "@/state/drawn-without";
import { refreshStoredThumbnails } from "@/state/edited-thumbnail";
import { requestThumbnail } from "@/state/thumbnail-loader";
import {
  createFolder,
  deleteFolder,
  exportPhotoData,
  moveFolder,
  movePhotos,
  renameFolder,
  renamePhoto,
} from "@/project/folder-ops";
import { fileInfo, nativePathOf, pickDirectoryHandle, revealNativePath } from "@/project/native-fs";
import { confirmAndDeleteFromDisk, diskTrashAvailable } from "@/modules/library/delete-from-disk";
import { useProjectStore } from "@/project/project-store";
import { isEditState } from "@/project/edit-files";
import { folderHolds, isPlainObject } from "@/project/fs";
import { settleSelectedPhoto } from "@/modules/library/import-photos";
import { importFiles, importInPlace } from "@/modules/library/import-files";
import { makeOfflineCopies, offlineCopies, removeEveryOfflineCopy, removeOfflineCopies } from "@/modules/library/offline-copies";
import { PHOTO_DRAG } from "@/modules/library/photo-drag";
import { selectByClick } from "@/modules/library/select-by-click";
import { isFilterActive, RATING_OP_SYMBOLS } from "@/modules/library/visible-photos";
import { readMetadata } from "@/modules/library/read-metadata";
import { useWelcomeStage } from "@/modules/welcome/stage-context";
import { isRawName, isSupportedName } from "@/catalog/photo-names";
import { fileFormat } from "@/catalog/decoder-formats";
import { onMemoryCards, useMemoryCards } from "@/project/memory-cards";
import { expandName, renderFolder, renderName, unknownTokens } from "@/catalog/naming";
import { t } from "@/i18n";
import { nameTokensIn } from "@/i18n/name-tokens";
import { librarySourcesAPI } from "./library-sources-api";
import { registerFileType, unregisterFileType } from "@/catalog/file-types";
import { registerImageDecoder, unregisterImageDecoder, useDecoders } from "@/catalog/image-decoders";
import { keptDirectoriesAPI } from "./kept-directories";
import { networkAPI } from "./network";
import { secretsAPI } from "./secrets";
import { socketsAPI } from "./sockets";
import { commandsAPI } from "./commands";
import { exportPhotosFor, onExport } from "./finished-runs";
import { programsAPI } from "./programs";
import { gitAPI } from "./git";
import { mayUseGit } from "./git-permission";
import { registerHistorySection } from "@/git/sections";
import { historyHooks } from "@/git/hooks";
import { layersAPI } from "./layers";
import { removeLocalPhotoDataFromHistory } from "@/git/local-data";
import { exportPreset, importPresetFile, pickPresetFile, presetPickerAccept } from "@/modules/develop/preset-io";
import { readRange, saveBytes, saveText } from "./api/files";
import { presetFields, summarizePreset } from "@/modules/develop/preset-summary";
import { loadSavedEdit } from "@/catalog/edit-params";
import { normalizeParams, usesOlderProcessing } from "@/catalog/types";
import { renderPhotoHistogram } from "@/rendering/thumbnail-renderer";
import { BLEND_MODES } from "@/rendering/blend-modes";
import { CAPTURE_POINTS } from "@/rendering/float-frame";
import { onBroadcast } from "@/state/broadcast";
import {
  activateAccessibility,
  deactivateAccessibility,
  useKeyboardCanvasEditing,
  restoreAccessibility,
  settleAccessibility,
} from "@/state/accessibility";
import { useTitleBarOverlay } from "@/ui/window-chrome";
import { readAppVersion, readWebGLInfo } from "@/diagnostics/environment";
import { imageModelsAPI } from "./image-models";
import { initDevFolder, teardownDevFolder } from "./devtools/dev-folder";
import { DevFolderControls } from "./devtools/DevFolderControls";
import { devtoolsExtensions } from "./devtools/extension-status";
import { devtoolsRender } from "@/rendering/render-bridge/devtools-render";
import {
  PIPELINE_VERSIONS,
  useOpenProcessVersion,
  usePipelineRows,
  usePipelineScreen,
} from "./pipeline-inspect";
import { useExtStoreUI } from "./store-ui";
import {
  contributionToSpec,
  registerCursor,
  setCanvasCursor,
  resolveCursorCss,
  CURSOR_LABELS,
} from "@/state/cursor-store";
import { uiKit } from "./ui-kit";
import { colourFieldFor, sampleCapture } from "./colour-field-host";
import { getAllDescriptors, getParamDescriptor } from "./param-registry";
import { formatParamValue } from "./param-display";
import { captureTimeMs, shutterSeconds } from "@/catalog/exif";
import {
  listAdjustments,
  getAdjustment,
  setAdjustment,
} from "@/state/develop-adjustments";
import {
  checkAllExtensionUpdates,
  EXT_UPDATE_POLL_MS,
  initEnablement,
  loadBuiltins,
  loadExternalPlugins,
  useExternalPluginsSettled,
} from "./loader";
import { initPinSync } from "./pins";
import { provideScopedAPI } from "./instance";
import { guardCallback, trackSubscription } from "./guard";
import { groupMetadataUndo } from "@/state/metadata-undo";
import { ensureCoreModules, startEssentialsMigration } from "./essentials-migration";
import { DEVTOOLS_EXTENSION_ID } from "./official-extensions";
import { windowRole } from "@/diagnostics/environment";
import { initNativeLanguage } from "@/i18n/native-language";
import { initSettingsMirror } from "@/state/settings-mirror";
import { initVariables, variableRegistry } from "./variables-host";
import { Panel } from "@/ui/components/Panel";
import { Slider } from "@/ui/components/Slider";
import { Histogram } from "@/ui/components/Histogram";
import { CurveEditor } from "@/ui/components/CurveEditor";
import { NodeCurveEditor } from "@/ui/components/NodeCurveEditor";
import { BandCurveEditor } from "@/ui/components/BandCurveEditor";
import { MarkerStrip } from "@/ui/components/MarkerStrip";
import { ColourWheel } from "@/ui/components/ColourWheel";
import { ColourPlane } from "@/ui/components/ColourPlane";
import { Rating } from "@/ui/components/Rating";
import { Thumbnail } from "@/ui/components/Thumbnail";
import { ContextMenu } from "@/ui/components/ContextMenu";
import { ScaleStepper } from "@/ui/components/ScaleStepper";
import { ResolutionControl } from "@/modules/export/ResolutionControl";
import { alertDialog, choiceDialog, confirmDialog } from "@/ui/components/ConfirmDialog";
import { Dialog } from "@/ui/components/Dialog";
import { Popover } from "@/ui/components/Popover";
import { CanvasNotice } from "@/ui/components/CanvasNotice";
import { MenuItem, MenuLabel, MenuNameField, MenuSeparator } from "@/ui/components/Menu";
import { openExtensionDialog, type DialogContentProps } from "./dialog-host";
import { pushEscapeHandler } from "@/ui/escape-stack";
import { VirtualGrid } from "@/ui/components/VirtualGrid";
import { ZoomControls } from "@/ui/ZoomControls";
import { SurroundControl } from "@/ui/SurroundControl";
import { DisplayTransformControl } from "@/ui/DisplayTransformControl";
import { PhotoMetadataControl } from "@/ui/PhotoMetadataControl";
import { ProcessingUpdateControl } from "@/modules/develop/ProcessingUpdateControl";
import { DevelopStage } from "@/modules/develop/DevelopStage";
import { AssessmentToggle, ProofToggle } from "@/modules/develop/view-toggles";
import { setPickDrag, usePickDragStore } from "@/modules/develop/pick-drag";
import { setCanvasTool, useCanvasToolStore } from "@/modules/develop/canvas-tool";
import { setActionClaim } from "@/modules/develop/action-claim";
import { initShortcutTrust } from "./shortcut-trust";
import { setAreaPick } from "@/modules/develop/AreaPickOverlay";
import { onSourcePixels, sourcePixels } from "@/rendering/source-pixels";
import { probeCanvas, shownColour } from "@/modules/develop/canvas-probe";
import { autoAdjust } from "@/hooks/use-auto-adjust";
import { autoAdjustPhoto } from "@/state/photo-auto-adjust";
import { maxCropForTransform } from "@/rendering/crop-fit";
import { DEVELOP_LABELS, WHITE_BALANCE_MODEL, developControls, geometryFor } from "./core-models";
import { CURVE_MATHS } from "./curve-maths";
import { STAGE_PASSES } from "./stage-passes";
import { developStoreFor } from "./api/develop-store-for";
import { scopeCommittingAs } from "./api/scope-committing-as";
import { switchPanelsOff } from "@/modules/develop/panel-bypass";
import {
  chooseHistorySource,
  useChosenHistorySource,
  useHistorySources,
  useLocalHistory,
} from "@/state/history-choice";
import { PickerIcon } from "@/ui/components/PickerIcon";
import { AutoButton } from "@/ui/components/AutoButton";
import { ThumbnailBadge } from "@/ui/components/ThumbnailBadge";
import { ShortcutField } from "@/ui/components/ShortcutField";
import { LayoutExtensionsEditor } from "@/ui/components/LayoutExtensionsEditor";
import { WorkspaceLockEditor } from "@/ui/components/WorkspaceLockEditor";
import { initWorkspaceLock, pruneKeptVersions } from "@/workspace/apply";
import { connectGitHistory } from "@/workspace/lock-api";
import { storeWorkspaceExtensionFile, workspaceExtensionFile } from "@/workspace/archive";
import { Slot } from "./Slot";
import { useActivePhoto } from "@/state/use-active-photo";
import { photoDisplayName } from "@/catalog/copy-name";
import { stackOf } from "@/catalog/stacks";
import { editedAt, useEditedAt } from "@/catalog/edit-times";
import { contentsRevision } from "@/catalog/file-revision";
import { openExtensions } from "@/ui/components/extensions-dialog-store";
import { commitsAs, openingAnotherPhoto, useDevelopStore } from "@/state/develop-store";
import { useCatalogStore } from "@/state/catalog-store";
import { catalogStorage } from "@/catalog/storage";
import { GRID_SIZE_MAX, GRID_SIZE_MIN, GRID_SIZE_STEP, useUIStore } from "@/state/ui-store";
import { detachedModule, goToModule, shownModule, useShownModule } from "@/state/detach";
import { targetPhotoIds, useTargetPhotos } from "@/state/target-photos";
import { notify } from "@/state/notification-store";
import { initSettings, updateSettingsFromExtension, useSettings } from "@/state/settings-store";
import { initDisplayProfile } from "@/rendering/display-profile-store";
import { initPresets, usePresetsStore } from "@/state/presets-store";
import {
  openPreferences,
  closePreferences,
  togglePreferences,
} from "@/ui/preferences/preferences-store";
import {
  Field,
  OptionRow,
  ToggleField,
  useFieldVisible,
} from "@/ui/preferences/fields";

type DevtoolsAPI = NonNullable<SafelightAPI["devtools"]>;

function nativeDetails(): DevtoolsAPI["native"] {
  const native = window.safelightNative;
  if (!native) return undefined;
  return {
    platform: native.platform,
    versions: native.versions,
    gpuInfo: native.diagnostics?.gpuInfo,
    metrics: native.diagnostics?.metrics,
  };
}

/** Handed to Developer Tools only. window.safelight is the "host" API every
 *  extension can reach, so the host goes without it too. */
function devtoolsAPI(): DevtoolsAPI {
  const variables = variableRegistry();
  return {
    devFolder: { init: initDevFolder, teardown: teardownDevFolder, Controls: DevFolderControls },
    pipeline: {
      versions: PIPELINE_VERSIONS,
      useOpenVersion: useOpenProcessVersion,
      useRows: usePipelineRows,
      useScreen: usePipelineScreen,
    },
    variables: {
      inspect: variables.inspect,
      subscribeChanges: variables.subscribeChanges,
      changeCount: variables.changeCount,
      windowName: variables.windowName,
    },
    webglInfo: readWebGLInfo,
    appVersion: readAppVersion,
    electron: window.safelightNative?.devtools,
    native: nativeDetails(),
    extensions: devtoolsExtensions,
    render: devtoolsRender,
  };
}

const PHOTO_TEXT_FIELDS = ["id", "filename", "relPath", "folder"] as const;
const PHOTO_NUMBER_FIELDS = ["width", "height", "rating", "rotation"] as const;

/** Why `photos` can't go into the catalogue, or null when they can. The store
 *  writes records to storage before it shows them, so a malformed one would
 *  stay stored and one reusing an id would overwrite that photo's record. */
function catalogPhotoError(photos: unknown): string | null {
  if (!Array.isArray(photos)) return "not a list of photo records";
  const taken = new Set(useCatalogStore.getState().photos.map((p) => p.id));
  const batch = new Set<string>();
  for (const [i, p] of photos.entries()) {
    const invalid = `photo ${i} is not a valid record; it needs`;
    if (!isPlainObject(p)) return `${invalid} to be an object`;
    const text = PHOTO_TEXT_FIELDS.find((k) => typeof p[k] !== "string");
    if (text) return `${invalid} a string ${text}`;
    const number = PHOTO_NUMBER_FIELDS.find((k) => !Number.isFinite(p[k]));
    if (number) return `${invalid} a finite number ${number}`;
    if (!Array.isArray(p.keywords)) return `${invalid} a keywords list`;
    if (!isPlainObject(p.exif)) return `${invalid} an exif object`;
    const id = String(p.id);
    if (taken.has(id)) return `photo id "${id}" is already in the catalogue`;
    if (batch.has(id)) return `photo id "${id}" appears twice`;
    batch.add(id);
  }
  return null;
}

/** Every register* call made through a scoped API is tagged with the
 *  extension's id, so uninstalling can sweep all of its contributions. */
/** Whether `extensionId` provides stage texture `plain`: only it may stop the
 *  provider or drop its variants, whether or not a stage holds the key now. */
function providesStageTexture(extensionId: string, plain: string): boolean {
  const owner = stageTextureProviderOwner(plain);
  if (owner === extensionId) return true;
  if (owner) console.warn(`[extensions] ${extensionId}: "${plain}" is provided by ${owner}; ignored`);
  return false;
}

export function makeScopedAPI(
  extensionId: string,
  extensionVersion?: string,
  folder: string = extensionId,
): SafelightAPI {
  return {
    version: 1,
    extensionId,
    react: React,
    assetUrl: (path) => pluginFileUrl(location.origin, folder, path, extensionVersion),
    registerPanel: (c) => registerPanel(extensionId, c),
    unregisterPanel: (id) => {
      if (unregisterPanel(extensionId, id)) useDevelopStore.getState().setPanelBypass(id, false);
    },
    registerTheme: (c) => registerTheme(extensionId, c),
    registerLayout: (c) => registerLayout(extensionId, c),
    registerModule: (c) => registerModule(extensionId, c),
    registerSliderIcon: (c) => registerSliderIcon(extensionId, c),
    registerPipeline: (c) => registerPipeline(extensionId, c),
    registerProcessingStage: (c) => registerProcessingStage(extensionId, c),
    unregisterProcessingStage: (id) => unregisterProcessingStage(extensionId, id),
    setStageTexture: (stageId, key, tex, variant) => {
      const plain = `${stageId}.${key}`;
      const qualifiedKey = variant === undefined ? plain : variantTextureKey(plain, variant);
      if (qualifiedKey === null) {
        console.warn(`[extensions] ${extensionId}: texture variant "${variant}" of "${plain}" isn't 1 to 64 letters, digits, - or _; setStageTexture ignored`);
        return;
      }
      if (mayWriteStageTexture(extensionId, qualifiedKey, tex === null)) setStageTexture(qualifiedKey, tex);
    },
    setStageTextureProvider: (stageId, key, provide, options) => {
      const plain = `${stageId}.${key}`;
      if (provide ? mayWriteStageTexture(extensionId, plain, false) : providesStageTexture(extensionId, plain))
        setStageTextureProvider(plain, extensionId, provide, options);
    },
    dropStageTextureVariants: (stageId, key, variant) => {
      const plain = `${stageId}.${key}`;
      if (providesStageTexture(extensionId, plain)) dropStageTextureVariants(plain, variant);
    },
    prepareStageTextureVariant: async (stageId, key, variant) => {
      const plain = `${stageId}.${key}`;
      if (!mayWriteStageTexture(extensionId, plain, false)) throw new Error(`"${plain}" isn't a stage texture of ${extensionId}`);
      await prepareStageVariant(plain, variant);
    },
    registerKeybinding: (c) => registerExtensionAction(extensionId, c),
    unregisterKeybinding: (id) => unregisterExtensionAction(extensionId, id),
    registerLayoutMenu: (c) => registerLayoutMenu(extensionId, c),
    unregisterLayoutMenu: (id) => unregisterLayoutMenu(extensionId, id),
    registerSettings: (c) => registerSettings(extensionId, c),
    registerExportProcessor: (c) => registerExportProcessor(extensionId, c),
    registerFilenameTemplate: (c) => registerFilenameTemplate(extensionId, c),
    registerCatalogHooks: (c) => registerCatalogHooks(extensionId, c),
    registerPresetImporter: (c) => registerPresetImporter(extensionId, c),
    registerGridFilter: (c) => registerGridFilter(extensionId, c),
    registerSlot: (c) => registerSlot(extensionId, c),
    unregisterSlot: (id) => unregisterSlot(extensionId, id),
    registerPanelHeaderAccessory: (c) =>
      registerPanelHeaderAccessory(extensionId, c),
    registerCursor: (c) => registerCursor(extensionId, c),
    registerLibrarySort: (c) => registerLibrarySort(extensionId, c),
    registerLibraryGrouping: (c) => registerLibraryGrouping(extensionId, c),
    registerThumbnailBadge: (c) => registerThumbnailBadge(extensionId, c),
    registerHistorySection: trackSubscription(extensionId, (section: Parameters<typeof registerHistorySection>[1]) =>
      registerHistorySection(extensionId, section),
    ),
    unregisterThumbnailBadge: (id) => unregisterThumbnailBadge(extensionId, id),
    registerThumbnailFinisher: (c) => registerThumbnailFinisher(extensionId, c),
    unregisterThumbnailFinisher: (id) => unregisterThumbnailFinisher(extensionId, id),
    registerGridMenuItem: (c) => registerGridMenuItem(extensionId, c),
    unregisterGridMenuItem: (id) => unregisterGridMenuItem(extensionId, id),
    registerStylesheet: (c) => registerStylesheet(extensionId, c),
    unregisterStylesheet: (id) => unregisterStylesheet(extensionId, id),
    registerTopBarButton: (c) => registerTopBarButton(extensionId, c),
    unregisterTopBarButton: (id) => unregisterTopBarButton(extensionId, id),
    registerWindow: (c) => registerWindow(extensionId, c),
    unregisterWindow: (id) => unregisterWindow(extensionId, id),
    windows: {
      open: (id) => openWindow(extensionId, id),
      close: (id) => closeWindow(extensionId, id),
      toggle: (id) => toggleWindow(extensionId, id),
      isOpen: isWindowOpen,
      useOpen: useWindowOpen,
    },
    settings: {
      get: (key, fallback) => getExtSetting(extensionId, key, fallback),
      set: (key, value) => setExtSetting(extensionId, key, value),
      onChange: trackSubscription(
        extensionId,
        (cb: (key: string, value: unknown) => void) => onExtSettingChange(extensionId, cb),
      ),
    },
    i18n: {
      t: (key, values) => extensionTranslate(extensionId, key, values),
      useT: () => useExtensionT(extensionId),
      language: () => extensionLanguage(extensionId),
      useLanguage: () => useExtensionLanguage(extensionId),
      onChange: trackSubscription(extensionId, (listener: (language: string) => void) =>
        onExtensionLanguageChange(extensionId, listener),
      ),
    },
    components: {
      Panel,
      Slider,
      MarkerStrip,
      Histogram,
      CurveEditor,
      NodeCurveEditor,
      BandCurveEditor,
      ColourWheel,
      ColourPlane,
      Rating,
      Thumbnail,
      PhotoListRow: LibraryListRow,
      ContextMenu,
      ScaleStepper,
      ResolutionControl,
      Slot,
      MaskScope: MaskScopeProvider,
      PanelSwitchButton,
      PanelSwitchBody,
      VirtualGrid,
      DevelopCanvas: DevelopStage,
      ZoomControls,
      SurroundControl,
      DisplayTransformControl,
      PhotoMetadataControl,
      ProcessingUpdateControl,
      ProofToggle,
      AssessmentToggle,
      PickerIcon,
      AutoButton,
      ThumbnailBadge,
      ShortcutField,
      LayoutExtensionsEditor,
      WorkspaceLockEditor,
      Dialog,
      Popover,
      CanvasNotice,
      MenuItem,
      MenuLabel,
      MenuSeparator,
      MenuNameField,
    },
    ui: {
      ...uiKit,
      ColourField: colourFieldFor(extensionId),
      gradients: trackGradients,
      confirmDialog,
      choiceDialog,
      alertDialog,
      openDialog: (component: React.ComponentType<DialogContentProps>) =>
        openExtensionDialog(extensionId, component),
      onEscape: (handler) =>
        pushEscapeHandler(() => {
          try {
            handler();
          } catch (err) {
            console.warn(`[extensions] ${extensionId}: its Escape handler threw:`, err);
          }
        }),
      notify: (notice) => notify(extensionId, notice),
    },
    reactDom: { createPortal },
    stores: {
      useDevelopStore: developStoreFor(extensionId),
      useCatalogStore,
      useUIStore,
      useSettings,
      usePresetsStore,
      useKeybindings,
      useThemeStore,
      useLayoutStore,
      usePipelineStore,
      useProjectStore,
      /** For plugins that need their own state. */
      create,
    },
    registry: { use: (selector) => useRegistry(selector) },
    appSettings: { update: updateSettingsFromExtension },
    params: {
      list: () => Array.from(getAllDescriptors().values()),
      get: (qualifiedKey) => getParamDescriptor(qualifiedKey),
      format: (qualifiedKey, value, options) => formatParamValue(getParamDescriptor(qualifiedKey), value, options),
    },
    dock: {
      togglePanel: toggleDockPanel,
      usePanelPlacement: useDockPlacement,
      isPanelOpen: (id) => useDockStore.getState().open.includes(id),
      setPanelCollapsed,
    },
    themes: { apply: applyTheme },
    layouts: {
      apply: applyDockLayout,
      capture: captureModuleLayout,
      shows: moduleShowsLayout,
      show: showModuleLayout,
      saved: {
        list: () => Object.values(useUserLayouts.getState().layouts),
        use: () => useUserLayouts(useShallow((s) => Object.values(s.layouts))),
        save: saveUserLayout,
        remove: deleteUserLayout,
        duplicate: duplicateUserLayout,
        recordVersions: recordWorkspaceVersions,
        extensionFile: workspaceExtensionFile,
        storeExtensionFile: storeWorkspaceExtensionFile,
        onChange: trackSubscription(extensionId, (listener: () => void) =>
          useUserLayouts.subscribe((s, prev) => {
            if (s.layouts !== prev.layouts) listener();
          }),
        ),
      },
    },
    pipelines: { apply: applyPipeline, effectiveId: effectivePipelineId, paramKeys: transformParamKeys },
    preferences: {
      open: openPreferences,
      close: closePreferences,
      toggle: togglePreferences,
      fields: { Field, ToggleField, OptionRow, useFieldVisible },
    },
    navigation: { goTo: goToModule, current: shownModule, useCurrent: useShownModule, ownModule: detachedModule },
    keybindings: { getBinding, list: () => listBindings(), matches: matchesAction },
    cursors: { labels: CURSOR_LABELS, resolve: (token) => resolveCursorCss(token) },
    develop: {
      useDevelopOverlay,
      useMaskScope: () => scopeCommittingAs(extensionId, useMaskScope()),
      useParamScope: () => scopeCommittingAs(extensionId, useParamScope()),
      switchPanelsOff: (edit, panelIds) =>
        switchPanelsOff(edit, panelIds, useDevelopStore.getState().asShotTemperature),
      useLocalHistory,
      useHistorySources,
      useChosenHistorySource,
      chooseHistorySource,
      captureFrame: captureDevelopFrame,
      captureFloatFrame: captureDevelopFloatFrame,
      capturePoints: CAPTURE_POINTS,
      blendModes: BLEND_MODES,
      captureRegion: captureDevelopRegion,
      renderPhotoFrame: (photoId, params, paramBag, options) =>
        renderDevelopPhotoFrame(photoId, params, paramBag, { ...options, startedBy: extensionId }),
      renderPhotoFloatFrame: (photoId, params, options) =>
        renderDevelopPhotoFloatFrame(photoId, params, { ...options, startedBy: extensionId }),
      readSourceSample: readDevelopSourceSample,
      readSource: readDevelopSource,
      setCanvasCursor: (cursor, opts) =>
        setCanvasCursor(
          extensionId,
          cursor == null || typeof cursor === "string"
            ? cursor
            : contributionToSpec(cursor),
          opts,
        ),
      putPhotoData: (key, data, photoId) => putPhotoData(`${extensionId}.${key}`, data, photoId),
      putLocalPhotoData: (key, data, photoId) => putLocalPhotoData(`${extensionId}.${key}`, data, photoId),
      removeLocalPhotoDataFromHistory: (key) => removeLocalPhotoDataFromHistory(extensionId, key),
      setPickDrag: (tool) => setPickDrag(extensionId, tool),
      usePickDragHeld: () => usePickDragStore((s) => s.held?.owner === extensionId),
      setCanvasTool: (tool) => setCanvasTool(extensionId, tool),
      readDevelopedPixels: (edge) => getRenderBridge().readDevelopedPixels(edge),
      sourcePixels,
      onSourcePixels: trackSubscription(extensionId, onSourcePixels),
      useCanvasToolHeld: () => useCanvasToolStore((s) => s.held?.owner === extensionId),
      setActionClaim: (claim) => setActionClaim(extensionId, claim),
      setAreaPick: (pick) => setAreaPick(extensionId, pick),
      probe: (point) => probeCanvas(point).then((rgb) => rgb && shownColour(rgb)),
      sampleView: (point, paramBag = {}) => sampleCapture(point, paramBag),
      probeMaskColour: (u, v) => getRenderBridge().probe(u, v, "mask"),
      showMaskCoverage,
      registerBrushTip: (tip) => registerBrushTip(extensionId, tip),
      unregisterBrushTip: (id) => unregisterBrushTip(extensionId, id),
      brushTips,
      useBrushTips,
      registerMaskComponentKind: (kind) => registerMaskComponentKind(extensionId, kind),
      unregisterMaskComponentKind: (name) => unregisterMaskComponentKind(extensionId, name),
      maskComponentKinds,
      useMaskComponentKinds,
      refreshMaskCoverage: (name) => refreshMaskCoverage(extensionId, name),
      maskRasterChannels,
      maskInputKey: developMaskInputKey,
      brush: {
        defaults: BRUSH_DEFAULTS,
        actions: BRUSH_ACTIONS,
        step: stepBrush,
        shouldStamp,
        lineDabs,
        tipSpacing,
        tipDabs,
        withPressure,
        strokeDabs,
        edgeDefaults: BRUSH_EDGE_DEFAULTS,
        edgeStencil,
      },
      BrushCursor,
      BrushMaskTint,
      BrushControls,
      BrushTipPicker,
      brushTipThumbnail,
      HandleDot,
      HandleLine,
      HandleRing,
      HandleShape,
      HandleLabel,
      createWheelSteps,
      framePoint: (el, clientX, clientY) => frameLocalPoint(el.getBoundingClientRect(), clientX, clientY),
      registerInputProfiles: (resolver) => registerInputProfiles(extensionId, resolver),
      invalidateInputProfiles: () => invalidateInputProfiles(extensionId),
      setViewValues: (values, options) =>
        setStageViewValues(
          extensionId,
          values && ownStageValues(extensionId, values, Object.values(useRegistry.getState().processingStages)),
          options?.maskId ?? null,
        ),
      prewarmStages: () => prewarmExtension(extensionId),
      useMaskPanels,
      usePanelSwitch,
      useOlderProcessing: () => useDevelopStore((s) => usesOlderProcessing(s.params)),
      autoAdjust: {
        whiteBalance: () => commitsAs(extensionId, autoAdjust.whiteBalance),
        whiteBalanceAt: (point) => commitsAs(extensionId, () => autoAdjust.whiteBalanceAt(point)),
        tone: () => commitsAs(extensionId, autoAdjust.tone),
        forPhoto: (photoId, options) => autoAdjustPhoto(photoId, { ...options, startedBy: extensionId }),
      },
      getPhotoData: (key, photoId) => getPhotoData(`${extensionId}.${key}`, photoId),
      getLocalPhotoData: (key, photoId) => getLocalPhotoData(`${extensionId}.${key}`, photoId),
      adjustments: {
        list: () => listAdjustments(),
        get: getAdjustment,
        set: setAdjustment,
      },
      normalizeParams,
      whiteBalance: WHITE_BALANCE_MODEL,
      controls: developControls,
      geometry: geometryFor,
      maxCropForTransform,
      labels: DEVELOP_LABELS,
      curves: CURVE_MATHS,
      passes: STAGE_PASSES,
    },
    layers: layersAPI(extensionId),
    export: {
      getDefaultSettings: () => getDefaultExportSettings(),
      // Merge the caller's overrides over the persisted defaults, so a caller
      // can pass just { format, longEdge, quality } and inherit the rest. A PNG
      // is 8-bit unless the caller asks: the user's PNG default is for their own
      // exports, and a headless render that decodes the file back to 8 bits would
      // only pay for the slow, large 16-bit path.
      renderPhotos: (photos, settings, onProgress, options) =>
        renderPhotosToBlobs(
          photos,
          { ...getDefaultExportSettings(), pngBitDepth: 8, ...(settings ?? {}) },
          onProgress,
          { ...options, startedBy: extensionId },
        ),
      exportPhotos: exportPhotosFor(extensionId),
      onExport: onExport(extensionId),
      proPhotoAt8Bit,
      describeResult: exportStatus,
    },
    catalog: {
      addPhotos: async (photos, opts) => {
        const error = catalogPhotoError(photos);
        if (error) throw new Error(`addPhotos: ${error}`);
        await useCatalogStore.getState().addPhotos(photos, opts);
      },
      getEditState: (photoId) =>
        catalogStorage()
          .getEditState(photoId)
          .then((e) => e ?? null),
      putEditState: async (editState) => {
        if (!isEditState(editState))
          throw new Error(
            "putEditState: not a valid edit state; it needs a photoId, a currentIndex and a stack of snapshots that are objects",
          );
        const stored = catalogStorage().putEditState(editState);
        // Develop's next commit writes back the history it holds, which would drop
        // this edit, so the photo open there reloads from the catalogue. The storage
        // holds the edit once the call returns, so that is now, not after the save.
        const develop = useDevelopStore.getState();
        const reloaded =
          develop.photoId === editState.photoId &&
          !openingAnotherPhoto() &&
          develop.loadEdit(editState.photoId, develop.asShotTemperature);
        await Promise.all([stored, reloaded]);
        refreshStoredThumbnails([editState.photoId]);
      },
      applyBagPatch: (photoId, patch, label) => applyBagPatch(photoId, patch, label, extensionId),
      getLook: (photoId) => settledLook(photoId),
      applyParamPatches: (patches, label) => applyParamPatches(patches, label, extensionId),
      renamePhoto: (photoId, newBaseName) => renamePhoto(photoId, newBaseName),
      useVisiblePhotos,
      usePhotoActions,
      selectByClick: (id, e, orderedIds) => selectByClick(useCatalogStore.getState(), id, e, orderedIds),
      useCullingShortcuts,
      removeFromCatalog,
      requestThumbnail,
      readPreview: async (photoId) =>
        (await catalogStorage().readPreview?.(photoId, { hold: false })) ?? null,
      embeddedPreview: (photoId) =>
        readEmbeddedPreview(useCatalogStore.getState().photos.find((p) => p.id === photoId)),
      settleSelectedPhoto,
      renderHistogram: async (photo) => {
        const { params, paramBag } = await loadSavedEdit(photo.id, photo.exif.colorTemperature);
        return renderPhotoHistogram(photo, params, paramBag, undefined, extensionId);
      },
      useActivePhoto,
      targetIds: () => targetPhotoIds(useCatalogStore.getState()),
      useTargetPhotos,
      setStack: (ids, opts) => useCatalogStore.getState().setStack(ids, opts),
      clearStack: (ids) => useCatalogStore.getState().clearStack(ids),
      setInputProfile: async (ids, token) => {
        const owner = inputProfileOwner();
        if (owner !== extensionId) {
          throw new Error(
            owner
              ? `setInputProfile: ${owner} holds the input profile resolver, and only it may set tokens`
              : "setInputProfile: register an input profile resolver before setting tokens",
          );
        }
        if (!Array.isArray(ids)) throw new Error("setInputProfile: ids must be an array of photo ids");
        if (token !== null && typeof token !== "string") throw new Error("setInputProfile: the token must be a string or null");
        await setInputProfiles(ids, token);
      },
      beforeBatch: (label, ids) =>
        historyHooks.beforeBatch(String(label), Array.isArray(ids) ? ids.map(String) : []).catch(() => {}),
      groupUndo: (label, run, hooks) => {
        if (typeof label !== "string" || label.trim() === "") throw new Error("groupUndo: the label must be a non-empty string");
        if (typeof run !== "function") throw new Error("groupUndo: run must be a function");
        const guarded = (kind: "onUndo" | "onRedo") => {
          const hook = hooks?.[kind];
          return typeof hook === "function" ? guardCallback(extensionId, `undo group ${kind}`, hook, undefined, hooks) : undefined;
        };
        return groupMetadataUndo(label, run, { onUndo: guarded("onUndo"), onRedo: guarded("onRedo") });
      },
      stackOf: (id) => stackOf(useCatalogStore.getState().photos, id),
      contentsRevision,
      editedAt,
      useEditedAt,
      photoDisplayName,
      exportPhotoData,
      gridSize: { min: GRID_SIZE_MIN, max: GRID_SIZE_MAX, step: GRID_SIZE_STEP },
    },
    events: { onBroadcast: trackSubscription(extensionId, onBroadcast), FOCUS_KEYWORD_INPUT: FOCUS_KEYWORD_INPUT_EVENT },
    project: {
      createFolder,
      renameFolder,
      moveFolder,
      movePhotos,
      deleteFolder,
      pickDirectory: pickDirectoryHandle,
      ...keptDirectoriesAPI(extensionId),
      pathOf: nativePathOf,
      holds: folderHolds,
      fileInfo,
      reveal: revealNativePath,
      trashPhotos: confirmAndDeleteFromDisk,
      canTrashPhotos: diskTrashAvailable,
      keepOnThisComputer: () => useProjectStore.getState().keepOnThisComputer(),
      moveCatalogueToFolder: () => useProjectStore.getState().moveCatalogueToFolder(),
      isKeptOnThisComputer: () => useProjectStore.getState().keptOnThisComputer,
      useKeptOnThisComputer: () => useProjectStore((s) => s.keptOnThisComputer),
      isFolderAway: () => useProjectStore.getState().folderAway,
      useFolderAway: () => useProjectStore((s) => s.folderAway),
    },
    library: {
      importFiles,
      importInPlace,
      ...librarySourcesAPI(extensionId),
      offlineCopies: {
        make: makeOfflineCopies,
        list: offlineCopies,
        remove: removeOfflineCopies,
        removeEverywhere: removeEveryOfflineCopy,
      },
      registerDecoder: (decoder) => registerImageDecoder(extensionId, decoder),
      unregisterDecoder: (id) => unregisterImageDecoder(extensionId, id),
      useDecoders,
      registerFileType: (type) => registerFileType(extensionId, type),
      unregisterFileType: (id) => unregisterFileType(extensionId, id),
      readMetadata,
      isSupportedName,
      isRawName,
      fileFormat,
      captureTimeMs,
      shutterSeconds,
      useMemoryCards,
      onMemoryCards: trackSubscription(extensionId, onMemoryCards),
      photoDrag: PHOTO_DRAG,
      isFilterActive: (filter) =>
        isFilterActive(filter) || clearableGridFilterNarrows(useCatalogStore.getState().photos),
      ratingOpSymbols: RATING_OP_SYMBOLS,
    },
    naming: {
      // Read anew each time, in the language the app speaks now.
      get tokens() {
        return nameTokensIn(t);
      },
      render: renderName,
      renderFolder,
      expand: expandName,
      unknownTokens,
    },
    network: networkAPI(folder),
    imageModels: imageModelsAPI(extensionId, folder),
    // A kept version (#332) gets its own keychain entries, never those of the
    // installed copy, whatever the file it came from claims.
    secrets: secretsAPI(folder),
    sockets: socketsAPI(folder),
    programs: programsAPI(folder),
    files: { saveText, saveBytes, readRange },
    presets: {
      useImporters: usePresetImporters,
      describeBag: describePresetBag,
      summarize: summarizePreset,
      fields: (params, paramBag) =>
        presetFields(
          params,
          collectPresetStages(paramBag),
          transformPresetField(params.displayTransform, paramBag),
        ),
      exportFile: exportPreset,
      importFile: importPresetFile,
      pickFile: pickPresetFile,
      pickerAccept: presetPickerAccept,
    },
    extensions: {
      openStore: (category) => {
        if (category) useExtStoreUI.getState().openCategory(category);
        openExtensions();
      },
      useSettled: () => useExternalPluginsSettled((s) => s.settled),
    },
    accessibility: { activate: activateAccessibility, deactivate: deactivateAccessibility, useKeyboardCanvasEditing },
    titleBar: { useOverlay: useTitleBarOverlay },
    welcome: { useStage: useWelcomeStage },
    devtools: extensionId === DEVTOOLS_EXTENSION_ID ? devtoolsAPI() : undefined,
    git: mayUseGit(extensionId) ? gitFor(extensionId) : undefined,
    variables: variableRegistry().scoped(extensionId),
    commands: commandsAPI(extensionId),
  };
}

/** api.git for an extension, its change listener dropped when it stops. */
function gitFor(extensionId: string): NonNullable<SafelightAPI["git"]> {
  const git = gitAPI(extensionId);
  return {
    ...git,
    onChange: trackSubscription(extensionId, (cb: () => void) =>
      git.onChange(guardCallback(extensionId, "git onChange", cb, undefined)),
    ),
    onWillWriteBack: trackSubscription(extensionId, (cb: Parameters<typeof git.onWillWriteBack>[0]) => git.onWillWriteBack(cb)),
    onDidWriteBack: trackSubscription(extensionId, (cb: Parameters<typeof git.onDidWriteBack>[0]) => git.onDidWriteBack(cb)),
  };
}

let booted = false;

provideScopedAPI(makeScopedAPI);

export function initExtensionHost(): void {
  if (booted) return;
  booted = true;
  initVariables(); // before any extension registers, and before window.safelight below
  // Before anything reads the state it renames from the old built-in ids.
  const essentials = windowRole() === "main" ? startEssentialsMigration() : [];
  loadBuiltins(); // pre-installed extensions, minus any the user disabled
  // Before initThemes, as the built-in Accessibility extension did: the
  // installed one activates only after the theme is on screen.
  restoreAccessibility();
  window.safelight = makeScopedAPI("host");
  initSettings();
  initNativeLanguage();
  initDisplayProfile();
  initKeybindings();
  initShortcutTrust();
  initPresets();
  initExtSettings();
  initEnablement();
  initPinSync();
  initThemes();
  initStylesheets();
  initPipelines();
  initDockLayouts();
  initWorkspaceLock();
  connectGitHistory();
  initStagePrewarm();
  // One window redraws the edited thumbnails a resolver change leaves stale, and
  // those drawn without an extension that is back.
  if (windowRole() === "main") {
    watchInputProfiles();
    watchReturnedParts(refreshStoredThumbnails);
  }
  initSettingsMirror();
  // Load external plugins, then quietly check them for updates (and auto-update
  // if the user opted in). The check is gated on a setting and rate-limited.
  void loadExternalPlugins().then(() => {
    settleAccessibility();
    if (windowRole() === "main") void ensureCoreModules(essentials);
    if (windowRole() === "main") void pruneKeptVersions();
    void checkAllExtensionUpdates();
  });
  // Re-discover periodically so a version bumped while the app is left open is
  // noticed without a restart (force past the per-extension TTL).
  setInterval(() => void checkAllExtensionUpdates(true), EXT_UPDATE_POLL_MS);
}
