# Netpbm Decoder

The part of Safelight that opens PPM, PGM, PBM and PNM images, the plain formats many scanning and imaging tools write. It reads them at up to 16 bits, in the background.

It comes with Safelight 3.4.0 and later, so there is nothing to install. Installing it from the open source extension library lets you choose the version. To go back, open this extension's page in Safelight's Extensions window and install an earlier one; uninstall it and the version that comes with Safelight is used again.

## Versions

| Version | |
| --- | --- |
| 1.0.0 | Exactly as Safelight read these files before 3.4.0 |

## Using another decoder

Decoders from other extensions can be put before this one in **Preferences ▸ File formats**.

## Development

`npm run check` typechecks, builds and runs the tests. `src/netpbm.ts` reads the files; `src/version.ts` names what Safelight files its decodes under.

## Licence

GNU GPL v3 with an attribution term (`LICENSE`). It uses no other code.
