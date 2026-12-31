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

Safelight is project-based: instead of importing photos into a central catalogue, you open a folder. [Watch it being done](../../site/video/first-import.mp4) (@@first-import@@).

1. In the **Library** module, click **Open Folder** in the Folders panel (or press **Ctrl+O**).
2. Pick any folder containing photos. Safelight scans it (including subfolders) and builds thumbnails.
3. All catalogue data — ratings, flags, labels, keywords, and edit history — is written to a hidden `.safelight/` directory inside that folder. Your project travels with the folder; originals are never modified.

Safelight reopens your last project on launch when **Restore last project** is enabled. Browsers reset folder permissions between sessions, so you may see a **Reconnect** prompt — one click re-grants access.

Supported formats: JPEG, PNG, WebP, AVIF, TIFF, NetPBM, HEIC/HEIF (iPhone photos, and Sony and Canon `.HIF`), and RAW (NEF, CR2, CR3, ARW, ARQ, DNG, ORF, RAF, PEF, SRW, RW2, IIQ, 3FR, NRW, KDC, MOS, MRW, ERF, SR2; Sigma X3F files show the camera's preview). [Supported Cameras](supported-cameras.md) lists the cameras. Extensions can add other decoders for these formats; pick which one is tried first in **Preferences ▸ File formats**.

## Cull and Organize

In the Library grid (sensible defaults below; everything is rebindable in Preferences ▸ Shortcuts):

- **1–5** rate, **0** clear rating
- **6–9** colour labels (red, yellow, green, blue)
- **P** pick, **X** reject, **U** unflag
- **← →** previous/next photo, **Alt+[ ]** rotate, **K** focus keywords
- **- =** smaller/larger thumbnails
- Filter the grid by rating, flag, and label using the Filters panel

## Edit

Double-click a photo (or press **D**) to open it in the **Develop** module. Tool panels stack in rails on either side of the canvas:

- White Balance, Basic, Tone Curve, HSL, and Colour Grading for tone and colour
- Detail for sharpening and noise reduction; Lens Correction and Effects for optics and finishing
- Crop & Straighten, Transform, and Upright for geometry
- Masking (radial / linear / brush / range components) and Heal/Clone for local adjustments and retouching

[Watch a basic edit](../../site/video/basic-edit.mp4) (@@basic-edit@@).

Tips: hold **Shift** while dragging a slider for fine control, double-click to reset it, and use **Ctrl+Z / Ctrl+Shift+Z** for undo/redo. All edits are non-destructive.

## Export

Open the **Export** panel (View ▸ Export, docked in Library by default), select photos, choose JPEG/PNG/WebP/TIFF, quality, an output colour space, and an optional long-edge limit, then export — multiple photos can be bundled into a single ZIP. [Watch an export](../../site/video/export.mp4) (@@export@@).

## Make It Yours

- **Panels**: drag to dock, tab, float, or minimize any panel; toggle them from the **View** menu. Layouts persist per module.
- **Layouts and themes**: switch named layouts from the **Layout** menu and themes from the **View** menu.
- **Shortcuts**: rebind any key in **Preferences (Ctrl+,) ▸ Shortcuts**.
- **Extensions**: install community panels, tools, and themes from GitHub via **View ▸ Extensions** (Ctrl+Shift+X) — see [Using Extensions](using-extensions.md).

## Next Steps

- [Short videos](videos.md) — the first import, a basic edit, adding a tool and exporting
- [User Guide](user-guide.md) — every feature in detail
- [Using Extensions](using-extensions.md) — install and manage community add-ons
- [Developer Docs](../dev/README.md) — architecture and the extension API reference
