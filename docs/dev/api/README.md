# API Reference

Every extension's `activate(api)` receives a scoped `SafelightAPI`. These pages summarize it. The exact definitions are the TypeScript files in [`src/extensions/api/`](../../../src/extensions/api/): `scoped-api.ts` is the `SafelightAPI` itself, `contributions.ts` holds every `register*` shape, and `develop.ts`, `stores.ts`, `export.ts`, `components.ts`, `library.ts` and `variables.ts` cover the rest. `src/extensions/types.ts` only re-exports them. How it changes between releases is in [API changes and compatibility](../extensions/api-stability.md). New here? Read [How Safelight works](../concepts.md) and [Building Extensions](../extensions/README.md) first.

## Pages

| Page | Covers |
|---|---|
| [UI Shell](ui-shell.md) | Modules, panels, per-mask panels, header accessories, slots, layouts |
| [UI Components](components.md) | `api.components`, `api.ui`, theming tokens, styling hooks |
| [Contribution Types](contributions.md) | Every other `register*` contribution: stages, pipelines, export, hooks, cursors |
| [State Stores & Data APIs](stores.md) | `api.stores`, Develop tools, `api.develop`, `api.layers` (3.4.0), `api.catalog`, `api.export`, `api.params`, `api.variables` |
| [Core Data Types](types.md) | `CatalogPhoto`, `DevelopParams`, masks, `EditState` |
| [Subsystems](subsystems.md) | Storage, rendering, RAW, presets, export, keybindings, the Electron bridge |
| [Translations](i18n.md) | `api.i18n`: your own locale files, in the app's language with your fallback (3.2.11) |
| [Project history](git.md) | `api.git`: commits, diffs, checkouts, branches, merges, remotes and packs of a project's git history; `registerHistorySection` (3.2.10) |

## The `SafelightAPI` object

```typescript
interface SafelightAPI {
  version: 1;
  extensionId: string;              // your id; contributions are tagged with it
  react: typeof import("react");    // the app's React; never bundle your own
  assetUrl(path: string): string;   // URL of one of your own files, e.g. "dist/x.wasm" (3.2.8)

  register*(c): void;               // see Contribution Types for every call
  unregisterProcessingStage(id: string): void;
  unregisterSlot(id: string): void;
  unregisterStylesheet(id: string): void;
  setStageTexture(stageId: string, key: string, tex: StageTextureData | null): void;

  components: { Panel; Slider; Histogram; CurveEditor; NodeCurveEditor; Rating; Thumbnail; PhotoListRow };
  ui: { Button; Select; TextInput; KeywordInput; NumberInput; TextArea; Toggle; SegmentedControl; PickerButton; ColourSwatches; ColourSwatchPicker; ColourMark;
        Field; Section; Card; Badge; Text; Callout; List; ListRow; ListGroup;
        ProgressBar; LoadingDots; Skeleton;
        useDelayedFlag; Stack; Row; tokens };
  stores: { useDevelopStore; useCatalogStore; useUIStore; useSettings; usePresetsStore;
            useKeybindings; useThemeStore; useLayoutStore; usePipelineStore; create };

  // Imperative surfaces, see the table below
  settings; params; dock; themes; layouts; pipelines; preferences; navigation;
  keybindings; cursors; variables; develop; export; catalog; network; imageModels;
}

interface ExtensionModule {        // what your bundle exports
  activate(api: SafelightAPI): void;
  deactivate?(): void;
}
```

Notes:

- If `activate` throws, or returns a promise that rejects, the extension counts as failed to start: what it registered is swept and the error is logged. One that hasn't finished starting within 15 seconds counts as failed too, so Safelight can go on to the next extension.
- Everything you register is swept when the extension is disabled, uninstalled or updated. You don't need to unregister in `deactivate`.
- Registering the same id again replaces the earlier contribution.
- `import.meta.url` is undefined in an extension's module, so reach a file you ship (a worker, a WebAssembly binary, a model) with `api.assetUrl("dist/…")`. It is cache-busted by your version and serves a Developer Tools dev-folder copy from its folder too. Never build `/__plugins__/` URLs yourself.
- Call `setStageTexture` from `activate`, not from module top-level code. Disabling or updating drops stage textures, and a re-enabled extension's module is not re-run. Bump the texture's `version` to swap its data without a recompile.

### Imperative control surfaces

| Surface | Methods |
|---|---|
| `settings` | `get(key, fallback)`, `set(key, value)`, `onChange(cb)`. Per extension, any window. Kept on disable, deleted on uninstall. |
| `i18n` | `t(key, values?)`, `useT()`, `language()`, `useLanguage()`, `onChange(listener)`: your text in the app's language, from the `locales/<code>.json` files `languages` declares in `safelight.json`. Needs Safelight 3.2.11. See [Translations](i18n.md). |
| `params` | `list()`, `get(qualifiedKey)`, `format(qualifiedKey, value)` (3.2.10). Read-only metadata for every stage uniform, with `computed` for a value worked out per photo (3.2.9) and `display` for how its slider shows it (3.2.10). See [`api.params`](stores.md#apiparams). |
| `dock` | `togglePanel(id, placement?)`, `usePanelPlacement()`, `isPanelOpen(id)`, `setPanelCollapsed(id, collapsed)` (3.3.0). See [Panels](ui-shell.md#panels-registerpanel). |
| `themes` | `apply(id)` |
| `layouts` | `apply(id)`, `capture`, `shows`, `show`, `saved` ([UI Shell](ui-shell.md#managing-layouts-apilayouts)) |
| `pipelines` | `apply(id)` sets the Preferences default. `effectiveId(displayTransform)` is the transform a photo renders with. `paramKeys(id)` lists a transform's bag keys. |
| `preferences` | `open(sectionId?)`, `close()`, `toggle()`. `sectionId` is a core section or an extension id. |
| `navigation` | `goTo(id)`: `"library"`, `"develop"` or a registered module id. `current()` / `useCurrent()`: the module this window shows; `ownModule()`: a pop-out's own module (3.2.8). |
| `keybindings` | `getBinding(actionId)` returns the live combo, `""` when unbound. `list()` returns every built-in action, then every extension's with its `extensionId` and `kind` (3.2.9; built-ins only before). `matches(e, actionId)` says whether a key or wheel event is an action's live shortcut (3.2.9). See [`KeyActionContribution`](contributions.md#keyactioncontribution). |
| `cursors` | `labels`, `resolve(token)`. See [Cursors](contributions.md#cursorcontribution). |
| `develop` | Develop canvas: overlays, mask scope, frame capture, cursors, per-photo data, the handles on-image tools draw (`HandleDot`, `HandleLine`, `HandleRing`) and whole wheel steps (`createWheelSteps`, 3.2.9), and core's own models read-only: the white-balance curve (`whiteBalance`), the develop controls' ranges (`controls`), the photo's geometry (`geometry`, `maxCropForTransform`), history labels (`labels`), Auto Tone and White Balance for any photo (`autoAdjust.forPhoto`), the tone-curve maths (`curves`) and the passes stages share (`passes`), 3.2.9. See [`api.develop`](stores.md#apidevelop). |
| `layers` | The photos' pixel layers: list, add, replace, change and make them again, with hooks for a panel (3.4.0). See [`api.layers`](stores.md#apilayers-340). |
| `export` | `getDefaultSettings()`, `renderPhotos(photos, settings?, onProgress?, options?)` (render without writing), `exportPhotos(photos, settings, onProgress?, destDir?, options?)` (the Export panel's whole run, into a folder from `project.pickDirectory`), or `exportPhotos(photos, jobs, onProgress?, options?)` for several exports of one selection, each photo decoded once. `describeResult(result)` words the outcome as the Export panel does (3.2.8). See [`api.export`](stores.md#apiexport). |
| `catalog` | Records, edit stacks, rename, photo surfaces, the photos a command targets (`targetIds`, 3.2.8), a click on a photo taken as the grid takes it (`selectByClick`, 3.2.9), whether a photo's file still holds what a result was made from (`contentsRevision`, 3.3.1). See [`api.catalog`](stores.md#apicatalog). |
| `project` | `pickDirectory(id)` asks the user for a folder to write into (null if they cancel). `pickKeptDirectory(id, replacing?)` does the same and keeps the folder across launches behind a token; `openKeptDirectory(token)` opens it again, or says it is `"gone"`, `"unwritable"` or `"unknown"` (on Windows a folder whose permissions refuse writes is reported by the first file written there, not here), and with `{ toRead: true }` (3.3.1) it opens a folder you only read, such as one you watch, even when it can't be written into; `forgetKeptDirectory(token)` lets it go, and uninstalling the extension forgets all of them. `pathOf(handle)` and `reveal(path)` show it in the file manager on the desktop. `holds(dir, name, { caseInsensitive? })` (3.2.9) says whether a folder has a file or folder of that name now, looked up as the disk looks names up, or with `caseInsensitive` from the folder's listing, so another case or Unicode form counts on every system. `fileInfo(dir, name)` (3.3.1) gives a file's size and modification time, or null when it isn't there, without reading the file, to notice that another program saved it; it rejects while that program keeps the file to itself. From 3.2.9 a desktop folder handle's `getFileHandle` and `getDirectoryHandle` reject a name that isn't there with a `NotFoundError` unless `create` is set, as the browser's do; before, they opened any name. `createFolder`, `renameFolder`, `moveFolder`, `movePhotos`, `deleteFolder` change the project's folders on disk, with paths relative to the project root. A folder of the tree marked `gone` (3.2.10) is no longer on disk and is shown only for its photos whose original is missing, so those calls fail on it. `trashPhotos(ids)` (3.2.9) sends photos' files to the Recycle Bin and out of the catalogue the way the grid's **Delete from disk** does, with the same confirmation and report, and resolves with `{ deleted, skippedCopies, failed }` or null when cancelled; `canTrashPhotos()` is false in the browser build. A photo whose original is missing (`photo.missing`) is left alone, since its path may hold another file by now: `movePhotos` leaves it in its folder and `trashPhotos` lists it under `failed` (3.2.10). `keepOnThisComputer()` (3.2.10) keeps the open project's catalogue, project history and previews in this computer's own data instead of the folder's `.safelight`, for a folder several computers open at once (a shared drive, a folder a sync tool keeps): the catalogue open now is saved, copied with its history, and the project opened again on the copy with the same photos selected and the same one open in Develop; this computer's use of the folder's history is closed as leaving the project closes it, without a snapshot; and from then on this computer only reads the folder's `.safelight`, never writes it. Opening a project that Safelight on another computer, or on another system of this one, has open asks the person to keep a catalogue on this computer (the same as `keepOnThisComputer`) or open it anyway; it is never taken over silently. It resolves true once kept (already or now), false with no project open or in the browser build, and rejects, with the project open again as it was, when the copy fails. `moveCatalogueToFolder()` (3.3.1) takes it back: Safelight shows the person what changed on this computer and in the folder since, asks whose change stays for a photo changed in both, keeps both catalogues as they were, removes the project's offline copies and opens the project on the folder's catalogue. It resolves true once moved, and false when the catalogue isn't kept here, the person said no, or it couldn't be moved, which Safelight tells them itself. A kept catalogue is known by its folder, not the folder's path, so it opens when the drive has another letter. `isKeptOnThisComputer()` and the hook `useKeptOnThisComputer()` say whether the open project's is (a library source's always is), as does the project store's `keptOnThisComputer`. Such a project opens while its folder is away (an unplugged drive): `isFolderAway()` and the hook `useFolderAway()` (3.3.1) say so, as does the store's `folderAway`. Every photo is then marked `missing`, ratings and edits are saved as ever, folder operations and `api.library.importFiles` do nothing, and the project opens again by itself once the folder is back. |
| `library` | `importFiles` brings files into the project; `importInPlace` imports, or reads again, files another program saved in it (3.3.1); `offlineCopies` keeps small copies of RAWs to edit while the folder is away (3.3.1); `readMetadata`, `isSupportedName`, `useMemoryCards()` and `onMemoryCards` read a memory card before it is copied (3.2.8); `isRawName` tells a RAW from a bitmap by its name, `captureTimeMs` reads when a photo was taken and `shutterSeconds` its shutter speed (3.2.9); `fileFormat` names a file's format by its name (3.4.0); `photoDrag` carries photos from a surface to a drop target, and `isFilterActive` and `ratingOpSymbols` read the Library filter (3.2.9); library sources and decoders. See [`api.library`](stores.md#apilibrary). |
| `naming` | File names and folders from a file's metadata: `render`, `renderFolder`, `expand`, `unknownTokens` and the `tokens` palette (3.2.8). See [`api.naming`](stores.md#apinaming-328). |
| `imageModels` | `registerMaskKind({ name, label, icon?, model, finds, invert? })` makes a whole model-backed mask component kind in one call: the kind, its Edge and Feather panel, the model's download and what the panel says while it looks; `photoMask(photoId, model, { signal? })` runs a segmentation model on the person's computer once per photo for every extension naming the same file and keeps its mask with the photo; `shapeMask(mask, { edge, feather, invert }, { signal? })` draws it with Edge and Feather (3.2.10). See [`api.imageModels`](stores.md#apiimagemodels-3211). |
| `files` | `saveText(name, text, mime?)` and `saveBytes(name, data, mime?)` save a file where the person chooses: the OS save dialogue on the desktop, a download in the browser. False when cancelled (3.2.9). `readRange(handle, start, end)` reads part of a file (3.3.1). See [`api.files`](stores.md#apifiles-329). |
| `presets` | `importFile`, `exportFile`, `pickFile`, `fields`, `summarize`, `describeBag`, `useImporters()`: what the Presets panel and Copy Settings use. |
| `appSettings` | `update(patch)` writes Preferences and runs their side effects. Read them with `stores.useSettings`. |
| `registry` | `use(selector)`: a React hook over every registered contribution (panels, stages, modules and so on). |
| `events` | `onBroadcast(cb)`: messages between windows, such as catalogue and edit changes. Returns an unsubscribe function. |
| `extensions` | `openStore(category?)` opens the Extensions window, on a category's list if given. `useSettled()` (hook) is true once the installed extensions have finished starting at launch; wait for it before calling another extension's data missing. Needs Safelight 3.2.8. |
| `accessibility` | `useKeyboardCanvasEditing()`: whether an on-image tool should show number fields instead of drag handles. `activate()` / `deactivate()` are for the Accessibility extension. |
| `titleBar` | `useOverlay(bgVar)` recolours the window controls over a custom title bar. |
| `welcome` | `useStage()`: the welcome screen's cards and pointer, for its two slots. [`api.welcome`](stores.md#apiwelcome-340) |
| `git` | The open project's history, for an extension that declares `permissions.git`; undefined otherwise. See [Project history](git.md) (3.2.10). |
| `variables` | `register`, `get`, `subscribe`, `set`, `update`. Named JSON values shared by every extension and window. Needs Safelight 3.0.1. See [`api.variables`](stores.md#apivariables-shared-variables). |

In the desktop build, `window.safelightNative` is a locked-down native bridge (plugin host, GitHub proxy, DevTools, diagnostics). It is absent in the browser, so feature-detect it. Raw filesystem access and the updater are not on it. See [Electron bridge](subsystems.md#electron-bridge-windowsafelightnative).
