# LibRaw Decoder

The part of Safelight that opens RAW photos. It reads them with [LibRaw](https://www.libraw.org/) 0.22.3, in the background and on several of the computer's cores.

It comes with Safelight 3.4.0 and later, so there is nothing to install to open your photos. Installing it from the open source extension library lets you choose the version:

- **Go back.** If an update gives you trouble, open this extension's page in Safelight's Extensions window, choose an earlier version and install it. Safelight stays on it until you change it.
- **Go forward.** A newer LibRaw can open newer cameras before the next Safelight does.
- **Undo.** Uninstall it and the version that comes with Safelight is used again.

Which cameras it opens is on Safelight's [supported cameras](https://github.com/anthonyreimche/SafeLight/blob/main/docs/user/supported-cameras.md) page.

## Versions and your edits

| Version | LibRaw |
| --- | --- |
| 1.1.1 | The same as 1.1.0. The memory a large photo took to decode is free again at once, so exporting a 45-megapixel one takes nearly 1 GB less |
| 1.1.0 | 0.22.3, and 0.22.1 for the photos you edited on it |
| 1.0.2 | 0.22.1. Older RAWs read better: a Sony DSC-F828's in its own white balance, a Fujifilm's that names no exposure shift (such as the FinePix S9600) in full instead of the camera's preview, and one whose file leaves its turn unsaid the right way up |
| 1.0.1 | 0.22.1. 16-megapixel Fujifilm X-Trans photos (X-Pro1, X-E1, X-E2, X-M1, X100S, X100T, X-T1, X-T10) open faster |
| 1.0.0 | 0.22.1, exactly as Safelight 3.3 and earlier read RAWs |

A new LibRaw can read some cameras a little differently. A photo you already edited keeps its look: it is still read with the LibRaw you edited it on, until you choose **Update processing**, and **Undo** goes back. Photos without edits are read with the new one. Your edits themselves are never touched, and Safelight keeps the decodes of each version apart.

An earlier version of this extension knows only the LibRaw it came with. If you go back to one, photos edited on a newer LibRaw may look a little different until you come forward again.

### What LibRaw 0.22.3 changes

- **Canon PowerShot CRW files** (G1, G2, G3, G5, G6, Pro1, S30, S40, S45, S50, S60 and S70) get their camera's own colours. LibRaw 0.22.1 didn't recognize these cameras, so their photos came out dull, or too red with harsh contrast. Files from the PowerShot Pro70 open as a photo rather than as noise, and are 16 pixels wider.
- **Fujifilm X-Trans photos** (the X-Pro, X-E, X-T, X-H, X-S and X100 cameras with an X-Trans sensor) differ in fewer than 1 in 100 pixels, in rows and columns where LibRaw joined the tiles it works in. It is rarely visible.
- **Damaged files** are checked more strictly.

Every other file tried, from more than 130 cameras, gives exactly the same image as with 1.0.2. LibRaw 0.22.3 knows no new cameras.

## Options

**Preferences ▸ LibRaw Decoder ▸ Fujifilm RAW decoding**: Best gives X-Trans photos their finest detail. Faster opens and exports them in about half the time, with a small loss of fine detail that is rarely visible.

## Using another decoder

Decoders from other extensions can be put before this one, for each format, in **Preferences ▸ File formats**.

## Development

`npm run check` typechecks, builds and runs the tests. `libraw/` holds LibRaw's build with its licences (`NOTICE.md`, `PATCHES.md`), and `earlier/` the build photos may still have been edited on. Each folder's `build.json` names its version; `src/version.ts` has the revision Safelight files its decodes under. `libraw-build/` builds LibRaw itself.

## Licence

This extension is licensed under the GNU GPL v3 with an attribution term (`LICENSE`). LibRaw is used under the LGPL 2.1; see `libraw/NOTICE.md`.
