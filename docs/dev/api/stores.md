# State Stores & Data APIs

← [API Reference](README.md)

Live app state, the brush and mask model, and the APIs for the Develop canvas, rendering photos without opening them, the catalogue and variables shared across windows.

- [State stores (`api.stores`)](#state-stores-apistores)
- [Masks](#masks-the-develop-stores-mask-edits)
- [`api.develop`](#apidevelop)
- [`api.params`](#apiparams)
- [`api.export`](#apiexport)
- [`api.catalog`](#apicatalog)
- [`api.files`](#apifiles-329)
- [`api.variables` (shared variables)](#apivariables-shared-variables)

## State stores (`api.stores`)

Zustand stores, typed to the app's real hooks. Subscribe in React with a selector, or read once with `getState()`.

```ts
useCatalogStore   // photos, selection, ratings, keywords
useDevelopStore   // the open photo's edit, history, tools
useUIStore        // active module, grid, sort, filters
useSettings       // app preferences (read-only)
usePresetsStore   // presets list
useKeybindings    // rebindable actions
useThemeStore     // active theme
useLayoutStore    // dock layouts: activeId, and editedFrom while Custom holds an edit of another layout
usePipelineStore  // default display transform
create            // zustand's create, for your own store
```

For presets, keybindings, themes, layouts and pipelines, prefer `api.themes.apply`, `api.layouts.apply`, `api.pipelines.apply` and `api.keybindings.getBinding`. A photo's own display transform is `params.displayTransform` in `useDevelopStore`; `api.pipelines.effectiveId` resolves it.

### useCatalogStore

The catalogue as the Library shows it. Read it in a component with `useCatalogStore((s) => s.photos)`, or anywhere with `useCatalogStore.getState()`. The rating, label, flag and keyword actions save straight away: they store the records, update other windows and fire every extension's `onMetadataChange` hook, so `await` them and there's nothing else to do. For adding records or editing edit stacks, use [`api.catalog`](#apicatalog).

```ts
photos; selectedIds: Set<string>; activePhotoId; loading;
needsReconnect; reconnecting; fileAccessNonce;
loadCatalog(); reconnectFiles(); replaceCatalog(photos);
addPhotos(photos, opts?); updatePhoto(…); removePhoto(id); removePhotos(ids);
setRating / setColorLabel / setFlag(id, v);
applyRating / applyColorLabel / applyFlag(ids, v); // batch
rotatePhotos(ids, deg);
addKeyword(id, keyword) / removeKeyword(id, keyword);      // Promise<void>
addKeywords(ids, keywords) / removeKeywords(ids, keywords); // Promise<void>, batch
setCopyName;                                      // virtual copies
select; selectRange; toggleSelect; selectAll; deselectAll; setActivePhoto(id);
```

**Undo (3.2.10).** Each call to the rating, label, flag, keyword and `rotatePhotos` actions is one undo step in the window that makes it, however many photos it names, and a call that changes nothing is none. Ctrl+Z in the Library takes the last step back and Ctrl+Y makes it again, so a keyword your panel adds with `addKeywords` is undone like one typed in the Info panel. Nothing new to call: on older builds the same calls just aren't undoable.

- A step holds only what it changed: each photo's rating, label or flag as it was and became, the keywords it added and removed, the degrees it turned. Undo puts back only that, on each photo as the catalogue holds it then, so a change made since to another field, or another keyword, stays.
- The undo is written like the change was: stored, sent to the other windows and heard by every `onMetadataChange` hook, so a sidecar your extension writes follows it.
- Another window's records never make a step: each window undoes its own changes. Steps are forgotten when another project opens.
- Two calls are two steps. If your command makes one change with two calls, such as a rename that adds the new keyword and then removes the old, wrap them in [`api.catalog.groupUndo`](#apicatalog) so Ctrl+Z takes them back with one press.
- Each undo and redo shows a short notice from Safelight saying what it changed, such as "Undid rating on 3 photos" or "Redid keyword “dune”", since the photos may be out of view.
- `relocatePhotos`, `setCopyName`, stacks and input profiles make no step.
- In Develop, the develop history keeps priority: Ctrl+Z takes back a metadata step only while it is newer than the window's last develop change (a commit, an undo, a redo or a step picked in History), or when the open photo has no develop step left to undo. Redo follows the same rule.

### useDevelopStore

The open photo's edit. Change values live with `setParam` or `setDynParam`, then call `commitEdit(label)` once when the gesture ends.

```ts
photoId; params: DevelopParams;
paramBag;                        // extension stage values, see api.params
previewParams; previewParamBag;  // transient preset-hover preview
history; historyIndex; histogram; asShotTemperature;
sourceSize;                      // size of the drawn source, upright
editError;                       // why the photo's edit couldn't be read, or null
showClipping;                    // bits: 1 shadows, 2 highlights, 4 gamut (v3)
colorAssessment; bypassedPanels;

loadEdit(photoId, asShotTemperature?);
reloadEdit();                    // take on the open photo's stored edit
setParam(key, value);            // live, no history entry
setDynParam(qualifiedKey, value); setDynParams(patch);
setToneCurve; setHslValue;
applyPreset(params, paramBag?);  // takes full params
setPreviewParams(params, paramBag?, { exact? }); // exact replaces the bag instead of layering over it and keeps the params' own process version; a history move, an undo or a commit clears it (Needs Safelight 3.2.10)
commitEdit(label, { detail? }); // one undo step, then saved; detail: what it did, in one line (3.2.10)
resetParams(keys, label); undo; redo; reset; canUndo; canRedo;
goToHistory(index);              // show history[index], one move (3.2.5)
restoreEdit({ params, paramBag }, label); // put a saved edit back, one undo step (3.2.6)
goToLocalHistory(source, position); // move one extension's own settings (3.2.8)
localUndo(source); localRedo(source); // one of its steps back or forward (3.2.8)
updateProcessing();              // version 1 to current, one undo step
setShowClipping(mode); setPanelBypass(panelId, on);
```

**Notes**

- Never edit an array or object in place. Pass a new one whenever it changes (`masks` and `retouch` included), or the change never reaches the renderer.
- `applyPreset` takes full params. Merge a partial preset over the current params first, or every omitted adjustment resets.
- `commitEdit` does nothing when nothing changed: no history entry, and the redo steps stay.
- Opening another photo commits a live change you haven't committed yet to the photo you left, labelled "Edit". Commit with your own label before then if the label matters.
- `reloadEdit` reads the open photo's edit back from the catalogue after something else wrote it. If a live change is still uncommitted, the change stays and only the history behind it is renewed.
- If the open photo's stored edit can't be read, `loadEdit` still opens the photo, but with no history and `editError` set to the reason. Commits, undo and redo do nothing for it until it opens again (`reloadEdit` retries) or another photo opens.
- `history` holds every step of the open photo's edit, oldest first: `history[0]` is the photo as opened before any edit, and each entry is the whole edit after that step, with the `label` it was committed under. A History list shows them and calls `goToHistory(i)`, which stores and announces the move once, like a single undo. Undo and redo are `goToHistory(historyIndex ∓ 1)`.
- `restoreEdit` puts a saved edit back exactly, such as a snapshot an extension kept from `params` and `paramBag`: every setting, the process version it was made at, and only the extension values it holds. It is one undo step under your label, and nothing when the photo already shows that edit. Unlike `applyPreset`, it neither keeps the photo's process version nor merges the bag.
- Each step records the extension that made it as `source`: every commit through your own `api.stores.useDevelopStore` (`commitEdit`, `resetParams`, `restoreEdit`, `applyPreset`), `api.develop.useParamScope().commit` and `api.develop.autoAdjust` is made in your extension's name, with nothing for you to do (3.2.8). Core's own steps (Original, Reset, the processing update) and steps saved before 3.2.8 have none. The steps an extension made are its **local history**, read with `api.develop.useLocalHistory(id)`.
- `goToLocalHistory(source, position)` moves only what `source`'s steps changed (its settings, extension values, and masks as a whole) to how they stood after its local step `position`, or before its first at -1. It is one undo step in `source`'s name, marked `local`, that keeps every other tool's later edits, so the global undo takes it back. `localUndo` and `localRedo` move one of its steps; a new change by `source` drops its local redo steps, as undo always does.
- A commit's `detail` (3.2.10) says what the step did when History can't work it out from one value: a control that sets several values at once (a range strip's near and far, a colour field's hue and saturation, a grade written as two lamp exposures) or one that edits an array. Write it as your control shows the values, `"Near 20% · Far 60%"`; History shows it beside the step's label in place of "2 changes" or nothing, and the step carries it as `detail`. A blank detail is left out. `api.develop.useParamScope().commit(label, { detail })` takes it too. Older builds ignore it.
- A step that turned a panel's own switch on or off carries `panelSwitch: { panelId, on }` (3.2.10). Show it by its label ("Local Contrast on") alone: whatever else the switch set with it belongs to the flip, not a change to list beside it.
- Commits build on the edit the catalogue holds, one at a time per photo, so steps another window stored are kept under yours.
- `bypassedPanels` holds the panels whose preview-off eye is held now, by panel id. Read it to leave a held-off effect out of a preview you render yourself, as the G'MIC extension does for its filters; change it only through `setPanelBypass`.
- Derive image aspect from `sourceSize`, not `photo.width/height`. It is `{0, 0}` until a frame is drawn. `fullWidth`/`fullHeight` are the decoded size before the upload cap; `native` is true while `api.develop.readSourceSample` has a sample (3.1.0).

### useUIStore

```ts
activeModule;   // "library" | "develop" or a registered module id
viewMode; gridSize; gridColumns; sortField; sortDirection;
groupBy; closedGroups;                             // 3.3.1
filter; activeFolder; detached: Set<string>;
setActiveModule; setViewMode; setSort; setFilter; clearFilters;
setGroupBy; toggleGroup;                           // 3.3.1
setActiveFolder; setGridSize; stepGridSize; setGridColumns;
markDetached; markAttached;
```

`setSort`, `setGridSize` and `stepGridSize` are saved and restored on the next launch.

`groupBy` (3.3.1) is the id of the [Library grouping](contributions.md#librarygroupingcontribution) in use, `null` for none, saved like the sort. `closedGroups` holds a key of core's for each group closed in the Library, and lasts the session.

`filter.edited` is `"any"`, `"edited"` or `"unedited"`. A photo counts as edited while its history stands on a step after the original, so undoing every step makes it unedited again. `sortField: "dateEdited"` sorts by when that step was made, with photos never edited counting as the oldest (3.2.6).

### useSettings

The user's preferences. The state is the settings object itself: `useSettings((s) => s.exportFormat)` or `useSettings.getState()`.

Treat it as read-only. Core writes through its own `updateSettings`, which saves the change and applies side effects such as UI scale; a raw `setState` does neither. Keep your own options in [`api.settings`](README.md#imperative-control-surfaces).

| Group | Keys |
|---|---|
| Interface | `uiScale`, `reduceMotion`, `uiFont`, `chipStyle` (3.2.9: `"chip"` or `"pill"`, how every chip looks), `selectedRowStyle` (3.2.9: `"accent"` or `"neutral"`, the tint behind every selected list row; draw it with `tokens.rowSelected`), `sliderJumpToCursor`, `colourInControls` (3.2.10: decorative colour in controls is drawn, such as a `Slider`'s `trackBackground`, a `NodeCurveEditor`'s `axisGradient` and a `MarkerStrip`'s `gradient`; off by default. Gate colour you paint yourself on it too), `dropdownWheelSelect`, `penPressureOpacity`, `penPressureFlow` and `penPressureSize` (3.4.0: what a pen's pressure changes on the shared brush; `brush.withPressure` follows them), `highlightTopSuggestion` (3.2.9: a suggestion list starts with its first row highlighted, so Enter takes it), `editingHighlights`, `colorOverrides`, `autoSaveCollapsedPanels`, `soloPanels` (3.2.8: expanding a dock panel collapses the others in its column), `pinnedPanels` (3.2.8: ids of the panels pinned to the top of their side column), `floatPanelHeight` (3.2.8: floating panels can be given a height), `panelDim` (3.3.1: how far the other panels and the bars fade around the expanded panel in use, 0 to 0.8), `offEffectControls` (3.2.10: `"hide"` or `"dim"`, what a `Section` whose `enabled` is false does with its body) |
| Canvas | `canvasSurroundOverride`, `canvasSurround`, `assessBorderPct`, `windowDim` |
| Accessibility | `highContrast`, `strongFocus`, `largerText`, `largerControls`, `lowercaseHeadings`, `reduceTransparency`, `showLabelNames` (3.3.1: a photo's colour label is written on its thumbnail and in its list row), `keyboardCanvasEditing`, `colorVisionFilter`, `syncOSAccessibility` |
| Startup, Library | `restoreLastProject`, `defaultGridSize`, `defaultSortField`, `defaultSortDirection`, `confirmRemovePhotos`, `showSubfolderPhotos`, `thumbnailFileType`, `thumbnailEdited`, `thumbnailCrop` (3.2.8: `"result"` or `"frame"`) |
| Catalogue | `catalogLocation` (`"in-folder"` or `"external"`), `externalCatalogDir` |
| Previews, cache | `previewSource`, `thumbMaxEdge`, `persistPreviews`, `rawCacheEnabled`, `rawCachePrefetch`, `rawCacheMaxEdge`, `decoderOrder` (3.2.6: each format's decoder ids in the order they're tried) |
| Develop | `developMaxEdge`, `developDynamicDetail`, `gpuSourceCacheBytes`, `developPrefetchNeighbors`, `highBitDepth`, `liveHistogram`, `developOpenZoom`, `developMaxZoom` and `developZoomStops` (3.2.8: how far the view zooms, and the status bar's zoom buttons after Fit), `displayProfilePath` (Linux: the monitor's ICC profile, `""` for none) |
| Export | `exportFormat`, `exportQuality`, `exportLongEdge`, `exportBundle`, `exportColorSpace`, `exportTiffBitDepth`, `exportPngBitDepth`, `exportIncludeMetadata`, `exportIncludeLocation`, `exportIfExists` (`"number"` or `"replace"`), `exportPresets` |
| Other | `singleKeyShortcuts`, `extensionTopic`, `checkExtensionUpdates`, `autoUpdateExtensions`, `onlyVerifiedExtensions`, `workspaceLockSwap` (3.2.10: `"ask"`, `"always"` or `"never"`, whether switching to a workspace uses the extension versions it keeps), `workspaceLockScope` (3.2.10: `"pixels"` or `"all"`, which extensions those are), `extensionsMaximized`, `preferencesMaximized` (3.2.6), `checkForUpdates`, `updateChannel` |

## Masks (the develop store's mask edits)

The masks, the tools that draw them and their selection are the Masking extension's (3.2.0); an on-image tool takes the canvas with [`api.develop.setCanvasTool`](#apidevelop). Core keeps the edits its mask scope makes:

```ts
updateMask(id, patch);            // a field of the mask; undefined drops it
updateMaskAdj(id, patch);         // the mask's core adjustments
updateMaskBag(id, patch);         // the mask's extension param bag
seedMaskPanelValues(maskId, owns); clearMaskPanelValues(maskId, owns);
```

**Notes**

- Write the masks themselves with `setParam("masks", next)`, a new array each time, and call `commitEdit(label)` once at the end of a gesture for a single undo step.
- Limits: `MAX_MASKS` 16, `MAX_MASK_COMPONENTS` 24 in total, `MAX_BRUSH_MASKS` 4. See [Core Data Types](types.md).
- Per-mask sub-panels edit through [`useMaskScope` or `useParamScope`](ui-shell.md#per-mask-panels-panelcontributionmask), not `updateMaskAdj`/`updateMaskBag`.
- `seedMaskPanelValues` sets a sub-panel's owned values to their defaults when it is added to a mask (or the mask is reset); `clearMaskPanelValues` clears them when it is taken off.

## `api.develop`

Hooks to align to, capture and decorate the live Develop view, plus helpers that render any catalogue photo.

```ts
useDevelopOverlay(): { rect: { x; y; w; h } | null; nonce: number };
useMaskScope(): MaskParamScope;   // only inside a PanelContribution.mask
useParamScope(): ParamScope;      // mask's values in a mask panel, else photo's
switchPanelsOff(edit, panelIds): { edit; taken }; // 3.2.9: an edit with panels off for good, and what that took out
setCanvasCursor(cursor, opts?: { priority?: number }): () => void;
adjustments: { list(); get(key); set(key, value) };
captureFrame(params, opts?: { asShown?; paramBag? }): Promise<ImageBitmap>;
captureFloatFrame(params, opts?: {                 // 3.1.0
  space?: StageSpace;                              // default linear Rec.709
  point?: "pre-output" | "output" | "scene" | "decode" | "mask" | "stage-input"; // default "pre-output"; "mask": 3.2.8; "stage-input": 3.2.9
  stage?: string;                                  // 3.2.9: the stage "stage-input" reads ahead of
  paramBag?; maxEdge?: number;                     // default 1280 px
}): Promise<FloatFrame | null>;  // { data: Float32Array; width; height; space; point; stage?; inputKey?; finalSource? }
capturePoints: readonly CapturePoint[];            // 3.2.9: the points captures take here
blendModes: readonly { id; label }[];              // 3.2.10: the modes slBlend takes, by index
readSourceSample(): Promise<SourceSample | null>;  // 3.1.0
readSource(opts?: { rect?: { x; y; width; height }; maxEdge? }): Promise<SourceRead | null>; // 3.4.0: { data; width; height; linear; finalSource }
captureRegion({ x, y, width, height }): Promise<{ bitmap: ImageBitmap; rect: { x; y; width; height }; frameWidth; frameHeight; colorSpace } | null>; // 3.2.7
renderPhotoFrame(photoId, params, paramBag?, opts?: { lossless?; maxEdge? }): Promise<ImageBitmap | null>; // maxEdge: 3.2.10
renderPhotoFloatFrame(photoId, params, opts?: { space?; point?; stage?; paramBag?; maxEdge? }): Promise<FloatFrame | null>; // 3.1.0; maxEdge at "mask": 3.2.8, at every point: 3.3.1; stage: 3.2.9
putPhotoData(key, data: Uint8Array | null, photoId?): void;  // null deletes; photoId: 3.2.8, another photo's
getPhotoData(key, photoId?): Promise<Uint8Array | null>; // photoId: 3.2.7, another photo's
putLocalPhotoData(key, data: Uint8Array | null, photoId?): void;  // 3.4.0: never in the project's history
getLocalPhotoData(key, photoId?): Promise<Uint8Array | null>;     // 3.4.0
removeLocalPhotoDataFromHistory(key): Promise<{ versions: number; removed: boolean }>; // 3.4.0
setPickDrag(tool: PickDragTool | null): void;      // 3.2.0; uv in each call: 3.2.9
usePickDragHeld(): boolean;                        // 3.2.0
probe(point): Promise<[r, g, b] | null>;            // 3.2.0
sampleView(point, paramBag?): Promise<[r, g, b] | null>; // 3.2.8
setCanvasTool(tool: CanvasTool | null): void;      // 3.2.0
useCanvasToolHeld(): boolean;                      // 3.2.0
setActionClaim(claim: ActionClaim | null): void;  // 3.2.10: { wants(action); onAction(action) }
setAreaPick(pick: AreaPick | null): void;          // 3.2.9: { onPick(area: FrameUvRect | FrameUv); onCancel?() }
HandleDot / HandleLine / HandleRing: Component;   // 3.2.9: { at | from, to | at, radius; hot?; selected?; cursor?; title?; onPointerDown?, … }
HandleShape: Component;                            // 3.2.10: { points; closed?; filled?; dashed?; hot?; selected?; cursor?; title?; onPointerDown?, … }
HandleLabel: Component;                            // 3.2.10: { at; text; anchor? }
createWheelSteps(): { push(e): number; reset() }; // 3.2.9: whole steps from wheel events
readDevelopedPixels(edge: number): Promise<{ data: Uint8Array; width; height } | null>; // 3.2.0
sourcePixels(): { data: Uint8ClampedArray; width; height } | null; // 3.2.0
onSourcePixels(listener): () => void;              // 3.2.0
probeMaskColour(u, v): Promise<[r, g, b] | null>;  // 3.2.0
showMaskCoverage(maskId: string | null): void;     // 3.2.0
setViewValues(values: Record<string, unknown> | null, options?: { maskId?: string | null }): void; // 3.2.1, maskId 3.2.9
prewarmStages(): void;                            // 3.2.4
registerBrushTip(tip: BrushTipContribution): void; // 3.2.1: { id, label, alpha: { width, height, data: Uint8Array } }
unregisterBrushTip(id: string): void; // 3.2.5: one of your own
brushTips(): readonly BrushTipContribution[]; // 3.2.5: every extension's tips, in order
useBrushTips(): readonly BrushTipContribution[]; // 3.2.5: React hook
registerMaskComponentKind(kind: MaskComponentKindContribution): void; // 3.2.8: a mask component whose coverage you compute
unregisterMaskComponentKind(name: string): void; // 3.2.8: one of your own
maskComponentKinds(): readonly RegisteredMaskComponentKind[]; // 3.2.8: every extension's kinds, in order
useMaskComponentKinds(): readonly RegisteredMaskComponentKind[]; // 3.2.8: React hook
refreshMaskCoverage(name: string): void; // 3.2.8: ask for your kind's coverage again
maskRasterChannels(masks: readonly Mask[]): Record<string, number>; // 3.2.8: component id -> raster channel 0..3, or -1
maskInputKey(): Promise<string | null>; // 3.2.8: key of the colour the open photo's masks compare
registerInputProfiles(resolver: InputProfileResolver): void; // 3.2.3: { resolve(photo, file) }
invalidateInputProfiles(): void;                   // 3.2.3
useMaskPanels(): MaskPanelEntry[];                 // 3.2.0: { id, title, owns, component, extensionParams }
usePanelSwitch(panelId: string): PanelSwitchProps | null; // 3.2.10: { enabled, onEnabledChange, switchDisabled? }; 3.2.12: atDefaults?
useOlderProcessing(): boolean;                     // 3.2.0
autoAdjust: { whiteBalance(); whiteBalanceAt(point); tone() }; // 3.2.0, each a Promise<void>
autoAdjust.forPhoto(photoId, { tone?, whiteBalance?, params?, paramBag? }): Promise<{ exposure?; contrast?; highlights?; shadows?; whites?; blacks?; temperature?; tint? } | null>; // 3.2.9
whiteBalance: WhiteBalanceModel;                   // 3.2.9: core's blackbody curve and gains, frozen
controls: { list(); get(key) };                    // 3.2.9: DevelopControlInfo { key, label, group, toolId, kind, min?, max?, step?, decimals?, unit?, choices?, default }
geometry(params, imageAspect): { region; inverse: number[]; forward: number[] }; // 3.2.9
maxCropForTransform(inverse, cropAspect, imageAspect): CropRect; // 3.2.9
labels: { updateProcessing: string };              // 3.2.9
curves: { makeEvaluator(points); buildLUT(curves, out?, offset?); buildLUTFloat(curves, out?, offset?); isIdentity(curves) }; // 3.2.9
passes: { atrousCascade(o); atrousDrawCount(sigma, max); bilateralGrid(o); bilateralGridDraws(sigmaSpatial, sigmaRange) }; // 3.2.9: StagePass builders
useLocalHistory(source: string | null): LocalHistoryView | null; // 3.2.8: { source, name, steps, cursor }
useHistorySources(): { id; name }[];               // 3.2.8: extensions with steps, latest first
useChosenHistorySource(): string | null;           // 3.2.8
chooseHistorySource(source: string | null): void;  // 3.2.8
```

**Local history**

- An extension's local history (3.2.8) is the steps it made on the open photo, read from the `source` each step carries (see `useDevelopStore`). `useLocalHistory(id)` gives its `steps` (`{ index, label, timestamp }`, where `index` is the step's place in `history`) and `cursor`, the step its settings show now: -1 before its first, and steps past it are its redo. Move it with `useDevelopStore`'s `localUndo`, `localRedo` and `goToLocalHistory`.
- `useChosenHistorySource` is the extension a local history view shows: the one behind the photo's latest step, or the one `chooseHistorySource` picked, until another extension makes a step or another photo opens. The History and Edit extensions share it, so the Edit panel's local undo acts on the extension the History panel's Local tab shows. It is held per window and never stored.

**Overlays and tools**

- Call `useDevelopOverlay` from a `develop-canvas-overlay` component. `rect` is the image in the overlay's local coordinates; `nonce` changes on zoom, pan, resize and photo switch, so re-align then.
- `useParamScope` lets one component serve as a panel's `component` and its `mask.component` (`maskId` is null outside a mask). Call `commit(label)` at the end of a gesture, or `commit(label, { detail })` to say what a gesture that set several values did (3.2.10).
- `setCanvasCursor` takes a cursor id, a [`CursorContribution`](contributions.md#cursorcontribution) or raw CSS. The highest `priority` wins (default 10). Call the returned release function when your tool deactivates.
- `setPickDrag` holds the canvas's pick-drag tool, an on-image drag that starts from a colour (HSL's target tool). While you hold it, a press on the image calls `onPress(point, uv)` at once, with the point in the canvas's pixels. If your tool has `onDown`, it then gets `onDown(rgb, point, uv)` with the colour the view shows there (sRGB, 0 to 1) once that is read, then `onMove(point, uv)` and `onUp()`; a quick click released before the colour is read still gets `onDown`, then `onUp` straight after (Safelight 3.2.10; earlier versions dropped it, and handed `onDown` the linear colour). `uv` (3.2.9) is the same point 0 to 1 across the frame the canvas holds, the pixels `captureFrame` and `captureFloatFrame` render, so a capture is measured at `uv` without capturing one first to learn its size. That frame is the photo through its crop and geometry, and only the part on screen while Develop is zoomed in so far that the photo fills the view; `uv` is null while the canvas holds no frame, and runs below 0 or past 1 where a drag leaves it. Every handler is optional. Holding Ctrl, Cmd or Space pans instead, and Escape lets go of the tool. The last extension to set a tool holds it; `setPickDrag(null)` lets go of yours only, and stopping your extension lets go too. From Safelight 3.2.10 a press in another extension's panel lets go of it as well, as does a press on a control another extension adds to a panel's header; your own panels, and your mask sub-panel inside Masking's, keep it. `usePickDragHeld` re-renders when yours is taken or dropped, for a pressed button.
- `setCanvasTool` hands the canvas to an on-image tool (crop mode, Guided Upright's lines, the heal brush). While it is held, its `overlay` component draws over the image inside the view and reads the mapping with `useDevelopOverlay` (`region`, `imageAspect`). It stacks above every `develop-canvas-overlay` component, so no other extension's overlay covers the tool or takes its pointer. The overlay re-renders when the view moves or what it subscribes to changes, not on every edit, so select what it draws with `useDevelopStore((s) => …)` rather than reading `getState()` while rendering. Core's own canvas gestures stand aside, zoom and pan too unless `zoomable`, and the live view draws `viewParams(params)` when given; the edit is untouched. Escape calls `onEscape` and lets the tool go. `onAction(action)` gets the Develop shortcuts pressed while it is held and returns whether it took one; core acts on those it didn't. `wants(action)` answers the same question without acting, so a key another handler also binds (Delete, `"mask.delete"`) goes to the tool when it would take it.

A tool that paints uses the official brush, Masking's, rather than its own (Safelight 3.2.8). `api.develop.brush.defaults` is where its size, feather, opacity and flow start (size is a radius as a share of the photo's height). `api.develop.brush.actions` are the eight rebindable brush shortcuts, which core hands only to the held tool: `[` and `]` size, `Shift+[` and `Shift+]` feather, `,` and `.` opacity, `Shift+,` and `Shift+.` flow. Answer `onAction` and `wants` with `api.develop.brush.step(action, settings)`, passing the settings your tool has by those names; it returns the setting and its new value, held to its range, or null for one your tool doesn't have. A tool whose limits differ passes them as a third argument, `step(action, settings, { size: { min: 0.002, max: 0.1 } })`; a step never moves a setting the wrong way. Draw `api.develop.BrushCursor` in the overlay (`at` the pointer, or `"centre"` while a size slider is dragged) and read the pointer with `api.develop.framePoint(el, clientX, clientY)`, which allows for the Interface scale. Don't listen for Ctrl, Cmd or Space yourself: while one is held, core hands the pointer to pan and zoom under a `zoomable` tool and every `develop-canvas-overlay` component. As with `setPickDrag`, the last extension to set a tool holds it, and `useCanvasToolHeld` re-renders when yours is taken or dropped. The canvas tool and the pick-drag tool both take a press on the photo, so only one of them is on at a time: arming a picker lets a held canvas tool go, and holding a canvas tool lets an armed picker go (Safelight 3.2.8). Neither is told Escape; follow `useCanvasToolHeld` or `usePickDragHeld` to switch your tool's button off.

Lay a stroke's dabs with `api.develop.brush.shouldStamp(last, cur, size, aspect)` and `api.develop.brush.lineDabs(from, to, dab, aspect)` rather than your own spacing (Safelight 3.2.9). They keep Masking's maths: a dab once the pointer is a quarter of the radius from the last, measured on screen (x scaled by `imageAspect`, so the spacing is round), with `last` null for a stroke's first dab; and a Shift+click line from the last point in equal steps past it, as a stroke of its own whose first dab carries `strokeStart`. `dab` is everything a BrushDab holds but `x`, `y` and `strokeStart`, plus any fields of your own, such as a paint colour, which every dab of the line carries; a `tip` goes on the first dab only, as the stroke's others inherit it. Both take a last `spacing`, a share of the radius, for a tip with spacing of its own. A painter that stamps registered tips lays each dab through `api.develop.brush.tipDabs(dab, tip, heading, aspect, random)` (Safelight 3.2.10), with `tip` the tip's `brush` settings: it gives the tip's `count` dabs, each scattered across the stroke by `scatter`, shrunk, turned and thinned by the jitters, and turned by `angle` and, for `followStroke`, along `heading`, the stroke's movement into the dab (zero on its first). The first keeps the dab's `strokeStart` and `tip`. `random` gives numbers from 0 to 1, four a dab in a fixed order, so a seeded source lays the same stroke again. Space the stroke with `api.develop.brush.tipSpacing(tip)` as the `spacing` above, and pass a Shift+click line's dabs through it one by one with the line's heading. With `tip` undefined, the round brush, a dab comes back as it is. Let a pen's pressure shape the stroke with `api.develop.brush.withPressure(settings, e)` (Safelight 3.4.0): it takes the settings your tool has, by their official names, and the pointer event, and gives back those Preferences ▸ Interface lets a press change, each as a share of itself. Opacity follows it unless told otherwise; a mouse and a finger get the settings as they are. Use it for a stroke's first dab, and for each move lay `api.develop.brush.strokeDabs(e, last, dab, aspect, spacing)` in place of `shouldStamp` and a dab of your own, where `last` is the dab laid before and `dab` the one at the pointer, as pressed. A mouse lays what `shouldStamp` would; a pen lays as many as the way needs, easing between the two, so a light, thin stroke has no holes. Keep the last one it gives as the next `last`. Lay a Shift+click line without `withPressure`, as its press is only a tap. Draw the painted area with `<api.develop.BrushMaskTint dabs={dabs} />` in your overlay: it tints it in the red core shows a mask's coverage in, at core's strength unless you pass `opacity`, follows each dab's feather, opacity, flow and erase as the bake does, and draws only the dabs a growing stroke adds. From Safelight 3.4.0 it holds each stroke to its opacity, as the mask does, however many of its dabs overlap, and draws a tip in its shape. In your panel, `<api.develop.BrushControls settings={…} onChange={…} onPreview={…} erase={…} onEraseChange={…} extras={…} />` lays out Size, Feather, Opacity and Flow as whole percentages on the shortcuts' ranges, as Masking does, each naming its shortcuts in its tooltip and reset by a double-click to `brush.defaults`; `onChange` gets the whole settings, `onPreview` true while a slider moves (draw `BrushCursor` at `"centre"` then), and the Erase switch shows only when you pass both `erase` and `onEraseChange`, with `extras` (a Show mask switch) beside it. Pass `edge` and `onEdgeChange` as well (Safelight 3.2.12) for an Edge aware switch, starting from `brush.edgeDefaults`, with a Sensitivity slider beneath it while it is on. While it is on, give each dab `edge: api.develop.brush.edgeStencil(frame, dab, edge.sensitivity)` when it is not undefined, with `frame` the `api.develop.captureFloatFrame(params, { point: "mask" })` frame in its default space, captured as the stroke starts and kept while `maskInputKey()` is unchanged. The dab then covers only what matches the colour and brightness under its centre, and the bake, BrushMaskTint and every export draw it so, since the edit keeps the answer. A painter that stamps registered tips offers them with `<api.develop.BrushTipPicker tips={api.develop.useBrushTips()} value={tipId} onChange={(id, tip) => …} />`: the round brush, then each tip, grouped under its `group`, with the picked one in the selected-row tint; `onChange` hands you the tip so you can load its `brush` settings. For a library or a layout of your own, `api.develop.brushTipThumbnail(tip, edge?)` gives a tip's shape as a white PNG data URL with its alpha, the densest pixel at full; use it as a CSS `mask-image` over `tokens.textPrimary` so it follows the theme.
- `setActionClaim` (3.2.10) takes Develop's tool shortcuts for your selection without holding the canvas: the brush keys and Delete's `"mask.delete"`, which core never acts on itself. In Develop a press of one goes to the held canvas tool first, then to each extension's claim in the order of their ids, and `onAction(action)` is called while `wants(action)` is true. While a claim wants Delete, the photo removal bound to the same key stands aside, as it does for a canvas tool; in the Library a claim takes nothing. Set it once and answer `wants` from your selection, so a selected mask can take Delete while a plain drag still pans and a click still zooms. It is dropped when your extension stops.
- `setAreaPick` (3.2.9) waits for one area of the photo, such as a spot to meter or a patch of film base, without an overlay of your own. The person drags a rectangle on the image, drawn in core's box with the pick cursor, or clicks, and `onPick` gets a `FrameUvRect` (`{ x0, y0, x1, y1 }`, corners in order and held to the frame) or, for a press that moved less than 4 px, a `FrameUv` (`{ x, y }`), both 0 to 1 across the frame as `setPickDrag`'s `uv` is. A held Ctrl, Cmd or Space pans and zooms instead, and the canvas is let go once the pick is made, so arm it again for the next one, from `onPick` if you like. It holds the canvas tool while it waits, so `useCanvasToolHeld` is true and it takes turns with every other on-image tool: Escape, or another canvas tool, picker or area pick taking the canvas, your own included, calls `onCancel`. `setAreaPick(null)` drops yours without calling either, and stopping your extension drops it too.
- `HandleDot`, `HandleLine` and `HandleRing` (3.2.9) are the handles on-image tools share, drawn inside your overlay's `<svg>` in `useDevelopOverlay` coordinates: a mark in the theme's text colour on a halo of its base surface (`--color-text-primary` on `--color-surface-0`), the pair every theme keeps apart, so it reads over any photo and follows the theme. Needs Safelight 3.2.10 for the theme's colours; 3.2.9 draws white on a dark halo. A dot sits `at` a point, a line runs `from` and `to`, and a ring of `radius` px goes around `at`. Each is dimmed at rest (the mark at 60 % for a dot, 85 % for a line or ring), at full strength while `hot` or `selected`, and a line or ring is drawn thicker while hot. A mark you draw yourself matches when it uses the same pair: `api.ui.tokens.textPrimary` for the mark, `api.ui.tokens.surface0` for its halo. Give it `onPointerDown` and it takes a press: a dot or a line within 10 px, a ring only along itself, 6 px either side, so a dot inside a small ring keeps its own press. The grab gets the drag's other pointer events (`onPointerMove`, `onPointerUp`, `onPointerCancel`, `onLostPointerCapture`, `onPointerEnter`, `onPointerLeave`), clicks and any `data-` attributes you pass, so capture the pointer on `e.currentTarget` as usual. It lights itself under the pointer; pass `hot` while it's dragged, so it stays lit when the pointer runs ahead of it. `cursor` is a cursor token, `"crop-move"` by default and `"crop-resize-ew"` for a ring, and a cursor theme's restyling reaches it; `"crop-rotate"` (3.2.9) is the turning cursor for a handle whose drag rotates. `title` is the grab's tooltip. Without `onPointerDown` a handle is only a mark, such as a line traced while the pointer is down. While a pick-drag tool is held, any extension's, every grab gives way so a press there picks. From Safelight 3.2.10 a line or ring can be `dashed`, for a reach or a guide shown rather than dragged; a line's `grab` sets how far either side of it a press takes it (10 px by default); a dot can show a `swatch` colour inside a ring of the mark (a light's colour, say) or a `glyph` on a halo disc in place of the dot: `"remove"`, a cross, for a click that takes something away, or `"split"`, a two-headed arrow, for the knob of a divider dragged sideways; and a handle given a `label` ("Light 2") takes the keyboard focus by Tab, so its `onKeyDown`, `onFocus` and `onBlur` reach you. A focus a press gave it (`focus()` in your `onPointerDown`) stays, so a key such as Delete reaches the handle you clicked. While a labelled handle has the focus its arrow keys are its own, never the app's photo switching, and a `data-own-keys` you pass joins them. A labelled handle is read out as a button, or as a slider with `role="slider"`, saying `valueText` ("40 %, 60 %") as its value; its arrow keys come to your `onKeyDown`.
- `HandleShape` and `HandleLabel` (3.2.10) draw the rest of an on-image tool in the same look. `HandleShape` is an outline through `points`: `closed` for a box or a triangle, `filled` for a small marker (filled with the mark, dimmed as a dot is until lit), `dashed` for a guide; it takes the same `hot`, `selected`, `cursor`, `title` and events, and with `onPointerDown` a press along its outline (anywhere on it when filled). `HandleLabel` writes `text` at `at`, centred unless `anchor` is `"start"` or `"end"`, in the theme's text colour haloed in its base surface; it is a mark only, the pointer passes through it.
- `createWheelSteps` (3.2.9) turns wheel events into whole steps, for a value that moves a step a notch, such as a curve node or an exposure under the pointer. Keep one per control, `push` each wheel event and move by what it returns, positive for a scroll up. A mouse notch is one step, or more for a large one, whatever the display scale makes of its delta; a touchpad's small deltas add up to a step rather than each making one, and a change of direction drops what they held. A horizontal wheel counts too, as Shift makes a vertical one on some systems. `reset` forgets what they held, such as when the pointer leaves.
- `readDevelopedPixels` reads the open photo's developed frame of the whole image, before the crop and transform, as RGBA8 rows from the top with its long edge at `edge` px (Upright detects lines in it).
- `sourcePixels` is a small 8-bit sRGB copy of the open photo's source (RGBA8 rows from the top, about 1024 px on its long edge), for searches of the image itself (Heal's source pick). It is `null` before the first frame. `onSourcePixels` calls you with each new one: another photo, or a new decode.
- `probeMaskColour` reads the colour a mask's colour range compares at a point of the live frame buffer (0 to 1 across `useDevelopOverlay` `rect`): scene-linear, before the display transform.
- `showMaskCoverage` tints a mask's coverage over the image, fading in and out, or with `null` none: the mask a masking panel points at.
- `setViewValues` gives the live view values for your own stages' params and textures, by qualified key (`"{stageId}.{key}"`), drawn over the photo's own: feedback that is not part of the edit, such as Paint Layers tinting the layer you hover. They are never saved, undone, exported or drawn in thumbnails. Each call replaces your last set, `null` clears it, keys of other extensions' stages are ignored, and holding your panel's preview off drops them. They are cleared when your extension stops. From 3.2.9, pass `{ maskId }` (your mask panel's `useParamScope().maskId`) and they are drawn over that mask's values instead, so they reach only the mask's copy of a [maskable](contributions.md#masks) stage: Wavelet Decompose shows one scale of a mask this way, inside the mask only. Each mask keeps its own set, and `null` with the same `maskId` clears only that one. Older builds ignore `maskId` and draw them over the photo's, so leave the view out of a mask panel there. A stage that only ever shows feedback, such as a focus overlay, should also declare [`viewOnly`](contributions.md#view-aids-viewonly), which keeps it out of captures, probes and the histogram as well.
- `prewarmStages` hints that your stages are about to be needed, when nothing else says so: a view aid the user can turn on with a key at any moment. The live view starts building, in the background, the programs their first frame would build: their passes' programs, and while a stage is dormant the program with it in. That frame then waits for none. A hint for programs already built costs nothing. Opening or hovering your panel gives the same hint by itself. Send it once the user is idle in Develop, not on every frame.
- `registerBrushTip` adds a brush shape that masks and paint strokes can stamp with, named by a dab's `tip` (see [`BrushDab`](types.md)). `alpha` is the shape's coverage, one byte a pixel, at most 128 px a side (`MAX_BRUSH_TIP_EDGE`). Tip ids are shared by every extension: registering your own id again replaces it, and another extension's id is refused with a warning, as is a malformed tip. Your tips go when your extension stops, and strokes that name them stamp the round disc until they are back. A tip may carry a `group` (a picker heading) and `brush`, the settings it was made for: `spacing`, `scatter`, `count`, `sizeJitter`, `angleJitter`, `flowJitter`, `angle`, `followStroke`. Core clamps them into range and stamps nothing by them; a painter loads them when the tip is picked (3.2.5) and lays its dabs by them with `api.develop.brush.tipDabs` (3.2.10).
- `unregisterBrushTip` takes back one tip of your own, as when the person removes it from your library; strokes that name it stamp the round disc from then on (3.2.5).
- `switchPanelsOff({ params, paramBag }, panelIds)` gives the edit with those panels switched off for good, by the rules the preview-off eye draws with: each panel's settings at their defaults, white balance at the open photo's as shot as the panel's reset leaves it, no pick of a display transform for a panel whose extension draws the photo's, so the photo follows the Preferences default (or takes the built-in one where that default is the extension's too), and its extension values dropped, while values an extension works out for the photo stay and so do the settings of a display transform the photo doesn't draw with (3.3.0). From 3.2.10 a stage setting the extension declares (a uniform) is written at its default rather than dropped, and one already there isn't taken, so Copy Settings and presets carry the panel off over a target's own values. `taken` is what that changed, as it stood: keep it, and merge it back over the edit to switch the panels on again. Nothing is committed; hand `edit` to `useDevelopStore`'s `restoreEdit` for one undo step. A panel already at its defaults gives `edit` unchanged and `taken` empty (3.2.9).
- `brushTips` and `useBrushTips` list every registered tip, whichever extension registered it, so a brush can offer another extension's tips in its picker (3.2.5).
- `registerMaskComponentKind` adds a kind of mask component whose coverage your extension computes (a fuzzy select, say). It is held as `{your id}.{name}` (`name`: lower-case letters, digits and dashes); a malformed kind is refused with a warning, and registering a name you hold again replaces it. `create()` makes a new component's `values` (plain JSON, kept up to 16 KB, saved in the mask as `component.extension = { type, values }`); `onPoint(values, { u, v, alt, shift })` turns a click on the photo into new values or `null` (leave it out for a kind with nothing to place, such as a subject a model finds: Masking 3.1.6 makes its component straight from its menus, and earlier Masking versions make it from `create()` at the next click); `markers(values)` lists source-UV points to draw; `Controls` is its panel, given `values`, `setValues(patch)` and `commit(label)`; `coverage({ photoId, componentId, values, signal })` resolves a `{ width, height, data }` bitmap of the whole uncropped source, one byte a pixel, row 0 at source v 0 (as a brush dab's y), or null. A callback that throws answers a safe value (`{}`, `null`, `[]`) and is logged under your extension; `Controls` runs inside Masking's own error boundary. Core renders at most 4 extension components per photo (`MAX_EXTENSION_MASK_COMPONENTS`), by `maskRasterChannels`: each takes the channel of its place among extension components across the masks in order, and the fifth and later get -1. Your kinds go when your extension stops; components that name a type nothing holds stay in their masks and cover nothing (3.2.8).
- `unregisterMaskComponentKind` takes back one of your kinds; `maskComponentKinds` and `useMaskComponentKinds` list every kind with its `type`, `owner` and `generation`. `refreshMaskCoverage(name)` bumps your kind's generation, so `coverage` is asked for again for the values the components already hold; it works on your own kinds only (3.2.8).
- Core asks `coverage` when a frame of the photo first needs it: the live view, a thumbnail, an export or a headless frame, each of which waits for it but the live view. It resamples each bitmap to one size (the largest given, at most 2048 px on its long edge) and packs the photo's extension components into Masking's raster a channel each, an inverted component inverted there, so a component whose coverage is `null`, or isn't in yet, covers nothing, inverted or not. New values, a new generation or another photo make a new raster; the live view keeps drawing the last one while the next is made (3.2.8).
- `data` must hold `width × height` bytes. A bitmap whose data is of a size one or two pixels off a side (at most 1% of it), such as a mask made from the camera preview and given at the RAW's size, is read at the size its data has when only one such size fits. Any other covers nothing, and Safelight warns once per photo and component in the console, which **Developer Tools** and **Report an issue** show, naming your extension, the size given and what the data holds. Needs Safelight 3.3.1; before, both covered nothing and nothing was said.
- `registerInputProfiles` lets one extension read non-RAW photos (JPEG, PNG, WebP, AVIF, TIFF, NetPBM) through their colour profiles. Each load of such a photo calls `resolve(photo, file)` with `{ id, filename, inputProfile }` and the original as a `Blob`. Answer an `InputTransform` (below) or `null`, which leaves the file to core: a TIFF or 16-bit PNG through the profile it carries, a matrix one or one of lookup tables (3.3.1), anything else as the browser reads it. Core then decodes the file's codes without colour management (8-bit; since 3.3.1 a TIFF's, 16-bit PNG's or 16-bit NetPBM file's own 16 bits, or its floating-point samples with white at 1, unless the photo keeps the older reading its edits were made on), puts each channel through its `trc` table (past its ends along the line of its last two samples) and the three through `toRec709`, and clamps nothing. Colour outside sRGB arrives as negative channels, as it does from a RAW. Develop, exports, headless renders and edited thumbnails use the result; the Library's plain grid previews stay core's own reading. HEIF photos are read through their own colour information instead, and a photo an extension decoder reads (`api.library.registerDecoder`) isn't passed to the resolver (3.2.6).
  - `null`, a throw, an answer later than 3 s or an invalid transform leaves the photo to Safelight's own reading: a TIFF or 16-bit PNG through the profile it carries (3.3.1), any other file through the browser's decode, which converts to sRGB as before. So does a decode or conversion that fails afterwards.
  - One extension holds the resolver. Another's is refused with a warning naming the holder. Registering again replaces your own, and it is dropped when your extension stops.
  - Safelight remembers the last extension that registered one. While the app starts, a non-RAW photo opened in Develop waits for that extension to register, for at most 3 s, if it is installed and turned on. Without one, no photo waits.
  - The converted photo renders display-referred: no base curve, no camera baseline and no clipped-highlight reconstruction. Texture, Clarity and noise reduction treat it as a linear source, so it differs slightly from the same file on the browser's path.
  - Call `invalidateInputProfiles` when your answers change with no photo's token changing: a setting, or a profile added or removed. Converted photos load again and their edited thumbnails are drawn again.

```ts
interface InputTransform {
  trc: [Float32Array, Float32Array, Float32Array]; // encoded [0, 1] to linear, 2 to 65536 samples at even steps, all the same length
  toRec709: number[];                              // profile-linear RGB to linear Rec.709 (D65), row-major, 9 numbers
}
```

  A code `c` is read at `p = c / 255 * (n - 1)`, interpolated linearly between the samples around it. Every sample and matrix entry must be finite.
- `useMaskPanels` lists the panels that can be added to a mask (`PanelContribution.mask`), in their `order` then by title. `extensionParams` is true for one that owns an extension's params, which run inside the mask only at the current processing. Draw one inside `components.MaskScope`; the develop store's `seedMaskPanelValues` and `clearMaskPanelValues` set or clear its values when it is added or removed.
- `usePanelSwitch(panelId)` (3.2.10) is a panel's own on/off switch (`PanelContribution.switch`) in the scope it runs in: a mask's inside `components.MaskScope`, the photo's elsewhere. Hand it to `components.PanelSwitchButton` in a mask sub-panel card's header and `components.PanelSwitchBody` around its body, so it looks and works as in the dock; null for a panel without one. See [UI Shell](ui-shell.md#the-effects-onoff-switch-panelcontributionswitch).
- `probe` reads the colour the canvas shows at a point in its pixels (sRGB, 0 to 1) from the live frame, or `null` with no frame. Before Safelight 3.2.10 it gave the linear colour instead.
- `sampleView` is what `ColourField`'s eyedropper reads, for a picker of your own on `setPickDrag`: call it from `onPress` with the point. It captures the view with `paramBag` merged over the photo's, and over each mask's copy of a stage the bag names, so `{ "{stageId}.on": 0 }` leaves your own effect out, and returns the average of the 5×5 pixels around the point (sRGB, 0 to 1). It is `null` off the frame, without a renderer, or when another photo opened before the capture landed.
- `autoAdjust` runs core's Auto White Balance, the white-balance eyedropper at a canvas point, or Auto Tone to convergence, then commits one undo step. Each needs the frame's histogram (`useDevelopStore` `histogram`) and does nothing without one, and only one runs at a time. Pair `whiteBalanceAt` with `setPickDrag`: call it from `onPress` with the point.
- `adjustments` reaches core values inside structured params (`"vignette.amount"`, `"grain.size"`) that `setParam` can't set alone. `set` is live with no history entry: call `commitEdit` yourself.

**Core's models** (3.2.9)

Read core's own models rather than keeping a copy: copies drift, and a value worked out from one then means something else to the render.

- `autoAdjust.forPhoto(photoId, options)` runs Auto Tone (`tone: true`), Auto White Balance (`whiteBalance: true`) or both on any catalogue photo, open or not, for a batch tool. It takes the steps the Auto buttons take, measures each on a `renderPhotoFrame` frame of the values the step before set, and stops when they settle: up to 8 passes, or 10 for both, each the cost of a `renderPhotoFrame`. Nothing is committed. It resolves to the values reached for what you asked for (Exposure, Contrast, Highlights, Shadows, Whites and Blacks; Temp and Tint), for you to apply and commit, or `null` for a photo the catalogue doesn't hold or one a frame of couldn't be rendered, so nothing that wasn't measured comes back. It starts from `params` and `paramBag`, by default the photo's edit as it stands: Develop's live values for the open photo, its saved edit for any other. White balance is solved against the as-shot temperature the frame is drawn with.
- `whiteBalance` is the blackbody model the White Balance stage and the Auto buttons translate Kelvin through. `blackbodyLinear(k)` is a blackbody's linear RGB; `gain(k, asShotK)` the green-normalized gains for Temp `k` on a photo shot at `asShotK`, unity where they agree; `gains(k, tint, asShotK, processVersion)` the gains the stage multiplies a pixel by, Tint and the process version's luminance rule included; `tintGain(tint)` and `tintForGreenGain(g)` go between Tint and its green gain; `kelvinForGainRatio(Math.log(gainR / gainB), asShotK?)` finds the Temp for a red-to-blue ratio; `kelvinFromGains(r, g, b)` the as-shot Temp a camera's multipliers imply. `TEMPERATURE_MIN`, `TEMPERATURE_MAX` and `TINT_RANGE` are the sliders' limits. It is frozen.
- `controls` describes core's develop values as their panels show them, such as a histogram that drags Exposure or a panel that shows Basic's sliders: `key` (dotted into a structured value, `"vignette.amount"`), `label`, `group`, the `toolId` of the official extension whose panel shows it, `kind`, and for a number `min`, `max`, `step`, `decimals` and `unit`, for a choice its `choices`. `default` is what a fresh edit holds; Temp's (`defaultFrom: "asShot"`) is the open photo's as-shot temperature. `get(key)` is undefined for a key core doesn't hold. Each call hands out fresh copies.
- `geometry(params, imageAspect)` is the photo's geometry: the crop `region` and the matrices between the transformed image and the source, `inverse` (where a point of the frame reads) and `forward`, each 3×3 row-major on image coordinates 0 to 1 from the top-left. It is what the geometry stage (Crop & Straighten's) derives from the params, as Develop draws them, so a stopped Transform's values are left out as they are on the canvas; without a geometry stage it is the whole image, unchanged. Pass every param, such as the store's with your change spread over them. Each call hands out a fresh copy.
- `maxCropForTransform(inverse, cropAspect, imageAspect)` is the largest crop centred on the transformed image with no empty corner through `geometry`'s `inverse`. A positive `cropAspect` (width to height, in pixels) keeps that ratio; 0 shrinks the whole frame evenly.
- `labels.updateProcessing` is the history label core writes for Update processing, for an extension that matches or shows that step.
- `curves` is the tone-curve maths core's Tone Curve and mask curves render with, for a stage that builds its table from `ToneCurves` instead of copying it. `makeEvaluator(points)` is the monotone curve through the points (Fritsch–Carlson: no overshoot, flat past the end points, held to 0..1). `buildLUT(curves, out?, offset?)` composes the master curve with each channel's, `channel(rgb(x))`, into 256 RGBA bytes with alpha 255, written into `out` at `offset` for an atlas of several; `buildLUTFloat` is the same table as floats with alpha 1, which keeps a gentle curve's steps under 1/255 (upload it as an RGBA float texture). `isIdentity(curves)` is true when every channel is the straight line from (0, 0) to (1, 1), so a stage can go dormant. Draw an editor for a curve through nodes of your own with [`components.NodeCurveEditor`](components.md#nodecurveeditor).
- `passes` builds the passes several stages share from core's one copy of their GLSL, so a stage no longer keeps its own; each returns a `StagePass` for your stage's `passes`, and the same values draw the same pixels in every release. See [Shared passes](contributions.md#shared-passes-apideveloppasses).

**Captures of the live view**

- `captureFrame` renders the open photo with any params, aligned to the view. By default it is a measurement frame: sRGB, without the clipping warning, mask overlay or sharpening preview. `asShown: true` keeps them, for drawing over the canvas.
- A capture's params and `paramBag` never reach the live view or the histogram, Auto Tone, Auto White Balance or Upright. Use `paramBag` to render an auxiliary image (a gain map, a mask) aligned to the view.
- `captureFloatFrame` returns RGBA floats, rows top-down. `"pre-output"` is the signed colour the output stage receives (clamped to [0, 1] on version 1 photos), `"output"` is sRGB in [0, 1], `"scene"` is what the display transform receives, and `"decode"` (3.2.6) is the linear colour the decode and noise-reduction stages leave, ahead of the built-in noise reduction, white balance and every later tool. It is `null` without float render targets, with no photo open, or when the GPU can't hold the frame.
- `maxEdge: Infinity` gives the full view (about 180 MB at 4096 px, more on the GPU). A smaller frame is the full one averaged down, so ask for full size only when you need the detail.
- `point: "mask"` (3.2.8) is the colour the mask components compare: scene-linear, after white balance and the tone tools, before any mask applies. It covers the whole uncropped source in source UV, without the crop or the geometry stages, so row 0 is source v 0, the orientation of a brush dab's y and of a mask coverage bitmap. It is read at most 2048 px on its long edge. The frame carries `inputKey`, what `maskInputKey()` answers for its params and source, and `finalSource`, false while Develop still draws from the camera preview before the RAW decodes: fill a region from such a frame again once a final one comes. A mask capture never waits for the mask raster your own kind may be making.
- `maskInputKey()` (3.2.8) is a key of that colour for the open photo: it changes with an edit, a stage ahead of the masks or the source that changes it (exposure, white balance, a denoiser), and holds through masks, the crop, geometry and every tool after the masks. The same edit gives the same key in every session, so you can save it beside a region you filled and fill again only when it changes. `null` with no photo open.
- `point: "stage-input"` (3.2.9) with `stage` set to a stage's id is the colour that stage receives: right ahead of its own block and its mask copies, in the view's frame as `"scene"` is, `lin` for a stage from decode through tone-map and `c` for a display stage. A scene-linear stage measures a colour chart as it will see it this way. The input is taken where the stage runs even while it is dormant. The frame is `null` for an id that isn't registered, a geometry or view-only stage, a stage of another display transform and a stage the GPU refused.
- `capturePoints` (3.2.9) lists the points this build takes. 3.2.8 draws a point it doesn't know as `"output"` and labels the frame with the point you asked for, so check `api.develop.capturePoints?.includes("stage-input")` before asking for one, and fall back to `"scene"` with your stage's values set to do nothing.
- `captureRegion` (3.2.7) draws a small patch of the live frame at the frame's own pixels, whatever the view is zoomed to: what a magnifier shows at true pixel scale. The frame is the view's whole frame at fit, at most the Develop render resolution (the pixels Develop's zoom counts), over the region the view shows. Drawn at `useDevelopOverlay` `zoomScale` (3.2.7) device pixels a frame pixel, it matches Develop's 100 %: `zoomScale` is 1, except with Dynamic render resolution on a RAW larger than the frame Develop holds, where Develop's zoom counts the photo's own pixels. `x` and `y` are the patch's centre, 0 to 1 across the frame (`useDevelopOverlay` `imageRect`), and `width` and `height` its size in frame pixels, 1 to 1024. The patch is drawn as the canvas shows it, with the view's overlays and in the screen's space. Only the patch is drawn, away from the canvas, so the live view isn't touched and a small patch is cheap enough to ask for as the pointer moves; keep one request in flight. Near an edge only the part inside the frame is drawn, and `rect` says where the bitmap sits. `colorSpace` is the canvas's (`"display-p3"` on a wide-gamut screen): open your 2D context with it, or wide colour clips. It is `null` with no photo open, between photos, without float render targets, or for a patch wholly outside the frame. The Magnifier Loupe extension uses it.
- `readSourceSample` gives up to 1024 px from the centre of the open RAW at native resolution: linear Rec.709, white balance applied, before every edit. It is `null` for bitmaps and until the RAW decodes; wait for `useDevelopStore` `sourceSize.native` to be true. Each call copies about 16 MB.
- `readSource` (3.4.0) gives any part of the source the open photo develops from, ahead of Heal and every edit, as floats: `rect` is the part, 0 to 1 across the uncropped photo (all of it when left out), and `maxEdge` its long edge in pixels, 1280 by default and 4096 at most, never enlarged. It is read at the size Develop holds the photo at, and holds what stages that set [`redrawsSource`](contributions.md#redrawing-the-source-redrawssource) drew. `linear` says whether the values are proportional to light. `finalSource` is false while the camera preview stands in for a RAW: wait for the photo's own decode before keeping anything made from it.

**Rendering any photo**

- `renderPhotoFrame` and `renderPhotoFloatFrame` render any catalogue photo small, for measurement, whatever Develop has open (batch Auto Tone, say). `null` if the photo can't render.
- Render a photo from its look in `api.catalog.getLook(photoId)` (3.2.8): for a photo with no edit, that is exactly what Develop opens it on, this build's defaults at the current process version with the photo's as-shot white balance. Don't use `normalizeParams({})`: params without a `processVersion` are a version 1 edit, drawn with the frozen version 1 look and every installed stage.
- Built-in stages add their entries from `params` (Detail noise reduction) and win over the same keys in `paramBag`. Set `luminanceNR` and `colorNR` to 0 for a frame without it.
- `renderPhotoFrame` decodes from a JPEG. Pass `lossless: true` (PNG, 3.0.1) for a frame that carries data. A lossless or float frame is `null` where only the grid's camera preview could stand in for the photo.
- `renderPhotoFrame` with `maxEdge` (3.2.10) draws the photo at that long edge instead of small, up to its own size (`Infinity` for all of it) and the GPU's largest texture: another photo drawn into an export at the export's size, say. The source is held at that size apart from the measuring one, so the first large frame costs a decode at that size. Anything but a positive number draws the small frame; older builds ignore it. The frame is always the whole photo: one the graphics card can't draw whole is `null`, with the reason in the console. Before 3.3.1 a frame of more than about 33 megapixels (5760 × 5760 pixels in all) held only the lower left part of the photo, so an extension that has to work there should ask for less.
- `renderPhotoFloatFrame` is at most 640 px on its long edge; `maxEdge` asks for up to 2048 px (3.3.1; older builds take it at `"mask"` only). Its `finalSource` is false while a preview stood in for the photo (on every frame from 3.3.1): measure again later rather than keep what such a frame gave. Read several frames of one photo at one `point` where you can: the first frame at a point builds a GPU program of its own, which takes seconds on Windows when it hasn't been built before. From 3.3.1 the frame waits for it while Develop goes on drawing; on older builds Develop stands still meanwhile.
- `renderPhotoFloatFrame` at `point: "mask"` (3.2.8) is the live mask capture's frame for any photo, read at `maxEdge` up to 2048 px (default 640) from a source held at 2048 px, with `inputKey` and `finalSource` (false when a stored or embedded preview stood in for the original).

**Per-photo data.** `putPhotoData` stores an opaque blob for the photo open in Develop, under a key namespaced to your extension, outside the catalogue file. Use it for large payloads such as a warp field. You own the format and when to load and save. From 3.2.8 `putPhotoData(key, data, photoId)` writes another photo's blob (a photo the catalogue holds), and a `getPhotoData` of it sees the new data at once, before the write lands. Every version of the project's [history](git.md) holds this data, so it goes along when a history is pushed or a branch is shared.

**Per-photo data that stays on this computer** (3.4.0). Use `putLocalPhotoData` and `getLocalPhotoData` instead for data that is nobody else's business, such as faces. They work the same way, but the data is in no version of the project's history, so it reaches no remote and nobody in Studio Collab. Safelight sees to that where it writes the history; there is nothing for you to do.

- **Once a key is used this way in a project, it stays so.** The first call for it, a read or a write, keeps the key's data out of that project's history from then on, also while your extension is off and after all of it is deleted. `putPhotoData` with the same key no longer reaches the history there either.
- **Moving over from `putPhotoData`:** keep the key and change the calls. Safelight moves what is stored under it, and a read finds it before and after. Make the first call when your extension starts or a project opens (`getLocalPhotoData` for the photos, say), so the next version is made without it.
- **The history never touches it:** going back to an older version, switching branches and merging neither bring old data back nor delete what is there. It doesn't follow the history back either, so don't count on the two to match.
- **Versions saved before** still hold what `putPhotoData` stored. `removeLocalPhotoDataFromHistory(key)` takes it out of them. Safelight asks the person first, with how many versions hold some and that copies already pushed or shared keep it. Call it only when the person asks for it, from a button that says what it does, in the main window. `removed` is false when no version holds any, or the person said no.
- **Where it is:** `local-blobs/` in the project's working folder (`.safelight`), not in the person's profile. Copying the whole project folder copies it, and a folder on a shared or synced drive shares it. Say so where you tell people what you keep.

Members marked 3.1.0 are undefined on older builds: check for them, or set `minAppVersion` in the [manifest](../extensions/README.md#manifest). Below `minAppVersion` an extension is neither installed nor started, a dev-folder copy included (3.2.9).

## `api.params`

Read-only metadata for the stage uniforms every installed extension contributes. Use it to drive or inspect another extension's sliders (a speed-edit scrubber, a preset browser).

```typescript
api.params.list(): ParamDescriptor[];
api.params.get(qualifiedKey: string): ParamDescriptor | undefined;
api.params.format(qualifiedKey: string, value: number, options?: { change?: boolean }): string; // 3.2.10

interface ParamDescriptor {
  qualifiedKey: string;    // "<stageId>.<uniform>", e.g. "film-sim.halation.amount"
  localKey: string;
  stageId: string;
  stageName: string;       // the owning stage's display name
  extensionId: string;
  extensionName: string;   // the owning extension's manifest name
  glslType: GlslType;
  length?: number;         // an array uniform's length; its value is a flat number array
  default: number | number[] | boolean;
  range?: { min: number; max: number; step?: number };
  label?: string;
  computed: boolean;       // 3.2.9: worked out for each photo, never an edit
  display?: ParamDisplay;  // 3.2.10: how its slider shows the value
}
```

**Notes**

- Values live in `useDevelopStore`'s `paramBag`. Read `paramBag[qualifiedKey] ?? descriptor.default`, write with `setDynParam(qualifiedKey, value)`.
- Pass a new array or object whenever one changes (a painted `BrushDab[]` included). A value edited in place never reaches the renderer.
- The list is not reactive. It changes only as extensions load and unload.
- A stage's data key declared as a [`DataKeyDeclaration`](contributions.md#processingstagecontribution--gpu-stage) is listed like a uniform, though no uniform binds it (3.2.10).
- A uniform declared only on a stage's passes is listed like one on the stage (3.2.9). A key the stage and its passes both declare is listed once, as the first declaration describes it, the stage's own before its passes'. Earlier builds list only the stage's own uniforms.
- `computed` (3.2.9) is true for a uniform declared `computed`: its extension works the value out for each photo, from its lens, metadata or pixels. Copy Settings and presets leave such values out. A tool that copies or blends looks between photos should leave them out too, so each photo keeps its own.
- `format` (3.2.10) shows a stored value as its slider does, through the uniform's [`display`](contributions.md#how-a-value-reads-display): Local Contrast's Detail stored as 1.75 reads `"275"`. With `{ change: true }` the value is a difference (after − before), mapped without the offset and always signed, as a History step's `"+100"`. A value above 0 is signed when the slider's shown range runs below 0, as the slider signs it. A value one of its `display.options` names reads as that name, `"Colour"`; a change never does, so for such a value show the value after the change. An unknown key shows the value itself, to 2 decimals at most. Show other extensions' values with it rather than printing the stored number.

## `api.layers` (3.4.0)

Pictures laid over a photo's development, each with its opacity, blend mode and mask, without changing the original. Core keeps the list in the photo's edit and the pixels in the project's `.safelight/` folder. Extensions do the rest, and one can do all of it or any part:

- **draw** the layers, with a stage that has a [`layers` texture](contributions.md#the-photos-layers-layers-340). Core itself draws none: without such an extension, layers are kept but show in neither the view nor exports;
- **show a panel** for them, from the list, whoever made each layer;
- **make** layers, and make them again when the photo's edit has changed under them.

It needs Safelight 3.4.0: set `minAppVersion` to it. On older builds `api.layers` is undefined.

```typescript
max: number;                                                    // 4
list(photoId?): Promise<readonly PixelLayer[]>;                 // bottom to top
useLayers(): readonly PixelLayer[];                             // the open photo's, as Develop draws them
useMissing(): readonly string[];                                // ids of those whose pixels aren't on this computer
input({ photoId?, maxEdge? }?): Promise<LayerInput | null>;     // the photo as it reaches its layers, whole
add(picture, { name?, visible?, opacity?, blend?, mask?, recipe?, from?, also?, photoId? }?): Promise<string>;
replace(id, picture, { from?, recipe?, photoId? }?): Promise<void>;
update(id, { name?, visible?, opacity?, blend?, mask?, recipe? }, { live?, photoId? }?): Promise<void>;
registerMaker({ make(input, layer, signal), blocked?(layer) }): void;  // how your layers are made again
useOutdated(): readonly { id; updating; blocked }[];            // the open photo's, made before the latest edits under them
remake(id, { signal?, photoId? }?): Promise<void>;              // has a layer's maker make it again
move(id, index, { photoId? }?): Promise<void>;                  // 0 is the bottom
remove(id, { photoId? }?): Promise<void>;
picture(id, { photoId? }?): Promise<ImageBitmap | null>;
drawnBy(): { id; name } | null;                                 // null: layers are kept but don't show
```

A `PixelLayer` has `id`, `name`, `by` (the extension that made its picture), `visible`, `opacity` (0 to 1), `blend` (an index in `api.develop.blendModes`), `mask?` (a mask's id), `recipe?`, `madeFrom?`, and its `pixels` (`width` and `height`).

### A whole extension

This one draws the layers, lists them in a panel and makes one: a soft copy of the photo. Put it in a folder as `dist/index.js`, beside a `safelight.json` with an `id`, a `name`, a `version`, `"main": "dist/index.js"` and `"minAppVersion": "3.4.0"`. It needs no build.

```javascript
export function activate(api) {
  const h = api.react.createElement;
  const { Button, Field, List, ListRow, Select, Stack } = api.ui;
  const told = (work) => work.catch((e) => api.ui.notify({ tone: "error", message: e.message }));

  // Draws the photo's layers, whoever made them.
  api.registerProcessingStage({
    id: "acme.layers.draw",
    name: "Layers",
    phase: "effects",
    priority: 40,
    space: { encoding: "perceptual" },
    textures: [{ key: "layers", kind: "layers" }],
    dormantWhen: { layers: 0 },
    uniforms: [],
    glsl: `for (int i = 0; i < ${api.layers.max}; i++) {
      vec4 picture = layers(i, srcUv);
      if (picture.a > 0.0) c = mix(c, slBlend(layersBlend(i), clamp(c, 0.0, 1.0), picture.rgb), picture.a);
    }`,
  });

  // Makes a layer, and says how to make it again after the photo's edit changed.
  const soften = (image, radius) => {
    const sharp = new OffscreenCanvas(image.width, image.height);
    sharp.getContext("2d").putImageData(image, 0, 0);
    const soft = new OffscreenCanvas(image.width, image.height);
    const ctx = soft.getContext("2d");
    ctx.filter = `blur(${radius * image.width}px)`;
    ctx.drawImage(sharp, 0, 0);
    return ctx.getImageData(0, 0, image.width, image.height);
  };
  api.layers.registerMaker({
    blocked: (layer) => (layer.recipe?.radius > 0 ? null : "Made by a newer version of this extension"),
    make: async (input, layer) => soften(input.image, layer.recipe.radius),
  });
  const addSoft = async () => {
    const input = await api.layers.input();
    if (!input) return;
    const recipe = { radius: 0.01 };
    await api.layers.add(soften(input.image, recipe.radius), { name: "Soft", opacity: 0.5, from: input, recipe });
  };

  // Lists the open photo's layers, the top one first, with the chosen one's settings.
  function LayersPanel() {
    const layers = api.layers.useLayers();
    const missing = api.layers.useMissing();
    const outdated = api.layers.useOutdated();
    const masks = api.stores.useDevelopStore((s) => s.params.masks);
    const [chosenId, choose] = api.react.useState(null);
    const layer = layers.find((l) => l.id === chosenId) ?? layers.at(-1);
    const old = outdated.find((o) => o.id === layer?.id);
    const set = (settings, options) => told(api.layers.update(layer.id, settings, options));
    // The step a drag ends with: the value the last live update left.
    const commit = async () => {
      const now = (await api.layers.list()).find((l) => l.id === layer.id);
      if (now) await api.layers.update(now.id, { opacity: now.opacity });
    };
    return h(Stack, { gap: 6, style: { padding: 12 } },
      h(Button, { size: "sm", onClick: () => told(addSoft()) }, "Add a soft copy"),
      h(List, { ariaLabel: "Layers" }, layers.map((l, place) =>
        h(ListRow, {
          key: l.id,
          label: l.name,
          detail: missing.includes(l.id) ? "Pixels missing" : api.develop.blendModes[l.blend]?.label,
          selected: l === layer,
          visible: l.visible,
          onClick: () => choose(l.id),
          onToggleVisible: () => told(api.layers.update(l.id, { visible: !l.visible })),
          actions: [{ label: `Move ${l.name} up`, icon: "↑", disabled: place === layers.length - 1, onClick: () => told(api.layers.move(l.id, place + 1)) }],
          onRemove: () => told(api.layers.remove(l.id)),
        })).reverse()),
      layer && h(Select, {
        value: String(layer.blend),
        options: api.develop.blendModes.map((m, i) => ({ value: String(i), label: m.label })),
        ariaLabel: "Blend mode",
        onChange: (v) => set({ blend: Number(v) }),
      }),
      layer && h(api.components.Slider, {
        label: "Opacity", min: 0, max: 100, defaultValue: 100,
        value: Math.round(layer.opacity * 100),
        onChange: (v) => set({ opacity: v / 100 }, { live: true }),
        onCommit: () => told(commit()),
      }),
      layer && h(Field, { label: "Mask" }, h(Select, {
        value: layer.mask ?? "",
        options: [{ value: "", label: "No mask" }, ...masks.map((m) => ({ value: m.id, label: m.name }))],
        ariaLabel: "Mask",
        onChange: (v) => set({ mask: v || null }),
      })),
      old && h(Button, {
        size: "sm",
        disabled: old.updating || old.blocked !== null,
        title: old.blocked ?? "Make it again from the photo as it is now",
        onClick: () => told(api.layers.remake(layer.id)),
      }, old.updating ? "Updating…" : "Update"));
  }
  api.registerPanel({
    id: "acme.layers.panel",
    title: "Layers",
    component: LayersPanel,
    defaultDock: { module: "develop", direction: "right", order: 9, width: 250 },
    modules: ["develop"],
  });
}
```

### Making a layer

- `input()` is the photo as it reaches its layers: `input.image` is an 8-bit sRGB `ImageData` of the whole photo, before its crop, straighten, Transform and lens correction. It rejects while no extension that draws layers is on, and is null when the photo can't be drawn.
- It is as large as Develop holds the open photo, up to 4096 px. The first of a session takes a few seconds while its program is built; the next ones come at once. Ask for more with `maxEdge`, up to 16.7 million pixels and 8192 px on the long edge: the photo is then decoded first, which takes seconds for a RAW.
- Hand the input back as `from`, so the picture is laid over the whole photo at whatever size it came out, and follows every later change of the crop.
- Without `from`, the picture is taken to be of the photo as its crop and Transform show it now, which is what `captureFrame` and an export give you. It stays over that part. With a lens correction it may sit slightly off.
- A picture is an `ImageData`, an `ImageBitmap` (yours to close) or a `Blob` of an image file. It may have an alpha channel. It is kept as an 8-bit PNG in sRGB, made smaller past 16.7 million pixels or 8192 px on the long edge.
- `add` rejects when the photo has `max` layers already, or the pixels can't be stored: a read-only project or a full disk. Nothing is changed then.
- `replace` gives a layer other pixels and keeps its name, blend mode, opacity, mask and place in the order. The layer is yours from then on (`by`), so another extension's recipe goes with its picture.
- `add`'s `also(paramBag)` returns values of your own to set in the same step. Use it to switch off a panel the layer stands in for, so its work isn't done twice and one undo brings it back.

### Showing and changing layers

- Every change is one undo step in your extension's name, on a photo that isn't open too. While a slider is dragged, call `update` with `live: true`, then once without it at the end, as the example does.
- A layer whose `mask` is hidden or deleted isn't drawn. Offer the photo's masks by id, and say so when the one a layer names is gone.
- `useMissing()` names layers whose pixels aren't there: a sidecar carries the list, not the pixels. Develop draws the photo without them, and an export fails with the reason unless the layer is hidden or at no opacity.
- `drawnBy()` is the extension whose stage draws the layers. While two that could are on, the one that started first does, so a layer is never laid over the photo twice. Check it before you make a layer: null means the person won't see it.
- Show the change of a layer another extension made as you would your own. `picture(id)` gives its pixels, for a thumbnail. Close the bitmap when done.

### Making layers again

Exposure or colour changed later don't change a layer. It keeps the `key` of the edit it was made from as `madeFrom`, and `useOutdated()` tells which are behind. Only what reaches the layers counts: settings, the stages ahead of the one that draws them, and masks that adjust something. The crop, straighten, Transform, lens geometry, Vignette, Grain and view-only stages don't.

- Register a maker once, as your extension starts. Any panel can then offer an update for your layers with `remake(id)`.
- `make` is handed the whole photo as it is now, at the layer's size, and returns the new picture. Core replaces the pixels as one step, "Update layer", and keeps the layer's settings and recipe. Reject to leave the layer as it is, and stop when `signal` aborts. It works on a photo that isn't open too, and on one left during the run.
- `blocked` is the reason a layer can't be made again, for a tooltip. It is asked when the layers or the edit change: register the maker again when your answer does.
- `recipe` is plain JSON, kept in the edit. Give it what `make` needs and nothing large.

### What core keeps to

- Virtual copies share their original's pixels. Copy Settings, Paste and presets leave layers out.
- A pixel file is removed once no history step of any photo names it, and no earlier catalogue the person can go back to.
- A later version may write more in a layer than this one knows, or more layers. Change layers only through these calls: they keep what they can't read. Don't write the edit's `core.layers` value yourself.

## `api.export`

Renders catalogue photos through the full pipeline to in-memory blobs at export size, using the user's export settings. Use it to ship full-size images (a web gallery) instead of the catalogue preview.

```ts
getDefaultSettings(): ExportSettings;  // Preferences ▸ Export
renderPhotos(
  photos: CatalogPhoto[],
  settings?: Partial<ExportSettings>,  // merged over the defaults
  onProgress?: (p: { done; total; filename }) => void,
  options?: { paramBag?; signal?; processors? }, // this render only
): Promise<RenderedPhoto[]>;           // { photo; blob; width; height; failure?; standIn?; stagesDrawnWithout? }
exportPhotos(
  photos: CatalogPhoto[],
  settings: ExportSettings,            // the whole of them, not merged
  onProgress?: (p: { done; total; filename }) => void,
  destDir?: FileSystemDirectoryHandle, // for delivery "folder"
  options?: { signal? },
): Promise<ExportResult>;
exportPhotos(                          // several exports of one selection (3.2.4)
  photos: CatalogPhoto[],
  jobs: { settings: ExportSettings; destDir?: FileSystemDirectoryHandle }[],
  onProgress?: (p: { done; total; filename; job }) => void,
  options?: { signal? },
): Promise<ExportResult[]>;            // one per job, in order
onExport(cb: (run: { extensionId; photoIds; jobs: { settings; folder }[]; results }) => void): () => void; // 3.3.1
```

**Notes**

- A PNG renders at 8 bits whatever the Preference says, unless you pass `pngBitDepth: 16` (3.1.0).
- `blob` is `null` for a photo that couldn't be decoded, or whose original is out of reach. `failure` then says why, worded for the user, where that is known (3.3.1).
- `standIn` says what an image was made from when that isn't the photo's original in full: `"preview"`, the camera's preview inside a RAW Safelight can't open; `"decoder"`, another decoder's reading, the usual one having failed, so colours and detail may differ; `"smaller"`, a frame smaller than the size you asked for, because the whole one is too large for this computer to read or draw; `"incomplete"`, what could be read of a RAW whose file is cut short on disk, so part of the photo may be missing. More words may be added, so have an answer for one you don't know. It is absent for a photo rendered in full. Say so to the person when you hand them the image. A photo that would come out complete another time (no memory left, a decode that took too long, a file that can't be read right now) has no image instead: before 3.3.1 it could be rendered from the camera's preview or a smaller cached copy without a word. Needs Safelight 3.3.1.
- `width` and `height` include a `processPixels` mat. If a `process(blob)` resizes the file, read the size from the blob.
- `stagesDrawnWithout` lists, by stage id, the effects the photo's edit calls for that its render went without because they couldn't run on this graphics card: a shader that failed to build, or no room on the GPU for a stage's result. It is absent when every effect drew. Check it before you ship or reuse a render: such a photo doesn't look as it does in Develop. Needs Safelight 3.2.10.
- Export processors (a watermark, say) run on every `renderPhotos` render, as they do on an export. Pass `processors: false` to run none, for a frame you use as source pixels rather than as a delivered file (Safelight 3.2.0).
- Export processors don't run for a render started from inside them, or for a photo another batch is rendering at the same time.
- Pass `signal` to stop a batch. `renderPhotos` stops partway through a photo too: it resolves as soon as the signal fires, with only the photos finished by then, and the photo in flight is left unfinished, its decode let go and nothing more drawn, encoded or processed for it. Needs Safelight 3.2.10; older builds check the signal before each photo, so the photo in flight finishes, and a caller that must stop at once races the render against the signal. `exportPhotos` stops partway through a photo too: it returns `cancelled: true` and the count it exported, nothing of the photo in flight is written, not even part of a file, and a ZIP in progress is delivered with what it holds. Needs Safelight 3.2.10; older builds check the signal before each photo, so the photo in flight is written.
- A file `exportPhotos` writes into a folder of the open project, such as a session's Output, joins the catalogue in that folder once the batch ends, as an import of it would. A file at a path the catalogue already holds stays as it is (Safelight 3.2.10).
- Every render of a photo outside Develop (grid thumbnails, the Library histogram, exports, headless frames, `slu` frames) asks the registered stages' [`computeUniforms`](contributions.md#values-worked-out-for-a-stored-photo-computeuniforms) for its computed values; the photo open in Develop draws the values Develop holds, stored or not yet (Safelight 3.2.10).
- `exportPhotos` also stops on its own, with `stopped` set to the reason (`"the disk is full"`), when a write fails in a way every later write would too: a full disk or a read-only folder. A refusal that one locked file also gives (`EPERM`, `EACCES`, a withdrawn folder grant) stops it only when the same refusal comes twice in a row; a successful write in between starts the count again. Photos after that are not rendered. A failure that belongs to one file is listed in `failures` and the batch goes on. `api.export.describeResult(result)` words either ending for the user, as the Export panel does (3.2.8).
- `delivery: "folder"` never writes over a file without being asked. With `ifExists: "number"` (the default), a name already in the folder, in any case or Unicode form, gets the next free `"name (2).ext"`. Each name is checked again right before its write, so a file another batch or app wrote since is safe too. `ifExists: "replace"` writes over a file of the same name, but never the original of a photo in the catalogue: that one still gets a number. Leave `ifExists` out and the user's Preference decides (3.2.0).
- `exportPhotos` names files by the registered template `filenameTemplateId` names, else by the template string in `filenameTemplate` (the same variables), else by the photo's base name. `filenameTemplate` lets an extension name its own exports without adding an entry to the Export panel's Filename list (3.2.4).
- If the graphics driver resets mid-batch, the photo being drawn fails with nothing written, and the batch ends there: `exportPhotos` sets `stopped` to `"the graphics driver reset"`, and `renderPhotos` returns a null blob for that photo and every one after it, without rendering them.
- `withoutStages` counts the exported photos drawn without an extension's effect their edit calls for, because it couldn't run on this graphics card: its shader failed to build during the batch, or it got no texture unit or layer. A stage that fails on a photo that doesn't use it isn't counted. `exportStatus(result)` says so (3.2.0).
- `withoutEffects` names the extensions whose effect those photos are missing, and `exportStatus(result)` names them too (3.2.8). Safelight's own noise reduction is named as its controls name it, "Noise Reduction" (3.2.10).
- `withoutEffectsAtSize` lists those of `withoutEffects` that only ever missed out for the export's size: the graphics card refused a target or layer that large for their result. A smaller export may keep them, and `exportStatus(result)` says the export's size kept them from running. Needs Safelight 3.2.10.
- `withoutEffectsTooMany` lists those that missed out because too many effects were on at once: no texture unit was left for their result, or a program couldn't hold a copy for every mask. Fewer effects may keep them, at any size, and `exportStatus(result)` says so. Needs Safelight 3.2.10.
- `masksLeftOut` lists the exported photos drawn without an extension's mask because the size its `coverage` gave didn't match its data (see `registerMaskComponentKind`), each as `{ filename, effects }` with the names of the extensions. Only masks that apply are listed, and `describeResult(result)` names the photos and the extensions. Needs Safelight 3.3.1.
- `standIns` lists the exported photos that weren't made from their originals in full, each as `{ filename, used }` with the same words as a render's `standIn`, and `describeResult(result)` names them with why. Needs Safelight 3.3.1.
- A photo whose original is missing (`photo.missing`: the folder's last open didn't find its file) is never drawn from a stand-in. `exportPhotos` skips it and lists its file name in `missing`, which `describeResult` counts; `renderPhotos` returns a null blob for it. Needs Safelight 3.2.10.
- With a list of jobs, `exportPhotos` decodes each photo once, at the largest size any job asks for, and draws it once per job, photo by photo, into each job's own folder with its own settings, names and numbering. Progress counts every file of every job (`total` is photos × jobs) and `job` is the index of the job the file was for. A job that stops on its own (its disk is full) leaves the others running; a graphics driver reset stops them all. A `signal` stops every job, the photo in flight included (3.2.10; before, at the next file), and each result says `cancelled`. A ZIP delivery makes one archive per job.
- `onExport` calls you after each `exportPhotos` run in this window ends, whichever extension made it, for a tool that keeps what the person does, such as a recorder of actions. It gives the photos, each job's settings and how it went; `folder` is the path the job wrote into (`null` for another delivery, or outside the desktop app), not a handle you could write through. A stopped run says `cancelled` in its results, and one that rejects isn't told. Returns the unsubscribe function, and stops with your extension. Needs Safelight 3.3.1.
- `delivery: "files"` hands each file to the browser's download, which can't report a cancelled Save dialogue. Those files count as exported once handed over.

## `api.catalog`

Lower-level catalogue access, for extensions that add records the scan didn't produce (virtual copies), copy edits between photos, or build their own photo surfaces.

```ts
addPhotos(photos, opts?: { afterId?: string }): Promise<void>; // saved + in grid
getEditState(photoId): Promise<EditState | null>;  // recipe + undo stack
putEditState(editState): Promise<void>;
applyBagPatch(photoId, patch, label): Promise<boolean>; // 3.2.8: one history step, photo needn't be open
getLook(photoId): Promise<{ params; paramBag }>;   // 3.2.8: stored look, photo needn't be open
applyParamPatches(patches: { photoId; params?; paramBag? }[], label): Promise<number>; // 3.2.8: one write; paramBag 3.2.9
renamePhoto(photoId, newBaseName): Promise<RenamePhotoResult>;
useVisiblePhotos(opts?: { without?: string[] }): CatalogPhoto[]; // grid order
usePhotoActions(): { onContextMenu; overlays };    // Library menu
selectByClick(id, e, orderedIds): void;            // 3.2.9: the grid's click rule
useCullingShortcuts(opts?: { sizeSteps?: boolean; rowSteps?: boolean }): void; // rowSteps 3.2.8
removeFromCatalog(ids): Promise<void>;             // 3.2.10: core's Remove, its confirmation and words
requestThumbnail(photoId): void;                   // queue a grid preview
readPreview(photoId): Promise<Blob | null>;        // read a grid preview, keep nothing
embeddedPreview(photoId): Promise<Blob | null>;    // the camera's JPEG inside a RAW (3.2.8)
contentsRevision(photo): string | undefined;       // 3.3.1: is a result made from the photo out of date
setStack(ids, opts?: { cover?: string }): Promise<void>; // 3.2.1: group as one stack
clearStack(ids): Promise<void>;                    // 3.2.1: take out of their stacks
stackOf(id): { stackId; ids; cover } | null;       // 3.2.1
setInputProfile(ids, token: string | null): Promise<void>; // 3.2.3: the resolver's owner only
editedAt(id): number | undefined;                  // 3.2.6: when its edit last changed
useEditedAt(id): number | undefined;               // 3.2.6: editedAt as a hook
targetIds(): string[];                             // 3.2.8: selection, else active photo
useTargetPhotos(): CatalogPhoto[];                 // 3.2.8: targetIds' photos, catalogue order
groupUndo(label, run, hooks?: { onUndo?; onRedo? }): Promise<T>; // 3.2.10: several writes, one undo step
```

**Notes**

- Writing the photo open in Develop with `putEditState` reloads it there, which clears the active tool and the mask and spot selection.
- `applyBagPatch` (3.2.8) commits `patch`, bag keys by qualified key, computed values included, over a photo's bag as one history step labelled `label`, made in your extension's name (its local history). Every extension's `onEditCommit` runs, the grid preview is drawn from the new look, and the photo open in Develop reloads from it. It resolves `false` and writes nothing when the photo already holds every value, and rejects for a photo the catalogue doesn't hold. Use it for a Library batch; `putEditState` does none of this.
- `getLook` (3.2.8) reads a photo's settings and bag as its stored history stands, without opening it: the as-shot defaults for a photo never edited. A batch tool measures each photo from it with `api.develop.renderPhotoFloatFrame`. Changes the open photo hasn't committed yet aren't in it.
- `applyParamPatches` (3.2.8) gives each photo its own settings: every `{ photoId, params }` patch, top-level `DevelopParams` keys such as `exposure`, `temperature` and `tint`, is committed over that photo's stored settings as one history step labelled `label` in your extension's name, all in one catalogue write, with the same hooks, previews and reload as `applyBagPatch`. Photos that already hold every value are left out; it resolves to how many changed. Every patch is checked before anything is written, so an unknown setting, `processVersion`, a value of the wrong kind or a photo the catalogue doesn't hold rejects the whole call. From 3.2.9 a patch can carry `paramBag` too: bag keys merged over that photo's bag in the same step and the same write, as `applyBagPatch` merges them. A patch may then leave out `params`. A bag that isn't an object rejects the call.
- `renamePhoto` takes the name without its extension and keeps the sidecar, virtual copies, ratings and edits. It returns `{ ok: false, reason }` rather than throwing. To shuffle a numbering range, rename through temporary names first.
- `useVisiblePhotos`'s `without` names grid filters to ignore, for a surface that registers a filter of its own.
- `selectByClick` (3.2.9) takes a click on a photo as the Library grid does: Shift extends the selection to it over `orderedIds`, the order your surface shows, Ctrl or Cmd adds or removes it, and a plain click selects it alone. `e` is the click, React's or the DOM's; only its modifier keys are read. Call it from a cell's `onClick` rather than calling `select`, `toggleSelect` and `selectRange` yourself, so your surface keeps the grid's rule if it changes.
- `targetIds` is the rule core's rating, rotate and remove shortcuts use for "these photos": the selection, else the active photo, else none. Use it for a command of your own rather than reading `selectedIds` yourself.
- `groupUndo` (3.2.10) runs `run` and makes the rating, label, flag, keyword and turn changes it writes through `useCatalogStore` one [undo step](#usecatalogstore), named by `label`. The label follows "Undid" or "Redid" in the notice the undo shows, so write it lower case, such as `"rename of keyword “beach”"`. `hooks.onUndo` and `onRedo` are called once that step's undo or redo is written: put state of your own back in step there, as Hierarchical Keywording puts a deleted keyword back in its tree. A `groupUndo` inside another joins it, hooks and all; one that changes nothing makes no step; one whose `run` throws keeps what it wrote as one step and rethrows. While `run` runs, every metadata change in the window joins the step, so keep it to one command's writes. It resolves to what `run` returns. On older builds it doesn't exist: check `typeof api.catalog.groupUndo === "function"`, or raise `minAppVersion` to 3.2.10.
- A photo's `thumbnailBlob` and `thumbnailUrl` are a cache, not a promise. In a big project core keeps the previews it loaded last (a few thousand) and releases the rest, so a photo far from view has both set to `null` until its cell scrolls back. A surface that draws a photo calls `requestThumbnail`. Code that walks the whole catalogue (a duplicate scan, a contact sheet) should not read the record at all.
- `readPreview` reads the preview from the project for one photo and hands you the blob. Nothing else changes: the record, the memory core holds and the grid are as they were, so a loop over every photo does not fill memory, and the blob is yours to drop. It resolves to `null` for a photo with no preview, or when no project is open. Photos far from view are slower to read than loaded ones, so read a few at a time.
- `embeddedPreview` (3.2.8) reads the original and returns the largest JPEG the camera embedded in a RAW, with its Exif stripped, or a BMP from the Sigma SD9 and SD10, which embed none (3.4.0): the camera's own rendering, not Safelight's. It costs a read of the file, so call it for a button press rather than a scan, and the blob is yours. It resolves to `null` for a photo that is not RAW, for a format whose embedded preview core does not trust (Canon CRW), for a missing photo or file handle, when the original is not readable without asking (it never prompts for access), and when nothing in the file decodes. Decode it with `createImageBitmap(blob, { colorSpaceConversion: "none", imageOrientation: "none" })` to read the pixels as the camera wrote them.
- `contentsRevision` (3.3.1) tells whether something you made from a photo's pixels, such as a model's mask or an analysis, is out of date because another program saved the file again. The photo's id, and often its size, stay the same then. Keep what it returns with the result, `undefined` included, and make the result again once it returns something else:

  ```ts
  const contents = api.catalog.contentsRevision(photo);
  if (kept && kept.contents === contents) return kept.result;
  ```

  It is `undefined` for a file that hasn't changed since its import, so a result you kept before 3.3.1, without one, still counts. In a key made of text, add it only when there is one. It stays the same when a file is only read again, copied back or given a new date, as far as Safelight can tell: for a photo imported before 3.3.1 it may take a new date for a change. `CatalogPhoto.fileRevision` can move then, so compare this instead. A virtual copy shares its original's file and gives the same. It says nothing of a turn or an edit: put `photo.rotation` in your key too if it matters.
- Hook examples: [UI Components: Photo surfaces](components.md#photo-surfaces-menu-and-shortcuts).

**Stacks (3.2.1).** A stack is photos that share a `stackId` (a burst, a bracket) and show as one tile, their cover, until someone expands it. People stack and unstack from the Library menu; a burst detector calls `setStack`.

- `setStack` puts the photos in one new stack, taking them out of any they were in. The cover is `cover`, or the first of `ids`. Fewer than two known photos do nothing.
- A stack with fewer than two photos is no stack: removing or filtering out members leaves the rest stacked, and a single one shows as an ordinary photo.
- Filters apply to members first. A cover that is filtered out hands over to the next member shown.
- Navigation follows what is shown: `useVisiblePhotos`, the arrow keys and Select all reach a collapsed stack's cover only. Expanding a stack shows its members in grid order.
- Stacking is catalogue data, like a rating: it syncs between windows and has no undo step.
- `stackOf` gives a photo's stack among all photos, filters ignored, or `null`.
- `api.ui.Thumbnail` and `PhotoListRow` draw the stack badge, so a surface built from them needs no change.

**Edit times (3.2.6).** `editedAt` is when a photo's edit last changed, in ms since the epoch: the time of the step its history stands on. It is `undefined` for a photo never edited, or with every step undone, the same rule the Library's Edited filter uses. It is read from the edit history, so it follows undo, another window's edit and `safelight` commands. A grid filter or sort that calls it sets `readsEdits: true`, since `reads` can only name photo fields; the grid then filters again each time an edit is stored. `useEditedAt` draws again when the photo's edit time changes, for a [thumbnail badge](contributions.md#thumbnailbadgecontribution) or a panel.

**Input profiles (3.2.3).** `setInputProfile` stores an opaque token on photos as `CatalogPhoto.inputProfile`, or with `null` clears it. Your resolver gets it back in `resolve`. Only the extension holding the input profile resolver (`api.develop.registerInputProfiles`) may call it; any other call is rejected.

- It is catalogue data, like a rating: it syncs between windows and has no undo step.
- A photo whose token changes loads again in Develop, and its edited thumbnail is drawn again. A RAW's token changes nothing core draws.

## `api.library`

```ts
importFiles(                                       // 3.2.1
  files: { name: string; data: Blob }[],
  opts?: { folder?: string; keywords?: string[]; unique?: boolean },   // unique: 3.2.8
): Promise<({ name; id; savedAs? } | { name; error })[]>;
importInPlace(paths: string[]): Promise<({ path; id; updated? } | { path; error })[]>;   // 3.3.1
```

`importFiles` writes files an extension receives (from a tethered camera, a network share, a download) into the open project and imports them as photos, with the given keywords added to their own. Use it for a tether, a camera on Wi-Fi, or an online library you mirror.

- `folder` is a folder of the project, with `/` between names, created if it isn't there. It defaults to the project's root.
- Each `name` must be a plain file name of a supported type. Safelight refuses:
  - path separators, `..`, a leading `.`, Windows device names (`CON`, `COM1`…) and names over 200 characters;
  - folders the project scan skips;
  - a name already in the folder: nothing is overwritten;
  - files over 512 MB.
- Each file comes back with the new photo's `id`, or an `error` saying why it wasn't taken; one refusal leaves the rest unaffected. Nothing throws.
- A file is written whole or not at all, and removed again if its import fails.
- Calls run one after another, because imports share the decoders.
- A folder that is read-only refuses with the reason.
- With `unique: true` (3.2.8), a name already in the folder is numbered instead of refused: `a.jpg` becomes `a-2.jpg`, then `a-3.jpg`. The files of one call that share a base name, such as a RAW and its JPEG, get the same number, and a sidecar left in the folder (`a-2.xmp`) holds its number too. Each file taken says the name it was written as in `savedAs`; `name` is always the name you handed over.

`importInPlace` (3.3.1) is for files that are in the project's folder already, because another program saved them there. Name each by its path from the project's root, with `/` between names. A file the catalogue doesn't hold is imported as a photo; one it holds is read again, as **Re-import** reads it, and comes back with `updated: true`: its preview and metadata are new, its rating, keywords and edits stay, and so do its virtual copies. If it is open in Develop, Develop loads it again. A file saved again keeps the photo's id and often its size, so keep [`api.catalog.contentsRevision(photo)`](#apicatalog) (3.3.1) with anything you work out from a photo's pixels. The files are never written or removed. A path that leaves the project, a type Safelight doesn't import and a file that can't be read come back with an `error`. Calls run one at a time, in line with `importFiles`. Import a file once the other program has finished writing it: when two `api.project.fileInfo` calls a moment apart agree.

### Ingesting from a memory card (3.2.8)

```ts
readMetadata(file: FileSystemFileHandle | Blob): Promise<{
  exif: ExifData; dateCreated: number | undefined; rating?: number; keywords: string[]; size: number;
} | null>;
isSupportedName(name: string): boolean;
captureTimeMs(exif: Pick<ExifData, "dateTimeOriginal" | "subSecTimeOriginal">): number | null; // 3.2.9
shutterSeconds(exif: Pick<ExifData, "shutterSpeed">): number | null;                     // 3.2.9
useMemoryCards(): { id; name; path; folder: FileSystemDirectoryHandle }[];   // React hook
onMemoryCards(listener: (cards) => void): () => void;
```

These are what Card Ingest is built on: read a card, plan names and folders, then hand each shot to `importFiles` with `unique`.

- `readMetadata` reads the EXIF and XMP Safelight reads when it imports a file, before it is imported, so a file can be named, sorted or filed by its capture date first. A desktop file handle reads the file's first 256 KB, and on to its first MiB only when no capture time turned up; a HEIF, X3F or CRW file is read on to the parts that hold its details, wherever they lie. `dateCreated` is the capture time, else the file's modification time. It is null for a type Safelight doesn't import, by its name, or a file that can't be read. Canon CR3 files are read too (their EXIF sits in Canon's own boxes), and import now dates them from the start as well.
- `isSupportedName` is the project scan's rule for which files are photos.
- `isRawName(name)` (3.2.9) says whether a name is one of the RAW formats, by its extension. A RAW photo is developed from its sensor data and shows the camera's preview until that decode lands; a stage pass can tell the two apart only with this, since the preview arrives as an ordinary bitmap (`uSrcLinear` false, as for a JPEG).
- `fileFormat(name)` (3.4.0) is the format of a file of that name, by its extension in any letter case: `{ id, label, raw }`, such as `{ id: "jpeg", label: "JPEG", raw: false }` for both `.jpg` and `.JPEG`. Each kind of RAW is a format of its own. It is null for a file Safelight doesn't open itself, such as one an extension's `registerFileType` covers.
- `captureTimeMs(exif)` (3.2.9) is when a photo was taken: its EXIF date-time with the sub-second digits, in milliseconds. EXIF has no time zone, so the camera's reading is taken as UTC. Only differences between photos mean anything, and a daylight-saving change can't reorder a time-lapse. It is null for a photo without a usable time. Use it to put a burst or a sequence in capture order rather than reading the date yourself.
- `shutterSeconds(exif)` (3.2.9) is a photo's shutter speed in seconds, read from the text Safelight keeps (`"1/250"`, `"2.5s"`) or a bare number. It is null without a usable speed. With `exif.iso` and `exif.aperture`, it gives a photo's exposure: log2(seconds × ISO / f-number²) in stops.
- `useMemoryCards` lists the mounted volumes that hold a `DCIM` folder: the drive letters on Windows (not the system drive), `/Volumes` on macOS, and the user's media folders on Linux. They are checked every 3 seconds and when the window comes to the front, only while a component uses the hook or a listener is subscribed. A drive that takes over a second to answer is left alone for a minute. `id` is new for each card put in, even in the same slot, so a swapped card reads as a new one. The list keeps its identity while nothing changes, and is empty in the browser build.
- Each card's `folder` is its root, and it only reads: it lists and reads files, and has no way to write, make or remove anything, at any depth. `api.project.pathOf` gives null for it.
- `onMemoryCards` is the same outside React. The listener hears what the first check found (maybe nothing), then each change. Core drops the subscription when your extension stops.

### Library helpers (3.2.9)

```ts
photoDrag: {
  type: "application/x-safelight-photos";
  set(e, ids: readonly string[]): void;  // on dragstart
  has(e): boolean;                       // on dragover
  read(e): string[] | null;              // on drop
};
isFilterActive(filter: LibraryFilter): boolean;
ratingOpSymbols: Readonly<Record<RatingOp, string>>;   // { lt: "<", lte: "≤", gt: ">", gte: "≥", eq: "=", neq: "≠" }
```

These are rules the Library keeps, so a surface or panel of yours follows them rather than a copy that goes stale.

- `photoDrag` is the payload photos carry from the Library grid, the Map's strip or a surface of yours to a folder, a collection, a keyword or a drop target of yours. Each method takes React's drag event or the DOM's.
  - `set` writes the ids on `dragstart` and allows a copy or a move, so the target picks with `dropEffect`: Folders moves, Collections and keywords copy. Drag the whole selection when the pressed photo is in it, as the grid does.
  - `has` is for `dragover`: a drag shows only its types until the drop, so it answers from the type alone. Call `preventDefault()` when it is true to take the drop.
  - `read` gives the ids on `drop`, or `null` when the drag carries no photos or a payload that isn't a list of ids.
  - The type and the JSON list are what extensions have written by hand, so a target built on `photoDrag` takes drags from extensions that don't use it yet, and theirs take yours.
- `isFilterActive` is whether the Library filter (`useUIStore`'s `filter`) narrows the grid at all: a rating other than "≥ 0", a flag, a colour label, a keyword, the Edited filter or `missing` (only photos whose original is missing, Needs Safelight 3.2.10). It is also true while a [grid filter](contributions.md) with `onClear` hides any photo in the catalogue, since `clearFilters` resets that filter too; a grid filter without `onClear` doesn't count. Use it to light a filter button or offer a Clear. It reads the catalogue and the grid filters as they are when you call it, so subscribe to both (`useCatalogStore`'s `photos` and `api.registry.use((s) => s.gridFilters)`) where you call it while rendering.
- `ratingOpSymbols` gives the sign for each rating comparison, to write a filter as "≥ 3★".

### Offline copies (3.3.1)

```ts
offlineCopies: {
  make(ids, { onProgress?, signal? }?): Promise<{ made: string[]; failed: string[]; notRaw: string[]; full: boolean }>;
  list(): Promise<{ ids: string[]; outdated: string[]; count: number; bytes: number; elsewhere: { count: number; bytes: number } }>;
  remove(ids?: readonly string[]): Promise<void>;
  removeEverywhere(): Promise<void>;
};
```

A small linear copy of a RAW, kept on this computer, that Develop draws from while the project's folder is away (`api.project.isFolderAway`). **Offline Copies** is built on these.

- **What a copy is.** The photo's entry in the develop-preview cache: scene-linear half floats at the size set in Preferences ▸ Previews (3072 px on the long edge by default), with the highlights above white kept. Develop draws from that entry with the RAW there too, so an edit looks the same either way. What needs the RAW itself, the sharper picture when zoomed in and the export, waits for the folder.
- **Kept until removed.** A cached entry goes once the cache is full or cleared; a copy stays, and is made and read with the cache switched off too.
- **Where it can be made.** On the desktop, for an open project whose catalogue is kept on this computer (`api.project.keepOnThisComputer`): one kept beside the photos goes away with them, and the project wouldn't open. `make` rejects anywhere else, and while the folder is away.
- **`make`** keeps what is cached as it is and decodes the rest a few at a time, about 2 to 4 s and 40 MB each, behind any photo being opened. A virtual copy shares its original's. `onProgress` counts the photos that had to be decoded. A `signal` stops it after the ones under way; what was made stays, and a photo not reached is in none of the lists. `full` says the disk took no more.
- **`list`** gives the open project's photos that have a copy, virtual copies included, and the files and bytes they take. `elsewhere` is what every other project's take.
- **`outdated`**, in `list`, names the photos whose only copy was made before another program saved the RAW. Develop no longer draws from that copy. `make` with those ids makes new ones and drops the old, and `remove` takes the old ones too; until then they count in `count` and `bytes`.
- A photo turned while its folder is away is drawn from the copy it has, turned with it.
- Copies are never photos of the project: they are in no folder it scans, and an export skips a photo whose original is missing.

### Library sources (3.2.4)

```ts
registerSource(source: LibrarySourceContribution): void;
unregisterSource(id: string): void;
useSources(): { id; name; extensionId; open: boolean }[];   // React hook
openSource(id: string): Promise<void>;
useOpenSource(): { id; name } | null;                       // React hook
keptOriginals(id: string): Promise<{ count; bytes }>;
clearKeptOriginals(id: string): Promise<{ removed; kept }>;

interface LibrarySourceContribution {
  id: string;            // unique among all extensions' sources
  name: string;          // the project's name: the Folders tree's root row
  library?: string;      // which library it shows now; each has its own catalogue
  list({ signal }): Promise<{ folders?: LibrarySourceFolder[]; items?: LibrarySourceItem[] }>;
  readPreview(item, { maxEdge, signal }): Promise<Blob>;
  readOriginal(item, { signal }): Promise<Blob>;
  keptOriginalsLimit?: number | null;   // bytes of originals kept; default 10 GB, null: no limit
}
```

A library source is a set of photos kept somewhere other than a folder on disk, such as a photo server, that the person opens as a project the way they open a folder. Its folders become the Folders tree and its photos the grid: they are rated, filtered, edited in Develop and exported like any other. **Immich Web Folders** is the first.

- **Where the data lives.** The source has no folder to hold `.safelight`, so its catalogue, previews and edits live in Safelight's own data, one catalogue per extension, source `id` and `library` (desktop: `<app data>/source-catalogs/`; browser: the page's private storage). Change `library` when the person connects to another server or account: registering again with a new value closes the project if it is open on the old one, and `unregisterSource` closes it too. An open project only ever reads through the registration it opened with: while none with its extension and `library` is registered, it reads as offline, so one account's listing or requests never reach another's catalogue.
- **What is read when.** `list` runs each time the project opens, and is stopped through its `signal` when the person opens something else before it ends; the import reads nothing else, so a library of any size shows in the grid as soon as it is listed (and at once on later opens, from the catalogue). A photo's `readPreview` runs when its cell first comes into view in the grid, three at a time in the order the cells asked, and the preview is kept like any other, so it runs once per photo. A read whose cells all leave view first (the person scrolled on or opened another folder) is stopped through its `signal`, and the photos not reached are never asked for. Nothing reads previews ahead of the scroll, nor while the open found the source unreachable. `readOriginal` runs only when the photo is opened in Develop or exported, then the file is kept in the catalogue's folder (`originals/`), so it is fetched once. Background work never fetches one: Develop's neighbour prefetch, Cache all, the Library histogram, the preview repair pass, Rebuild previews and Re-import leave it alone. Rebuild previews and Re-import read nothing from the source either: they forget the kept previews (Re-import also takes the photos' details from the last listing), and the grid reads each again as it comes into view. Kept originals are named by a hash of their key.
- **Kept originals.** They take at most `keptOriginalsLimit` bytes (10 GB when you leave it out; `null` keeps them all). Past it the ones used longest ago are removed, never the photo open in Develop nor the photos of an export under way, in any window (a popped-out Develop included; a window that closes without letting go stops counting within ten minutes; an export holds each photo only while it reads and draws it), and one removed is read again when it is next needed. A lower limit registered takes effect at once. `keptOriginals(id)` tells how many the source's library keeps now and their bytes, and `clearKeptOriginals(id)` removes them but for those in use; both are for your own sources only, and neither reads the source. Show them in your settings, with a confirmation (`api.ui.confirmDialog`) before Clear.
- **Offline.** When `list` fails, the listing kept from the last open is shown and the person is told. Photos whose originals were kept open as usual; the rest show their preview with "the original isn't available". With no kept listing the open fails with your error's message.
- **Read-only.** Nothing is written to the source. Folder and photo operations (new folder, rename, move, delete from disk) do nothing on a source project, and the Folders panel hides them.
- **Keys.** The catalogue knows each photo by its `key` (kept as `CatalogPhoto.sourceKey`), not by its path: a photo moved to another folder or renamed on the source keeps its record, rating and edit, and a photo that takes a removed one's name never takes its record. A key the listing no longer has keeps its record and edit too, marked `missing`, until the person removes it from the catalogue (Safelight 3.2.10). Its cached RAW decode follows the key too, so a move keeps its cached decode and a photo that takes a removed one's path and size never opens with the other's. Keep keys stable from one listing to the next. A key in two folders is two photos.
- **Names.** Folder and photo names are made plain (`/` becomes `-`, a leading `.` becomes `_`) and unique within their folder. Of folders or photos sharing a name, the lowest `key` keeps it and the rest add part of their key, so names don't depend on listing order; give folders a `key` for that (without one a second folder of a name gets ` (2)`).
- **Items.** Give `size` when you know it (an original of another size is not kept), `width`/`height` (the upright frame: no preview is read at import to turn it by; without them a photo takes its preview's size when the grid first reads it, and its original's when that is first decoded), `exif` (with `orientation` when the file carries one: it turns the photo upright; fields of the wrong type, and those the RAW decode learns, are left out) and `taken`. A name Safelight can't import (a video) is left out, as in a folder.
- **Timeouts.** Core bounds `list` at 2 minutes and `readPreview` at 1 minute; bound `readOriginal` yourself by the file's size.
- The last source project opened reopens at the next launch once its extension has registered the source (up to 15 seconds later; the launch doesn't wait for it), as a folder does, unless something else was opened meanwhile.

### Files that aren't photos (3.4.0)

```ts
registerFileType(type: FileTypeContribution): void;
unregisterFileType(id: string): void;

interface FileTypeContribution {
  id: string;                     // globally unique, e.g. "my-ext.clip"
  label: string;                  // "Video"
  extensions: readonly string[];  // [".mp4", ".mov"]: ones Safelight doesn't open itself
  still(handle: FileSystemFileHandle, request: { signal: AbortSignal }): Promise<FileStill | null>;
}

interface FileStill {
  image: Blob | null;             // PNG, JPEG, WebP or AVIF, sRGB, upright, at full size
  mimeType: string;               // "video/mp4", kept as the photo's mimeType
  taken?: number;                 // ms since the epoch; default the file's modification time
  exif?: Partial<ExifData>;       // { cameraMake, cameraModel, … }
}
```

Shows a kind of file Safelight doesn't open, such as video clips, in the Library. You give one still picture per file, and core does the rest with it: import, grid preview, Develop, edits, exports.

- **The record is a photo's.** Ratings, labels, keywords, stacks, collections, moves and renames work on it, and `fileHandle` is the file itself. Read it with `api.files.readRange`, as `getFile()` takes the whole file into memory. Tell such photos apart by `mimeType` or the file's name.
- **The still is what is edited.** Give the same frame each time: Develop opens it, and a mask or a crop is made on it. `still` runs when a file is imported, opened, exported or has its preview made again, up to eight files at a time, so queue decodes that need much memory.
- **Without a still.** Answer `image: null` for a file you can't decode: it is in the Library without a picture. A throw leaves a new file out until the next open.
- **An export writes the still** and says so (`standIn: "still"`). Export the file itself from a tool of your own.
- **An open project** is read again when your type covers files it had left out. At launch core remembers the types of the last run, so their files are there before your extension has started.
- **Folders on disk only.** The files of a library source stay left out.
- **With your extension off**, and in Safelight before 3.4.0, the files show as missing originals. Their records, ratings and edits stay in the catalogue and are whole again when it is back.

### Decoders (3.2.6)

```ts
registerDecoder(decoder: ImageDecoderContribution): void;
unregisterDecoder(id: string): void;
useDecoders(): readonly ImageDecoderInfo[];   // React hook: { id, label, owner, formats }

interface ImageDecoderContribution {
  id: string;                     // unique among your own decoders
  label: string;                  // shown in Preferences ▸ File formats
  version?: string;               // default "1"; change it when your output changes
  extensions: readonly string[];  // [".heic", ".heif"], [".cr3"]: formats Safelight already imports
  decode(file: Blob, request: ImageDecodeRequest): Promise<DecodedImageResult | null>;
  accepts?(file: Blob, request: ImageAcceptRequest): boolean | Promise<boolean>;   // 3.2.7
  readInfo?(file: Blob, request: ImageDecodeRequest): Promise<RawImageInfo | null>;   // 3.4.0, RAW
  concurrency?: number;           // 3.4.0: decodes at once, 1 to 8, default 1
  runsToEnd?: boolean;            // 3.4.0: a decode can't be stopped once it runs
  warm?(): void | Promise<void>;  // 3.4.0: get ready, called when idle after a project opens
  readsAs?: readonly string[];    // 3.4.0: earlier versions it can still read files as
}

interface RawImageInfo { width?; height?; asShotMultipliers?; colorTemperature?; rawExposureBias? }   // 3.4.0

interface ImageAcceptRequest {   // 3.2.7
  name: string;
  signal: AbortSignal;            // aborted once the check has run 5 s
}

interface TransientDecodeError extends Error {   // 3.2.7: throw for a failure that may pass
  transient: true;
}

interface DecodeError extends Error {   // 3.4.0: what an error can say; set only what is true
  transient?: boolean;
  outOfMemory?: boolean;          // counts as transient
  timedOut?: boolean;             // counts as transient; not asked again in the background this session
  tooLarge?: boolean;             // larger than this decoder can ever decode
}

interface ImageDecodeRequest {
  name: string;
  targetEdge?: number;            // a hint: the long edge the caller needs
  fullSize: boolean;              // RAW: a smaller answer is refused
  asShotMultipliers?: readonly [number, number, number];   // RAW: balance by these
  background: boolean;
  orientation?: number;           // 3.4.0: the photo's EXIF orientation, when known
  eightBit?: boolean;             // 3.4.0, TIFF and NetPBM: samples at 8 bits, without a profile
  readAs?: string;                // 3.4.0: one of your readsAs, for a photo edited on it
  read(): Promise<ArrayBuffer>;   // 3.4.0: the file's bytes, yours to transfer
  extendTime(ms: number): void;   // 3.4.0: up to 10 minutes in all, counted from the start
  signal: AbortSignal;
}

type DecodedImageResult = { incomplete?: boolean } & (   // 3.4.0: part of the file is missing or damaged
  | { kind: "rgba8"; width; height; data: Uint8ClampedArray; oriented: boolean;     // non-RAW, sRGB
      sourceWidth?; sourceHeight? }
  | { kind: "linear"; width; height; data: Float32Array; oriented: boolean;         // RGBA, linear Rec. 709
      asShotMultipliers?; colorTemperature?; rawExposureBias?; sourceWidth?; sourceHeight?;
      sizeLimited?: boolean }                                                         // 3.4.0
  | { kind: "samples"; width; height; data: Uint8Array | Uint16Array; channels: 1 | 3 | 4;   // 3.4.0, RAW
      curve?: { power; toeSlope }; matrix?: number[]; gain?; oriented: boolean; turn?;
      checkColour?; uncertain?; sizeLimited?;
      asShotMultipliers?; colorTemperature?; rawExposureBias?; sourceWidth?; sourceHeight? }
  | { kind: "codes"; width; height; channels: number; bitDepth: number; oriented: boolean;     // 3.4.0, HEIF, TIFF, NetPBM
      data: Uint8Array | Uint8ClampedArray | Uint16Array | Float32Array;
      colourModel?: "rgb" | "cmyk" | "lab" | "icc-lab"; icc?: Uint8Array; alpha?: number;
      sourceWidth?; sourceHeight? });
```

A decoder reads a format Safelight already imports, in place of Safelight's own or after it. Each format keeps its decoders in a list the person orders in **Preferences ▸ File formats**; a new decoder joins the end of each of its formats' lists, after Safelight's own, until the person moves it up.

- **The chain.** A photo is decoded by the first decoder in its format's list that answers an image. Answering `null`, throwing, answering an image core can't use (the wrong size or kind, more than 2^28 pixels) or running past the time limit (60 s and 2 s a megabyte, counted from the start of your decode) passes the file to the next decoder, and only when every decoder has failed is the photo marked as failed. The `signal` is aborted when the time runs out or core no longer needs the answer.
- **Only some files (3.2.7).** A decoder that reads only some of a format's files (pixel-shift DNGs among plain ones, say) gives `accepts`: read a header and answer `true` or `false`. Core asks it before queueing a decode, outside the decode queue, and remembers the answer for that file (its name and size) and your decoder's `version`, for a RAW photo across launches too (beside its RAW cache entry). A file it declines goes to the next decoder at once, never waiting behind your decodes, and is treated as if your decoder weren't in the list: its RAW cache entry, GPU source and failure marks keep the keys they have without you, so leading a format re-keys only the files you accept. Base the answer on the file's content alone. A throw, an answer later than 5 s or one that isn't a boolean counts as `true` and isn't remembered. Without `accepts` every file of your formats is yours, as before. Non-RAW photos' GPU source keys still follow the whole list.
- **Failures that may pass (3.2.7).** `null` and any ordinary throw mark the file as one this version of your decoder can't read, once two launches agree. For a failure that may pass (a Worker that didn't start, a model download that failed), throw an error with `transient: true`, such as `Object.assign(new Error(message), { transient: true })`: the next decoder is tried now and nothing is remembered. Running out of memory (a `RangeError`) counts as transient too.
- **Scheduling.** Core runs one decode at a time per decoder, interactive requests (the photo open in Develop, an export) ahead of `background` ones (grid previews, the RAW cache). A decode past its time limit, or one core no longer needs, is abandoned with its `signal` aborted, and the next one starts, so stop promptly when it fires. `decode` runs in the window, so do the work in a Worker of your own and transfer the result back.
- **What uses it.** Develop, exports, headless renders, edited thumbnails and grid previews. A RAW's embedded camera preview, its metadata (frame size, as-shot white balance at import, from the first decoder with `readInfo`) and the colour check of a decode against that preview stay Safelight's.
- **Versions of Safelight's own decoders (3.4.0).** A photo read by a decoder that comes with Safelight, such as LibRaw Decoder, keeps the version its edits were made on (`CatalogPhoto.decodedAs`, `"libraw@0.22.1+4"`). A newer version that lists it in `readsAs` is asked for it in `readAs`, and its decodes are kept under that version; without `readAs`, and for a version it doesn't list, it reads the file as it does now. Update processing moves the photo to the version that runs. Another extension's decoder is never asked for an earlier version.
- **Formats.** Only extensions Safelight imports are taken; others are left out with a warning, and a decoder left with none is refused. A file type Safelight doesn't import can't be added this way yet.
- **Non-RAW answers.** `rgba8` is 8-bit sRGB. `linear` is linear light in Rec. 709 primaries at D65, display-referred (1 is the file's white), nothing clipped: colour past Rec. 709 as negative channels, as `registerInputProfiles` delivers it. Either way input profiles don't apply to your decode. A decode reduced to `targetEdge` gives the image's full `sourceWidth`/`sourceHeight`, so the catalogue records the photo's own size. A HEIF answer must be upright (`oriented: true`): its own rotation and mirror are authoritative.
- **A file's own codes (3.4.0).** `codes` hands core a HEIF's, TIFF's or NetPBM file's samples as the file holds them, `bitDepth` bits to each (32 for floats, 1 as white). Core reads them in its own Worker through the colour the file names, nothing clipped, and through an input profile where the photo has one. A HEIF's colour core reads from the file; for the others give the profile in `icc`, and say in `colourModel` when the samples are CMYK inks or CIELAB. With `request.eightBit`, answer 8-bit RGB without a profile whatever the file holds: the photo was edited when Safelight read it so.
- **RAW answers.** `samples` (below) or `linear`, scene-referred as Safelight's own RAW decode is: the camera's black subtracted and its matrix applied, balanced at `request.asShotMultipliers` when given (else at the camera's, returned in `asShotMultipliers` and `colorTemperature`), scaled so the least amplified channel saturates at 1, nothing clipped, no tone curve, gamma, auto-brightening or baseline exposure (Safelight adds its own). Report a Fujifilm DR mode's `rawExposureBias` after making up for it. A reduced decode gives the frame's `sourceWidth`/`sourceHeight`; when `fullSize` is true it is refused.
- **Integer samples (3.4.0).** `samples` hands core a RAW's 8- or 16-bit samples as your library makes them: each goes through `curve`, then `matrix`, then `gain`, in core's own Worker, and must then be what a `linear` answer holds. It takes a quarter of the memory of floats, and no loop over the pixels runs in the window. `turn` is what the frame still needs to stand upright. `checkColour` refuses a frame blown out in one colour, and `uncertain` one core shows but keeps no copy of.
- **A reduced answer (3.4.0).** Where the full size was asked for, `sizeLimited: true` says a reduced one is the most you can make of the file.
- **Damaged files (3.4.0).** Answer `incomplete: true` when part of the file is missing: the photo is shown, no copy of the decode is kept, and an export names the photo.
- **Several at once (3.4.0).** With `concurrency` above 1, background work always leaves one place free. A decoder that can't stop says `runsToEnd`: its place stays taken until it ends, and a photo opened meanwhile takes the answer over.
- **Orientation.** `oriented: true` says the pixels already stand as the photo's EXIF orientation shows it; with `false` core turns them.
- **Ownership.** The array becomes core's: answer a whole array (a view into a larger buffer or into wasm memory is copied once) and don't touch it after.
- **Kept decodes.** While a decoder of yours comes before Safelight's in a format's list, decodes core keeps across launches (the RAW cache, the GPU source cache) are filed under your decoder's id and `version` (only the files it accepts, when it has `accepts`), so bump `version` whenever your output changes. With Safelight's decoder first, nothing changes for existing caches.
- Registering an id you hold replaces it. Your decoders go when your extension stops, and Develop waits a few seconds at launch for a decoder the person put first; the person's order keeps their place for when they're back, unless they reset that format's order.

## `api.naming` (3.2.8)

```ts
tokens: { group: string; tokens: { insert; label; sample }[] }[];
render(template: string, subject: NameSubject, options?: NameOptions): string;
renderFolder(template: string, subject: NameSubject, options?: NameOptions): string;
expand(text: string, subject: NameSubject, options?: NameOptions): string;
unknownTokens(template: string): string[];

interface NameSubject { filename: string; exif: ExifData; dateCreated?: number; folderName?: string }
interface NameOptions { index?: number; seqStart?: number; seqStep?: number; seqPad?: number; caseMode?: "asis" | "lower" | "upper" }
```

File names from metadata, one set of tokens for every extension that names files: Advanced EXIF Tools renames with it and Card Ingest names what it copies. A template is text with `{tokens}`: `{name}` `{ext}` `{folder}` `{seq}` (`{seq:4}` for a width) `{letter}` `{LETTER}`, the capture date and time `{yyyy}` `{yy}` `{mon}` `{day}` `{hour}` `{min}` `{sec}` `{subsec}` `{date}` `{time}`, and `{make}` `{model}` `{lens}` `{iso}` `{fnum}` `{shutter}` `{focal}`.

- The subject is a file's name and EXIF, so a file not yet imported can be named from `api.library.readMetadata`. A catalogue photo is one, given its folder's name as `folderName`.
- `index` is the subject's place in its batch, from 0: `{seq}` is `seqStart + index × seqStep`, zero-padded to `seqPad` (1, 1 and 3 by default).
- `render` gives a base name without an extension, safe on every file system: unknown tokens drop out, characters no file system takes become `_`, the doubled separators an empty token leaves collapse, and no separator or dot is left at either end. It can be empty.
- `renderFolder` renders each folder of a path the same way and leaves out the empty ones, `/` between them. No folder can be `.` or `..`.
- `expand` fills tokens in free text, such as a caption, with values as they are (`1/250` stays `1/250`) and a `{word}` that isn't a token kept.
- Core's export filename templates still use their own variables.

## `api.files` (3.2.9)

```ts
saveText(name: string, text: string, mime?: string): Promise<boolean>;
saveBytes(name: string, data: Blob | Uint8Array, mime?: string): Promise<boolean>;
readRange(handle: FileSystemFileHandle, start: number, end: number): Promise<FileSlice>; // 3.3.1

interface FileSlice { data: Uint8Array; size: number; lastModified: number; type: string }
```

Save a file where the person chooses, such as your settings exported to share, a keyword list or a look table. Use it rather than an `<a download>` of your own.

- On the desktop the OS save dialogue opens in Downloads at `name` and the file is written where the person points it. `name` only suggests: core keeps its last segment, swaps the characters no file system takes for `_`, trims dots and spaces from either end, steps around Windows' reserved names and shortens a name past 200 bytes, keeping its extension, so `../Warm:look.cube` is offered as `Warm_look.cube`. The dialogue lists the name's extension as its type.
- In the browser it is a download under `name`, typed `mime`: `text/plain;charset=utf-8` for text, a Blob's own type or `application/octet-stream` for bytes. On the desktop `mime` isn't used.
- It resolves false when the person cancels the dialogue and true once the file is written. A download can't report a cancel, so in the browser it is always true.
- It rejects when the write fails, such as a folder the person can't write to; say so with `api.ui.notify`.
- `saveText` writes UTF-8 with no byte order mark.

```ts
const saved = await api.files.saveText("safelight-keywords.txt", exportTree());
if (saved) api.ui.notify("Keywords saved.");
```

`readRange` (3.3.1) reads bytes `[start, end)` of a file, clipped to its end, with the whole file's `size` and `lastModified`. Use it for a large file, such as a database: on the desktop a handle's `getFile()` reads the whole file into memory and can't read one over 2 GB. The handle is one you were given, such as from a folder of `api.project.pickDirectory`. It only reads, and rejects when the file can't be read.

```ts
const HEADER_BYTES = 100;
const { data, size } = await api.files.readRange(file, 0, HEADER_BYTES);
```

## `api.network` (3.2.4)

```ts
requestAccess(url: string): Promise<boolean>;
hasAccess(url: string): Promise<boolean>;
revokeAccess(url: string): Promise<void>;
fetch(url: string, init?: { method?; headers?; body?: string | Uint8Array; timeoutMs?; signal? }): Promise<Response>;
```

For a server whose address the person types in, such as a self-hosted photo server on their network, which no manifest can name in `permissions.network`. Declare `"permissions": { "userOrigins": true }` in `safelight.json`.

- `requestAccess` asks the person, in a dialogue that names your extension and the address (and warns when it is plain `http://`), whether you may reach that origin. A yes is kept until `revokeAccess`, or until your extension is uninstalled; an update keeps it. Call it from a click, such as a Test connection button.
- `fetch` reaches allowed origins only. Safelight makes the request itself, outside the page, so plain `http://` on the LAN works and the page's content-security policy stays as it is. No cookies are sent, `Cookie`, `Host`, `Origin` and `Referer` headers are dropped, and a redirect to another origin is refused.
- It resolves with a `Response` whatever the status. It rejects with a `TypeError` when the origin isn't allowed or the server can't be reached, a `TimeoutError` past `timeoutMs` (30 s by default, 1 s to 30 minutes) and an `AbortError` when `signal` aborts. Answers are capped at 1 GiB.
- In the browser build there is no dialogue: requests go through the page's own `fetch` and its policy.
- Never log what you send: the person's key travels in your headers.

### Declared origins and signing in (3.2.5)

```ts
authorizeInBrowser(buildUrl: (redirectUri: string) => string, options?: { timeoutMs?; signal? }): Promise<URLSearchParams>;
```

- **Declared origins.** The HTTPS origins your manifest lists in `permissions.network` count as allowed without asking: `hasAccess` and `requestAccess` answer `true`, and `fetch` reaches them the same way as an allowed address, outside the page. Use it for a web service whose content hosts send no CORS headers. A redirect may go to another declared origin. `https://*.example.com` covers every subdomain of example.com, not example.com itself, at the default port. A wildcard never covers an IP address, and one over a single label (`https://*.com`) covers nothing here. `userOrigins` isn't needed for these. As with the content-security policy, an origin added in an update applies from the next launch.
- **Signing in.** `authorizeInBrowser` is OAuth 2.0 for installed apps. Safelight listens once on `127.0.0.1` at a free port and calls `buildUrl` with the redirect address (`http://127.0.0.1:<port>`, answered at `/`). Put it in the sign-in page's address as `redirect_uri`. Safelight opens the page, which must be `https://`, in the person's own browser, where their sign-in lives. When the provider sends the browser back, the tab shows a page saying it can be closed, and the call resolves with the query: `code` and `state`, or `error`.
- The page's address must carry a `state` (it is refused without one): only an answer carrying the same `state` ends the wait, so a forged request can't. Check it yourself too, and use PKCE (`code_challenge_method=S256`): any program on the computer can reach the listener while it waits. Requests naming another host are refused.
- It rejects with a `TimeoutError` after `timeoutMs` (5 minutes by default, 1 second to 15 minutes), an `AbortError` when `signal` aborts (a Cancel button), a `TypeError` when the page isn't `https://` or the browser can't be opened, and a `NotSupportedError` in the browser build. A new call ends your earlier one.
- A redirect that leaves an origin drops the `Authorization` header, as `fetch` does.
- Exchange the code for tokens with `fetch` to the provider's token origin, declared in `permissions.network`.

### Downloaded files (3.2.10)

```ts
cachedFile(spec: { url: string; sha256: string; bytes?: number; name: string }): CachedFile;

interface CachedFile {
  status(): Promise<"missing" | "ready">;
  download(opts?: { onProgress?(received: number, total: number): void; signal?: AbortSignal }): Promise<void>;
  load(): Promise<ArrayBuffer>;
  remove(): Promise<void>;
}
```

For a large file your extension needs but shouldn't ship in its zip, such as a segmentation or depth model. Pin the file by its SHA-256, download it the first time the person asks for what needs it, and read it from then on. Needs Safelight 3.2.10.

- `url` must be `https://` and its origin one your manifest declares in `permissions.network`, with a `reason` that says what is downloaded and how large it is. A redirect may go to another declared origin, as a model host's CDN sends. Origins the person allowed with `requestAccess` don't count. Pin a fixed revision in the address (a commit, a release tag), never a branch.
- `download` keeps the file only when its SHA-256 matches. With `bytes` it stops as soon as the answer turns out another size. `onProgress` hears the bytes received and the whole size (0 while the server hasn't said). When a good copy is kept already it resolves at once. Calls for the same file while one is under way join it; the download stops once every caller's `signal` has aborted.
- `load` checks the SHA-256 again on every read. A copy that no longer matches is removed and `load` rejects, so the next `download` fetches it anew. Read the file once per session and keep the `ArrayBuffer` (or the model built from it) rather than loading it per photo.
- `status` says whether a copy is kept, without reading it: use it to label a button **Download** or **Detect**.
- Failures reject with a reason worded for the person that names `name` ("“Sky model” couldn't be downloaded: the server answered 404."); show it with `api.ui.notify`. A disk that refuses the file (full, or held by another program past a few retries) gives a reason that says so. An abort rejects with an `AbortError`, a download past 30 minutes with a `TimeoutError`. The spec is checked when you call `cachedFile`: one that isn't `https://`, has no 64-digit SHA-256 or no name throws a `TypeError`.
- Files are kept in Safelight's own data folder across launches and updates, and the `slu` engine reads the same copies, so an export from the command line finds the model the app downloaded. A file is kept once, by its SHA-256, however many extensions name it (3.2.10; each kept its own copy before): your `download` of a file another extension downloaded claims that copy without a request, and `status` and `load` count it as yours when your `url` is the address it was downloaded from and your manifest declares its origin. Uninstalling your extension stops its downloads and removes the files no other installed extension uses; `remove` lets go of one sooner, and from then on `status` and `load` don't count it as yours until you `download` it again. A partial file a crash leaves behind is cleared before the next download.
- A version of your extension that a workspace keeps (3.2.10) has files of its own, apart from the installed version's: its claims are its own, so the file stays kept while either uses it. Uninstalling the extension lets go of its kept versions' claims too (3.2.10; before, a kept version's `download` was refused).
- In the browser build nothing is kept: `status` answers `"missing"`, and `download` and `load` reject with a `NotSupportedError`.

```ts
const model = api.network.cachedFile({
  url: "https://huggingface.co/owner/repo/resolve/<commit>/model.onnx",
  sha256: "7ce5e6dd…c033f",
  bytes: 24_139_151,
  name: "Sky model",
});
if ((await model.status()) === "missing") await model.download({ onProgress: (got, all) => setProgress(all ? got / all : 0) });
const session = await ort.InferenceSession.create(await model.load());
```

## `api.imageModels` (3.2.10)

```ts
registerMaskKind(kind: ModelMaskKind): () => void;
photoMask(photoId: string, model: ImageModelSpec, options?: { signal?: AbortSignal }): Promise<ImageModelMask | null>;
shapeMask(mask: { width; height; data: Uint8Array }, shape: { edge?; feather?; invert? }, options?: { signal?: AbortSignal }): Promise<Uint8Array>;

interface ImageModelSpec extends CachedFileSpec {   // url, sha256, bytes?, name
  inputSize: number;                                // the square the model reads, 64 to 2048
  mean: [number, number, number];                   // per channel, on values 0 to 1
  std: [number, number, number];
  activation: "sigmoid" | "linear" | "stretch";
  backends?: ("webgpu" | "wasm")[];                 // tried in order; both by default
}
interface ImageModelMask { width: number; height: number; data: Uint8Array; final: boolean }
interface ModelMaskKind {
  name: string; label: string; icon?: string;
  model: ImageModelSpec;
  finds: string;                                    // "subject": "Finding the subject", …
  invert?: boolean;                                 // everything but what the model finds
}
```

A segmentation model (one RGB image in, a plane saying how much of each pixel belongs to what it finds out) run by Safelight on the person's computer, for a mask component or anything else that needs to know where the subject or the sky is. Safelight reads the photo, runs the model, keeps the answer, and shares it with every extension that names the same file, so two extensions asking for the same photo run it once. Needs Safelight 3.2.10.

- The file is your extension's `api.network.cachedFile` (the same `url`, `sha256`, `bytes` and `name`): declare its origin in `permissions.network` and offer the download yourself, with `status()` to label the button. Safelight never downloads it for you.
- `photoMask` answers one byte a pixel over the whole uncropped source, row 0 at source v 0, at most 2048 px on its long edge: a mask component's coverage as it is. It is made from the colour the mask components compare, the open photo's live frame or a render of any other photo at its current edit, so an export or a batch gets it too.
- A mask is made once per model file and photo source: a virtual copy shares its original's, and a replaced file or a rotation makes it again. It is kept in the photo's own data, so reopening or exporting the photo, or opening the project on a computer without the model, never runs the model again.
- It resolves null when nothing is kept and your copy of the file isn't downloaded, and for a photo the catalogue doesn't hold. When any extension's download of the file finishes, Safelight asks your mask component kinds for coverage again.
- A mask found while Develop still shows the camera preview has `final: false`. It isn't kept, and once the photo's own source arrives Safelight asks your mask component kinds for coverage again.
- The model's first output plane is read through `activation` ("sigmoid" for logits, "linear" for an answer already 0 to 1, "stretch" to stretch it from its least to its most), put back over the photo at up to 1024 px, and its edges pulled onto the photo's with a colour guided filter.
- A photo holds the masks of a few models at a time, the newest; another one makes the oldest again when asked for.
- The model runs in a worker of Safelight's own, started the first time any extension asks and ended after a minute without work, holding one model at a time, on the graphics card (WebGPU) or the processor (WebAssembly) in the order `backends` names. A model kept in half floats (half the download) is run in full floats, since half floats can overflow on some photos and answer nothing. For the card, Safelight also rewrites the model in memory so the card runs it whole: a Sum becomes a chain of Adds, and a Split or Concat wider than the card's shaders take becomes a tree of smaller ones. A model whose answer for a photo isn't numbers is reported as a failure, never drawn as nothing found. The processor gives a model at most 4 GB: name `["webgpu"]` alone for a model that needs more, so a computer without a usable card gets the reason at once rather than after a failed run.
- Failures reject with a reason worded for the person that names the model (“Fine-edge subject model” needs a graphics card Safelight can use…); show it in your panel. A model no backend could start isn't tried again until Safelight restarts. An abort rejects with an `AbortError`, and the run goes on for whoever asks next. A bad spec rejects with a `TypeError` naming the field.
- `shapeMask` draws a mask with Edge and Feather (those **AI Select** offers), in a pool of workers of their own, kept between calls, so a slider never waits behind a model: `invert` first (the complement, as a background is the subject's), then `edge` from -100 to 100 moves the outline by up to 1.5 % of the long edge, then `feather` from 0 to 100 blurs it by up to 1 %. It returns a new array.

### A mask component kind in one call

`registerMaskKind` is the whole of a model-backed mask component: Masking lists the kind and makes it at once from its menus (there is nothing to place); its panel has **Edge** (-100 to 100, from 0) and **Feather** (0 to 100, from 10), the same as **AI Select**'s, each an undo step named by your `label` ("Select Subject Edge"); the first time it offers **Download model**, whose tooltip gives the size, names every installed kind that shares the file ("for Select Subject and Select Background alike") and says where the model runs; then it shows the download's progress, says while the model looks at the open photo ("Finding the subject"), when it found nothing clear ("No clear subject found in this photo."), and why it couldn't run, until dismissed. The mask is `photoMask`'s, so every kind naming the same file shares one run per photo and the photo keeps it; `invert` covers its complement. Your kinds naming one model share one panel state and one download. It returns the way to take the kind back, and the kind goes when your extension stops too. A model or `finds` that is wrong throws a `TypeError`; a name or label Masking can't use is refused with a console warning, as by `api.develop.registerMaskComponentKind`. Needs Safelight 3.2.10.

```ts
const MODEL = { url, sha256, bytes, name: "Fine-edge subject model", inputSize: 1024,
  mean: [0.485, 0.456, 0.406], std: [0.229, 0.224, 0.225], activation: "sigmoid", backends: ["webgpu"] } as const;
let stop = () => {};
export function activate(api) {
  stop = api.imageModels.registerMaskKind({ name: "subject", label: "Select Subject", icon: "◉", model: MODEL, finds: "subject" });
}
export function deactivate() {
  stop();
}
```

For anything else, ask for the mask yourself:

```ts
api.develop.registerMaskComponentKind({
  name: "sky", label: "Sky glow", create: () => ({ edge: 0, feather: 10 }),
  coverage: async ({ photoId, values, signal }) => {
    const mask = await api.imageModels.photoMask(photoId, SKY, { signal });
    if (!mask) return null;
    return { ...mask, data: await api.imageModels.shapeMask(mask, { edge: Number(values.edge), feather: Number(values.feather) }, { signal }) };
  },
});
```

## `api.secrets` (3.2.5)

```ts
available(): Promise<boolean>;
get(key: string): Promise<string | null>;
set(key: string, value: string): Promise<void>;
delete(key: string): Promise<void>;
```

Keep a sign-in's refresh token or a key encrypted by the operating system's keychain (DPAPI on Windows, the Keychain on macOS, the Secret Service or KWallet on Linux), for your extension alone, across launches and updates. Uninstalling your extension forgets them.

- Keys are 1 to 64 letters, digits, `.`, `-` or `_`; values are text up to 64 KiB.
- Where there is no keychain (Linux without one, the browser build) `available()` answers `false`, `get` answers `null` and `set` rejects. Keep the value in memory for the session then, and tell the person they will sign in again next time.
- `get` also answers `null` for a value the keychain can no longer read, for example after the computer's account was reset.
- Use it instead of `api.settings` for anything that grants access. Like everything an extension holds, it keeps values off the disk in plain text; it doesn't hide them from other code in the app.

## `api.sockets` (3.2.5)

```ts
type SocketAccess = "allowed" | "after-restart" | "not-allowed";
requestAccess(url: string): Promise<SocketAccess>;
status(url: string): Promise<SocketAccess>;
list(): Promise<string[]>;
revokeAccess(url: string): Promise<void>;
```

Live connections (WebSockets) to a server whose address the person types in, such as a studio's own sync relay, which no manifest can name in `permissions.network`. Declare `"permissions": { "userSockets": true }` in `safelight.json`. `api.network` can't do this: its requests are made outside the page, a request and an answer at a time.

- `requestAccess` asks the person, in a dialogue that names your extension and the address, whether you may keep live connections to that origin. Only `wss://` is taken: no `ws://`, no wildcard, no user name or password. Call it from a click.
- The page opens the socket itself (`new WebSocket(url)`), so an allowed address joins the app's content-security policy, which is built once per launch. `requestAccess` and `status` answer `"after-restart"` until Safelight starts again, then `"allowed"`. Until then, reach the same server over HTTPS with `api.network` if it offers that.
- A yes is kept until `revokeAccess` (from the next launch), the person's Disconnect on your extension's page in the Extensions window, or your extension being uninstalled; an update keeps it.
- The policy is the page's, so once an address is in it, any code in the app could reach it, as with `permissions.network`. A `wss://` source also lets the page `fetch` the same host over `https://` on the same port. It widens where data can go, never where code loads from.
- One consent dialogue per extension at a time: a request made while yours is open answers `"not-allowed"` without asking.
- In the browser build there is no dialogue: `wss://` addresses answer `"allowed"` and the page's own policy decides.
- Keep what you send sealed if the server isn't yours alone to read: the server sees everything a socket carries.

## `api.programs` (3.2.6)

```ts
interface KeptProgram { token: string; path: string; name: string }
pick(options?: { title?: string; replacing?: string | null; toOpen?: boolean }): Promise<KeptProgram | null>;   // toOpen: 3.3.1
locate(name: string): Promise<KeptProgram | null>;
list(): Promise<KeptProgram[]>;
forget(token: string): Promise<void>;
run(token: string, args: string[], options?: ProgramRunOptions): Promise<ProgramRunResult>;
open(token: string, files: string[]): Promise<void>;                 // 3.3.1
```

Runs one native program the person chose, such as the `gmic` command-line program for a G'MIC extension. Declare `"permissions": { "programs": true }` in `safelight.json`. You never name a program yourself: the person picks it, and you hold a token for it.

- `pick` opens the system's file dialogue, then a second dialogue that names your extension and the full path and asks whether it may run it. It answers `null` if the person cancels or says no. `locate("gmic")` looks on `PATH` (and, on macOS and Linux, in `/opt/homebrew/bin`, `/usr/local/bin` and `/usr/bin`) and asks the same question about what it finds. Call either from a click. On Windows only an `.exe` or `.com` is taken.
- A yes is kept across launches until `forget`, the person's Forget on your extension's page in the Extensions window, or your extension being uninstalled; an update keeps it. `pick({ replacing })` takes the place of an earlier token and forgets it once the new one is kept. One consent dialogue per extension at a time: asking while yours is open answers `null`.
- `run` starts the program directly, with no shell, so each item of `args` is one argument exactly as you wrote it. Core makes a fresh empty folder under the system's temporary folder, writes `files` into it, runs the program with that folder as its working directory, reads back `outputs`, and removes the folder, however the run ends. Several runs can go at once.
- File names, in `files` and `outputs`, are plain: letters, digits, `.`, `_` and `-`, up to 128, no `.` or `..`, no trailing dot, no name Windows reserves (`con`, `nul`, `com1`…, with any extension), and no two that differ only by case. In `outputs`, a name ending in `*` takes every file whose name starts with the rest (`"out_*"`), within the folder only. A missing file is left out. At most 16 files and 1 GB come back, and more rejects the run.
- At most 4096 arguments, each up to 32 KB, with no NUL.
- `onOutput(stream, text)` gets what the program prints as it arrives, decoded as UTF-8 without cutting a character in half, a few times a second rather than once per line. `stdout` and `stderr` in the result keep the last 4 MB of each.
- `signal` stops the program (and everything it started), and so does `timeoutMs` (10 minutes by default, 2 hours at most). A stopped run resolves with `killed: "cancelled"` or `"timeout"`, `exitCode: null` and no files. A program that runs and fails is a result, not a rejection: look at `exitCode`.
- `run` rejects when the token isn't yours, your manifest stopped declaring `programs`, the file is gone, the program can't start, or a name, argument or output is refused. Outside the desktop app it rejects with `NotSupportedError`, and `pick` and `locate` answer `null`.
- `open` (3.3.1) is for a program with windows of its own, such as an image editor: it starts the program on `files`, by their full paths, and resolves once it has started. Where `run` hides a program, stops it after its time and ends it when Safelight quits, `open` leaves it alone until the person closes it, so nobody loses work in it. Nothing is read back: watch the files with [`api.project.fileInfo`](README.md) and bring them in with [`api.library.importInPlace`](#apilibrary). It rejects as `run` does, and for a list that is empty or holds anything but full paths.
- `pick({ toOpen: true })` (3.3.1) also takes what only `open` can start: an application on macOS (`.app`), and on Windows the `.exe` alias of one installed from the Microsoft Store. `run` rejects those.
- The program is an ordinary program with the person's own rights. It can read, change and delete their files, and the dialogue says so. Other extensions that run your extension's commands, such as Terminal, can use the program through you, and the dialogue says that too.
- The program's environment is the app's, without `LD_LIBRARY_PATH`, `APPDIR`, `APPIMAGE` or anything starting `ELECTRON_`, so it doesn't load the app's own libraries.
- Large files cross between the page and the main process in one message each way. Very large images (hundreds of megabytes) haven't been measured here.

## `api.commands` (3.2.6)

```ts
register(c: CommandContribution): void;
unregister(name: string): void;
list(): RegisteredCommand[];
subscribe(cb: () => void): () => void;
run(name: string, options: CommandOutput & { words: string[]; photos: CatalogPhoto[]; signal?: AbortSignal }): Promise<{ result: unknown; saved: string[] }>;
onRun(cb: (run: { name; words; photoIds; extensionId }) => void): () => void; // 3.3.1
canSaveBeside(photo: CatalogPhoto): Promise<string | null>;
saveBeside(photo: CatalogPhoto, data: Blob, suffix: string, ext: string): Promise<string>;
// CommandContribution = { name, summary, usage: string[], examples?, subcommands?: { name, summary }[], run(ctx) }
```

A console verb your extension adds, such as `gmic` for a G'MIC extension. The Terminal extension's console runs it in the app, as does the command palette from Safelight 3.4.0, which lists it by its `summary` and asks for its words, showing `usage`, `subcommands` and `examples`; and the `safelight` command runs it from a terminal: `safelight gmic blur 3 -- @all`. One `run` function serves both; its context says which one called.

- `name` is a lower-case letter, then 1 to 31 lower-case letters, digits or `-`. A `safelight` verb (`export`, `set`…), one of the prompt's own words (`cd`, `next`, `prev`, `close`, `home`, `clear`, `cls`, `exit`, `quit`, `open`) or a name another extension holds is refused with a warning. Registering a name you hold replaces it. Your commands go when your extension stops.
- `run(ctx)` gets `ctx.words`, the words after the verb exactly as typed: nothing in them is read as an option, so `-blur` stays a word. `ctx.photos` are the photos it acts on (the Develop photo or the Library selection in the Terminal, the photos the command line chose in the CLI), and may be empty. `ctx.caller` is `"app"` or `"cli"`, and `ctx.from` the id of the extension that ran it, `"safelight"` for the command palette, or `"cli"`.
- Write with `ctx.print` (the output proper; under `--json` the CLI leaves it out), `ctx.info` and `ctx.warn` (notes), and `ctx.progress(text)`, whose `update(text, fraction?)` and `done(text?)` move and end the line. Give a script something to read with `ctx.result(value)`: plain JSON data, the last call wins.
- Stop when `ctx.signal` aborts (Ctrl+C, the Terminal's stop). Throw to fail: the message is what the person sees, and `run` rejects with your error.
- `ctx.saveBeside(photo, blob, suffix, ext)` keeps a result as a new photo in the photo's folder, named after it: `IMG_1-gmic.png`, then `IMG_1-gmic-2.png` and on to `-99` while a name is taken. Nothing is overwritten. `suffix` is 1 to 32 lower-case letters, digits or `-`, and `ext` a type of photo Safelight opens (`png`, `tif`, `jpg`…). It resolves with the new file's name. In the app the file is imported at once; under the CLI it is written now and imported when the command ends. Where it goes comes from the catalogue's record of the photo, never from the object you pass.
- `ctx.canSaveBeside(photo)` answers `null` when a result can be saved there, else why not (the folder is read-only, the project is a library source, the browser build). Ask before long work.
- `api.commands.canSaveBeside` and `api.commands.saveBeside` do the same for a panel of your own, outside any command: no permission needed.

**Running another extension's command** (what the Terminal does) needs `"permissions": { "commands": true }` in your `safelight.json`; without it `run` rejects with a `NotAllowedError`. Pass the words, the photos and where the output goes. `run` resolves with the command's result and the names it saved, and rejects with the command's own error, or when nobody registered the name. `list` gives every extension's commands, by name; `subscribe` calls you when that list changes.

`onRun` calls you after each command run in this window, by an extension through `run` or from the command palette, ends well, with its words, its photos and the extension that ran it: what a recorder needs to run it again. A command that throws isn't told. It needs the same permission, and throws a `NotAllowedError` without it. Returns the unsubscribe function. Needs Safelight 3.3.1.

**Offering it to the `safelight` command.** The CLI reads your manifest, not your running code, so declare each command there too:

```json
"commands": [
  {
    "name": "gmic",
    "summary": "Runs G'MIC on photos.",
    "usage": ["gmic <pipeline…>", "gmic filters [search]"],
    "examples": ["gmic blur 3 -- @all"],
    "subcommands": [{ "name": "filters", "summary": "Lists G'MIC's filters." }]
  }
]
```

Declared commands show in `safelight help`, complete at the prompt (the subcommands as the first word), and run as `safelight [options] <name> <words…> [-- photos…]`. Only the global and photo options before the name count; every word after it is yours. Naming no photo acts on the prompt's open photo, or on none. The engine starts your extension as the app would, with your settings as the app last saved them. A name the CLI already has, or one another extension declared first (by lower id), is left out, and `safelight doctor` says so. A command you register without declaring it still runs in the Terminal.

## `api.variables` (shared variables)

Named JSON values any extension can register, read, subscribe to and write, kept in step across every Safelight window. Values last for the session. Needs Safelight 3.0.1 (set `minAppVersion` to `"3.0.1"`).

```ts
register<T>(name, { initial: T, description?: string }): VariableSnapshot<T>
get<T>(name): VariableSnapshot<T> | undefined
subscribe<T>(name, listener: (s: VariableSnapshot<T>) => void): () => void
set<T>(name, value: T): VariableWriteResult<T>
update<T>(name, fn: (current: T) => T): VariableWriteResult<T>
// VariableSnapshot = { name, value, revision: { n, window }, writer, registeredBy, description? }
// VariableWriteResult = { ok: true, revision } | { ok: false, reason: "stale" | "unregistered" | "invalid", … }
```

**Notes**

- **Names:** lower-case letters, digits, `.`, `_`, `-`, starting with a letter or digit, at most 128 characters. `core` and `core.*` are reserved. Prefix with the owning extension's id (`map.overlays`).
- **Register before writing.** The first `register` sets the initial value; later callers get the current snapshot. Pass the same constant `initial` in every window.
- **Values** are plain JSON and snapshots are frozen: change them only with `set` or `update`. Any extension can read any variable, so keep secrets out.
- **Stale writes.** `set` is refused when someone wrote since you last saw the value. Subscribe before you set, and for shared collections use `update` on your own key: `update<Record<string, Entry>>(name, (o) => ({ ...o, [myId]: entry }))`.
- **Races between windows.** A write that returned `ok` can still lose to a simultaneous write from another window. Treat the subscriber's value as the truth. Developer Tools ▸ Issues lists refused writes and lost races.
- **`update`'s function** must be pure: no writing the same variable, no throwing, no Promise. Otherwise the write is refused as `"invalid"`. Give `update` its type argument, since `T` can't be inferred.
- **Subscribers** get the current value at once, then every write, your own included. A listener that writes its own variable unguarded loops and freezes the window. Remove your entries in `deactivate()`.

**Developer Tools ▸ Variables** shows every variable with its writers and history.

```ts
// The extension that owns the contract:
api.variables.register("map.overlays", { initial: {}, description: "Lines and points drawn on the Map. One entry per extension, keyed by its id." });
api.variables.subscribe("map.overlays", (s) => drawOverlays(s.value));

// Any extension that draws on it (either may load first):
api.variables.register("map.overlays", { initial: {} });
api.variables.update<Record<string, unknown>>("map.overlays", (o) => ({ ...o, "gps-track": { label: "ride.gpx", geojson } }));
```

## `api.welcome` (3.4.0)

Where the welcome screen's cards are and what the pointer does, for a component in its `welcome-background` or `welcome-toolbar` slot.

```typescript
function Snow() {
  const stage = api.welcome.useStage(); // null anywhere but in a welcome slot
  const canvas = React.useRef<HTMLCanvasElement>(null);
  React.useEffect(() => {
    if (!stage || !canvas.current) return;
    const loop = startSnow(canvas.current, () => stage.cards);
    const stopMoves = stage.onChange(loop.redraw);
    const stopPointer = stage.onPointer((e) => e.type === "tap" && loop.gust(e.x, e.y));
    return () => { stopMoves(); stopPointer(); loop.stop(); };
  }, [stage]);
  return <canvas ref={canvas} style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }} />;
}
```

- Everything is in the layer's layout pixels. Multiply by `pixelRatio` for a canvas's own size.
- The stage is one object for as long as the screen shows. Read `cards` when you draw; `onChange` tells you when they moved.
- `cards` has those at least partly in view. Don't count on rows, equal sizes or a header: the layout may change, and one day an extension may bring its own. With no projects it holds one of kind `"empty"`, the plate behind "No recent projects".
- A card's `coverUrl` works for as long as the card is listed.
- A `tap` is a click on neither a card nor a control. Every other click is the card's.
- `claim()` takes the press under way, for a drag that may start on a card. Its click then opens nothing. Claim only once the pointer has really moved.
- The header is a window drag area, so the pointer `leave`s when it goes there.
- Honour **Reduce motion** (`api.stores.useSettings`), and stop when your component unmounts: that is when a project opens.
