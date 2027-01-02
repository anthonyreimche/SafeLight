# UI Shell: Modules, Panels & Slots

← [API Reference](README.md)

Where extension UI mounts in the app shell. For what goes inside, see [UI Components](components.md).

| Mechanism | Call | Where it shows |
|---|---|---|
| Module | `registerModule` | A tab beside Library and Develop |
| Panel | `registerPanel` | A dock rail in any module, or floating |
| Per-mask panel | `registerPanel` with `mask` | The Masking panel's **+ Adjust** menu |
| Header accessory | `registerPanelHeaderAccessory` | Every panel's dock header |
| Slot | `registerSlot` | A fixed region of core chrome |
| Top-bar button | `registerTopBarButton` | An icon in the main window's top bar |
| Window | `registerWindow` | A pop-up over the app, like the Extensions window |
| Layout | `registerLayout` | The Layout menu |
| Layout menu section | `registerLayoutMenu` | The Layout menu, below the layouts |

## Modules

A module is a top-level view beside **Library** and **Develop**, for an extension that needs a whole workspace rather than a panel. It gets a tab, a pop-out window and its own dock layout.

```typescript
interface ModuleContribution {
  id: string;                 // e.g. "map"
  label: string;              // tab label and pop-out window title
  component: ComponentType;   // the main view; must fill its container
  order?: number;             // tab position after the built-ins (default 100)
  defaultLayout?: ModuleLayoutDef; // panels placed on first visit
  statusBar?: ComponentType;  // footer content
}
```

Switch modules with `api.navigation.goTo(id)` from any window. Ask which module this window shows with `api.navigation.current()` (or the `useCurrent()` hook): a popped-out window's own module, else the main window's tab. A shortcut that acts in Develop checks `current() === "develop"`, which holds in a popped-out Develop too, rather than reading `activeModule` or the URL. `ownModule()` is the module a popped-out window was opened for, null in the main window. Panels are not told which module they are in. `current`, `useCurrent` and `ownModule` need Safelight 3.2.8.

Notes:

- The id uses lower-case letters, digits, `.`, `_` and `-`, starting with a letter or digit. `"library"` and `"develop"` are refused.
- `component` unmounts on every tab switch. Keep state that must survive one in a store or settings.
- `defaultLayout` may name core panels (`"core.folders"`, `"core.filters"`, `"core.info"`). Without it, panels whose `defaultDock.module` is your id are placed.
- There is no automatic shortcut. Register one with `registerKeybinding` that calls `goTo(id)`.
- Pop-out windows carry `?detached=<module id>`. Gate "only in Develop" logic on both `activeModule` **and** that param.

## Panels (`registerPanel`)

A React component that lives in a dock rail. Users can dock, tab, float and collapse it like any built-in panel.

```typescript
interface PanelContribution {
  id: string;                 // globally unique, e.g. "my-ext.waveform"
  title: string;
  component: ComponentType;
  slot?: "develop-right" | "develop-left" | "none"; // deprecated: ignored, panels live in the dock
  order?: number;             // sort order (default 100)
  defaultDock?: {             // first placement; the View menu reopens it here
    module: ModuleId;         // "library", "develop" or a registered module
    direction: "left" | "right" | "bottom";
    order?: number;
    width?: number;           // side-rail width
    height?: number;          // bottom-rail height
  };
  modules?: readonly ModuleId[]; // the modules it may be docked in (3.2.8)
  fill?: boolean;             // stretch to the rail's remaining height
  allowBottomDock?: boolean;  // allow the bottom rail
  help?: string;                // a web page that explains the panel (3.2.10)
  replaces?: readonly string[]; // old panel ids this one takes over
  onReset?: () => void;       // adds "Reset to defaults" to the header
  owns?: readonly (keyof DevelopParams)[]; // what the preview-off eye hides
  ownsBag?: readonly string[];  // the bag keys it hides (3.2.6)
  headerAccessory?: ComponentType; // a control left of the title
  mask?: MaskPanelContribution;    // per-mask variant, see below
  switch?: PanelSwitchContribution; // the effect's on/off, see below (3.2.10)
}
```

Read where the panel is docked with `api.dock.usePanelPlacement().side` (`"left" | "right" | "bottom" | "float"`).

Open or close a panel with `api.dock.togglePanel(id)`. A panel with a `defaultDock` for the current module opens there; any other floats. Pass a placement, `togglePanel(id, { direction: "bottom", height: 240 })`, to open a panel without one in a rail instead, in whichever module is showing: a console a shortcut opens, say. It joins the side's first rail, or a new rail of that width or height (clamped to the rail limits), and a side the person hid is shown again. A panel open on a hidden side is shown rather than closed. The bottom rail still needs `allowBottomDock`; without it the panel floats. Needs Safelight 3.2.5; older builds ignore the placement.

Collapse an open panel to its header with `api.dock.setPanelCollapsed(id, true)` and expand it with `false`. It does what a click on the header does: an expanded panel is scrolled into view, and with **Expand one panel at a time** on it collapses the others in its column. It only changes the view, so it adds no undo step and leaves the photo's edit alone; call it from what the person did, not from a change in the edit, or an undo would move their panels. A panel already that way, or one that isn't open, stays as it is. Needs Safelight 3.3.0.

Notes:

- The dock header and the View menu show `title`, even for your extension's only panel, so name the panel for what it shows. When `title` isn't your extension's name, the header's tooltip and the View menu add "from" and the name, so people can still tell it's yours. A long title is cut short in a narrow rail; the header's tooltip gives it in full. From Safelight 3.2.10; older builds show your extension's name in place of an only panel's title.
- Panels dock left or right unless they set `allowBottomDock` (implied by `direction: "bottom"`). Bottom-rail panels sit side by side at full strip height.
- A panel made for some modules lists them in `modules`: `["develop"]` for a tool that edits the open photo, `["print"]` for a print module's settings. The View menu offers it only while one of them is showing, `togglePanel` opens it nowhere else, and a saved layout or preset that names it in another module leaves it out. Without `modules` it may be docked in any module. Needs Safelight 3.2.8; older builds ignore it.
- A `fill` panel's body must size to 100% and scroll itself. Expanded `fill` panels in one side rail share its leftover height (3.2.8); older builds stretch only the first, and the others take their natural height.
- `onReset` should be one undoable action.
- `replaces` is for a panel that moved, e.g. into another extension. Saved layouts naming an old id show this panel there once nothing else uses that id. Older builds ignore it, so no `minAppVersion` is needed.
- A `headerAccessory` handles its own clicks. Clicks on a button in the header don't start a drag.
- `owns` names the develop params your panel's effect is made of. While its preview-off eye is held, Develop draws the photo with them at their defaults, and the stored edit stays as it is. List every key the eye should hide, including another tool's that means nothing without yours: Transform lists the crop, since the crop is drawn in the transformed frame. A panel with `owns` gets the eye even without a stage of its own, and holding it leaves your extension's stage params alone; a panel without `owns` or `ownsBag` previews off by dropping all of them. Such a panel also gets the eye when your extension registers a display transform but no stage, and while the photo draws with one of your transforms, holding it draws the photo with the built-in transform (3.2.9). Keys that aren't develop params are left out at registration, with a warning. Older builds ignore it.
- `ownsBag` (3.2.6) names the param-bag keys your panel's effect lives in, for an extension whose stages serve several panels: one panel per installed filter, say. Give an exact key (`"my-ext.f.abc"`) or a prefix ending in `.` (`"my-ext.f.abc."`) for every key under it. While the eye is held, Develop draws without those keys, from the photo's bag and from your `api.develop.setViewValues` alike, and leaves your other stage params as they are. A panel with both `owns` and `ownsBag` previews both off, and one with `ownsBag` gets the eye. An empty `ownsBag` says the panel has no effect of its own (a browser of filters or a list beside your stages): it gets no eye. Entries that aren't strings are left out at registration, with a warning. Older builds ignore it and drop all of your stage params.
- `help` (3.2.10) is an `http` or `https` link to a page that explains your panel. **F1** with the pointer over the panel opens it. Without one, F1 opens the README of the repository your extension was installed from, and a link of any other kind is ignored. Older builds ignore it.

`api.unregisterPanel(id)` (3.2.6) removes a panel you registered, such as a filter's panel when the filter is uninstalled. The panel goes the way a disabled extension's does: saved layouts keep its id, so registering it again puts it back where it was, and meanwhile the dock shows the panel's spot as disabled or not installed, if it was open. Close it first with `api.dock.togglePanel(id)` if it shouldn't show there. A held preview-off eye on it lets go. Another extension's id is refused with a warning.

To replace a stock panel, register your own and ask users to disable the built-in one in the Extensions dialogue.

### The effect's on/off switch (`PanelContribution.switch`)

An effect panel that can be turned on and off names the param that does it, and core draws its one switch in the panel's dock header, where Panel Switches draws its own. Leave your own Enabled toggle out of the panel.

```typescript
interface PanelSwitchContribution {
  param: string;              // "<stageId>.<key>": a boolean, or a number (on from 0.5, written as 1 or 0)
  maskParam?: string;         // the key it flips inside a mask, if not `param`
  patch?: (on: boolean, params: Readonly<Record<string, unknown>>) => Record<string, unknown>;
  useDisabled?: () => string | undefined; // React hook: a reason holds the switch off
  offBody?: ComponentType;    // shown in place of the body while off
  onFlip?: (on: boolean, scope: ParamScope) => void; // after each flip's step
}

host.registerPanel({
  id: "retinex.panel",
  title: "Retinex",
  component: RetinexPanel,
  switch: { param: "retinex.msr.on", patch: (on, params) => derivedPatch(readParams(params)) },
});
```

- A flip writes `param` in the scope it is drawn in as one undo step named "<title> on" or "<title> off", made in your extension's name. A photo or mask that stores no value reads the param's registered default.
- `patch` returns the other values that go with the switch, written in the same step: values worked out from the edit that only exist while it is on, say. `params` is the scope's stored values with the switch already flipped; an undefined value clears its key.
- `maskParam` is the key the switch flips in a mask, for an effect whose mask copy is turned on by another param than the photo's (a filter and its local copy, say). Without it the switch flips `param` there too.
- `offBody` is shown in place of your body while the switch is off, whatever Switched-off effects says, and stays usable: controls that set the effect up and turn it on in their own step, say. It draws in the body's scope, a mask's on its card.
- `onFlip` is called after each flip, once its step is in History, with the scope it flipped in: the photo's, or the mask's on its card (`scope.maskId` says which). Its commits are made in your extension's name. Use it for what a flip should also do outside the edit, such as putting an on-image line up when the effect switches on.
- `useDisabled` runs as a hook each time the switch draws. Return a reason the effect can't apply to this photo, such as "Works on RAW photos only", and the switch is held off with the reason as its tooltip, and the effect is treated as off.
- While the switch is off, your panel's body is left out, so only the header shows, or greyed out and out of reach, as the person picks in **Preferences ▸ Interface ▸ Switched-off effects**. Your component unmounts while it is left out.
- A panel with a `mask` gets the same switch on its card in a mask, scoped to that mask's values: the Masking panel hands `api.develop.usePanelSwitch(panelId)` to `components.PanelSwitchButton` in its card's header and `components.PanelSwitchBody` around the body ([components](components.md#panelswitchbutton-and-panelswitchbody)). That hook gives `{ enabled, onEnabledChange, switchDisabled }` in the scope it runs in, or null for a panel without a switch.
- Header accessories are told with `PanelHeaderContext.hasSwitch`, so one offering an on/off of its own can leave the panel out.
- For on/off switches inside a panel, such as one per correction, use `Section`'s `enabled` and `onEnabledChange` ([components](components.md)).
- Entries that aren't the right kind are dropped at registration, with a warning. Needs Safelight 3.2.10; older builds ignore it, so raise `minAppVersion` when you take your own toggle out.

### Per-mask panels (`PanelContribution.mask`)

With `mask`, users can add your panel to a mask from the Masking panel's **+ Adjust** menu. Each mask gets its own instance of `mask.component`, editing that mask's values. The stock Basic, White Balance, HSL, Tone Curve and Detail panels work this way.

```typescript
interface MaskPanelContribution {
  component: ComponentType;
  order?: number;             // among a mask's sub-panels (default 100)
  owns: readonly string[];    // the mask values this sub-panel edits
}
```

The component reads and writes through a scope, never the global develop params:

```typescript
interface ParamScope {        // api.develop.useParamScope()
  maskId: string | null;      // null: the photo's own paramBag
  getParam(key: string): unknown;  // falls back to the default
  getParams(): Readonly<Record<string, unknown>>; // stored values only
  setParams(patch: Record<string, unknown>): void; // undefined clears
  commit(label: string): void;     // end the gesture as one undo step
}

interface MaskParamScope extends ParamScope { // api.develop.useMaskScope()
  maskId: string;
  adj: MaskAdjustments;       // core local adjustments, -100..100
  setAdj(patch: Partial<MaskAdjustments>): void;
  hsl: HSLAdjustments | undefined;  // while the HSL sub-panel is added
  setHsl(value: HSLAdjustments): void;
  toneCurve: ToneCurves | undefined; // while Tone Curve is added
  setToneCurve(value: ToneCurves): void;
  setParam(key: string, value: unknown): void;
}
```

Notes:

- `owns` takes `MaskAdjustments` keys (`"exposure"`), `"hsl"`, `"toneCurve"` or qualified extension keys (`"my-ext.stage.amount"`). They are seeded on add, cleared on remove and reset by the mask's Reset.
- List every key the component writes. A mask runs a stage's copy while it holds any of that stage's keys, so a missing key keeps it running after removal.
- `useParamScope` gives the mask's scope in a mask and the photo's elsewhere, so one component can be both `component` and `mask.component`. `useMaskScope` throws outside a mask.
- Extension params work in a mask only if their stage is [maskable](contributions.md#processingstagecontribution--gpu-stage) and the photo is at process version 2 or later.
- Keep whole-photo tools (an Auto button, an on-image control) out of `mask.component`, or check `maskId`. They act on the global stage.
- Scope reads see the live store, so a drag handler can start each step from the last write instead of the render's snapshot.

## Panel header accessories (`registerPanelHeaderAccessory`)

One control drawn on every panel's dock header, left of the title, such as a preview-off eye.

```typescript
interface PanelHeaderAccessoryContribution {
  id: string;                 // globally unique, e.g. "my-ext.eye"
  component: ComponentType<PanelHeaderContext>;
  order?: number;             // default 100
}

interface PanelHeaderContext { // props, once per panel
  panelId: string;
  title: string;
  module?: ModuleId;          // the panel's default module, if known
  extensionId: string;        // "host" / "core.*" for built-ins
  previewable: boolean;       // the panel has an image effect
  hasSwitch: boolean;         // core draws the panel's own on/off (3.2.10)
  offTransform: string | null; // always null from 3.2.12 (deprecated)
}
```

Return `null` to skip a panel, and handle your own pointer events. `previewable` is false for Histogram, Edit, Presets and other panels with no image effect. `hasSwitch` is true for a panel with its own switch (`PanelContribution.switch`): leave an on/off of your own out there. `offTransform` is always null from 3.2.12; in 3.2.11 it named the tone mapper drawn in place of a tone-mapper panel's. From 3.3.0 such a panel previews off as the photo without its tone mapper: with the default display transform from Preferences, or the built-in one where that default is the panel's own.

## Slots (`registerSlot`)

Named mount points in core chrome, for a small component in a fixed place.

```typescript
interface SlotContribution {
  id: string;                 // globally unique, e.g. "my-ext.search-bar"
  slot: SlotName;
  component: ComponentType;
  order?: number;             // default 100
}
```

| Slot | Location |
|---|---|
| `library-toolbar` | The Library toolbar |
| `library-subbar` | A full-width bar below it, shown only when used |
| `develop-toolbar` | The Develop status bar, left of the zoom controls. The slot keeps to one line: what doesn't fit the window moves behind a **»** button, which lists it in a card, so keep each contribution one compact control. A contribution there stays mounted (hidden) on the bar and a second copy draws in the card while it's open, so keep its state in a store, not the component. Needs Safelight 3.2.10; older builds let a full bar push the zoom controls off the window |
| `develop-canvas-overlay` | A click-through layer over the Develop canvas, under a held canvas tool's overlay (see [`api.develop`](stores.md#apidevelop)). A note about the open photo goes in [`CanvasNotice`](components.md#canvasnotice), which stacks with core's own (Safelight 3.2.9) |
| `develop-canvas-beside` | Beside the Develop canvas while a photo is open; the canvas shrinks to the room left. A row with your component on the left; give its root `data-canvas-beside="above"` to stack it above the canvas instead. Size it with a flex basis, such as `flex: "0 0 50%"`. Needs Safelight 3.2.8 |
| `develop-detail` | The Detail panel's Noise Reduction area. **Replaces** the built-in sliders |
| `develop-photo-metadata` | The Develop status bar, after the open photo's flag, rating, colour label and keyword count. One status-bar-sized control, such as a keyword editor. Needs Safelight 3.2.8 |
| `welcome-background` | Behind the header and the cards of the welcome screen, as large as it is. Clicks go through it and screen readers pass it over, so it's for decoration. [`api.welcome`](stores.md#apiwelcome-340) says where the cards are. On a translucent theme the cards are cut out of it. Needs Safelight 3.4.0 |
| `welcome-toolbar` | The welcome screen's header, before **Report an issue**. One button-sized control. Needs Safelight 3.4.0 |

`api.unregisterSlot(id)` removes a slot contribution, e.g. a denoiser's `develop-detail` controls when it is off, so the built-in sliders return.

`components.Slot` draws a slot's components wherever your own UI puts it. Its `fallback` (3.2.0) shows while the slot is empty: the Detail extension draws the built-in noise sliders as the `develop-detail` fallback.

## Top-bar buttons (`registerTopBarButton`)

An icon button in the main window's top bar, beside the built-in icons: the G'MIC extension's store opens from one. Needs Safelight 3.2.6.

```typescript
interface TopBarButtonContribution {
  id: string;                 // globally unique, e.g. "my-ext.store"
  label: string;              // tooltip and accessible name
  svg: string;                // inline <svg …> markup
  onClick(): void;
  order?: number;             // lower = further left (default 100)
}
```

The button looks and behaves like the built-in ones: same size, hover colour and tooltip. The icon is your svg's shapes filled with the bar's icon colour, so it follows the theme; colours in the markup are ignored. Draw it on a square `viewBox`; it is shown at 15 px. The markup is drawn as an image, never put into the page, and anything but inline `<svg` markup (a URL, say) is refused with a warning.

`api.unregisterTopBarButton(id)` removes one you registered; another extension's id is refused with a warning. Re-registering an id replaces it, and disabling your extension removes its buttons. A throw from `onClick` is logged and the bar carries on. Pop-out windows don't show them.

## Windows (`registerWindow`)

A window is a pop-up over the app, drawn like the Extensions window: a dimmed backdrop, a titlebar you drag it by, and a close button. Esc or a click outside closes it. Use one for a page of its own that the user opens and puts away, such as a store; a panel suits something that stays beside the photo. The G'MIC extension's filter store opens in one, from its top-bar button. Needs Safelight 3.2.6.

```typescript
interface WindowContribution {
  id: string;                 // globally unique, e.g. "my-ext.store"
  title: string;              // the titlebar's text
  component: ComponentType;   // the window's content
  maximizable?: boolean;      // offer Maximize/Restore, as the Extensions window does
}

api.registerWindow({ id: "my-ext.store", title: "Filter store", component: Store, maximizable: true });
api.registerTopBarButton({ id: "my-ext.store", label: "Filter store", svg, onClick: () => api.windows.toggle("my-ext.store") });
```

Registering a window doesn't show it. Open it with `api.windows`:

| Call | What it does |
|---|---|
| `open(id)` | Opens the window, closing any other extension's window that is open |
| `close(id)` | Closes it |
| `toggle(id)` | Opens it if closed, closes it if open |
| `isOpen(id)` | Whether it is open now (not reactive) |
| `useOpen(id)` | React hook: whether it is open, re-rendering when that changes |

One extension window is open at a time. These calls take your own windows only: another extension's id, or one nobody registered, is refused with a warning.

Your component fills the window below the titlebar, at 960 × 640, or the app below its top bar when maximized, and manages its own padding and scrolling. Make its root a flex column (`flex min-h-0 flex-1 flex-col`) and give the part that scrolls `min-h-0 flex-1 overflow-y-auto`; content that simply runs long scrolls as a whole. A throw while it renders shows a crash notice inside the window instead of taking the app down.

With `maximizable`, a Maximize button sits beside the close button and a titlebar double-click toggles it. Each window remembers whether it was maximized until Safelight restarts.

Re-registering an id replaces the window, and an open one shows the new content. `api.unregisterWindow(id)` removes one you registered and closes it if open; another extension's id is refused with a warning. Disabling your extension removes its windows the same way. A window opens in the app window that asked for it: a pop-out module window shows its own.

## Layouts (`registerLayout`)

A named dock arrangement in the Layout menu.

```typescript
interface LayoutContribution {
  id: string;
  name: string;
  description?: string;       // menu tooltip
  modules?: Partial<Record<string, ModuleLayoutDef>>; // by module id
}

interface ModuleLayoutDef {
  rails: { side: "left" | "right" | "bottom"; width?: number;
           height?: number; panels: string[] }[];
  floating?: Record<string, { x: number; y: number; width: number }>;
  collapsed?: string[];       // panels that start collapsed
}
```

A module missing from `modules` uses its `defaultLayout`, else each panel's `defaultDock`. The built-in **Classic** layout has no `modules`, so extension panels join it.

### Managing layouts (`api.layouts`)

A layout manager, such as **Advanced Layouts**, works with the dock through `api.layouts` (Safelight 3.2.6 for everything but `apply`):

```typescript
api.layouts.apply(id);              // a registered layout, a saved one ("user.…") or "custom"
api.layouts.capture(module?);       // ModuleLayoutDef | null
api.layouts.shows(def);             // does the current module show def?
api.layouts.show(def);              // show def in the current module
api.layouts.saved.list();           // SavedLayout[]: the person's saved layouts
api.layouts.saved.use();            // the same, as a React hook
api.layouts.saved.save({ id?, name, modules }); // create or replace; returns the id
api.layouts.saved.remove(id);
api.layouts.saved.onChange(listener); // returns the unsubscribe
api.layouts.saved.duplicate(id, name?); // 3.2.10: a copy beside it; returns its id
api.layouts.saved.recordVersions(id);   // 3.2.10: note the extension versions running
api.layouts.saved.extensionFile(id, extensionId); // 3.2.10: a kept version's release zip
api.layouts.saved.storeExtensionFile({ sha256, zip }); // 3.2.10: keep a file's zip for later
```

- `capture` reads the current module's arrangement as the dock shows it, or another module's as this window would load it. `show` and `shows` act on the current module only. A popped-out module keeps its own arrangement, so act from the window that shows it.
- `shows` compares as loading `def` would show it: replaced panels are swapped, and sizes may differ by a pixel.
- `show` under a saved layout makes `def` that layout's arrangement for the module, and the layout stays picked. Under Custom or a registered layout it is shown as Custom's, as an edit in the dock would be.
- `saved.save` replaces a saved layout's name and all its arrangements, and keeps its extension ticks. It never takes ticks from you: which extensions a layout switches is the person's to set. Show them the control for it with `<api.components.LayoutExtensionsEditor layoutId={id} />`, the list Preferences ▸ Interface shows under the layout's Extensions button.
- `saved.duplicate` copies everything a saved layout holds: its arrangements, its extension ticks and whether it switches them, and its extension versions (`lock`). The copy isn't picked. Needs Safelight 3.2.10.
- A saved layout can keep the versions of the extensions it was used with (`SavedLayout.lock`, needs Safelight 3.2.10). Its mode is the person's: **Off**, **Record** (versions noted when the layout is updated) or **Lock** (noted, and brought back while the layout is open, for this computer's windows only, never touching the installed extensions). Show them the control with `<api.components.WorkspaceLockEditor layoutId={id} />`, the list Preferences ▸ Interface shows under the layout's Versions button. Call `saved.recordVersions(id)` from your own Update so the versions are noted as Preferences' ↻ notes them; it does nothing while the mode is Off. `saved.save({ name, modules, lock })` takes a `lock` only when it creates a layout, as from a layouts file: Safelight then asks before using any version in it, whatever the person's preference, and never takes a lock's `accepted` from you. Each `lock.extensions` entry holds `version`, `repo`, `sha256`, `from` (`"release"`, `"source"`, `"branch"`, `"dev"`), `name`, `minAppVersion` and `kind` (`"pixels"`, `"interface"`, `"unknown"`); only a release with a known repo and hash can be brought back.
- To let a layouts file open where a release is gone, carry the zips: `saved.extensionFile(id, extensionId)` gives the release zip of the version layout `id` keeps (`{ id, version, sha256, zip }`, the zip in base64, one per call, at most 64 MB), and `saved.storeExtensionFile({ sha256, zip })` on import keeps one whose bytes hash to `sha256`. Nothing runs until the person switches to the workspace and agrees, and a zip from a file is never treated as its repository's: it is never official or verified, and always asks as an unreviewed install does. Needs Safelight 3.2.10.
- An edit in the dock under a layout picks Custom. `useLayoutStore`'s `editedFrom` then holds the layout it was edited from, until another layout is picked, so a manager can show "RAW *" rather than Custom.

### Layout menu sections (`registerLayoutMenu`)

```typescript
interface LayoutMenuContribution {
  id: string;
  component: ComponentType<{ close: () => void }>; // call close() once an item is chosen
  replacesSavedLayouts?: boolean; // leave out the menu's saved layouts and "Manage layouts…"
  order?: number;                 // among sections, lower = higher (default 100)
}
```

The section draws below the layouts. With `replacesSavedLayouts`, the menu leaves out its own list of saved layouts and its **Manage layouts…** item, for a section that lists and manages them itself; **Custom** and the registered layouts stay, and the saved list comes back when the extension stops. Build its rows from the menu's own parts below. Remove a section with `unregisterLayoutMenu(id)`.

#### Menu rows

```typescript
api.components.MenuItem(props: {
  checked?: boolean;    // a tick, announced as checked or not; leave out for an action
  radio?: boolean;      // with checked: one of a set of choices (3.2.12)
  icon?: ReactNode;     // a small decorative glyph before the label (3.2.12)
  danger?: boolean;     // highlights red, for an item that removes something (3.2.12)
  disabled?: boolean;   // greyed out and skipped by the keys; title can say why (3.2.12)
  title?: string;
  hint?: ReactNode;     // muted, at the row's end, such as the item's shortcut
  onClick(): void;
  children: ReactNode;
}): JSX.Element;
api.components.MenuLabel(props: { id?: string; children: ReactNode }): JSX.Element;
api.components.MenuSeparator(): JSX.Element;
api.components.MenuNameField(props: {
  placeholder: string;  // also its accessible name
  defaultValue?: string;
  onSubmit(name: string): void;
  onCancel(): void;
}): JSX.Element;
```

The rows of every core menu (View, Layout, the right-click menu and the display transform picker), so a section looks and behaves as the rest of the menu and follows a change to it. Needs Safelight 3.2.9. A menu is at least 14rem wide and grows to fit its widest row, up to 24rem.

- `MenuItem` is a row with a tick column, an optional `icon`, its label cut with an ellipsis, and the `hint`, which gives way first when the row runs out of room. With `checked` it is a checkbox item, or with `radio` too, one of a set of choices; without, an action such as "Manage layouts…", with the tick column left empty so the labels line up. The menu's arrow keys, Home and End and type-to-jump reach it, and opening the menu focuses the checked item. A `disabled` item is skipped by them.
- `MenuLabel` is the small heading over a group. Give it an `id` and wrap the group's items in `<div role="group" aria-labelledby={id}>`.
- `MenuSeparator` divides your section's groups. The menu draws one above your section already.
- `MenuNameField` stands in for an item while the person names what it creates, as "Save workspace as…" does: show it in the item's place on a click. It takes focus, and Enter calls `onSubmit` with the name trimmed, never an empty one. Escape, or focus leaving it, calls `onCancel`. Its keys stay in the field, so a letter never jumps to an item, the arrows move the caret, and Escape cancels the name and leaves the menu open. When the menu stays open after Escape or a save, focus goes to the item that takes the field's place, so the menu's keys carry on.
- All four take the menu's type sizes, which grow with **Larger text**.

```tsx
const { MenuItem, MenuLabel, MenuNameField, MenuSeparator } = api.components;

function Section({ close }: { close: () => void }) {
  const [naming, setNaming] = React.useState(false);
  return (
    <>
      <MenuLabel id="acme.workspaces">Workspaces</MenuLabel>
      <div role="group" aria-labelledby="acme.workspaces">
        {workspaces.map((w) => (
          <MenuItem key={w.id} checked={w.id === active} hint={api.keybindings.getBinding(w.shortcut) || undefined}
            onClick={() => { apply(w.id); close(); }}>
            {w.name}
          </MenuItem>
        ))}
      </div>
      {naming ? (
        <MenuNameField placeholder="Workspace name"
          onSubmit={(name) => { saveAs(name); close(); }}
          onCancel={() => setNaming(false)} />
      ) : (
        <MenuItem onClick={() => setNaming(true)}>Save workspace as…</MenuItem>
      )}
      <MenuSeparator />
      <MenuItem onClick={() => { openManager(); close(); }}>Manage workspaces…</MenuItem>
    </>
  );
}
```
