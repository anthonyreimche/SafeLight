# Getting Started

Safelight is a fast, project-based RAW photo editor. This guide takes you from launch to your first export.

## How Safelight handles your photos

Safelight never changes your photo files. It keeps your ratings and edits as notes in a hidden `.safelight` folder next to the photos, and applies them whenever it shows a photo. A new image file is only made when you **export**.

```mermaid
flowchart LR
  A["Your photos<br/>(never changed)"] --> B["Safelight shows them<br/>with your edits"]
  C[".safelight folder<br/>(ratings, edits, previews)"] --> B
  B -- "Export" --> D["New JPEG or TIFF<br/>to share or print"]
```

So nothing is copied or moved when you open a folder, and deleting the `.safelight` folder removes your ratings and edits but never your photos.

**RAW files** are the camera's unprocessed sensor data. They hold more detail in bright and dark areas than a JPEG, which is why editing them gives better results, but other apps and websites can't show them directly. That's what exporting is for.

## Launch Safelight

Run the installed **Safelight** shortcut. If you haven't installed it yet, see [Installation](installation.md). (Developers can also run it from source; that's covered there too.)

## First launch

The first time you open Safelight, a short setup walks you through three things:

1. **Look**: pick a theme, an interface font and the interface scale, and switch on accessibility options such as high contrast, larger text or reduced motion.
2. **Workspace**: choose the canvas surround behind photos in Develop, how sliders respond, whether single-key shortcuts are on, whether Safelight reopens your last project, and where your photo data is kept. **Safelight only** keeps ratings, keywords and edits in Safelight's own catalogue, fast and light. If you also use other photo programs, pick **XMP sidecars too**: setup installs **XMP Tools**, which saves them to .xmp files beside your photos as well.
3. **Extensions**: the standard tools (the **Essentials** kit: Basic, White Balance, Tone Curve, Crop, Masking, Export and the rest) are already picked. Leave them picked unless you know you want something else. You can also pick starter kits of extra tools for how you shoot, or add extensions any time later. Anything you pick installs from GitHub when you finish, after a notice that extensions are made by other people.

Everything in the first two steps also lives in Preferences. You can skip setup at any point. To run it again, use **Welcome setup** on the welcome screen or **Preferences ▸ Interface ▸ Welcome setup**.

## Open a Project

Safelight is project-based: instead of importing photos into a central catalogue, you open a folder.

1. On the welcome screen, click **Open Folder…** at the top right. When a project is already open, use **Open Folder…** in the Library's Folders panel, or press **Ctrl+O**.

   <picture>
     <source media="(prefers-reduced-motion: reduce)" srcset="images/open-folder-still.webp">
     <img src="images/open-folder.webp" width="640" loading="lazy" style="aspect-ratio:640/220" alt="The pointer goes to Open Folder at the top right of the welcome screen and clicks it">
   </picture>

2. Pick any folder containing photos. Safelight scans it (including subfolders) and builds thumbnails.

   <picture>
     <source media="(prefers-reduced-motion: reduce)" srcset="images/library-fills-still.webp">
     <img src="images/library-fills.webp" width="720" loading="lazy" style="aspect-ratio:720/420" alt="The Library opens and fills with thumbnails, and the Folders panel shows the folder with 14 photos">
   </picture>

3. All catalogue data — ratings, flags, labels, keywords, and edit history — is written to a hidden `.safelight/` directory inside that folder. Your project travels with the folder; originals are never modified.

Safelight reopens your last project on launch when **Restore last project** is enabled. Browsers reset folder permissions between sessions, so you may see a **Reconnect** prompt — one click re-grants access.

Supported formats: JPEG, PNG, WebP, AVIF, TIFF, NetPBM, HEIC/HEIF (iPhone photos, and Sony and Canon `.HIF`), and RAW (NEF, CR2, CR3, ARW, ARQ, DNG, ORF, RAF, PEF, SRW, RW2, IIQ, 3FR, NRW, KDC, MOS, MRW, ERF, SR2; Sigma X3F files show the camera's preview). [Supported Cameras](supported-cameras.md) lists the cameras. Extensions can add other decoders for these formats; pick which one is tried first in **Preferences ▸ File formats**.

## Cull and Organize

Culling is going through the photos to find the ones worth editing. A few keys do most of it:

1. Click a photo and press **1** to **5** to rate it.

   <picture>
     <source media="(prefers-reduced-motion: reduce)" srcset="images/rate-photo-still.webp">
     <img src="images/rate-photo.webp" width="560" loading="lazy" style="aspect-ratio:560/340" alt="A click selects the first photo, and after pressing 4 it shows four stars">
   </picture>

2. Press **P** to pick a photo you want to edit. A flag marks it.

   <picture>
     <source media="(prefers-reduced-motion: reduce)" srcset="images/pick-photo-still.webp">
     <img src="images/pick-photo.webp" width="560" loading="lazy" style="aspect-ratio:560/340" alt="The first photo gets a pick flag, then the photo beside it is clicked and gets one too">
   </picture>

3. Click **Picks** in the Filters panel to see only those. **All Photos** brings the rest back.

   <picture>
     <source media="(prefers-reduced-motion: reduce)" srcset="images/show-picks-still.webp">
     <img src="images/show-picks.webp" width="720" loading="lazy" style="aspect-ratio:720/379" alt="A click on Picks in the Filters panel leaves only the two picked photos in the grid">
   </picture>

These are the default keys in the Library grid. You can change them all in Preferences ▸ Shortcuts:

- **1–5** rate, **0** clear rating
- **6–9** colour labels (red, yellow, green, blue)
- **P** pick, **X** reject, **U** unflag
- **← →** previous/next photo, **Alt+[ ]** rotate, **K** focus keywords
- **- =** smaller/larger thumbnails
- Filter the grid by rating, flag, and label using the Filters panel

## Edit

A basic edit takes a few steps. Every step can be undone, and the photo file itself never changes.

1. Double-click a photo (or press **D**) to open it in the **Develop** module.

   <picture>
     <source media="(prefers-reduced-motion: reduce)" srcset="images/open-in-develop-still.webp">
     <img src="images/open-in-develop.webp" width="720" loading="lazy" style="aspect-ratio:720/443" alt="A double-click on a thumbnail of a misty heath opens it large in Develop, with the tool panels beside it">
   </picture>

2. Click **Crop** in the Crop & Straighten panel, drag a corner to leave out what you don't need, and click **Done**.

   <picture>
     <source media="(prefers-reduced-motion: reduce)" srcset="images/crop-photo-still.webp">
     <img src="images/crop-photo.webp" width="720" loading="lazy" style="aspect-ratio:720/517" alt="Crop is clicked, the bottom right corner is dragged inward, and Done shows the photo without the edges">
   </picture>

3. Drag **Temp** in the White Balance panel to make the colours warmer (right) or cooler (left).

   <picture>
     <source media="(prefers-reduced-motion: reduce)" srcset="images/warm-colours-still.webp">
     <img src="images/warm-colours.webp" width="720" loading="lazy" style="aspect-ratio:720/480" alt="As Temp is dragged to the right the mist turns golden, then it is brought back a little">
   </picture>

4. Drag **Exposure** in the Basic panel to make the whole photo brighter or darker.

   <picture>
     <source media="(prefers-reduced-motion: reduce)" srcset="images/change-exposure-still.webp">
     <img src="images/change-exposure.webp" width="720" loading="lazy" style="aspect-ratio:720/480" alt="Exposure is dragged right and the photo gets brighter, then left until it is a little darker than before">
   </picture>

5. If the sky or another bright part has lost its detail, drag **Highlights** to the left to bring it back. **Shadows** does the same for dark parts when you drag it to the right.

   <picture>
     <source media="(prefers-reduced-motion: reduce)" srcset="images/recover-highlights-still.webp">
     <img src="images/recover-highlights.webp" width="720" loading="lazy" style="aspect-ratio:720/480" alt="Highlights is dragged to the left and the pale sky between the trees gets its colour back">
   </picture>

6. Drag **Vibrance** to the right to make the muted colours stronger. It leaves colours that are already strong mostly alone.

   <picture>
     <source media="(prefers-reduced-motion: reduce)" srcset="images/add-vibrance-still.webp">
     <img src="images/add-vibrance.webp" width="720" loading="lazy" style="aspect-ratio:720/480" alt="Vibrance is dragged to the right and the purple heather and green grass get stronger">
   </picture>

7. Press **Ctrl+Z** to take back a step, and **Ctrl+Shift+Z** to bring it back.

   <picture>
     <source media="(prefers-reduced-motion: reduce)" srcset="images/undo-redo-still.webp">
     <img src="images/undo-redo.webp" width="720" loading="lazy" style="aspect-ratio:720/480" alt="The Vibrance slider and the colours jump back to where they were, and then return">
   </picture>

Tool panels stack in rails on either side of the canvas:

- White Balance, Basic, Tone Curve, HSL, and Colour Grading for tone and colour
- Detail for sharpening and noise reduction; Lens Correction and Effects for optics and finishing
- Crop & Straighten, Transform, and Upright for geometry
- Masking (radial / linear / brush / range components) and Heal/Clone for local adjustments and retouching

Tips: hold **Shift** while dragging a slider for fine control, and double-click it to reset it.

## Export

Exporting makes new image files with your edits in them.

1. In the Library, click a photo. **Ctrl+click** others to export several at once.

   <picture>
     <source media="(prefers-reduced-motion: reduce)" srcset="images/select-photos-still.webp">
     <img src="images/select-photos.webp" width="560" loading="lazy" style="aspect-ratio:560/340" alt="One photo is clicked, then a second one with Ctrl held, and both have a frame around them">
   </picture>

2. In the **Export** panel (docked in the Library, or **View ▸ Export**), choose a format and a size. JPEG at **2048 px** suits the web; choose **Original** for a print or more editing.

   <picture>
     <source media="(prefers-reduced-motion: reduce)" srcset="images/choose-format-still.webp">
     <img src="images/choose-format.webp" width="400" loading="lazy" style="aspect-ratio:400/375" alt="JPEG is clicked under Format, then 2048 px under Resolution">
   </picture>

3. Under **Delivery**, choose **Folder** to save the photos in a folder. **ZIP** puts several photos in one file.

   <picture>
     <source media="(prefers-reduced-motion: reduce)" srcset="images/choose-delivery-still.webp">
     <img src="images/choose-delivery.webp" width="400" loading="lazy" style="aspect-ratio:400/375" alt="Folder is clicked under Delivery">
   </picture>

4. Click **Export** and pick the folder. The panel says when the photos are done.

   <picture>
     <source media="(prefers-reduced-motion: reduce)" srcset="images/export-photos-still.webp">
     <img src="images/export-photos.webp" width="400" loading="lazy" style="aspect-ratio:400/375" alt="Export 2 is clicked, the button counts the photos, and the panel says Exported 2 photos">
   </picture>

The panel has more settings, such as the colour space and sharpening. [Exporting](user-guide.md#exporting) in the User Guide explains them and says which to use for what.

## Make It Yours

- **Panels**: drag to dock, tab, float, or minimize any panel; toggle them from the **View** menu. Layouts persist per module.
- **Layouts and themes**: switch named layouts from the **Layout** menu and themes from the **View** menu.
- **Shortcuts**: rebind any key in **Preferences (Ctrl+,) ▸ Shortcuts**.
- **Extensions**: install community panels, tools, and themes from GitHub via **View ▸ Extensions** (Ctrl+Shift+X) — see [Using Extensions](using-extensions.md).

## Next Steps

- [User Guide](user-guide.md) — every feature in detail
- [Using Extensions](using-extensions.md) — install and manage community add-ons
- [Developer Docs](../dev/README.md) — architecture and the extension API reference

The photos in the pictures on this page and in Using Extensions were shared on [discuss.pixls.us](https://discuss.pixls.us/c/processing/playraw/30) by the people who took them, as CC0 or public domain. [Their names and the RAW files](images/README.md) are listed with the pictures.
