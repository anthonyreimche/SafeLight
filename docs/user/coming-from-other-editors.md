# Coming from Lightroom or Capture One

If you know Lightroom Classic, Capture One, DxO PhotoLab or darktable, most of Safelight will feel familiar. This page maps the names you know to Safelight's, says what works differently, and lists what Safelight doesn't do yet.

## Two differences to know first

**A project is a folder.** There's no central catalogue. You open a folder, and Safelight keeps its data for that folder in a hidden `.safelight` folder inside it: ratings, edits and previews. This is closer to a Capture One session than a Lightroom catalogue. Your originals are never written to, and copying or moving the folder takes its edits along.

**Most tools are extensions.** Library, Develop, Basic, White Balance, Tone Curve, HSL, Crop, Masking, Export and the rest of the standard set are the **Essentials**, installed on first launch. Anything else, such as virtual copies, collections or lens profiles, comes from the open source extension library, in the **Extensions** window (**Ctrl+Shift+X**). See [Using Extensions](using-extensions.md) for what that means for your edits.

## Names you know

| Lightroom / Capture One | Safelight | Where |
|---|---|---|
| Catalogue, session | Project (a folder) | **Open Folder** in the Folders panel |
| Import | Open the folder where the files are. Safelight works on files where they sit and doesn't copy from a card. | Library |
| Grid, Loupe, Filmstrip | Library grid, Develop, and the **Filmstrip** extension under the Develop canvas | Library, Extensions window |
| Stars, flags, colour labels | The same: **1–5**, **P / X / U**, **6–9** | Library |
| Keywords | Keywords panel. Keyword trees, synonyms and Lightroom keyword-list import come with **Hierarchical Keywording**. | Library, Extensions window |
| Collections, smart collections | **Collections** extension | Extensions window |
| Virtual copy | **Virtual Copies** extension: right-click a photo | Extensions window |
| History | Undo (**Ctrl+Z**), redo (**Ctrl+Shift+Z**) and reset all edits, also as buttons in the Edit History panel. Every edit is kept with the photo, so undo works after you reopen it. The **History** extension lists every step to click back to, with what each changed. | Develop, Extensions window |
| Snapshots | Not yet. Save a preset, or use a virtual copy, to keep an alternative. | |
| Presets, styles | Presets panel. Lightroom `.xmp` presets import with **XMP Tools** or **Lightroom Preset Importer** (which also reads `.lrtemplate`). **Lightroom Preset Importer** also imports Capture One styles (`.costyle`): their exposure and curves come across, and it names what doesn't. | Develop, Extensions window |
| Copy / paste settings, sync | Right-click in Library: **Copy settings…** picks what to copy, **Paste settings** applies it to the selection. **Batch Tools** adds selective sync and batch Auto. | Library, Extensions window |
| Before/after | **Image Comparison Tools**: hold to preview, or a draggable split | Extensions window |
| Masks: brush, linear, radial, range | Masking: brush, linear, radial, luminance range and colour range, combined with add, subtract and intersect. Up to 16 masks and 24 components per photo. | Develop |
| Healing, clone | Heal, with up to 32 spots per photo | Develop |
| Camera profile, Adobe Colour | The **display transform** (tone mapper), picked per photo in Develop's bottom bar. Camera-maker profiles (DCP) aren't supported yet. | Develop |
| Lens profiles | **Lens Correction** extension (Lensfun database and Adobe LCP profiles) | Extensions window |
| Export presets, filename templates | Export panel: named export presets and filename templates | Library |
| Client proofing gallery | **Web Tools** extension | Extensions window |
| XMP sidecars | **XMP Tools** reads sidecars on import, and writes them once you turn writing on in its settings | Extensions window |

## Not available yet

- **AI masks** (Select Subject, Sky, People). Planned. Use brush and range masks for now.
- **Soft proofing.** Coming with the next processing version.
- **Tethered capture.**
- **Camera-maker colour profiles (DCP).**

## Moving from Lightroom

The **Catalogue Import** extension (Safelight 3.3.1 or newer) reads a Lightroom catalogue (`.lrcat`) and brings its ratings, flags, colour labels, keywords, collections and develop settings to the photos in the folder you have open. So far it has only been tested on catalogues made for testing, not on a real one, so look over its preview and try a small folder first.

1. In Safelight, open the folder your photos are in, and close the catalogue in Lightroom.
2. Press **Import catalogue…** in the Library toolbar and choose the folder the `.lrcat` file is in.
3. Look over the preview, which shows what will come across and what can't. Nothing has been changed yet.
4. Press **Import**.

It works from a copy of the catalogue, and keeps the ratings, flags, labels and edits you made in Safelight unless you choose **Replace**. Collections go into the **Collections** extension (1.2.0 or newer).

Without the catalogue, or for what it doesn't bring:

1. **Ratings, labels, flags and keywords.** In Lightroom, select the photos and choose **Metadata ▸ Save Metadata to File**, which writes `.xmp` sidecars beside your RAW files. Install **XMP Tools** in Safelight, then open the folder. The metadata is read as the photos are added.
2. **Keyword hierarchy.** Export your keyword list from Lightroom (**Metadata ▸ Export Keywords**) and import the `.txt` file into **Hierarchical Keywording**.
3. **Presets.** Import your `.xmp` presets in the Presets panel with XMP Tools installed. Tone and colour sliders, sharpening, noise reduction, HSL, tone curves and colour grading are mapped. Crop, transforms, lens corrections and masks aren't.

What doesn't come across: Lightroom's look itself. Its processing is its own, so the same settings don't draw the same picture in Safelight; take imported develop settings as a good start. Masks, spot removal, perspective and lens corrections, smart collections, virtual copies and history stay in Lightroom.

## Moving from Capture One or darktable

Install **Catalogue Import**, open the folder your photos are in, press **Import catalogue…** in the Library toolbar, and choose **Capture One settings (.cos)** or **darktable sidecars (.xmp)**. Ratings, colour labels and keywords come across, with the adjustments that mean the same in Safelight: exposure, curves, and black and white from Capture One; exposure, crop and straighten from darktable. The preview lists what can't. It reads a Capture One session's settings, not a Capture One catalogue.

So far this has only been tested on files made for testing, not on real ones, so look over the preview and try a small folder first.

## Event and sports shooting

If you ingest and cull with Photo Mechanic, keep doing that for now. Safelight doesn't yet:

- copy from cards, make backups or rename files on ingest (it opens the folder the files are already in),
- do code replacements,
- send files by FTP, or capture tethered.

Ratings, labels, flags and keywords from Photo Mechanic come across through XMP sidecars with **XMP Tools**. For captions and IPTC, install **Advanced EXIF Tools**. Its Metadata tab edits creator, copyright, caption, headline, credit, rights, location and job fields across a selection. It saves metadata templates and fills in variables such as `{date}`, `{name}` and `{seq}` for each photo. It also reads the IPTC that Photo Mechanic already embedded in JPEGs. Turn on **Embed IPTC metadata** in the Export panel and exported JPEGs carry all of it as XMP and IPTC-IIM. Culling in Safelight is all keyboard (**1–5**, **P / X / U**, **6–9**, arrows), and **Delete from disk…** has no key until you give it one in **Preferences ▸ Shortcuts**.

## Working at volume

- **Previews.** Safelight keeps a decoded copy of each RAW you open in Develop, so it reopens instantly. It's stored in the project's `.safelight` folder and can take a lot of space on big shoots. Change its size or turn it off in **Preferences ▸ Previews**.
- **Speed.** On laptops and other machines whose graphics share memory with the processor, **Preferences ▸ Performance ▸ Integrated graphics** sets lighter settings in one click.
- **Culling in Develop.** The **Filmstrip** extension adds thumbnails under the canvas with the same rating, flag and label keys as the grid. **Duplicate Photo Detector** finds bursts and near-duplicates.
