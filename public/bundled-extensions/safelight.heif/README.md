# HEIC Decoder

The part of Safelight that opens HEIC and HEIF photos: an iPhone's, and the `.HIF` files of Sony and Canon cameras. It reads them with [libheif](https://github.com/strukturag/libheif) 1.23.5, in the background.

It comes with Safelight 3.4.0 and later, so there is nothing to install to open your photos. Installing it from the open source extension library lets you choose the version:

- **Go back.** If an update gives you trouble, open this extension's page in Safelight's Extensions window, choose an earlier version and install it. Safelight stays on it until you change it.
- **Go forward.** A newer libheif can open files the one in Safelight can't.
- **Undo.** Uninstall it and the version that comes with Safelight is used again.

Photos keep their full bit depth and their colour, such as an iPhone's Display P3. An image of more than 100 megapixels can't be opened yet.

## Versions

| Version | libheif |
| --- | --- |
| 1.0.0 | 1.23.5, exactly as Safelight 3.3 and earlier read HEICs |

## Using another decoder

Decoders from other extensions can be put before this one in **Preferences ▸ File formats**.

## Development

`npm run check` typechecks, builds and runs the tests. `libheif/` holds libheif's build with its licences (`NOTICE.md`); `src/version.ts` names its version and what Safelight files its decodes under.

## Licence

This extension is licensed under the GNU GPL v3 with an attribution term (`LICENSE`). libheif is used under the LGPL 3; see `libheif/NOTICE.md`.
