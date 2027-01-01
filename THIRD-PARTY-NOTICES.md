# Third-Party Notices

Safelight is distributed under the GNU GPL v3 (see [LICENSE](LICENSE)). It
includes, links against, or is distributed alongside third-party components that
remain under their own licenses. Their copyright notices and license terms are
preserved below as those licenses require. This file is part of the
"Appropriate Legal Notices" for the distributed app.

A complete, machine-generated list of bundled npm packages and their licenses can
be produced from the production dependency tree with:

```
npx license-checker-rseidelsohn --production --relativeLicensePath --files THIRD-PARTY-LICENSES
```

The components below are the ones whose licenses require explicit notice and/or an
offer of source.

## RAW decoding — LibRaw (via `libraw-wasm`)

RAW files are decoded by a WebAssembly build of **LibRaw**
in the LibRaw Decoder extension, a copy of which comes with Safelight
(`dist/bundled-extensions/safelight.libraw/`, with LibRaw's own licences and
notice in `dist/libraw-*/`). LibRaw is licensed under
your choice of the **GNU LGPL v2.1** or the **CDDL v1.0**. LibRaw incorporates
code derived from **dcraw** by Dave Coffin, distributed under dcraw's own terms.

- LibRaw: Copyright (C) 2008-2024 LibRaw LLC (https://www.libraw.org). LGPL-2.1 / CDDL-1.0.
- dcraw: Copyright (C) 1997-2018 Dave Coffin.

The WebAssembly module also statically includes:

- **Little CMS (lcms2)** — Copyright (C) 1998-2023 Marti Maria Saguer. MIT License.
- **libjpeg (IJG)** — Copyright (C) 1991-2020 Thomas G. Lane, Guido Vollbeding. Independent JPEG Group license.

**Offer of source (LGPL §6 / §4):** the complete corresponding source for LibRaw
and the above components, including the Emscripten build configuration used to
produce the bundled `.wasm`, is available on request from
**anthonyreimche@gmail.com**, and upstream at https://github.com/LibRaw/LibRaw.

## HEIF/HEIC decoding — libheif and libde265 (via `libheif-js`)

HEIF and HEIC photos are decoded by a WebAssembly build of **libheif** in the
HEIC Decoder extension, a copy of which comes with Safelight
(`dist/bundled-extensions/safelight.heif/`, with the licences and notice in
`dist/libheif-*/`). It is the npm package **libheif-js**, whose module statically
includes **libde265**, the HEVC decoder libheif uses. All three are licensed
under the **GNU LGPL v3**.

- libheif: Copyright (C) 2017-2024 Dirk Farin, struktur AG (https://github.com/strukturag/libheif). LGPL-3.0.
- libde265: Copyright (C) 2013-2024 struktur AG, Dirk Farin (https://github.com/strukturag/libde265). LGPL-3.0.
- libheif-js: Copyright (C) Kiril Vatev (https://github.com/catdad-experiments/libheif-js). LGPL-3.0.

**Offer of source (LGPL §4):** the complete corresponding source for libheif,
libde265 and libheif-js, including the Emscripten build used to produce the
bundled `.wasm` (libheif-js and libheif 1.23.5), is available on request
from **anthonyreimche@gmail.com**, and upstream at the repositories above.

## Desktop runtime — Electron / Chromium

The desktop builds are distributed on top of **Electron**, which bundles
**Node.js**, **Chromium**, and **ffmpeg**.

- Electron — Copyright (C) GitHub Inc. MIT License.
- Chromium — Copyright The Chromium Authors. BSD-3-Clause and many third-party
  licenses; the full set ships with Electron as `LICENSES.chromium.html`, which is
  included in the packaged application resources.
- ffmpeg (as built and shipped by Electron) — LGPL-2.1-or-later. Electron uses an
  LGPL-compatible ffmpeg build (no `--enable-gpl` codecs). Corresponding source for
  the exact version is published by the Electron project for each release.

## Bundled libraries (npm)

The following are compiled into `dist/` and ship in the app. All are permissive
and require their copyright notice be preserved:

- **React**, **react-dom**, **react-router-dom** — Copyright (C) Meta Platforms, Inc. MIT License.
- **Zustand** — Copyright (C) Paul Henschel / Poimandres. MIT License.
- **dockview / dockview-core** — Copyright (C) mathuo. MIT License.

**utif2** (Copyright (C) Ivan Kuckir, Photopea, MIT License) and **pako** (Copyright (C)
Vitaly Puzrin, Andrei Tuputcyn, MIT License AND Zlib License) read TIFFs in the TIFF
Decoder extension, a copy of which comes with Safelight
(`dist/bundled-extensions/safelight.tiff/`, with their licences in `THIRD-PARTY-NOTICES.md`).

**Project history (main process).** `isomorphic-git` ships in `node_modules`
inside the app and runs in the main process, with the packages it uses:

- **isomorphic-git** 1.45.1 — Copyright (C) William Hilton and contributors. MIT License.
- **async-lock**, **diff3**, **ignore**, **minimisted**, **pify**, **simple-get** — MIT License.
- **sha.js** — MIT License AND BSD-3-Clause.
- **crc-32** — Copyright (C) SheetJS LLC. Apache License 2.0.
- **clean-git-ref** — Copyright (C) Ian Storm Taylor. Apache License 2.0.

The MIT and BSD license texts are reproduced in the GitHub repositories of each
project above and apply to the corresponding files. The Apache License 2.0 text
ships in each of those packages' folders.

## Build-time only (not distributed)

These are used to build Safelight but are **not** included in the shipped app, so
their copyleft terms do not extend to the distribution:

- **sharp** (Apache-2.0) and **libvips** (LGPL-3.0-or-later) — icon rasterization only.
- **lightningcss** (MPL-2.0) — CSS transformation at build time; its output is the
  project's own content, not Covered Software.

---

*If you believe a component is missing from this file or is attributed
incorrectly, please open an issue or contact anthonyreimche@gmail.com.*
