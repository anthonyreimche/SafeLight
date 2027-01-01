# FAQ

Frequently asked questions about Safelight.

## General

### What is Safelight?

Safelight is a free, open-source, privacy-first RAW photo editor. It combines GPU-accelerated professional editing tools with an IDE-style extensible interface, and ships as a desktop app (Electron) for Windows, Linux, and macOS. It also runs in a Chromium-based browser from source, mainly for development.

### Is Safelight free?

Yes — completely free and open source (GPL v3). No subscriptions, no hidden costs.

### Does Safelight work offline?

Yes, once it's set up. The first launch needs a connection, because it downloads the Essentials (the stock tools, such as Library, Develop and Basic) from GitHub. After that, the core app's only automatic network activity is checking GitHub for app and extension updates on launch (and refreshing the extension trust list). Turn off both update checks in Preferences and the app makes no network request unless you explicitly open the Extensions window or install an extension. See [Privacy](../../PRIVACY.md) for the full list.

### Does Safelight collect my data?

There is no telemetry, no analytics, and no accounts. The core app never uploads your photos or edits — they stay on your computer. The update checks above contact GitHub, which (like any download) sees your IP address and the version being compared; you can disable them. By default, exported images carry no camera EXIF, GPS or XMP. **Preferences ▸ Export ▸ Include metadata** copies the camera EXIF, **Include location (GPS)** adds GPS on top, and XMP is never copied. Note that optional extensions you install can make their own network requests — for example, the Web Tools extension uploads photos to a gallery service when you choose to publish. See [Privacy](../../PRIVACY.md).

### Is Safelight written with AI?

Partly. One person builds Safelight with help from an AI coding assistant, and decides, reviews, tests and releases every change. The app itself has no AI features and sends nothing to AI services. See [AI use](../../AI.md).

### Desktop app or browser — which should I use?

The desktop app. It guarantees the fast libraw RAW decode path (cross-origin isolation + SharedArrayBuffer) and forces the high-performance GPU. The browser version works in recent Chromium-based browsers (Chrome, Edge, Opera) and is mainly useful for development; Firefox and Safari lack the File System Access API Safelight relies on.

### Why does macOS stop Safelight the first time?

Safelight isn't notarized by Apple, which costs US$99 a year, so macOS says it couldn't verify the app. Drag it into Applications, open it once, then choose **System Settings ▸ Privacy & Security ▸ Open Anyway**. Versions up to 3.3.0 are called "damaged" instead. They aren't, and one Terminal command opens them. The steps for both are in [Installation → Troubleshooting → macOS](installation.md#macos).

## Projects and Files

### Where is my catalogue stored?

Inside the project folder you open, in a hidden `.safelight/` directory: `catalog.json` (records and edit histories), `previews/` (thumbnails), and `raw/` (decoded-RAW cache). Move the folder and the project moves with it.

A project can also keep its catalogue on this computer, for a folder several computers share or one on a drive you unplug (**Offline Copies**). Safelight knows such a folder even when its drive comes back under another letter, and asks when it can't tell it from a copy.

### How do I move a catalogue back beside its photos?

Open the project with its drive connected, then choose **Preferences ▸ Previews ▸ Move it back to the folder**. Your ratings and edits go into the folder's catalogue. If another computer changed that one meanwhile, Safelight shows what changed in both places, keeps all of it, and asks whose change stays for a photo changed in both.

Nothing is deleted. Both catalogues, as they were before, are listed under **Preferences ▸ Previews ▸ This project's earlier catalogues**, where you can restore either.

### I told Safelight a folder was a different one. Can I change that?

Yes. Open the project and choose **It's the same folder** under **Preferences ▸ Previews ▸ Catalogue location**. The project then opens with the ratings and edits this computer keeps for that folder. The ones it had aren't deleted: they stay in the folder's own catalogue, and **Move it back to the folder** brings the two together. The button is off while the original folder is connected too, as this one is then a copy.

### How do I go back to an earlier catalogue?

Open the project and choose **Preferences ▸ Previews ▸ This project's earlier catalogues ▸ Show them**. Each one says when and why it was saved and how many photos it holds. **Restore** shows what will change before it changes anything:

- Photos get back the ratings and edits they had then, and photos you removed since come back.
- Photos you added since stay, with their edits, and a photo you renamed or moved stays where it is.
- The catalogue you have now is saved first, so you can undo a restore by restoring that one.

If a restore can't be finished, because the disk is full or the drive was unplugged, the project is as it was before.

Safelight saves the catalogue before anything replaces it, and keeps every one of those, and any it found damaged, until you delete it from the list. It also keeps the catalogue from the last three sessions that changed something; a newer session replaces the oldest of these. What an extension stores in files of its own beside a photo, such as a warp, goes back only where it was saved with the catalogue.

### Does Safelight modify my original files?

Never. All edits are non-destructive parameter sets stored in `.safelight/`. Deleting that directory removes Safelight's data and nothing else.

### What happens if I add or delete photos outside Safelight?

Reopening the project reconciles against the disk: new files appear, missing files drop out, and everything else keeps its ratings and edits.

### Why do I see a "Reconnect" button in the browser?

Browsers reset folder permissions between sessions. One click re-grants access to the project folder.

## Features

### Does Safelight support RAW files?

Yes. Safelight decodes RAW at full resolution with LibRaw, and with its own decoder for the DNGs LibRaw can't read, covering NEF, CR2, CR3, ARW, DNG, ORF, RAF, PEF, SRW, RW2, IIQ, 3FR, NRW, KDC, MOS, MRW, ERF, and SR2. [Supported Cameras](supported-cameras.md) lists the cameras, and which of them have been tried. If a file can't be decoded, Safelight falls back to the embedded JPEG preview so it always displays, and Develop's corner says "Preview (Safelight can't open this RAW yet)". Once two launches have failed on a file, Safelight opens it on that preview straight away instead of trying again each time. After an update, **Re-import** the photo, or use **Preferences ▸ Previews ▸ Clear preview cache**, to try it again.

### Can I make local adjustments?

Yes — masks built from radial, linear, brush, luminance-range, and colour-range components (up to 16 masks per photo, 24 components in all) combined with add/subtract/intersect, with per-mask exposure, contrast, tone, colour, clarity, and optional sub-panels. Plus heal/clone spot removal (up to 32 spots). Geometry tools include crop, straighten, transform, and automatic/guided Upright perspective correction.

### Can I use presets?

Yes. Presets are an open, human-readable JSON format (`safelight-preset`) that you can save, apply, export, and import — easy to share or generate. Lightroom `.xmp` presets import through an extension such as XMP Tools, installed from the **Presets** category in the Extensions window; without one, Import tells you so and links there.

### Can I compare before/after?

Yes — the Image Comparison extension (from the open source extension library) adds hold-to-preview and a draggable before/after split to the Develop canvas.

### Can I import Lightroom catalogues?

Yes, with the **Catalogue Import** extension (Safelight 3.3.1 or newer). It brings ratings, flags, colour labels, keywords, collections and develop settings from a `.lrcat` file to the photos in the folder you have open, and shows what can't come across before it changes anything. So far it has only been tested on catalogues made for testing, not on a real one, so try a small folder first. The same develop settings don't draw the same picture in both programs, and masks and spot removal don't come across. [Coming from Lightroom or Capture One](coming-from-other-editors.md#moving-from-lightroom) has the steps. The same extension reads [Capture One session settings and darktable sidecars](coming-from-other-editors.md#moving-from-capture-one-or-darktable).

### Does Safelight support batch editing or AI masking?

Batch editing, yes: right-click in the Library to **Copy settings…** from one photo and **Paste settings** onto a selection, and **Update processing** works on many photos at once. The **Batch Tools** extension adds selective sync, batch Auto tone and white balance, and bulk reset. AI masking (Select Subject, Sky) is planned.

### Can I rebind keyboard shortcuts?

Every shortcut is rebindable in Preferences (Ctrl+,) ▸ Shortcuts. Single-letter shortcuts can be disabled entirely if they conflict with your workflow.

## Extensions

### What can extensions do?

A lot — the core is a blind orchestrator that extensions fill in. They can add or replace panels (every stock panel can be disabled and swapped), add themes, layouts, slider icons, keyboard shortcuts, and UI slots; contribute display transforms (tone mappers) and lens profiles; own catalogue side concerns via lifecycle hooks (e.g. XMP sidecars); add Library sorts, grid filters, and preset importers; and add export processors and filename templates. See [Using Extensions](using-extensions.md).

### Are extensions safe?

Treat them like any third-party software. Except for the small bundled set, extensions are independent third-party code installed from GitHub repos you choose, and they run with **full access to your photos, metadata, edits, and files**. Safelight consults a community trust registry — a **Verified** badge means a maintainer reviewed the code at a point in time (not a guarantee of safety, and later updates may not be re-reviewed), and a remote kill-switch disables extensions reported as malicious — but you should install only extensions you trust, the same judgment you'd apply to a browser extension or IDE plugin. You can require verified-only installs in Preferences ▸ Extensions. See [Extensions — safety & terms](../../EXTENSIONS.md).

## Technical

### How does multi-window support work?

Library and Develop can each open in a window of their own. The windows share ratings, labels, flags, keywords and edits for the photos they both show, and the photo you select in one is selected in the other. Settings, themes and layouts are shared too. Each window keeps the newest change to each part of a photo, so a rating made in one window and a flag set in the other both stay. A window you open picks up changes the others haven't saved yet.

A few changes reach the other window only after you reopen the project in it. Photos added in one window, such as newly imported files or virtual copies, are not shown in the other until then. A photo you move or rename keeps its old place in the other window, so that window can't open or export it, and Delete from disk would look for it in the old place. Reopen the project in that window before you use such a photo. In the main window, use **Open Folder** and choose the same folder. In a pop-out window, close it and open it again from the top bar.

If both windows import the same new file, removing it in one window can bring the file back after you reopen the project.

### What is "high bit depth" in Preferences?

On photos that still use the older processing and have heal or clone spots, leaving it on keeps gradients smooth on graphics cards that support it, and turning it off uses less graphics memory. New edits always keep full detail when you heal or clone, whatever it is set to, and a change applies after you restart Safelight.

### Performance is slow — what can I try?

Use the desktop app (it forces the discrete GPU), lower the Develop render cap or thumbnail resolution in Preferences, disable the live histogram, and keep the RAW cache enabled.

### Colours look oversaturated on Linux with a wide-gamut monitor

Only wide-gamut monitors, the kind sold for photo and video work, are affected. A standard monitor, which shows about sRGB, already shows colours correctly and needs none of this.

Under a Wayland session, the engine behind the desktop app (Electron/Chromium) applies no display colour management. It treats the monitor as sRGB and sends sRGB values to the panel unconverted, so on a wide-gamut monitor images look oversaturated: pure sRGB red is drawn as the monitor's own, far more saturated, red. This was confirmed on Fedora 44 with GNOME 50 (Electron 42). Chromium's `--force-color-profile` flag is ignored on Wayland, so it doesn't help. Windows and macOS are not affected, because Chromium reads the operating system's display profile there. It changes only how the screen is drawn, not your files or exports.

On KDE Plasma the desktop converts every window itself once it knows the monitor. Open **System Settings ▸ Display & Monitor** and set **Colour profile**: **Built-in** uses the colour data the monitor reports about itself, so it needs no profile file, and **ICC profile** takes your monitor's profile. KDE leaves it on **None** by default, which sends windows unconverted, because some monitors report wrong data. This converts every app, Library thumbnails included, so leave Safelight's Display profile empty: with both set, colours are converted twice and look washed out.

On GNOME and other desktops that don't convert, the fix is **Preferences ▸ Rendering ▸ Display profile**: choose your monitor's ICC profile (GNOME keeps the ones it made in `~/.local/share/icc`) and the Develop view is converted to it. If there's no profile for your monitor, DisplayCAL can make one from the colour data the monitor reports, or measure an accurate one with a colorimeter. Safelight uses the profile's primaries exactly and treats its tone curve as the nearest of sRGB, gamma 2.2 or gamma 1.8; the status under the setting says which. The profile needs a matrix and tone curves: DisplayCAL's "curves + matrix" and "single curve + matrix" profiles work, and a LUT profile works through the matrix it carries unless that matrix is swapped. Only the Develop view is converted: Library thumbnails and the rest of the interface stay as they are. If you recalibrate and overwrite the same file, choose it again to reload it.

Alternatively, run Safelight under XWayland (the X11 compatibility layer), where Chromium does convert to the monitor's ICC profile. Don't combine the two: with the profile set both ways, colours are converted twice and look washed out.

1. Store each monitor's ICC profile in the X11 root-window atoms: `_ICC_PROFILE` for the first monitor, then `_ICC_PROFILE_1`, `_ICC_PROFILE_2`, and so on for each further monitor, in XRandR output order. GNOME does not set these atoms for XWayland, so you need a small utility that writes each monitor's ICC profile into them.
2. Launch Safelight with `--ozone-platform=x11`, which overrides the native Wayland platform the app otherwise selects on its own. For the AppImage:

   ```bash
   ./Safelight-<version>.AppImage --ozone-platform=x11
   ```

Chromium then converts all content to each monitor's primaries. It uses only the profile's primaries and assumes an sRGB tone curve, which suits hardware-calibrated panels. Your desktop still applies the profile's calibration curves (VCGT).

### Export fails or produces no file

Ensure you have write permission to the destination and that photos finished decoding. When exporting many photos in the browser, prefer the ZIP option — separate files trigger one download prompt each.

The Export panel lists each photo it couldn't export with the reason, where it knows one. "The original isn't available." means the photo is edited, its original can't be reached (a drive unplugged, or access not granted in the browser), and all Safelight has of it is its stored preview. That preview already shows the edit, so Safelight doesn't export it in the original's place. Reconnect the original and export again.

A reason such as "G'MIC failed: …" names an extension that takes part in the export and couldn't do its part. Safelight writes no file rather than one without that extension's work. Fix what the reason says, or turn the extension off, and export again.

## Contributing

### How can I request a feature or report a bug?

Click **Report an issue**, the speech-bubble button in the top bar (also on the welcome screen and in **Preferences ▸ About**). It opens a GitHub issue with your Safelight version, system, graphics, extensions and recent errors already filled in: write what happened, check what's included (you can edit, clear or leave out any part), and submit it on GitHub. Tick **Attach a screenshot of the window** to put a screenshot on your clipboard, then paste it into the issue. No GitHub account? Use **Copy report** and email it to the address shown.

If someone has already asked for the same feature, add a 👍 to the first post of their issue instead of opening another. The [roadmap](../../ROADMAP.md) lists the open requests with the most votes first, and votes help decide what gets built next.

Pull requests are welcome — see [Contributing](../dev/contributing.md).
