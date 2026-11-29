# User Guide

This guide covers Safelight's two modules — **Library** and **Develop** — plus exporting, the dockable workspace, and customization. Defaults follow familiar, industry-standard conventions wherever one exists.

## Projects

Safelight stores everything inside the folder you edit:

- **Open Folder** (Folders panel, Library) opens a project. The folder is scanned recursively; dot-folders are skipped.
- Catalogue data lives in `<project>/.safelight/`: `catalog.json` (photo records and edit histories), `previews/` (grid thumbnails), and `raw/` (a decoded-RAW cache so Develop opens instantly).
- Reopening a project reconciles the catalogue against the disk: new files are picked up, deleted files drop out, everything else keeps its ratings and edits.
- Originals are never written to. Deleting `.safelight/` simply discards Safelight's data for that folder.
- **Saving the catalogue.** If the catalogue can't be saved (a sync or antivirus program is using it, or the disk is full), a bar at the bottom of the window says "Couldn't save the catalogue" with the reason. Safelight keeps trying, and the bar goes once a save works. Safelight also keeps a backup of the catalogue and restores it when `catalog.json` is damaged or missing. See [Installation ▸ Troubleshooting](installation.md#projects-and-files).
- The last project is reopened on launch when **Restore last project** is enabled. In the browser, click **Reconnect** in the top bar when permissions expire between sessions.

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

The grid context menu also offers **Delete from disk…**, which moves the selected files to the OS Recycle Bin / Trash and removes the photos from the catalogue; it ships without a key but can be bound in Preferences ▸ Shortcuts.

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
- **Older edits.** Photos you edited in an earlier version of Safelight keep their look. **Update processing** in Develop's status bar (or in the Library right-click menu, for many photos at once) moves a photo to the new processing, which keeps bright, very saturated colours. Undo puts it back.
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

When a photo can't be exported, the panel counts it, and lists it with the reason where that is known. An edited photo is skipped with "The original isn't available." when its original can't be reached (a drive unplugged, or access not granted) and all Safelight has of it is its stored preview, which already shows the edit. Reconnect the original and export it again.

To edit and export from a terminal or a script instead, see [Safelight Unplugged](unplugged.md).

## Workspace

<img width="3837" height="2065" alt="Dockable workspace" src="https://github.com/user-attachments/assets/811242de-0973-4378-bfb5-7add1433595e" />
<img width="3840" height="2067" alt="Floating and tabbed panels" src="https://github.com/user-attachments/assets/b5808eae-aa0b-4f2a-b1f4-08fd5c45e62b" />
<img width="3840" height="2067" alt="Multi-window layout" src="https://github.com/user-attachments/assets/4b4fb272-2835-4c1c-9933-20e5e4408dc8" />

### Docking

Safelight uses collapsible edge rails with dockable panels. Every panel can be dragged to either rail, tabbed with other panels, resized, minimized, or floated as its own window. The **View** menu toggles any registered panel — an opened panel appears as a floating window in the middle of the workspace, ready to drag into a rail. Drag a floating window's right edge to widen it, as far as the whole workspace. With **Preferences ▸ Interface ▸ Resize floating panels' height** on, its bottom edge and corner set its height too; double-click either to fit the height to the panel again. The **Layout** menu switches named layouts (the built-in **Classic** layout restores the default arrangement). Layouts persist per module. A layout you save in **Preferences ▸ Interface** also remembers which panel and tool extensions are on, and picking it switches them to match; extensions that change how photos look or export, Accessibility and Developer Tools are never switched by a layout.

### Multi-window

Library and Develop can each be detached into a separate OS window from the top bar — ideal for a grid on one monitor and a 1:1 view on another. The selected photo, ratings, labels, flags, keywords, edits and settings stay synchronized across windows. A few changes, such as photos added, moved or renamed in one window, show correctly in the other only after you reopen the project there. The [FAQ](faq.md#how-does-multi-window-support-work) has the details.

### Preferences (Ctrl+,)

Preferences is organized into sections: **Interface**, **Library**, **Previews**, **File formats**, **Rendering**, **Performance**, **Export**, **Shortcuts**, **Extensions**, **Updates**, and **About**.

- **Interface** — Interface scale (80–200%, − and + buttons), reduce motion, custom UI font.
- **Library** — default grid size, sort field/direction, edited marks and file type on thumbnails, confirm-before-remove, thumbnail source and resolution (320/640/960 px), preview persistence.
- **File formats** — the decoders that read each format, in the order they're tried. Safelight's own decoder (**Built-in**) comes first until you move another above it; each extension's decoder shows the extension's name. An extension can add a decoder for a format Safelight already reads, a RAW format included, and it joins the end of that format's list. A decoder that can't read a file passes it to the next one. Moving a decoder redoes the grid previews of that format's photos you haven't edited; a RAW's preview is redone only when previews are rendered from the RAW rather than taken from the camera.
- **Rendering** — the **Default display transform** (tone mapper) for photos without their own pick. Pick a transform per photo from the menu in Develop's bottom bar, next to Assess; the built-in transform plus any extension-provided transforms appear in both. On Linux, **Display profile** takes your monitor's ICC profile and converts the Develop view to it, because most Wayland desktops leave the window unconverted. On KDE Plasma, set the monitor's Colour profile in System Settings instead and leave this empty (see the FAQ on oversaturated colours). **Graphics backend** picks how Safelight talks to the graphics card. Automatic tries this platform's backends in order and keeps the first that works. Pick another one (OpenGL, OpenGL ES or Vulkan on Linux; Direct3D 11, Direct3D 11 on 12 or OpenGL on Windows; Metal or OpenGL on macOS) to try it if photos draw slowly or wrongly on your driver. **SwiftShader (processor)**, and on Windows also **WARP (processor)**, draw on the processor: much slower, but they work in virtual machines such as VirtualBox and with drivers that can't run WebGL2. Every choice runs Safelight's WebGL2 engine; the choice is only what WebGL2 runs on. Automatic switches to software by itself when the graphics card can't run WebGL2 or its driver keeps crashing, and says which, here and in a notice at the bottom of the window. The notice's **Try the graphics card again** does the same as picking Automatic here. Changes apply when you restart Safelight: **Restart Safelight**, beside the note, here and in those notices, does it at once. After the restart a bar at the bottom of the window asks you to keep the new setting. **Go back**, or no answer within 20 seconds (say the window opens but stays empty), returns to the setting that last worked, as does a change that fails before you keep it; a notice then says which change went back and why.
- **Performance** — **Integrated graphics** sets lighter settings in one click for laptops and other computers whose graphics share memory with the processor (Safelight names the graphics it found): a 2560 px render cap, a 256 MB GPU source cache, no neighbour prefetch and a histogram that waits for edits to settle. RAW preview cache on/off, prefetch, and size (2048/3072/4096 px); Develop render cap (2560/3072/4096/6144/8192 px, or Dynamic, the default: a 4096 px buffer, zoom measured against the photo's own pixels so 100% is one photo pixel per screen pixel, and for RAW photos the area in view sharpened from the original when you zoom past the buffer); GPU source-cache budget; neighbour prefetch; high bit-depth previews; live histogram; opening zoom; **Maximum zoom** (200%, 400%, 800%, the default, or 1600%); **Zoom buttons**, the zooms the status bar offers beside Fit.
- **Export** — default format, TIFF and PNG bit depth, quality, long edge, colour space, metadata and location, and ZIP bundling. Export presets are saved from the Export panel, not here.
- **Shortcuts** — rebind every action; single-letter shortcuts (G/D/F…) can be disabled, while Tab and Ctrl-combos always work.
- **Extensions** — each installed extension's settings, the GitHub topic used to discover official extensions, and update preferences. This includes the built-in **Accessibility** extension (below).
- **Updates** — check for updates and choose the patch/minor channel.

The built-in **Accessibility** extension (under **Extensions**) adds opt-in accommodations that layer on top of the active theme without changing it: match the OS's accessibility settings, **High contrast** (a maximal-contrast WCAG-AA palette), interface scale up to 200%, larger text and controls, Title-Case headings, a strong keyboard-focus indicator, reduced transparency and motion, **colour-vision simulation** (protanopia / deuteranopia / tritanopia), **keyboard canvas editing** (drive the tone curve and masks with the arrow keys plus a numeric editor), and per-colour overrides. Disable the extension entirely if you don't need any of it.

### Keyboard shortcuts (defaults)

| Action | Key | Scope |
|---|---|---|
| Go to Library / Develop | **G / D** | General |
| Open folder | **Ctrl+O** | General |
| Hide/show all panels | **Tab** | General |
| Reopen closed panel | **Ctrl+Shift+T** | General |
| Fullscreen | **F** | General |
| Preferences | **Ctrl+,** | General |
| Extensions | **Ctrl+Shift+X** | General |
| Undo / Redo | **Ctrl+Z / Ctrl+Shift+Z** (or **Ctrl+Y**) | Develop |
| Reset all edits | **Ctrl+Shift+R** | Develop |
| Brush smaller / larger | **[ / ]** | Develop |
| Brush feather less / more | **Shift+[ / Shift+]** | Develop |
| Delete mask component | **Delete / Backspace** | Develop |
| Cycle / flip crop guide | **O / Shift+O** | Develop |
| Rate, label, flag, navigate, rotate, remove, keyword | see [Culling](#culling) | Library |

Develop and Library shortcuts only fire in their module, so the same key can serve both (e.g. **[ ]** resizes the brush in Develop while **Alt+[ ]** rotates in Library). Extensions can add their own rebindable shortcuts.

## Themes and Extensions

- **Themes** — switch between Safelight Dark, Safelight Light, and any extension-provided theme from the View menu.
- **Extensions** — every stock panel is itself a pre-installed extension that can be disabled and replaced by a community version. Install new ones from GitHub via **View ▸ Extensions** (or **Ctrl+Shift+X**), such as Advanced Library Sort, Image Comparison, or XMP Tools. See [Using Extensions](using-extensions.md).
