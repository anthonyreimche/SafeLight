# User Guide

This guide covers Safelight 3.3.0. If yours is missing something described here, it may need a newer version.

The guide describes Safelight's two modules — **Library** and **Develop** — plus exporting, the dockable workspace, and customization. Defaults follow familiar, industry-standard conventions wherever one exists.

## Projects

Safelight stores everything inside the folder you edit:

- **Open Folder** (Folders panel, Library) opens a project. The folder is scanned recursively; dot-folders are skipped.
- Catalogue data lives in `<project>/.safelight/`: `catalog.json` (photo records and edit histories), `previews/` (grid thumbnails), and `raw/` (a decoded-RAW cache so Develop opens instantly).
- Reopening a project reconciles the catalogue against the disk: new files are picked up, deleted files drop out, everything else keeps its ratings and edits.
- Originals are never written to. Deleting `.safelight/` simply discards Safelight's data for that folder.
- **Saving the catalogue.** If the catalogue can't be saved (a sync or antivirus program is using it, or the disk is full), a bar at the bottom of the window says "Couldn't save the catalogue" with the reason. Safelight keeps trying, and the bar goes once a save works. Safelight also keeps a backup of the catalogue and restores it when `catalog.json` is damaged or missing. See [Installation ▸ Troubleshooting](installation.md#projects-and-files).
- The last project is reopened on launch when **Restore last project** is enabled. In the browser, click **Reconnect** in the top bar when permissions expire between sessions.

## Project history

A project can keep a history: snapshots of its catalogue that you can look back on, compare with and go back to. The history is a real git repository in the project's `.safelight/git` folder, so any git tool can open it after a `git clone`. You see and use it through the **Git History** extension; the desktop app is needed.

- **What a snapshot holds.** Each photo's rating, flag, colour label and keywords; its turn, stack and virtual-copy name; and its edit as History shows it now, extension adjustments included. Extensions' data for a photo (a warp field, a painted matte) and some extensions' project data, such as collections, go in too. The photos themselves, previews, caches and each edit's step-by-step history are never part of it, and neither is anything else in the folder.
- **Your name.** Snapshots record who made them. Set **Your name** (and, if you like, **Your e-mail**) in **Preferences ▸ Previews ▸ Project history** before starting a history. Studio Collab fills in your name from its profile.
- **Automatic snapshots.** With the history on, Safelight takes a snapshot when you close the project or open another, and before **Paste Settings**, a Sync or any extension changes several photos at once, so the batch can be taken back. If Safelight quits instead of closing the project, the next open takes that snapshot a little after the project appears. Turn either off in **Preferences ▸ Previews ▸ Project history**. Before going back to a snapshot, switching branch or merging, Safelight always takes a snapshot of what changed first, so nothing you did is lost; if that snapshot can't be taken, nothing is changed.
- **Going back.** Restoring a snapshot, for some photos or all of them, writes their state back as ordinary edits: each photo gets a step in **History**, and **Ctrl+Z** in the Library takes the whole restore back in one step: ratings, flags, labels, keywords and edits. A photo the snapshot holds unedited goes back to its Original, its steps kept for redo. A restore never adds or removes photos; photos that are in one but not the other are listed.
- **Branches and merging.** A branch is another line of snapshots, for a second edit of a shoot, say. Switching branch writes that branch's state back the same way. Merging brings another branch's changes in setting by setting: where only one side changed a slider, that change is taken; keywords added or removed on either side are combined; where both sides changed the same setting, the side that changed it last wins and the merge lists it, so you can pick the other side instead.
- **Data that stays on this computer.** Some extensions keep data with your photos that is never in a version, so it isn't sent or shared with one: **People**, from 1.3.0, does this with the faces it finds. Versions saved before then may still hold some; the extension's preferences can take it out of them, after a warning.
- **Large extension data.** Extension data larger than **Largest extension data file kept** (8 MB by default) is left out of the history. Safelight never removes or replaces such a file when you restore, switch or merge, and lists it so you know the history can't bring it back.
- **Sending a history elsewhere.** An extension can send the history to an https address, such as a private GitHub repository, and fetch it back. The first time an extension uses an address for a project, Safelight asks you, naming the extension and the host. When the host asks for a user name and password or token, Safelight asks for them in a window of its own; tick **Remember for this project** to keep them in your computer's keychain. Extensions never see them. Only https addresses work.
- **What stays.** A history keeps every snapshot, so a keyword, a file name or an edit you later removed is still in older snapshots. Delete the `.safelight/git` folder to discard the whole history; the catalogue itself is untouched.
- **Read-only folders and pop-out windows.** A project opened from a read-only folder (a memory card, say) shows its history but takes no snapshots. Only the main window takes snapshots; a pop-out window shows the history only.

## Library Module

<img width="3840" height="2067" alt="Library grid view" src="https://github.com/user-attachments/assets/4d9fc0f7-1af9-4040-8684-f927cc7fa757" />
<img width="3840" height="2067" alt="Library with metadata and filters" src="https://github.com/user-attachments/assets/2066274e-aa17-43ce-b67e-46f7234c56aa" />

### Browsing

- **Folders panel** — the project's folder tree; click a folder to scope the grid to it. Folders can be renamed, moved, created, and deleted in place.
- **Grid / List views** — toggle in the toolbar; the grid thumbnail size is adjustable with the slider or **- / =** (default in Preferences).
- **Edited photos** — a pencil (✎) in the corner of a thumbnail, in the grid and the Filmstrip, means you've edited that photo. Undo every step and it goes. Turn it off in Preferences ▸ Library ▸ **Mark edited photos**.
- **Sorting** — by date imported, date created, date edited, filename, or rating, ascending or descending (date edited puts the photo you changed last first when descending, with photos never edited after them); your choice is remembered between sessions. Extensions can add more sort orders (e.g. by camera or lens).
- **Metadata panel** — EXIF for the selected photo: camera, lens, focal length, aperture, shutter speed, ISO, capture date, and GPS if present.
- **Keywords panel** — add and remove keyword tags on the selection, with suggestions from existing keywords.

### Culling

Selection: click to select, **Shift+click** for a range, **Ctrl+click** to toggle. Actions apply to the whole selection. Default keys (all rebindable):

| Action | Key |
|---|---|
| Rating | **1–5**, **0** clears |
| Colour label (red/yellow/green/blue) | **6 / 7 / 8 / 9** |
| Pick / Reject / Unflag | **P / X / U** |
| Previous / Next photo | **← / →** |
| Rotate left / right | **Alt+[ / Alt+]** |
| Focus keyword input | **K** |
| Remove from catalogue | **Delete** |
| Smaller / larger thumbnails | **- / =** |
| Rename photo | **F2** |
| Show in folder | **Ctrl+R** |
| Undo / redo a rating, flag, label, keyword or rotation | **Ctrl+Z / Ctrl+Shift+Z** (or **Ctrl+Y**) |

The grid context menu also offers **Delete from disk…**, which moves the selected files to the OS Recycle Bin / Trash and removes the photos from the catalogue; it ships without a key but can be bound in Preferences ▸ Shortcuts.

Undo takes back the last rating, flag, colour label, keyword or rotation change you made in this window, on every photo it changed at once, and redo makes it again. It changes only what that step changed, so a rating undone keeps a keyword added since. In Develop, **Ctrl+Z** undoes your edits first: it takes back a rating or flag from the bar under the photo when that is the last thing you changed, or when the photo has no edit left to undo.

Navigation follows the filtered, sorted grid, so it never lands on a hidden photo. (Photos also carry a sixth **purple** colour label, available from the Info panel even though it has no default key.)

### Filters

The Filters panel narrows the grid by minimum rating (with a comparison operator), flag status, colour label, and edits (only photos you've edited in Develop, or only those you haven't), with quick "All / Picks / Rejects" scopes. Extensions can add further filters (e.g. a text/EXIF search bar) that combine with the built-in ones; **Clear filters** resets them all.

## Develop Module

Open a photo by double-clicking it in the Library (or press **D** for the Develop module). Editing is non-destructive; every change is recorded in the photo's history.

<img width="3840" height="2067" alt="Develop module" src="https://github.com/user-attachments/assets/960afdee-95d0-498b-9988-6c9b63a285a6" />
<img width="3840" height="2067" alt="Develop with masking" src="https://github.com/user-attachments/assets/ca9f9fbb-6fd7-463d-8e6c-42f47165806e" />
<img width="3840" height="2067" alt="Develop detail and colour tools" src="https://github.com/user-attachments/assets/fe9c8403-b46c-4f71-bf99-ed3c9b11104f" />

### Canvas and history

- **Zoom and pan** — loupe-style 1:1 inspection with the zoom controls or scroll/drag (smooth drag, no momentum). Opening zoom (fit or 100%) is configurable.
- **Undo / redo / reset** — undo (**Ctrl+Z**), redo (**Ctrl+Shift+Z** or **Ctrl+Y**), reset all edits (**Ctrl+Shift+R**).
- **Older edits.** Photos you edited in an earlier version of Safelight keep their look. **Update processing** in Develop's status bar (or in the Library right-click menu, for many photos at once) moves a photo to the new processing, which keeps bright, very saturated colours, and a RAW you edited on an earlier version of its decoder to the version you have now. Undo puts it back.
- **Sliders** — hold **Shift** while dragging for fine adjustment (or widen the panel); double-click to reset. **Shift+scroll** over a slider steps it, and **Shift+scroll** over a closed dropdown picks the next or previous choice. Click a slider's number to type a value: it's selected so typing replaces it, **Enter** keeps it and **Esc** puts the old value back.
- **Clipping indicators** — toggle shadow/highlight clipping warnings on the canvas.
- **Preview and Full quality.** While a photo's full image loads, Develop shows its stored preview or the camera's preview. If that takes a moment, the corner of the image says **Preview**, then **Full quality** for a moment once the full image arrives. The previews ease into the full image unless Reduce motion is on. Moving to another photo keeps the one before on screen until the next one appears.
- **Photos that only show a preview.** When Develop can only show a preview, the corner says why: Safelight can't open this RAW yet, the RAW took too long to open, or the original isn't available (a drive unplugged, or access not granted). A RAW Safelight can't decode opens on the camera's preview. Once two launches have failed on it, it opens that way straight away. **Re-import** (Library right-click menu) or **Preferences ▸ Previews ▸ Clear preview cache** tries it again. If Develop can't show a photo at all, the corner says "Can't show this photo."

### Tone and colour

- **White Balance** — temperature and tint, with an eyedropper that solves both from a neutral target you click.
- **Basic** — exposure (±5 EV), contrast, highlights, shadows, whites, blacks, texture, clarity, dehaze, vibrance, saturation, plus Auto Tone. On photos using the current processing, Highlights and Shadows work on regions of the photo, so recovered highlights and lifted shadows keep their texture.
- **Tone Curve** — point curves for the RGB master and individual red, green, and blue channels. Click to add a point, drag to shape, double-click a point to remove/reset. The end points move too: drag the black point right to clip shadows or the white point left to clip highlights, and up or down to lift or lower them. Turn on **Preferences ▸ Tone Curve ▸ Show point values** to read and type the selected point's **In** and **Out** levels, on the same 0–255 scale as Lightroom.
- **HSL** — hue, saturation, and luminance for 8 bands: red, orange, yellow, green, aqua, blue, purple, magenta. A picker lets you click the image to adjust the band under the cursor.
- **Colour Grading** — shadows / midtones / highlights / global colour wheels with per-wheel luma and shadow/highlight range. Drag to set hue and saturation, Shift for precision; double-click resets hue and saturation only (not luma).

### Detail

- **Sharpening** — amount, radius, detail (halo suppression), and edge masking.
- **Noise reduction** — luminance (amount, detail, contrast, plus shadow/highlight balance) and colour (amount, detail, smoothness).

### Optics and effects

- **Lens Correction** — Off / Profile / Manual. Profiles come from the built-in Lensfun-derived database (matched from EXIF) and any lens-profile extensions; manual exposes distortion, chromatic aberration, defringe, and vignetting.
- **Effects** — post-crop vignette (amount, midpoint, roundness, feather, highlights) and film grain (amount, size, roughness, colour).

### Geometry

- **Crop & Straighten** — drag handles to crop, cycle guide overlays (**O**) and flip them (**Shift+O**), lock an aspect ratio, **Ctrl+drag** a line along the horizon to level it (the angle shows as you draw; **Preferences ▸ Extensions ▸ Crop & Straighten** can make it a right-drag instead), and optionally constrain the crop to the image bounds.
- **Transform** — vertical/horizontal perspective, aspect, scale, offset, and flips.
- **Upright** — automatic perspective correction with modes Off, Auto, Level, Vertical, and Full, plus **Guided**, where you draw reference lines on the image and the solver levels to them.

### Local adjustments

- **Masking** — up to 16 masks per photo. Each mask is built from **components** — radial, linear, brush, luminance-range, or colour-range — combined with **add**, **subtract**, or **intersect** (up to 24 components total across all masks). Per-mask adjustments cover exposure, contrast, tone, colour, clarity, and sharpness; masks can opt into extra sub-panels (white balance, HSL, tone curve, detail) and be inverted. Extensions that offer it, such as Tone Equalizer, add their own sub-panel to the **Adjust** tab and then apply only inside that mask, with the mask's own settings; this needs the current processing, so use **Update processing** first on a photo edited in an earlier version. Brush components support size (**[ / ]**), feather (**Shift+[ / Shift+]**), and an erase mode.
- **Heal / Clone** — up to 16 retouch spots (circle or brush; up to 4 brush-shaped). Heal blends with surroundings via content-aware source selection; clone copies a source area exactly. Each spot has size, feather, and opacity, toggles between heal and clone, and its source can be repositioned.

### Presets

The Presets panel saves the current edit as a named preset and applies presets to other photos. Presets are additive — they carry only the adjustments they set — in an open, human-readable JSON format (`safelight-preset`, version 1) that you can export and import. Hovering a preset previews it without touching history. Extensions can teach the importer to read other apps' preset files (e.g. Lightroom `.xmp` via the XMP Tools extension). If you pick a file nothing installed can read, Import says why in the panel, and for another app's preset format it links to the store's **Presets** category.

## Exporting

Open the **Export** panel (docked in Library by default, or via **View ▸ Export** from either module):

- **Format** — JPEG, PNG, WebP, or TIFF, with a quality slider for JPEG/WebP and an 8- or 16-bit depth choice for TIFF and PNG. Each keeps its own depth, set by default in **Preferences ▸ Export** (TIFF 16-bit, PNG 8-bit, since 16-bit PNGs are large and most viewers show them as 8-bit) and saved in export presets; 16-bit falls back to 8-bit where the device can't render it. An 8-bit export in ProPhoto RGB, which can band in smooth gradients, shows a warning under the format with a **Use 16-bit TIFF** button.
- **Colour space** — sRGB, Display P3, Adobe RGB, or ProPhoto RGB; the matching ICC profile is embedded so other apps read the pixels correctly.
- **Size** — limit the long edge or keep the original size, with optional output sharpening (amount and radius).
- **Delivery** — multiple photos as a single ZIP, separate files, or into a chosen folder.
- **Filename** — choose a filename template; extensions can add templates.
- **Processors** — registered export extensions (e.g. watermarking) appear as collapsible sections and run after encoding.

Exports render through the same worker WebGL pipeline as the Develop view, so output matches what you see. Exported files carry no EXIF or location metadata unless you opt in: **Include metadata** in **Preferences ▸ Export** copies the camera, lens, exposure and capture date, and **Include location (GPS)**, offered once metadata is on, keeps the GPS position too. Both are off by default, and the Export panel's **Privacy** section says which applies. Defaults are configurable in Preferences, and named export presets save full recipes.

**Which settings for what:**

| For | Format | Colour space | Size (long edge) |
|---|---|---|---|
| Instagram, Facebook, the web | JPEG, quality about 85 | sRGB | 2048 px (Instagram shows up to 1080 px wide) |
| Email | JPEG, quality about 80 | sRGB | 1600–2048 px |
| A print lab | JPEG at the lab's highest quality, or TIFF if they accept it | sRGB unless the lab asks for Adobe RGB | Original |
| More editing in another app | TIFF, 16-bit | Adobe RGB or ProPhoto RGB | Original |

When in doubt, use sRGB: it's what nearly every screen, phone and website expects.

When a photo can't be exported, the panel counts it, and lists it with the reason where that is known. An edited photo is skipped with "The original isn't available." when its original can't be reached (a drive unplugged, or access not granted) and all Safelight has of it is its stored preview, which already shows the edit. Reconnect the original and export it again. A RAW is skipped, too, when there isn't enough memory to read it at the export's size, or when reading it took too long: close other apps and try again, or export it smaller.

When a photo wasn't made from its original in full, the panel names it and says why: from the camera's preview, for a RAW Safelight can't open yet; smaller than asked, for a photo too large for the computer to read or draw in full; with a backup decoder, when the usual one failed; or from what could be read, for a RAW whose file is cut short on disk, such as a copy that stopped partway. Copy that one again from the card.

To edit and export from a terminal or a script instead, see [Safelight Unplugged](unplugged.md).

## Workspace

<img width="3837" height="2065" alt="Dockable workspace" src="https://github.com/user-attachments/assets/811242de-0973-4378-bfb5-7add1433595e" />
<img width="3840" height="2067" alt="Floating and tabbed panels" src="https://github.com/user-attachments/assets/b5808eae-aa0b-4f2a-b1f4-08fd5c45e62b" />
<img width="3840" height="2067" alt="Multi-window layout" src="https://github.com/user-attachments/assets/4b4fb272-2835-4c1c-9933-20e5e4408dc8" />

### Command palette

**Ctrl+Shift+P** (**Cmd+Shift+P** on macOS), or **View ▸ Command palette**, opens one box that finds everything by name: every action with a shortcut, the photo menu, panels, layouts, themes, settings, extensions, and what your extensions add. **Ctrl+P**, or **View ▸ Go to a folder or photo**, opens the same box with your folders and photos first.

- Type part of a name, or the first letters of its words: `gtl` finds **Go to Library** and `dsc412` finds `DSC_0412`. The English name works in every language.
- **↑ / ↓** pick a result, **Enter** runs it and **Esc** closes the box. Each result shows where it belongs and its shortcut, so you can use the keys next time.
- What you used last is listed first. What can't be used right now is greyed out.
- Actions on photos apply to the selection, as in the photo menu.
- Picking a panel opens it, or brings it into view if it is already open. Picking a setting opens Preferences on it.
- Picking a photo selects it in the Library, showing its folder and clearing the filters if they hide it. In Develop it opens the photo.
- A command that takes words, such as G'MIC's, asks for them next. Quotes keep several words together.

### Docking

Safelight uses collapsible edge rails with dockable panels. Every panel can be dragged to either rail, tabbed with other panels, resized, minimized, or floated as its own window. The **View** menu toggles any registered panel — an opened panel appears as a floating window in the middle of the workspace, ready to drag into a rail. Drag a floating window's right edge to widen it, as far as the whole workspace. With **Preferences ▸ Interface ▸ Resize floating panels' height** on, its bottom edge and corner set its height too; double-click either to fit the height to the panel again. **Ctrl+click** a floating window's header (**Cmd+click** on macOS), or right-click it and choose **Return to its place**, to send the panel back where you dragged it from. Raise **Preferences ▸ Interface ▸ Dim around an expanded panel** above 0% to dim the other panels and the bars around the panel you're working in; the photo is never dimmed. Right-click any panel's header and choose **View in Extensions** for the page of the extension it comes from, or **Open in Preferences** for that extension's settings. The same menu moves the panel without dragging it: up or down its column, to another side, or into a window of its own. From the keyboard, **Shift+F10** on a focused header opens the menu, and the edge of a side, of the bottom panels or of a floating window takes the focus too: the arrow keys resize it, in bigger steps with **Shift**. The **Layout** menu switches named layouts (the built-in **Classic** layout restores the default arrangement). Layouts persist per module. A layout you save in **Preferences ▸ Interface** also remembers which panel and tool extensions are on, and picking it switches them to match; extensions that change how photos look or export, Accessibility and Developer Tools are never switched by a layout.

### Workspace extension versions

A saved layout can also keep the versions of the extensions it was made with, so an older workspace looks the way it did when you open it again later. In **Preferences ▸ Interface**, click a layout's **Versions** button (in **Advanced Layouts**, the workspace's **Versions ▾**) and pick:

- **Off** — the layout keeps no versions. Layouts start this way.
- **Record** — each time you update the layout (↻, or **Update** in Advanced Layouts), it notes the version of every extension running. Opening it changes nothing.
- **Lock** — it notes them the same way, and opening the layout uses those versions for as long as it stays open.

Switching to a locked layout whose versions differ from yours shows a bar at the bottom of the window naming them: **Use these** fetches each one and uses it in place of yours, and **Keep mine** leaves yours. When you leave the layout, your installed versions come back. Safelight never replaces or updates your installed extensions for this, and an update that arrives while the layout is open waits until you leave it. Edits you make meanwhile are written by the layout's versions.

**Preferences ▸ Extensions ▸ Workspace extension versions** sets whether Safelight asks each time, always uses them, or never does. **Workspaces keep versions of** chooses between the extensions that change how photos look (an adjustment, a display transform or an export step, and any not yet seen running; image decoders aren't among them) and all of them.

Some versions can't be used, and the bar or the layout's list says why: one that needs a newer Safelight, one Safelight has blocked, one that ran from your developer folder or was installed from a branch, and one installed before Safelight 3.2.10, which has no fixed file to fetch again. A version Safelight hasn't reviewed asks first, as installing it would. Anything it was allowed to do, such as reaching a server or running a program, is asked again for that version, and it doesn't see the passwords or sign-ins your installed copy saved.

To move locked workspaces to a computer that can't download those versions, use **Export with extensions…** in Advanced Layouts' Layouts window: the file then carries the extensions' release files. When you import it, Safelight keeps each file only if it is the one the workspace recorded, and always asks before it uses an extension that came from a file rather than from its own release.

### Multi-window

Library and Develop can each be detached into a separate OS window from the top bar — ideal for a grid on one monitor and a 1:1 view on another. The selected photo, ratings, labels, flags, keywords, edits and settings stay synchronized across windows. A few changes, such as photos added, moved or renamed in one window, show correctly in the other only after you reopen the project there. The [FAQ](faq.md#how-does-multi-window-support-work) has the details.

### Preferences (Ctrl+,)

Preferences is organized into sections: **Interface**, **Library**, **Previews**, **File formats**, **Rendering**, **Performance**, **Export**, **Shortcuts**, **Extensions**, **Updates**, and **About**.

- **Interface** — **Language** (English, French, German, Simplified or Traditional Chinese; **System** follows your computer's language when Safelight has it, else English; it applies at once, and the welcome screen asks for it first; you can [add a language or correct one](#adding-or-correcting-a-language)), Interface scale (80–200%, − and + buttons), reduce motion, custom UI font.
- **Library** — default grid size, sort field/direction, edited marks and file type on thumbnails, confirm-before-remove, thumbnail source and resolution (320/640/960 px), preview persistence.
- **File formats** — the decoders that read each format, in the order they're tried. Safelight's own decoder (**Built-in**) comes first until you move another above it; each extension's decoder shows the extension's name. An extension can add a decoder for a format Safelight already reads, a RAW format included, and it joins the end of that format's list. A decoder that can't read a file passes it to the next one. Moving a decoder redoes the grid previews of that format's photos you haven't edited; a RAW's preview is redone only when previews are rendered from the RAW rather than taken from the camera.
- **Rendering** — the **Default display transform** (tone mapper) for photos without their own pick. Pick a transform per photo from the menu in Develop's bottom bar, next to Assess; the built-in transform plus any extension-provided transforms appear in both. On Linux, **Display profile** takes your monitor's ICC profile and converts the Develop view to it, because most Wayland desktops leave the window unconverted. On KDE Plasma, set the monitor's Colour profile in System Settings instead and leave this empty (see the FAQ on oversaturated colours). **Graphics backend** picks how Safelight talks to the graphics card. Automatic tries this platform's backends in order and keeps the first that works. Pick another one (OpenGL, OpenGL ES or Vulkan on Linux; Direct3D 11, Direct3D 11 on 12 or OpenGL on Windows; Metal or OpenGL on macOS) to try it if photos draw slowly or wrongly on your driver. **SwiftShader (processor)**, and on Windows also **WARP (processor)**, draw on the processor: much slower, but they work in virtual machines such as VirtualBox and with drivers that can't run WebGL2. Every choice runs Safelight's WebGL2 engine; the choice is only what WebGL2 runs on. On Linux with OpenGL or OpenGL ES, the Vulkan driver starts only for models that need the graphics card, such as **Select Subject**'s, from the launch after one first asks for it. Automatic switches to software by itself when the graphics card can't run WebGL2 or its driver keeps crashing, and says which, here and in a notice at the bottom of the window. The notice's **Try the graphics card again** does the same as picking Automatic here. Changes apply when you restart Safelight: **Restart Safelight**, beside the note, here and in those notices, does it at once. After the restart a bar at the bottom of the window asks you to keep the new setting. **Go back**, or no answer within 20 seconds (say the window opens but stays empty), returns to the setting that last worked, as does a change that fails before you keep it; a notice then says which change went back and why.
- **Performance** — **Integrated graphics** sets lighter settings in one click for laptops and other computers whose graphics share memory with the processor (Safelight names the graphics it found): a 2560 px render cap, a 256 MB GPU source cache, no neighbour prefetch and a histogram that waits for edits to settle. RAW preview cache on/off, prefetch, and size (2048/3072/4096 px); Develop render cap (2560/3072/4096/6144/8192 px, or Dynamic, the default: a 4096 px buffer, zoom measured against the photo's own pixels so 100% is one photo pixel per screen pixel, and for RAW photos the area in view sharpened from the original when you zoom past the buffer); GPU source-cache budget; neighbour prefetch; high bit-depth previews; live histogram; opening zoom; **Maximum zoom** (200%, 400%, 800%, the default, or 1600%); **Zoom buttons**, the zooms the status bar offers beside Fit.
- **Export** — default format, TIFF and PNG bit depth, quality, long edge, colour space, metadata and location, and ZIP bundling. Export presets are saved from the Export panel, not here.
- **Shortcuts** — rebind every action; single-letter shortcuts (G/D/F…) can be disabled, while Tab and Ctrl-combos always work.
- **Extensions** — each installed extension's settings, the GitHub topic used to discover official extensions, and update preferences. This includes the built-in **Accessibility** extension (below).
- **Updates** — check for updates, and choose whether Safelight offers you full releases only (**Stable only**, the default) or [pre-releases](installation.md#pre-releases) too (**All releases**).

The built-in **Accessibility** extension (under **Extensions**) adds opt-in accommodations that layer on top of the active theme without changing it: match the OS's accessibility settings, **High contrast** (a maximal-contrast WCAG-AA palette), interface scale up to 200%, larger text and controls, Title-Case headings, a strong keyboard-focus indicator, reduced transparency and motion, **colour-vision simulation** (protanopia / deuteranopia / tritanopia), **keyboard canvas editing** (drive the tone curve and masks with the arrow keys plus a numeric editor), and per-colour overrides. Disable the extension entirely if you don't need any of it.

### Adding or correcting a language

The easiest way is [the Translate page](https://anthonyreimche.github.io/SafeLight/site/translate.html): pick a language or add a new one, write the texts there and [send them in](#sending-it-in-for-everyone). You don't need Safelight for it.

#### In a file, for your own Safelight

You can also use your translation right away, without waiting for a release. It needs the desktop app.

1. In **Preferences ▸ Interface**, under **Language**, choose **Save texts to translate…**, pick the language and choose **Save**. You get a file with every text in English, each with a place for its translation: Safelight's own, and those of the extensions that are on.
2. Open the file in a text editor and write between the quotation marks after `"translation"`. Leave the rest as it is, names in braces such as `{name}` included. What is left to do comes first, and a text you leave empty shows in English, so you can stop anywhere.
3. Back under **Language**, choose **Add from a file…** and pick your file. A new language appears in the **Language** list and on the welcome screen; corrections to a language Safelight has show at once.

For a language that isn't in the list, save the file for any other and change its `"code"` (a language code such as `oc` or `de-CH`) and `"name"`.

- **How far along it is** shows beside each added language, such as *1,640 of 1,897 texts · 12 to check*. The ones to check were translated from English that Safelight has changed since. They still show where they fit; for a language Safelight comes with, its own newer translation shows instead. Save the texts again to get a file with those at the top, each with the English it was translated from under `"was"`. Once you've checked one, take its `"was"` line out. Texts of extensions aren't in the count.
- **A text that can't be used** shows in English, and **not used** lists each one with the reason, such as a name in braces that is missing.
- **Regional variants** fall back to their language: a file for `fr-CA` needs only the texts that differ from French.
- **Extensions** follow an added language when your file has their texts, or when they come with a translation for it.
- **Languages written from right to left**, such as Arabic and Hebrew, show their texts the right way round, but the panels and controls keep their places.
- **Files from other people**: a file holds only words, and Safelight shows them as plain text. Wrong words can still mislead, so use files from people you trust. Where Safelight asks you to allow an extension something, it shows its own English beside an added language's words.
- **Take a language out** with the **×** beside it. Your file stays where it is.

#### Sending it in, for everyone

1. Open [the Translate page](https://anthonyreimche.github.io/SafeLight/site/translate.html), or choose **Send a translation…** under **Language**. Pick your language, or find it by typing its name.
2. Write. Each text stands in English beside a box. To correct a word, type it under **Find a text**, and write over it. For a new language, go from part to part: the page says how far you are, and **To do** shows only what is left. A text that can't be used says why. What you write is kept in your browser, so you can close the page and go on later, and **Save as a file** gives you a file that loads in Safelight.
3. Choose **Send it in**, then one of two ways. Nothing is sent until you send it yourself:
   - **On GitHub**, with a free account: a form opens. A reply there says what was taken.
   - **By email**: your mail program opens with the address and the text.

   A few corrections go along by themselves. Larger ones are copied for you to paste, and a whole language is saved as a file for you to attach.

If you have a file from Safelight, drop it on the page to go on with it there.

A new language comes with Safelight from 80% of Safelight's own texts, and the rest shows in English. Corrections can be as small as one word. Your texts are shared under Safelight's licence, the GPL v3, and your name stands beside the language if you give one: point at the **Language** list to see who translated the one you use. Texts for extensions aren't taken in this way yet, as each extension keeps its own.

### Keyboard shortcuts (defaults)

| Action | Key | Scope |
|---|---|---|
| Command palette | **Ctrl+Shift+P** | General |
| Go to a folder or photo | **Ctrl+P** | General |
| Go to Library / Develop | **G / D** | General |
| Open folder | **Ctrl+O** | General |
| Hide/show all panels | **Tab** | General |
| Move the focus to the next / previous area | **Ctrl+F6 / Ctrl+Shift+F6** | General |
| Reopen closed panel | **Ctrl+Shift+T** | General |
| Fullscreen | **F** | General |
| Preferences | **Ctrl+,** | General |
| Extensions | **Ctrl+Shift+X** | General |
| Report an issue | **F8** | General |
| Help on what's under the pointer | **F1** | General |
| Undo / Redo | **Ctrl+Z / Ctrl+Shift+Z** (or **Ctrl+Y**) | Develop, and Library for ratings, flags, labels, keywords and rotation |
| Reset all edits | **Ctrl+Shift+R** | Develop |
| Brush smaller / larger | **[ / ]** | Develop |
| Brush feather less / more | **Shift+[ / Shift+]** | Develop |
| Delete mask component | **Delete / Backspace** | Develop |
| Cycle / flip crop guide | **O / Shift+O** | Develop |
| Rate, label, flag, navigate, rotate, remove, keyword | see [Culling](#culling) | Library |

Develop and Library shortcuts only fire in their module, so the same key can serve both (e.g. **[ ]** resizes the brush in Develop while **Alt+[ ]** rotates in Library). Extensions can add their own rebindable shortcuts.

**Ctrl+F6** is the way into the window from the keyboard: it moves the focus between the top bar, the panels on each side, the main view, floating panels and the status bar, and returns to the control you left in each. From there **Tab** goes from control to control. (While nothing has the focus, or after a click, **Tab** hides the panels instead.)

**F1** opens help for whatever the pointer is over. Over a panel, it opens that panel's own help page when its extension gives one, or else the README of the repository the extension came from; anywhere else it opens this guide. Like every shortcut it does nothing while you are typing in a text field.

## Themes and Extensions

- **Themes** — switch between Safelight Dark, Safelight Light, and any extension-provided theme from the View menu.
- **Extensions** — every stock panel is itself a pre-installed extension that can be disabled and replaced by a community version. Install new ones from GitHub via **View ▸ Extensions** (or **Ctrl+Shift+X**), such as Advanced Library Sort, Image Comparison, or XMP Tools. See [Using Extensions](using-extensions.md).
