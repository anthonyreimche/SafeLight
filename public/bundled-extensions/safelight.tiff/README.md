# TIFF Decoder

The part of Safelight that opens TIFF photos: scans, exports from other programs and multi-page files. It reads them at the depth they were saved in, 8 to 16 bits or floating point, in RGB, grey, CMYK or Lab, in the background.

It comes with Safelight 3.4.0 and later, so there is nothing to install to open your photos. Installing it from the open source extension library lets you choose the version:

- **Go back.** If an update gives you trouble, open this extension's page in Safelight's Extensions window, choose an earlier version and install it. Safelight stays on it until you change it.
- **Undo.** Uninstall it and the version that comes with Safelight is used again.

Of a file with several pages, the largest is opened. Safelight reads the colours through the profile inside the file.

## Versions

| Version | |
| --- | --- |
| 1.0.0 | Exactly as Safelight read TIFFs before 3.4.0 |

## Using another decoder

Decoders from other extensions can be put before this one in **Preferences ▸ File formats**.

## Development

`npm run check` typechecks, builds and runs the tests. `src/tiff.ts` chooses the page and says how its samples are to be read, `src/samples.ts` puts together what UTIF can't give whole, and `src/version.ts` names what Safelight files its decodes under.

## Licence

This extension is licensed under the GNU GPL v3 with an attribution term (`LICENSE`). It includes utif2 and pako; see `THIRD-PARTY-NOTICES.md`.
