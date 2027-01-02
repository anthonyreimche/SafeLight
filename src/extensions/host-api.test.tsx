// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The API members the Essentials panels reach core through once they leave it
// (Edit History, Histogram, Presets, Folders, Library Filters, Keywords, Info,
// Export, Accessibility, Developer Tools). Each is core's own implementation,
// so the panels behave as they did built in. Developer Tools' member reaches
// the dev-folder loader, which holds the privileged filesystem, so only that
// extension gets it. In the dom project because host.tsx's import graph
// reaches stores that expect a window.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { createPortal } from "react-dom";
import { BLEND_MODES } from "@/rendering/blend-modes";
import { makeScopedAPI } from "./host";
import { noteGitPermission } from "./git-permission";
import type { SafelightAPI } from "./types";
import { registerGridFilter, registerPresetImporter, registerTheme, unregisterExtension } from "./registry";
import { useExtStoreUI } from "./store-ui";
import { useExternalPluginsSettled } from "./loader";
import { useDockStore } from "./dock";
import { uiKit } from "./ui-kit";
import { DEFAULT_DEVELOP_PARAMS, freshParams, normalizeParams, type CatalogPhoto } from "@/catalog/types";
import type { HistogramData } from "@/rendering/histogram";
import * as thumbnailRenderer from "@/rendering/thumbnail-renderer";
import { useProjectStore } from "@/project/project-store";
import { setCatalogStorage, type CatalogStorage } from "@/catalog/storage";
import { useCatalogStore } from "@/state/catalog-store";
import * as folderOps from "@/project/folder-ops";
import * as nativeFs from "@/project/native-fs";
import * as projectFs from "@/project/fs";
import * as deleteFromDisk from "@/modules/library/delete-from-disk";
import * as copies from "@/modules/library/offline-copies";
import { ContextMenu } from "@/ui/components/ContextMenu";
import { ScaleStepper } from "@/ui/components/ScaleStepper";
import { ResolutionControl } from "@/modules/export/ResolutionControl";
import { choiceDialog, confirmDialog } from "@/ui/components/ConfirmDialog";
import { Popover } from "@/ui/components/Popover";
import { trackGradients } from "@/ui/track-gradients";
import { CanvasNotice } from "@/ui/components/CanvasNotice";
import { NodeCurveEditor } from "@/ui/components/NodeCurveEditor";
import { BandCurveEditor } from "@/ui/components/BandCurveEditor";
import { MarkerStrip } from "@/ui/components/MarkerStrip";
import { ColourWheel } from "@/ui/components/ColourWheel";
import { ColourPlane } from "@/ui/components/ColourPlane";
import { Tabs } from "@/ui/components/Tabs";
import { buildMaskCurveLUT, buildMaskCurveLUTFloat, makeCurveEvaluator } from "@/rendering/curve";
import { isDefaultToneCurves } from "@/catalog/types";
import { atrousCascade, atrousDrawCount, bilateralGrid, bilateralGridDraws } from "@/rendering/webgl/pass-helpers";
import { MenuItem, MenuLabel, MenuNameField, MenuSeparator } from "@/ui/components/Menu";
import { popEscapeHandler } from "@/ui/escape-stack";
import { Field, OptionRow, ToggleField, useFieldVisible } from "@/ui/components/PreferencesDialog";
import { useSettings } from "@/state/settings-store";
import { useDevelopStore } from "@/state/develop-store";
import { broadcast } from "@/state/broadcast";
import { settleSelectedPhoto } from "@/modules/library/import-photos";
import { useWelcomeStage } from "@/modules/welcome/stage-context";
import { exportStatus, proPhotoAt8Bit } from "@/modules/export/export-image";
import { shownModule, useShownModule, detachedModule } from "@/state/detach";
import { targetPhotoIds, useTargetPhotos } from "@/state/target-photos";
import { removeFromCatalog } from "@/modules/library/use-culling-shortcuts";
import { useNotifications } from "@/state/notification-store";
import {
  exportPreset,
  importPresetFile,
  pickPresetFile,
  presetPickerAccept,
} from "@/modules/develop/preset-io";
import { presetFields, summarizePreset } from "@/modules/develop/preset-summary";
import { saveBytes, saveText } from "./api/files";
import { ACCESSIBILITY_ACTIVE_KEY, useKeyboardCanvasEditing } from "@/state/accessibility";
import { useTitleBarOverlay } from "@/ui/window-chrome";
import { DevFolderControls } from "./devtools/DevFolderControls";
import { devtoolsExtensions } from "./devtools/extension-status";
import { devtoolsRender } from "@/rendering/render-bridge/devtools-render";
import { useRunningPlugins } from "./running-plugins";
import { readAppVersion, readWebGLInfo } from "@/diagnostics/environment";
import { inputProfileOwner, inputProfileRevision } from "@/catalog/input-profiles";
import { BRUSH_ACTIONS, BRUSH_DEFAULTS, lineDabs, shouldStamp, stepBrush, tipDabs, tipSpacing } from "@/modules/develop/brush";
import { BrushCursor } from "@/modules/develop/BrushCursor";
import { BrushControls } from "@/modules/develop/BrushControls";
import { BrushMaskTint } from "@/modules/develop/BrushMaskTint";
import { BrushTipPicker } from "@/modules/develop/BrushTipPicker";
import { brushTipThumbnail } from "@/modules/develop/brush-tip-thumbnail";
import { HandleDot, HandleLabel, HandleLine, HandleRing, HandleShape } from "@/modules/develop/OverlayHandles";
import { useCanvasToolStore } from "@/modules/develop/canvas-tool";
import { captureTimeMs, shutterSeconds } from "@/catalog/exif";
import { PHOTO_DRAG } from "@/modules/library/photo-drag";
import { isFilterActive, NO_FILTER, RATING_OP_SYMBOLS } from "@/modules/library/visible-photos";
import { registerComputedParams, registerStageParams, unregisterExtensionParams } from "./param-registry";
import { matchesAction, unregisterExtensionActions } from "@/state/keybindings-store";

class SilentChannel {
  postMessage(): void {}
  addEventListener(): void {}
  removeEventListener(): void {}
  close(): void {}
}

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal("BroadcastChannel", SilentChannel);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const api = () => makeScopedAPI("ext.panels");

describe("core components and stores for the panels", () => {
  it("hands over the project store", () => {
    expect(api().stores.useProjectStore).toBe(useProjectStore);
  });

  it("hands over the context menu, scale stepper and resolution control", () => {
    const { components } = api();
    expect(components.ContextMenu).toBe(ContextMenu);
    expect(components.ScaleStepper).toBe(ScaleStepper);
    expect(components.ResolutionControl).toBe(ResolutionControl);
  });

  it("hands over the popover", () => {
    expect(api().components.Popover).toBe(Popover);
  });

  it("hands over the canvas notice", () => {
    expect(api().components.CanvasNotice).toBe(CanvasNotice);
  });

  it("hands over the Layout menu's rows", () => {
    const { components } = api();
    expect(components.MenuItem).toBe(MenuItem);
    expect(components.MenuLabel).toBe(MenuLabel);
    expect(components.MenuSeparator).toBe(MenuSeparator);
    expect(components.MenuNameField).toBe(MenuNameField);
  });

  it("adds the confirm dialogue to the UI kit", () => {
    const { ui } = api();
    expect(ui.confirmDialog).toBe(confirmDialog);
    expect(ui.Button).toBe(uiKit.Button);
  });

  describe("ui.onEscape", () => {
    it("takes Escape while held, newest first, and gives it back when let go", () => {
      const first = vi.fn();
      const second = vi.fn();
      const offFirst = api().ui.onEscape(first);
      const offSecond = api().ui.onEscape(second);
      expect(popEscapeHandler()).toBe(true);
      expect([first.mock.calls.length, second.mock.calls.length]).toEqual([0, 1]);
      offSecond();
      expect(popEscapeHandler()).toBe(true);
      expect(first).toHaveBeenCalledTimes(1);
      offFirst();
      expect(popEscapeHandler()).toBe(false);
    });

    it("still takes the key when the handler throws, and says so", () => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      const off = api().ui.onEscape(() => {
        throw new Error("boom");
      });
      expect(popEscapeHandler()).toBe(true);
      expect(warn).toHaveBeenCalledWith(expect.stringContaining("Escape"), expect.any(Error));
      off();
      warn.mockRestore();
    });
  });

  it("names the colour-label and white tokens", () => {
    expect(api().ui.tokens).toMatchObject({
      labelRed: "var(--color-label-red)",
      labelYellow: "var(--color-label-yellow)",
      labelGreen: "var(--color-label-green)",
      labelBlue: "var(--color-label-blue)",
      labelPurple: "var(--color-label-purple)",
      white: "var(--color-white)",
    });
  });

  it("names the colour labels as the Library's label menu does", () => {
    expect(api().ui.labelNames).toEqual({ red: "Red", yellow: "Yellow", green: "Green", blue: "Blue", purple: "Purple" });
  });

  it("hands over the Preferences field primitives", () => {
    expect(api().preferences.fields).toEqual({ Field, ToggleField, OptionRow, useFieldVisible });
  });

  it("hands over React DOM's portal", () => {
    expect(api().reactDom.createPortal).toBe(createPortal);
  });

  it("hands over the title bar overlay", () => {
    expect(api().titleBar.useOverlay).toBe(useTitleBarOverlay);
  });

  it("hands over the welcome screen's stage, which is null anywhere else", () => {
    expect(api().welcome.useStage).toBe(useWelcomeStage);
    expect(renderHook(() => api().welcome.useStage()).result.current).toBeNull();
  });
});

describe("api.registry.use", () => {
  afterEach(() => unregisterExtension("ext.theme"));

  it("reads the registry and follows it", () => {
    const { result } = renderHook(() => api().registry.use((s) => s.themes["ext.theme.one"]?.name));
    expect(result.current).toBeUndefined();
    act(() => registerTheme("ext.theme", { id: "ext.theme.one", name: "One", vars: {} }));
    expect(result.current).toBe("One");
  });

  it("gives no way to write the registry", () => {
    expect(Object.keys(api().registry.use)).toEqual([]);
  });
});

describe("api.appSettings.update", () => {
  it("changes the setting and saves it", () => {
    api().appSettings.update({ exportQuality: 77 });
    expect(useSettings.getState().exportQuality).toBe(77);
    expect(JSON.parse(localStorage.getItem("sl_settings_v1") ?? "{}").exportQuality).toBe(77);
  });
});

describe("api.develop.normalizeParams", () => {
  it("is core's", () => {
    expect(api().develop.normalizeParams).toBe(normalizeParams);
  });
});

describe("api.assetUrl", () => {
  it("is where core serves the extension's own files, cache-busted by its version", () => {
    expect(makeScopedAPI("acme.lens", "1.0.1").assetUrl("dist/ort/ort.wasm.min.mjs")).toBe(
      `${location.origin}/__plugins__/acme.lens/dist/ort/ort.wasm.min.mjs?v=1.0.1`,
    );
    expect(makeScopedAPI("acme.lens").assetUrl("/dist/a b.wasm")).toBe(`${location.origin}/__plugins__/acme.lens/dist/a%20b.wasm`);
  });
});

// A panel switched off for good is an edit core works out, by the same rules
// the preview-off eye draws with, so a switch never keeps its own copy of them.
describe("api.develop.switchPanelsOff", () => {
  it("switches a panel off in an edit, white balance back to the open photo's as shot", () => {
    useDevelopStore.setState({ asShotTemperature: 5100 });
    const params = { ...DEFAULT_DEVELOP_PARAMS, temperature: 7400, exposure: 1 };
    const { edit, taken } = api().develop.switchPanelsOff({ params, paramBag: {} }, ["core.white-balance"]);
    expect(edit.params.temperature).toBe(5100);
    expect(edit.params.exposure).toBe(1);
    expect(taken.params).toEqual({ temperature: 7400 });
  });
});

// Every painting tool takes the one brush: its defaults, its shortcuts, its
// ring, and the pointer in the overlay's layout px.
describe("api.develop's official brush", () => {
  it("is core's", () => {
    const develop = api().develop;
    expect(develop.brush.defaults).toBe(BRUSH_DEFAULTS);
    expect(develop.brush.actions).toBe(BRUSH_ACTIONS);
    expect(develop.brush.step).toBe(stepBrush);
    expect(develop.BrushCursor).toBe(BrushCursor);
  });

  it("lays strokes, tints them and lays out the brush's settings and tips as core does", () => {
    const develop = api().develop;
    expect(develop.brush.shouldStamp).toBe(shouldStamp);
    expect(develop.brush.lineDabs).toBe(lineDabs);
    expect(develop.brush.tipDabs).toBe(tipDabs);
    expect(develop.brush.tipSpacing).toBe(tipSpacing);
    expect(develop.BrushMaskTint).toBe(BrushMaskTint);
    expect(develop.BrushControls).toBe(BrushControls);
    expect(develop.BrushTipPicker).toBe(BrushTipPicker);
    expect(develop.brushTipThumbnail).toBe(brushTipThumbnail);
  });

  it("maps a pointer into an overlay's layout px under the Interface scale", () => {
    useSettings.setState({ uiScale: 1.25 });
    const el = document.createElement("div");
    el.getBoundingClientRect = () => ({ left: 100, top: 50 }) as DOMRect;
    expect(api().develop.framePoint(el, 225, 175)).toEqual({ x: 100, y: 100 });
    useSettings.setState({ uiScale: 1 });
  });
});

// Every on-image tool draws the same handles and counts the wheel the same way.
describe("api.develop's overlay helpers", () => {
  it("are core's handles", () => {
    const develop = api().develop;
    expect(develop.HandleDot).toBe(HandleDot);
    expect(develop.HandleLine).toBe(HandleLine);
    expect(develop.HandleRing).toBe(HandleRing);
    expect(develop.HandleShape).toBe(HandleShape);
    expect(develop.HandleLabel).toBe(HandleLabel);
  });

  it("counts wheel steps, a run of them each", () => {
    const a = api().develop.createWheelSteps();
    const b = api().develop.createWheelSteps();
    expect(a.push({ deltaX: 0, deltaY: -100, deltaMode: 0 })).toBe(1);
    expect(a.push({ deltaX: 0, deltaY: -20, deltaMode: 0 })).toBe(0);
    expect(b.push({ deltaX: 0, deltaY: -90, deltaMode: 0 })).toBe(1);
  });
});

// Curve editors in extensions share core's gestures, look and maths.
describe("api's node curves", () => {
  it("hands over the node-curve editor", () => {
    expect(api().components.NodeCurveEditor).toBe(NodeCurveEditor);
  });

  it("hands over the band-curve editor", () => {
    expect(api().components.BandCurveEditor).toBe(BandCurveEditor);
  });

  it("hands over core's curve maths, frozen", () => {
    const { curves } = api().develop;
    expect(curves.makeEvaluator).toBe(makeCurveEvaluator);
    expect(curves.buildLUT).toBe(buildMaskCurveLUT);
    expect(curves.buildLUTFloat).toBe(buildMaskCurveLUTFloat);
    expect(curves.isIdentity).toBe(isDefaultToneCurves);
    expect(Object.isFrozen(curves)).toBe(true);
  });
});

// Stages build the passes several extensions copied from core's one source.
describe("api.develop.passes", () => {
  it("hands over the pass helpers, frozen", () => {
    const { passes } = api().develop;
    expect(passes.atrousCascade).toBe(atrousCascade);
    expect(passes.atrousDrawCount).toBe(atrousDrawCount);
    expect(passes.bilateralGrid).toBe(bilateralGrid);
    expect(passes.bilateralGridDraws).toBe(bilateralGridDraws);
    expect(Object.isFrozen(passes)).toBe(true);
  });
});

// Extensions that blend (a layer, a composite) list core's modes, whose order
// is the number slBlend and their stored edits take.
describe("api.develop.blendModes", () => {
  it("is core's list, frozen", () => {
    const { blendModes } = api().develop;
    expect(blendModes).toBe(BLEND_MODES);
    expect(blendModes.map((m) => m.label).slice(0, 3)).toEqual(["Normal", "Multiply", "Screen"]);
    expect(Object.isFrozen(blendModes)).toBe(true);
    expect(blendModes.every((m) => Object.isFrozen(m))).toBe(true);
  });
});

describe("api.develop.setAreaPick", () => {
  it("waits on the canvas for the calling extension, and lets only its own pick go", () => {
    const onCancel = vi.fn();
    api().develop.setAreaPick({ onPick: () => {}, onCancel });
    expect(useCanvasToolStore.getState().held?.owner).toBe("ext.panels");
    makeScopedAPI("ext.other").develop.setAreaPick(null);
    expect(useCanvasToolStore.getState().held?.owner).toBe("ext.panels");
    api().develop.setAreaPick(null);
    expect(useCanvasToolStore.getState().held).toBeNull();
    expect(onCancel).not.toHaveBeenCalled();
  });
});

describe("api.navigation", () => {
  it("says which module this window shows, and which one it was opened for", () => {
    const { navigation } = api();
    expect(navigation.current).toBe(shownModule);
    expect(navigation.useCurrent).toBe(useShownModule);
    expect(navigation.ownModule).toBe(detachedModule);
  });
});

describe("api.catalog's target photos", () => {
  it("is core's selection-else-active rule", () => {
    const { catalog } = api();
    useCatalogStore.setState({ selectedIds: new Set(), activePhotoId: "p1" });
    expect(catalog.targetIds()).toEqual(targetPhotoIds(useCatalogStore.getState()));
    expect(catalog.targetIds()).toEqual(["p1"]);
    expect(catalog.useTargetPhotos).toBe(useTargetPhotos);
  });
});

describe("api.ui.notify", () => {
  beforeEach(() => useNotifications.setState({ notices: [] }));

  it("shows a notice owned by the extension, swept when it stops", () => {
    const handle = makeScopedAPI("ext.notices").ui.notify({ message: "Merged.", tone: "warning" });
    expect(useNotifications.getState().notices).toEqual([expect.objectContaining({ owner: "ext.notices", message: "Merged." })]);
    handle.update({ message: "Merged twice." });
    expect(useNotifications.getState().notices[0].message).toBe("Merged twice.");
    unregisterExtension("ext.notices");
    expect(useNotifications.getState().notices).toEqual([]);
  });
});

describe("api's marker strip and tabs", () => {
  it("hands over core's marker strip and tab strip", () => {
    expect(api().components.MarkerStrip).toBe(MarkerStrip);
    expect(api().ui.Tabs).toBe(Tabs);
  });
});

describe("api's colour wheel and colour plane", () => {
  it("hands over core's colour wheel and colour plane", () => {
    expect(api().components.ColourWheel).toBe(ColourWheel);
    expect(api().components.ColourPlane).toBe(ColourPlane);
  });
});

describe("api.ui.gradients", () => {
  it("hands over core's slider-track gradients", () => {
    expect(makeScopedAPI("ext.tracks").ui.gradients).toBe(trackGradients);
  });
});

describe("api.files", () => {
  it("hands over core's save helpers", () => {
    const { files } = api();
    expect(files.saveText).toBe(saveText);
    expect(files.saveBytes).toBe(saveBytes);
  });
});

describe("api.presets", () => {
  afterEach(() => unregisterExtension("ext.importer"));

  it("hands over the preset file helpers and the summary", () => {
    const { presets } = api();
    expect(presets.exportFile).toBe(exportPreset);
    expect(presets.importFile).toBe(importPresetFile);
    expect(presets.pickFile).toBe(pickPresetFile);
    expect(presets.pickerAccept).toBe(presetPickerAccept);
    expect(presets.summarize).toBe(summarizePreset);
  });

  it("lists the registered preset importers", () => {
    const { result } = renderHook(() => api().presets.useImporters());
    expect(result.current).toEqual([]);
    act(() =>
      registerPresetImporter("ext.importer", {
        id: "ext.importer.cube",
        label: "Cube",
        extensions: [".cube"],
        parse: async () => null,
      }),
    );
    expect(result.current.map((i) => i.id)).toEqual(["ext.importer.cube"]);
  });

  it("lists the savable fields as the save dialogue does", () => {
    const params = { ...DEFAULT_DEVELOP_PARAMS, exposure: 1 };
    const fields = api().presets.fields(params, {});
    expect(fields).toEqual(presetFields(params, [], { bagKeys: [], bagDefaults: {}, changed: false }));
    expect(fields.find((f) => f.id === "exposure")?.changed).toBe(true);
  });

  it("describes an empty bag as nothing", () => {
    expect(api().presets.describeBag({})).toEqual([]);
  });
});

describe("api.extensions.openStore", () => {
  it("opens the store on a category", () => {
    useExtStoreUI.getState().goHome();
    api().extensions.openStore("preset");
    expect(useExtStoreUI.getState().filters.categories).toEqual(["preset"]);
  });
});

describe("api.extensions.useSettled", () => {
  afterEach(() => useExternalPluginsSettled.setState({ settled: false }));

  it("is false while the installed extensions start, then true", () => {
    useExternalPluginsSettled.setState({ settled: false });
    const { result } = renderHook(() => api().extensions.useSettled());
    expect(result.current).toBe(false);
    act(() => useExternalPluginsSettled.setState({ settled: true }));
    expect(result.current).toBe(true);
  });
});

describe("api.project", () => {
  it("hands over the folder operations and the native folder helpers", () => {
    const { project } = api();
    expect(project.createFolder).toBe(folderOps.createFolder);
    expect(project.renameFolder).toBe(folderOps.renameFolder);
    expect(project.moveFolder).toBe(folderOps.moveFolder);
    expect(project.movePhotos).toBe(folderOps.movePhotos);
    expect(project.deleteFolder).toBe(folderOps.deleteFolder);
    expect(project.pickDirectory).toBe(nativeFs.pickDirectoryHandle);
    expect(project.pathOf).toBe(nativeFs.nativePathOf);
    expect(project.reveal).toBe(nativeFs.revealNativePath);
    expect(project.holds).toBe(projectFs.folderHolds);
    expect(project.fileInfo).toBe(nativeFs.fileInfo);
    expect(project.trashPhotos).toBe(deleteFromDisk.confirmAndDeleteFromDisk);
    expect(project.canTrashPhotos).toBe(deleteFromDisk.diskTrashAvailable);
  });

  it("gives no handle for an arbitrary path", () => {
    expect(Object.keys(api().project)).not.toContain("directoryHandle");
  });

  it("keeps the open project's catalogue on this computer through the project store", async () => {
    const keepOnThisComputer = vi.fn(async () => true);
    useProjectStore.setState({ keepOnThisComputer, keptOnThisComputer: false });

    expect(await api().project.keepOnThisComputer()).toBe(true);
    expect(keepOnThisComputer).toHaveBeenCalledOnce();
    expect(api().project.isKeptOnThisComputer()).toBe(false);
    act(() => useProjectStore.setState({ keptOnThisComputer: true }));
    expect(api().project.isKeptOnThisComputer()).toBe(true);
  });

  it("moves the open project's catalogue back to its folder through the project store", async () => {
    const moveCatalogueToFolder = vi.fn(async () => true);
    useProjectStore.setState({ moveCatalogueToFolder });

    expect(await api().project.moveCatalogueToFolder()).toBe(true);
    expect(moveCatalogueToFolder).toHaveBeenCalledOnce();
  });

  it("tells whether the open project's folder is away, to a component too", () => {
    useProjectStore.setState({ folderAway: false });
    const { result } = renderHook(() => api().project.useFolderAway());
    expect([api().project.isFolderAway(), result.current]).toEqual([false, false]);
    act(() => useProjectStore.setState({ folderAway: true }));
    expect([api().project.isFolderAway(), result.current]).toEqual([true, true]);
    act(() => useProjectStore.setState({ folderAway: false }));
  });

  it("hands over the offline copies", () => {
    expect(api().library.offlineCopies).toEqual({
      make: copies.makeOfflineCopies,
      list: copies.offlineCopies,
      remove: copies.removeOfflineCopies,
      removeEverywhere: copies.removeEveryOfflineCopy,
    });
  });

  it("tells a component whether the open project's catalogue is kept here", () => {
    useProjectStore.setState({ keptOnThisComputer: false });
    const { result } = renderHook(() => api().project.useKeptOnThisComputer());
    expect(result.current).toBe(false);
    act(() => useProjectStore.setState({ keptOnThisComputer: true }));
    expect(result.current).toBe(true);
  });
});

describe("api.catalog.contentsRevision", () => {
  it("tells a result made from other contents, through a read that found the same ones", () => {
    const { contentsRevision } = api().catalog;
    const made = contentsRevision({});
    expect(contentsRevision({ fileRevision: "c7028d94d949fde5" })).toBe(made);
    const saved = contentsRevision({ fileRevision: "05bc46639c409371.mybb2exm" });
    expect(saved).not.toBe(made);
    expect(contentsRevision({ fileRevision: "c7028d94d949fde5.mybb2eqc" })).not.toBe(saved);
  });
});

describe("api.library's EXIF readings", () => {
  it("are core's capture time and shutter speed", () => {
    expect(api().library.captureTimeMs).toBe(captureTimeMs);
    expect(api().library.shutterSeconds).toBe(shutterSeconds);
  });
});

describe("api.library's Library helpers", () => {
  it("are core's photo drag and rating signs", () => {
    expect(api().library.photoDrag).toBe(PHOTO_DRAG);
    expect(api().library.ratingOpSymbols).toBe(RATING_OP_SYMBOLS);
  });
});

// "Clear filters" resets a grid filter through its onClear, so a filter with
// one that hides a photo is part of the Library filter it lights up for.
describe("api.library.isFilterActive", () => {
  const before = useCatalogStore.getState().photos;
  const photo = (id: string, keywords: string[]) => ({ id, keywords }) as CatalogPhoto;
  const tagged = (p: CatalogPhoto) => p.keywords.includes("sky");

  beforeEach(() => useCatalogStore.setState({ photos: [photo("a", ["sky"]), photo("b", [])] }));
  afterEach(() => {
    unregisterExtension("ext.filters");
    useCatalogStore.setState({ photos: before });
  });

  it("is core's filter test while no grid filter hides a photo", () => {
    registerGridFilter("ext.filters", { id: "ext.filters.off", test: () => true, onClear: () => {} });
    expect(api().library.isFilterActive(NO_FILTER)).toBe(false);
    const rated = { ...NO_FILTER, ratingOp: "gte" as const, rating: 3 };
    expect(api().library.isFilterActive(rated)).toBe(isFilterActive(rated));
    expect(api().library.isFilterActive(rated)).toBe(true);
  });

  it("is true while a grid filter that Clear filters resets hides a photo", () => {
    registerGridFilter("ext.filters", { id: "ext.filters.tree", test: tagged, onClear: () => {} });
    expect(api().library.isFilterActive(NO_FILTER)).toBe(true);
  });

  it("leaves out a grid filter with no onClear, which Clear filters can't reset", () => {
    registerGridFilter("ext.filters", { id: "ext.filters.scope", test: tagged });
    expect(api().library.isFilterActive(NO_FILTER)).toBe(false);
  });

  it("takes a test that throws as showing the photo, as the grid does", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    registerGridFilter("ext.filters", {
      id: "ext.filters.broken",
      test: () => {
        throw new Error("broken test");
      },
      onClear: () => {},
    });
    expect(api().library.isFilterActive(NO_FILTER)).toBe(false);
    error.mockRestore();
  });
});

describe("api.catalog.removeFromCatalog", () => {
  it("is core's Remove from catalogue, asking in its words", () => {
    expect(api().catalog.removeFromCatalog).toBe(removeFromCatalog);
  });
});

describe("api.catalog.selectByClick", () => {
  const plain = { shiftKey: false, ctrlKey: false, metaKey: false };
  afterEach(() => useCatalogStore.setState({ selectedIds: new Set(), activePhotoId: null }));

  it("selects in the catalogue as the Library grid's click does", () => {
    const order = ["p3", "p1", "p2"];
    api().catalog.selectByClick("p3", plain, order);
    expect(useCatalogStore.getState().activePhotoId).toBe("p3");
    api().catalog.selectByClick("p2", { ...plain, shiftKey: true }, order);
    expect([...useCatalogStore.getState().selectedIds].sort()).toEqual(["p1", "p2", "p3"]);
    api().catalog.selectByClick("p1", { ...plain, ctrlKey: true }, order);
    expect([...useCatalogStore.getState().selectedIds].sort()).toEqual(["p2", "p3"]);
  });
});

describe("api.params", () => {
  afterEach(() => unregisterExtensionParams("ext.computed"));

  it("says which values the extension computes for each photo", () => {
    registerStageParams("ext.computed.s", "S", "ext.computed", [
      { key: "amount", glslType: "float", default: 0 },
      { key: "ref", glslType: "vec4", default: [0, 0, 0, 0], computed: true },
    ]);
    registerComputedParams("ext.computed.s", "ext.computed", ["ref"]);
    const { params } = api();
    expect(params.get("ext.computed.s.amount")).toMatchObject({ default: 0, computed: false });
    expect(params.get("ext.computed.s.ref")).toMatchObject({ glslType: "vec4", computed: true });
    expect(params.list().filter((d) => d.extensionId === "ext.computed").map((d) => [d.localKey, d.computed])).toEqual([
      ["amount", false],
      ["ref", true],
    ]);
    expect(params.get("ext.computed.s.none")).toBeUndefined();
  });

  it("formats a value as its slider shows it", () => {
    registerStageParams("ext.computed.s", "S", "ext.computed", [
      { key: "detail", glslType: "float", default: 0.25, range: { min: -1, max: 4 }, display: { scale: 100, offset: 100, decimals: 0 } },
    ]);
    const { params } = api();
    expect(params.get("ext.computed.s.detail")?.display).toEqual({ scale: 100, offset: 100, decimals: 0 });
    expect(params.format("ext.computed.s.detail", 1.75)).toBe("275");
    expect(params.format("ext.computed.s.detail", 1.5, { change: true })).toBe("+150");
    expect(params.format("ext.computed.s.none", 1.234)).toBe("1.23");
  });
});

describe("api.catalog, api.events and api.export additions", () => {
  it("hands over the selected photo's metadata read and the broadcast listener", () => {
    const a = api();
    expect(a.catalog.settleSelectedPhoto).toBe(settleSelectedPhoto);
    const heard = vi.fn();
    const off = a.events.onBroadcast(heard);
    broadcast({ type: "selection-change", payload: { activePhotoId: "p1" } });
    off();
    broadcast({ type: "selection-change", payload: { activePhotoId: "p2" } });
    expect(heard).toHaveBeenCalledOnce();
  });

  it("names the window event that focuses the keyword field", () => {
    expect(api().events.FOCUS_KEYWORD_INPUT).toBe("sl-focus-keyword-input");
  });

  it("hands over the export status line and the ProPhoto warning", () => {
    const a = api();
    expect(a.export.proPhotoAt8Bit).toBe(proPhotoAt8Bit);
    expect(a.export.describeResult).toBe(exportStatus);
  });

  it("renders the histogram of the photo's saved edit, fresh defaults for an unedited one", async () => {
    const data: HistogramData = { r: new Uint32Array(256), g: new Uint32Array(256), b: new Uint32Array(256), luma: new Uint32Array(256) };
    const render = vi.spyOn(thumbnailRenderer, "renderPhotoHistogram").mockResolvedValue(data);
    const photo = { id: "p1", filename: "a.jpg", exif: { colorTemperature: 5000 } } as CatalogPhoto;
    await expect(api().catalog.renderHistogram(photo)).resolves.toBe(data);
    expect(render).toHaveBeenCalledWith(photo, freshParams(5000), {}, undefined, "ext.panels");
  });
});

describe("api.catalog.readPreview", () => {
  afterEach(() => setCatalogStorage(null));

  const storageReading = (readPreview: CatalogStorage["readPreview"]): CatalogStorage => ({
    putPhoto: async () => {},
    putPhotos: async () => {},
    deletePhotos: async () => {},
    getEditState: async () => undefined,
    putEditState: async () => {},
    putEditStates: async () => {},
    readPreview,
  });

  it("reads the grid preview from the project without holding it, and leaves the catalogue as it is", async () => {
    const blob = new Blob(["preview"]);
    const readPreview = vi.fn(async () => blob);
    setCatalogStorage(storageReading(readPreview));
    const photos = useCatalogStore.getState().photos;

    await expect(api().catalog.readPreview("p1")).resolves.toBe(blob);

    expect(readPreview).toHaveBeenCalledWith("p1", { hold: false });
    expect(useCatalogStore.getState().photos).toBe(photos);
  });

  it("gives null for a photo with no preview, or when no project is open", async () => {
    setCatalogStorage(storageReading(async () => null));
    await expect(api().catalog.readPreview("p1")).resolves.toBeNull();

    setCatalogStorage(null);
    await expect(api().catalog.readPreview("p1")).resolves.toBeNull();
  });
});

// Records go to storage before the grid shows them, so a malformed one is
// stored for good, and one reusing an id overwrites that photo's record.
describe("api.catalog.addPhotos", () => {
  const putPhotos = vi.fn(async () => {});
  const before = useCatalogStore.getState().photos;

  /** A record the way Stacking Tools builds a virtual copy. */
  const record = (id: string): CatalogPhoto => ({
    id,
    filename: "a.jpg",
    relPath: "shoot/a.jpg",
    folder: "shoot",
    directoryHandle: null,
    fileHandle: null,
    thumbnailBlob: null,
    thumbnailUrl: null,
    width: 6000,
    height: 4000,
    fileSize: 1024,
    mimeType: "image/jpeg",
    rating: 0,
    colorLabel: "none",
    flag: "none",
    rotation: 0,
    keywords: [],
    dateCreated: 1,
    dateImported: 2,
    exif: {},
  });
  /** A batch as an extension might hand it over, whatever its type says. */
  const untyped = (json: string): CatalogPhoto[] => JSON.parse(json);

  beforeEach(() => {
    putPhotos.mockClear();
    setCatalogStorage({
      putPhoto: async () => {},
      putPhotos,
      deletePhotos: async () => {},
      getEditState: async () => undefined,
      putEditState: async () => {},
      putEditStates: async () => {},
      readPreview: async () => null,
    });
    useCatalogStore.setState({ photos: [record("p1"), record("p2")] });
  });
  afterEach(() => {
    setCatalogStorage(null);
    useCatalogStore.setState({ photos: before });
  });

  it.each([
    ["not a list", untyped('"p3"'), /addPhotos: /],
    ["an id already in the catalogue", [record("p1")], /"p1"/],
    ["the same id twice", [record("p3"), record("p3")], /"p3"/],
    ["a record missing its fields", untyped('[{"id":"x"}]'), /addPhotos: /],
  ])("refuses %s without storing anything", async (_, photos, message) => {
    await expect(api().catalog.addPhotos(photos)).rejects.toThrow(message);
    expect(putPhotos).not.toHaveBeenCalled();
    expect(useCatalogStore.getState().photos.map((p) => p.id)).toEqual(["p1", "p2"]);
  });

  it("stores a full record and shows it after the photo named", async () => {
    await api().catalog.addPhotos([record("p3")], { afterId: "p1" });
    expect(putPhotos).toHaveBeenCalledWith([record("p3")]);
    expect(useCatalogStore.getState().photos.map((p) => p.id)).toEqual(["p1", "p3", "p2"]);
  });
});

describe("api.dock.isPanelOpen", () => {
  const before = useDockStore.getState();
  afterEach(() => useDockStore.setState(before, true));

  it("says whether a panel is open", () => {
    useDockStore.setState({ open: ["ext.panels.one"] });
    expect(api().dock.isPanelOpen("ext.panels.one")).toBe(true);
    expect(api().dock.isPanelOpen("ext.panels.two")).toBe(false);
  });
});

describe("api.dock.setPanelCollapsed", () => {
  const before = useDockStore.getState();
  const collapsed = (id: string) => !!useDockStore.getState().collapsed[id];
  const show = (state: Partial<ReturnType<typeof useDockStore.getState>>) =>
    useDockStore.setState({
      module: "develop",
      rails: [{ id: "r", side: "right", width: 280, panels: ["p.a", "p.b", "p.c"] }],
      open: ["p.a", "p.b", "p.c"],
      collapsed: {},
      ...state,
    });
  afterEach(() => {
    useDockStore.setState(before, true);
    useSettings.setState({ soloPanels: false, pinnedPanels: [] });
  });

  it("collapses a panel to its header and expands it again, leaving the others", () => {
    show({ collapsed: { "p.b": true } });
    api().dock.setPanelCollapsed("p.a", true);
    expect(collapsed("p.a")).toBe(true);
    expect(collapsed("p.b")).toBe(true);
    api().dock.setPanelCollapsed("p.a", false);
    expect(collapsed("p.a")).toBe(false);
    expect(collapsed("p.b")).toBe(true);
    expect(collapsed("p.c")).toBe(false);
  });

  it("collapses the rest of the column as it expands one, with Expand one panel at a time on", () => {
    useSettings.setState({ soloPanels: true, pinnedPanels: ["p.c"] });
    show({ collapsed: { "p.a": true } });
    api().dock.setPanelCollapsed("p.a", false);
    expect(collapsed("p.a")).toBe(false);
    expect(collapsed("p.b")).toBe(true);
    expect(collapsed("p.c")).toBe(false);
  });

  it("changes nothing for a panel already that way, or not open", () => {
    useSettings.setState({ soloPanels: true });
    show({ collapsed: { "p.b": true } });
    const shown = useDockStore.getState();
    api().dock.setPanelCollapsed("p.a", false);
    api().dock.setPanelCollapsed("p.b", true);
    api().dock.setPanelCollapsed("p.closed", true);
    expect(useDockStore.getState()).toBe(shown);
  });

  it("is a view change: the photo's edit and its History stay as they were", () => {
    show({});
    const edit = useDevelopStore.getState();
    api().dock.setPanelCollapsed("p.a", true);
    expect(useDevelopStore.getState()).toBe(edit);
  });
});

describe("api.accessibility", () => {
  afterEach(() => api().accessibility.deactivate());

  it("turns the overlays on and off", () => {
    useSettings.setState({ strongFocus: true, keyboardCanvasEditing: true });
    const { result } = renderHook(() => useKeyboardCanvasEditing());
    act(() => api().accessibility.activate());
    expect(document.documentElement.classList.contains("sl-focus-ring")).toBe(true);
    expect(result.current).toBe(true);
    act(() => api().accessibility.deactivate());
    expect(document.documentElement.classList.contains("sl-focus-ring")).toBe(false);
    expect(result.current).toBe(false);
  });

  it("records for the next launch whether the overlays were on", () => {
    api().accessibility.activate();
    api().accessibility.activate();
    expect(localStorage.getItem(ACCESSIBILITY_ACTIVE_KEY)).toBe("true");
    api().accessibility.deactivate();
    expect(localStorage.getItem(ACCESSIBILITY_ACTIVE_KEY)).toBe("false");
    expect(document.documentElement.classList.contains("sl-focus-ring")).toBe(false);
  });
});

describe("api.git", () => {
  it("is given only to an extension whose manifest declares permissions.git", () => {
    noteGitPermission({ id: "ext.history", permissions: { git: true } });
    noteGitPermission({ id: "ext.plain" });
    const git = makeScopedAPI("ext.history").git;
    expect(git).toBeDefined();
    expect(typeof git!.commit).toBe("function");
    expect(typeof git!.remotes.push).toBe("function");
    expect(typeof git!.onWillWriteBack).toBe("function");
    expect(typeof git!.onDidWriteBack).toBe("function");
    expect(typeof git!.head).toBe("function");
    expect(typeof git!.branches.nameProblem).toBe("function");
    expect(makeScopedAPI("ext.plain").git).toBeUndefined();
    expect(makeScopedAPI("host").git).toBeUndefined();
    noteGitPermission({ id: "ext.history" });
    expect(makeScopedAPI("ext.history").git).toBeUndefined();
  });

  it("answers unavailable where there is no history bridge", async () => {
    noteGitPermission({ id: "ext.history", permissions: { git: true } });
    expect(await makeScopedAPI("ext.history").git!.status()).toMatchObject({ available: false });
    await expect(makeScopedAPI("ext.history").git!.commit()).rejects.toMatchObject({ code: "unavailable" });
    await expect(makeScopedAPI("ext.history").git!.branches.nameProblem("web")).rejects.toMatchObject({ code: "unavailable" });
  });
});

describe("api.ui.choiceDialog", () => {
  it("is core's own choice dialogue, the one its Forget and Delete questions use", () => {
    expect(api().ui.choiceDialog).toBe(choiceDialog);
  });
});

describe("api.catalog.beforeBatch", () => {
  it("resolves without a history, never rejecting", async () => {
    await expect(api().catalog.beforeBatch("Sync", ["a", "b"])).resolves.toBeUndefined();
  });
});

function devtoolsAPI(): NonNullable<SafelightAPI["devtools"]> {
  const devtools = makeScopedAPI("safelight.devtools").devtools;
  if (!devtools) throw new Error("Developer Tools got no devtools member");
  return devtools;
}

describe("api.devtools", () => {
  it("is given to Developer Tools", () => {
    const devtools = devtoolsAPI();
    expect(devtools.devFolder.Controls).toBe(DevFolderControls);
    expect(devtools.webglInfo).toBe(readWebGLInfo);
    expect(devtools.appVersion).toBe(readAppVersion);
  });

  it.each(["ext.panels", "host", "core.devtools", "safelight.devtools.extra", "safelight.info"])(
    "is withheld from %s",
    (id) => {
      expect(makeScopedAPI(id).devtools).toBeUndefined();
    },
  );

  it("hands over the window's Chrome DevTools controls", () => {
    const controls = {
      open: vi.fn(async () => {}),
      close: vi.fn(async () => {}),
      toggle: vi.fn(async () => {}),
      isOpen: vi.fn(async () => false),
      reload: vi.fn(async () => {}),
    };
    vi.stubGlobal("safelightNative", { devtools: controls });
    expect(devtoolsAPI().electron).toBe(controls);
  });

  it("hands over the platform, runtime versions, GPU status and process metrics", async () => {
    const gpu = { webgl2: "enabled", rasterization: "disabled_software" };
    const metrics = [{ type: "Browser", pid: 4, cpuPercent: 1.5, memoryMB: 120 }];
    vi.stubGlobal("safelightNative", {
      platform: "win32",
      versions: { electron: "38.0.0", chrome: "140.0.0" },
      diagnostics: { gpuInfo: async () => gpu, metrics: async () => metrics },
    });
    const native = devtoolsAPI().native;
    expect(native?.platform).toBe("win32");
    expect(native?.versions).toEqual({ electron: "38.0.0", chrome: "140.0.0" });
    await expect(native?.gpuInfo?.()).resolves.toEqual(gpu);
    await expect(native?.metrics?.()).resolves.toEqual(metrics);
  });

  it("has no native details outside the desktop app", () => {
    vi.stubGlobal("safelightNative", undefined);
    expect(devtoolsAPI().native).toBeUndefined();
  });

  it("leaves out the diagnostics an older desktop build lacks", () => {
    vi.stubGlobal("safelightNative", { platform: "linux", versions: { electron: "30.0.0", chrome: "124.0.0" } });
    const native = devtoolsAPI().native;
    expect(native?.platform).toBe("linux");
    expect(native?.gpuInfo).toBeUndefined();
    expect(native?.metrics).toBeUndefined();
  });

  it("hands over the joined extension list and the live render reads", () => {
    const { extensions, render } = devtoolsAPI();
    expect(extensions).toBe(devtoolsExtensions);
    expect(render).toBe(devtoolsRender);
  });

  it("keeps the extension list's reference while it holds, as a hook too", () => {
    const list = devtoolsAPI().extensions;
    if (!list) throw new Error("no extensions member");
    act(() =>
      useRunningPlugins.setState({
        instances: [{ id: "core", source: "builtin", name: "Safelight", version: "1.0.0" }],
      }),
    );
    expect(list.get().map((e) => e.id)).toContain("core");
    expect(list.get()).toBe(list.get());
    const { result, rerender } = renderHook(() => list.use());
    const first = result.current;
    rerender();
    expect(result.current).toBe(first);
  });

  it("reads the render's status without a live view", () => {
    const render = devtoolsAPI().render;
    if (!render) throw new Error("no render member");
    expect(render.live.get()).toBeNull();
    expect(render.stageFailures.get()).toEqual({});
    expect(render.liveValues("safelight.basic.tone")).toBeNull();
    const { result, rerender } = renderHook(() => render.stageFailures.use());
    const first = result.current;
    rerender();
    expect(result.current).toBe(first);
  });

  it("inspects every extension's shared variables", () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    makeScopedAPI("ext.vars").variables.register("ext.vars.count", { initial: 3 });
    const { variables } = devtoolsAPI();
    const entry = variables.inspect().find((v) => v.snapshot.name === "ext.vars.count");
    expect(entry?.snapshot.value).toBe(3);
    expect(variables.changeCount()).toBeGreaterThan(0);
    expect(variables.windowName(entry?.snapshot.writer.window ?? "")).toBe("this window");
  });

  it("describes the open photo's program", () => {
    const { pipeline } = devtoolsAPI();
    expect(pipeline.versions).toEqual([1, 2, 3]);
    const { result } = renderHook(() => {
      const open = pipeline.useOpenVersion();
      return { open, rows: pipeline.useRows(open.version), screen: pipeline.useScreen() };
    });
    expect(result.current.open).toEqual({ photoId: null, version: 2 });
    expect(result.current.rows.some((r) => r.kind === "output")).toBe(true);
    expect(result.current.screen).toEqual({ space: "srgb", profile: null });
  });
});

describe("input profiles", () => {
  const resolver = { resolve: async () => null };
  const owner = () => makeScopedAPI("ext.profiles");

  beforeEach(() => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    useCatalogStore.setState({
      photos: [{ id: "a", filename: "A.JPG" } as CatalogPhoto, { id: "b", filename: "B.PNG" } as CatalogPhoto],
    });
    setCatalogStorage({ putPhotos: async () => {} } as unknown as CatalogStorage);
  });

  afterEach(() => {
    unregisterExtension("ext.profiles");
    unregisterExtension("ext.other");
  });

  it("holds the resolver for the extension that registers it, until it stops", () => {
    owner().develop.registerInputProfiles(resolver);
    expect(inputProfileOwner()).toBe("ext.profiles");

    makeScopedAPI("ext.other").develop.registerInputProfiles(resolver);
    expect(inputProfileOwner()).toBe("ext.profiles");

    unregisterExtension("ext.profiles");
    expect(inputProfileOwner()).toBeNull();
  });

  it("moves the revision when the owner invalidates", () => {
    owner().develop.registerInputProfiles(resolver);
    const before = inputProfileRevision();

    owner().develop.invalidateInputProfiles();

    expect(inputProfileRevision()).toBe(before + 1);
  });

  it("lets the owner store a token on photos", async () => {
    owner().develop.registerInputProfiles(resolver);

    await owner().catalog.setInputProfile(["a"], "assign:p3");

    expect(useCatalogStore.getState().photos.map((p) => p.inputProfile)).toEqual(["assign:p3", undefined]);
  });

  it("refuses a token from any other extension", async () => {
    owner().develop.registerInputProfiles(resolver);

    await expect(makeScopedAPI("ext.other").catalog.setInputProfile(["a"], "embedded")).rejects.toThrow(
      /ext\.profiles/,
    );
    await expect(makeScopedAPI("ext.other").catalog.setInputProfile(["a"], null)).rejects.toThrow();
    expect(useCatalogStore.getState().photos[0].inputProfile).toBeUndefined();
  });
});

describe("api.keybindings", () => {
  afterEach(() => {
    unregisterExtensionActions("ext.panels");
    unregisterExtensionActions("ext.other");
  });

  it("matches an event to an action with core's matcher", () => {
    expect(api().keybindings.matches).toBe(matchesAction);
  });

  it("lists other extensions' actions beside the built-ins, with their kind", () => {
    makeScopedAPI("ext.other").registerKeybinding({
      id: "ext.other.peek",
      label: "Peek",
      defaultCombo: "\\",
      kind: "hold",
      handler: () => {},
      onRelease: () => {},
    });
    expect(api().keybindings.list().find((b) => b.id === "ext.other.peek")).toEqual({
      id: "ext.other.peek",
      label: "Peek",
      category: "General",
      combo: "\\",
      kind: "hold",
      extensionId: "ext.other",
    });
  });
});
