# DNG Decoder

The part of Safelight that opens the DNGs LibRaw doesn't: floating-point ones, as HDR and panorama merges and denoised photos are saved, and, where LibRaw fails, other linear DNGs and uncompressed RAWs.

It comes with Safelight 3.4.0 and later, so there is nothing to install. Installing it from the open source extension library lets you choose the version. To go back, open this extension's page in Safelight's Extensions window and install an earlier one; uninstall it and the version that comes with Safelight is used again.

## Versions

| Version | |
| --- | --- |
| 1.0.0 | Exactly as Safelight read these files before 3.4.0 |

## What it reads

- Linear DNGs of 16, 24 or 32-bit floating-point or integer samples, uncompressed or Deflate, in tiles or strips. They are balanced and coloured as LibRaw does for the RAW they were made from.
- Uncompressed sensor data behind a Bayer pattern, in a plain rendering without the camera's colour profile. Safelight uses it only for a file LibRaw can't read, or while LibRaw Decoder is turned off.

An ordinary RAW DNG, as cameras and phones write, goes to LibRaw Decoder.

## Development

`npm run check` typechecks, builds and runs the tests. `src/linear.ts` reads linear DNGs, `src/colour.ts` their colour tags, and `src/mosaic.ts` uncompressed sensor data. `src/pages.ts` tells what a file is from its headers alone. `src/version.ts` names the version of what it makes.

## Licence

GNU GPL v3 with an attribution term (`LICENSE`). It uses no other code.
