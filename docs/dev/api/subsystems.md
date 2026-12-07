# Subsystems

← [API Reference](README.md)

The core systems behind the API, from an extension's point of view: what each one does, what it means for your code, and which `api` member to use instead of reaching in. You rarely need this page to write an extension. For the core's own code, see [Architecture](../architecture.md).

- [Storage](#storage) · [Rendering](#rendering) · [RAW](#raw) · [Presets](#presets) · [Export](#export) · [Cross-window broadcast](#cross-window-broadcast) · [Keybindings](#keybindings) · [Electron bridge](#electron-bridge-windowsafelightnative)

## Storage

A project keeps its catalogue with the photos, in `<project>/.safelight/`:

```
<project>/.safelight/
├─ catalog.json   # photo records and edit histories
├─ previews/      # stored previews
└─ raw/           # decoded RAW cache (see RAW)
```

- Read and write records and edits through [`api.catalog`](stores.md#apicatalog) and the catalogue store, not the storage object. Writes there reach every window.
- An edit you put is visible to `getEditState` as soon as the call returns, before the file is saved, so you can reload Develop right after.
- With no project open, writes do nothing.
- A [library source](stores.md#library-sources-324) has no folder of its own: its catalogue, previews and the originals it fetched live in Safelight's own data instead, laid out the same way.

## Rendering

The renderer runs in a Web Worker on an `OffscreenCanvas`. Your JavaScript never talks to it directly. It receives your stages, textures and the photo's param bag from the core.

- **Replace bag values, never mutate them.** Only values whose identity changed are sent to the worker. An array or object edited in place never reaches the renderer.
- To get pixels back, use [`api.develop`](stores.md#apidevelop): `captureFrame` for what Develop shows, `renderPhotoFrame` for any photo.
- The worker also renders thumbnails and exports, from the same program as Develop.
- Render order, phases and colour handling: [How a photo is rendered](../rendering.md).

## RAW

RAWs are decoded in a pool of workers to linear float RGB, with the camera's colour matrix and as-shot white balance applied. When a RAW can't be decoded (an unsupported camera, a timeout), Safelight falls back to the camera's embedded preview and marks the photo.

- Until the RAW decodes, Develop shows the embedded preview. Captures taken then are drawn from it too.
- Decoded previews are cached in `.safelight/raw/` (about 43 MB per photo at the default size), so reopening a photo skips the decode.
- Decode failures are remembered, so a file the decoder can't read isn't decoded again on every open.

## Presets

Presets are open JSON files that carry only the settings they set:

```json
{
  "format": "safelight-preset",
  "version": 1,
  "name": "Punchy",
  "group": "Landscape",
  "params": { },
  "paramBag": { }
}
```

- `params` is a partial `DevelopParams`. `paramBag` holds extension stage values by qualified key, and is omitted when empty.
- On import, unknown keys and wrong-typed values are dropped. A file with a newer `version` than the build knows is refused.
- Which of your stage's values a preset saves is set by its [`presetScope`](contributions.md#processingstagecontribution--gpu-stage).
- Other apps' preset files are read by [`registerPresetImporter`](contributions.md#presetimportercontribution) contributions.

## Export

```typescript
interface ExportSettings {
  format: "image/jpeg" | "image/png" | "image/webp" | "image/tiff";
  quality: number;              // 0..1 (JPEG, WebP)
  longEdge: number | null;      // null = original size
  delivery: "zip" | "files" | "folder";
  colorSpace?: ColorSpaceId;    // default "srgb"
  sharpenAmount?: number;       // output sharpening, 0..150 (0 = off)
  sharpenRadius?: number;       // 0.3..3.0 px
  tiffBitDepth?: 8 | 16;        // TIFF only
  pngBitDepth?: 8 | 16;         // PNG only, default 8 (3.1.0)
  includeMetadata?: boolean;    // camera, lens, exposure, date (off)
  includeLocation?: boolean;    // GPS, with includeMetadata (off)
  processorSettings?: Record<string, Record<string, unknown>>; // per processor
  filenameTemplateId?: string;
  filenameTemplate?: string;    // a template string, without registering one (3.2.4)
}
```

Each photo goes through these steps:

1. Render with its saved edit, in the worker.
2. Convert to the export colour space and apply output sharpening.
3. Every export processor's `processPixels`.
4. Encode, with the colour space's ICC profile.
5. Every export processor's `process`.

- 16-bit output falls back to 8-bit on GPUs without float render targets.
- Files carry no EXIF unless `includeMetadata` is on, and no GPS unless `includeLocation` is on too.
- A photo whose original is out of reach fails instead of exporting its stored preview. `ExportResult.failures` lists it.
- To render without writing files, use [`api.export.renderPhotos`](stores.md#apiexport). Filename templates: [`registerFilenameTemplate`](contributions.md#filenametemplatecontribution), or pass the template string itself as `filenameTemplate` to name one export without adding an entry to the Export panel's list (3.2.4). A `filenameTemplateId` wins over it.

## Cross-Window Broadcast

Every Safelight window runs its own copy of the app and of each extension. The windows keep each other up to date:

- **Catalogue records and edits** reach every window on the same catalogue when they are written, through `api.catalog` or the catalogue store. Each change is stamped, so the newest wins whatever order messages arrive in. Never post these messages yourself.
- **Edits** reach other windows when they are committed (a slider released, undo, redo, paste), not on every slider tick. Only the window doing the editing shows the in-progress look.
- **Preferences, themes, layouts, shortcuts and extension settings** sync between windows on their own.
- For your own state across windows, use [`api.settings`](README.md#imperative-control-surfaces) (persisted) or [`api.variables`](stores.md#apivariables-shared-variables) (for the session).

## Keybindings

Every shortcut is an action with an id, a label, a category (`"General"`, `"Develop"` or `"Library"`) and a default combo. Users can rebind any of them in **Preferences ▸ Shortcuts**.

- **Combo format:** `"Ctrl+Shift+Alt+<Key>"`. Single characters are uppercase, named keys are written as-is (`"Tab"`, `"ArrowLeft"`). `""` means unbound.
- Actions scoped to a module fire only in that module, so the same combo can be reused in another module.
- A wheel action's key is `Wheel` (`"Alt+Wheel"`).
- An element that handles a key itself can keep it from the app's shortcuts: list the combos in its `data-own-keys` attribute, space-separated (`data-own-keys="F2 Delete"`). While focus is on it or inside it, those keys reach its own handlers and no shortcut fires on them, core's or an extension's, and `api.keybindings.matches` is false for them. `api.ui.ListRow` keeps F2 this way while it renames in place. Needs Safelight 3.2.9.
- A control with an ARIA role keeps the keys its role moves with, with no `data-own-keys` needed: a `slider`, `spinbutton` or `scrollbar` (a native range input included) keeps the arrows, Home, End, Page Up and Page Down; so do a `listbox`, `grid` or `tree` and their options, cells and items; a `tablist` and its tabs, a `radiogroup` and its radios (native ones too), a `menu` or `menubar` and its items, and a `combobox` keep the arrows, Home and End. Focus on the control or inside it keeps them, with or without Shift or Alt, so a focused slider of yours steps itself and never switches the photo. Its Ctrl and Cmd combos stay the app's; list one in `data-own-keys` to keep it. A widget whose keys are the app's own shortcuts marks itself `data-app-keys`, as a photo cell (`api.components.Thumbnail`) does so the arrows move the active photo. Needs Safelight 3.2.10.
- A control that takes bare keys of its own, such as a curve canvas or a dropdown, marks itself `data-keyboard-capture`: while it has focus, keys without Ctrl or Cmd stay with it. It has no text to edit, so Ctrl and Cmd combos, undo and redo included, still reach the app's shortcuts; list one in `data-own-keys` if your control acts on it itself. Only text fields keep their own copy, paste, undo and select-all. Tab and Shift+Tab on any control in the tab order move focus and fire no shortcut. Needs Safelight 3.2.9.
- Add your own with [`registerKeybinding`](contributions.md#keyactioncontribution), for a held key or a wheel roll too ([Held keys and the wheel](contributions.md#held-keys-and-the-wheel)). Read live combos with `api.keybindings`, and test an event against one with `api.keybindings.matches`.

## Developer Tools (`api.devtools`)

Only the Developer Tools extension (`safelight.devtools`) is handed `api.devtools`; for every other extension it is `undefined`. Besides the dev-folder loader, the Pipeline and Variables reads and the Chrome DevTools controls, it carries two read-only members, each optional, so feature-detect them. Needs Safelight 3.2.6.

- **`extensions`** lists every extension this window knows of as `DevExtensionInfo`: its id, name, version, `source` (`"builtin"`, `"installed"` or `"dev"`), whether it is `running` and `enabled`, why it failed to start (`failure`), how many of its callbacks were guarded after throwing (`callbackFailures`) and a dev copy's load error (`devError`). The core is listed as "Safelight" with the app's version. Installed extensions that are turned off appear too, read from the extension host's install folder; the list refreshes on an install, update, rollback, uninstall or dev reload. Outside the desktop app it holds the running extensions and the dev folder. `reloadDev(id)` reloads a dev-folder extension from disk.
- **`render`** reads the live render. `live` is the Develop view's `LiveRenderStatus` (the photo and process version, the stages in its program with mask copies as `id@n`, the stages it was built without while dormant, the stages the last frame was drawn without, the last render's time in ms, and the last render error until a frame succeeds), or `null` before the view has drawn. It is written only for the live Develop view, and at most once a second when only the time changed. `stageFailures` holds the stages the GPU refused or that took the driver down, by stage id; `crashed` is true for the latter. `liveValues(stageId)` returns the values the live view last drew the stage's uniforms with, by uniform key and derived values included, or `null` with no live view.

`extensions`, `live` and `stageFailures` are each a `DevtoolsObservable`: `get()`, `subscribe(listener)` and a React hook `use()` that returns the same object until the value changes.

## Electron bridge (`window.safelightNative`)

Present only in the desktop app. Feature-detect it, and its optional members, before use.

| Member | What it does |
|---|---|
| `platform`, `versions`, `appVersion()` | Host OS, Electron and Chrome versions, the app version |
| `releases.fetch(repo)` | GitHub Releases, fetched outside the app's content-security policy |
| `github.{repoMeta, readme, thumbnails, onThumbnail}` | Listing metadata, READMEs and thumbnails |
| `plugins.{list, install, uninstall, search}` | The extension host's install folder |
| `devtools.{open, close, toggle, isOpen, reload, syncDevFolder}` | Chrome DevTools, for the Developer Tools extension |
| `diagnostics.{gpuInfo, metrics}` | GPU feature status and per-process metrics |
| `titlebar.setOverlay(color, symbolColor)` | Recolour the native window controls |

Raw filesystem access by path and the update installer are not on the bridge. The core claims them once at boot, before any extension loads, so extension code can't reach them. Work with files through the handles the core gives you, such as `CatalogPhoto.fileHandle` and the `dir` passed to catalogue hooks.
