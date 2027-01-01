# Updating LibRaw

Safelight opens a new camera's RAW files once it has a LibRaw that knows the camera. LibRaw is in the [LibRaw Decoder](https://github.com/anthonyreimche/libraw-decoder) extension, as a WebAssembly build made with the scripts in its [`libraw-build/`](https://github.com/anthonyreimche/libraw-decoder/tree/main/libraw-build) folder. The extension also holds the LibRaw before it, for the photos people edited on that one. Safelight carries a copy of one of its releases (see [Extensions that come with Safelight](architecture.md#extensions-that-come-with-safelight)). This page is the routine for taking in a newer LibRaw: a release of the extension first, which people can install and go back from, then the copy in Safelight.

## Look for a release every week

Run this when the week's release is planned:

```
node build-scripts/supported-cameras/check.mjs
```

It says which LibRaw releases came after the bundled one, which names the latest adds to the camera list, and which LibRaw the LibRaw-Wasm project builds. The exit code is 0 when Safelight is up to date, 1 when there is a newer release and 2 when it couldn't find out.

Then decide:

- **It adds cameras, or fixes how files are read or a crash on a damaged file.** Open an issue for the update and put it in the week's milestone. LibRaw's `Changelog.txt` lists the fixes.
- **Neither.** Leave it for the next release that does.

LibRaw's snapshots know some cameras months before a release does. Take only releases: a snapshot's camera list and colours still change.

## Take it in

### 1. Get the build

In the extension's `libraw-build/`, add the release's address and SHA-256 to `versions.json` and run `node build.mjs --libraw 0.23.0`. It downloads what it needs, the compiler included, and runs on Windows, Linux and macOS. Its readme says how to compare the result with the build in use, file by file: do that before anything else, and keep the list of cameras that differ for the release notes.

Keep the build options as they are, JPEG support included. Another option, such as `USE_X3FTOOLS` for Sigma's X3F files, is a change of its own: it needs a look at its licence and its own tests.

### 2. Release the extension

In the extension's repository:

1. Move the present `libraw.js`, `libraw.wasm`, `worker.js` and `build.json` from `libraw/` to `earlier/<version>/`, and put the new ones in their place. Write the new version in `libraw/build.json`, `PATCHES.md`, `NOTICE.md`, `README.md` and `safelight.json`'s description.
2. In `src/version.ts`, add the earlier build to `EARLIER` with the revision it had, and start `CURRENT`'s again at 1 (`0.23.0+1`). The decoder then answers for both (`readsAs`): photos edited on the earlier one keep their look until **Update processing**. Keep every version photos may have been edited on, unless you can show that the next one gives the same pixels. Safelight files decodes and failures under it, so every photo is decoded afresh with the new version, a file the old one couldn't open is tried again, and going back finds the old decodes.
3. Test it as below, then release it. People who want it install it from the Extensions window; everyone else keeps the copy in Safelight.

### 3. Move Safelight's copy

Only once the release has proved itself, and only if it lists the version before it in `readsAs`, so photos already edited keep their look. Say in the changelog what looks different.

```
node build-scripts/bundled-extensions/update.mjs anthonyreimche/libraw-decoder 1.1.0
node build-scripts/supported-cameras/update.mjs 0.23.0
```

The second writes the camera list and its pages again, with the LibRaw release the decoder holds. It stops if `libraw.wasm` doesn't know the models in that release's source, so it catches a wrong version number when the colour tables differ. Two releases with the same table look alike to it. `npm test` fails until all of this agrees.

### 4. Test it

- [ ] `npm run check` passes in the extension; `npm test` and `npm run build` in Safelight.
- [ ] The extension still gets what it expects: `width` and `height` turned upright, Rec.709 samples, and the errors in `src/decode.ts`. Compare `libraw_wrapper.cpp` with the version before.
- [ ] If LibRaw changed its X-Trans interpolation, compare a Fujifilm X-Trans photo decoded whole and in bands (the extension's `src/bands.ts`).
- [ ] In the desktop app, a file from each maker under "Tried in Safelight" on the [supported cameras page](../user/supported-cameras.md) still opens from its RAW data, exports at full size, and looks as it did with the old version. Include a portrait photo, a compressed file and an uncompressed one.
- [ ] A file from each new camera opens, if you can get one.
- [ ] Opening takes no longer than before.

[raw.pixls.us](https://raw.pixls.us) and [rawsamples.ch](https://rawsamples.ch) have a RAW file from most cameras. Check each one's licence, and don't commit the files. [`safelight export`](../user/unplugged.md) goes through a folder of them in one go and says which photos were made from the camera's preview.

### 5. Write it down

- [ ] Add what you tried to `build-scripts/supported-cameras/tried.json`, with the Safelight version, and run `update.mjs` without a version. List a new camera there only once its file was opened.
- [ ] Add a line to `docs/user/changelog.md` that names the new cameras, and tell people to use **Re-import** on photos of theirs that opened as a preview.
- [ ] Close the issues that asked for those cameras.

## The supported cameras page

`docs/user/supported-cameras.md`, the list in `site/cameras.html` and `site/cameras.js` are written by `update.mjs`. Don't edit them by hand.

| File in `build-scripts/supported-cameras/` | What it holds |
|---|---|
| `cameras.json` | LibRaw's camera list for the bundled version, and the checksum of the `libraw.wasm` it belongs to. Written by `update.mjs <release>`. |
| `tried.json` | The cameras tried in Safelight. Edited by hand. `camera` is LibRaw's name for it, `result` is `raw` or `preview`, and `unlisted` marks one LibRaw doesn't name. |
| `pages.mjs` | The text around the lists on the manual's page. |

LibRaw's list depends on how it was built: without X3F support, for example, Sigma's X3F cameras aren't on it. `update.mjs` reads those options from `libraw.wasm`, so the page only lists what the bundled build can read.
