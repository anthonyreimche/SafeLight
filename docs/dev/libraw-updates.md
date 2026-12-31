# Updating LibRaw

Safelight opens a new camera's RAW files once it has a LibRaw that knows the camera. LibRaw is bundled as WebAssembly in `src/raw/vendor/libraw-wasm/`, a build of [LibRaw-Wasm](https://github.com/ybouane/LibRaw-Wasm) with a few [local patches](../../src/raw/vendor/libraw-wasm/PATCHES.md). This page is the routine for taking in a newer one.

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

- If `check.mjs` says that LibRaw-Wasm builds the release you want, take the files from its `dist/` folder at its latest release tag.
- If it doesn't, build it. Clone LibRaw-Wasm, change the release in `compileLibraw.sh` (`git clone --branch …`), and run the script with `FORCE_LIBS=1`. Its readme names the Emscripten version and what else to install. It needs Linux, macOS or WSL.

Keep the build options as they are, JPEG support included. Another option, such as `USE_X3FTOOLS` for Sigma's X3F files, is a change of its own: it needs a look at its licence and its own tests.

### 2. Replace the files

1. Copy `index.js`, `index.d.ts`, `libraw.js`, `libraw.wasm` and `worker.js` into `src/raw/vendor/libraw-wasm/`.
2. Apply the patches in `PATCHES.md` again, except any that LibRaw-Wasm has fixed itself. Take those out of `PATCHES.md`.
3. Write the new version in `PATCHES.md`, `docs/dev/architecture.md`, the comment in `vite.config.ts`, and `DECODER_ID` in `src/raw/raw-cache.ts`. A new `DECODER_ID` makes Safelight try again every photo that the old decoder couldn't open.
4. Write the camera list and its pages again, with the release you built from:

   ```
   node build-scripts/supported-cameras/update.mjs 0.23.0
   ```

   It stops if `libraw.wasm` doesn't know the models in that release's source, so it catches a wrong version number when the colour tables differ. Two releases with the same table look alike to it.

`npm test` fails until all of this agrees.

### 3. Test it

- [ ] `npm test`, `npm run test:webgl` and `npm run build` pass.
- [ ] The adapter still gets what it expects: `width` and `height` turned upright, Rec.709 samples, and the errors in `libraw-wasm-adapter.ts`. Compare `libraw_wrapper.cpp` with the version before.
- [ ] If LibRaw changed its X-Trans interpolation, compare a Fujifilm X-Trans photo decoded whole and in bands (`src/raw/xtrans-bands.ts`).
- [ ] In the desktop app, a file from each maker under "Tried in Safelight" on the [supported cameras page](../user/supported-cameras.md) still opens from its RAW data, exports at full size, and looks as it did with the old version. Include a portrait photo, a compressed file and an uncompressed one.
- [ ] A file from each new camera opens, if you can get one.
- [ ] Opening takes no longer than before.

[raw.pixls.us](https://raw.pixls.us) and [rawsamples.ch](https://rawsamples.ch) have a RAW file from most cameras. Check each one's licence, and don't commit the files. [`safelight export`](../user/unplugged.md) goes through a folder of them in one go and says which photos were made from the camera's preview.

### 4. Write it down

- [ ] Add what you tried to `build-scripts/supported-cameras/tried.json`, with the Safelight version, and run `update.mjs` without a version. List a new camera there only once its file was opened.
- [ ] Add a line to `docs/user/changelog.md` that names the new cameras, and tell people to use **Re-import** on photos of theirs that opened as a preview.
- [ ] Close the issues that asked for those cameras.

## The supported cameras page

`docs/user/supported-cameras.md` and the list in `site/cameras.html` are written by `update.mjs`. Don't edit them by hand.

| File in `build-scripts/supported-cameras/` | What it holds |
|---|---|
| `cameras.json` | LibRaw's camera list for the bundled version, and the checksum of the `libraw.wasm` it belongs to. Written by `update.mjs <release>`. |
| `tried.json` | The cameras tried in Safelight. Edited by hand. `camera` is LibRaw's name for it, `result` is `raw` or `preview`, and `unlisted` marks one LibRaw doesn't name. |
| `pages.mjs` | The text around the lists on the manual's page. |

LibRaw's list depends on how it was built: without X3F support, for example, Sigma's X3F cameras aren't on it. `update.mjs` reads those options from `libraw.wasm`, so the page only lists what the bundled build can read.
