# Third-party software in this folder

`libheif-bundle.mjs` is a WebAssembly build of libheif 1.23.5, taken unchanged from the npm package libheif-js 1.23.5 (`libheif-js/libheif-wasm/libheif-bundle.mjs`). It includes libde265, the HEVC decoder libheif uses. All three are licensed under the GNU Lesser General Public License v3 (`libheif-js-LICENSE`, `libheif-LICENSE`).

- libheif: Copyright (C) 2017-2024 Dirk Farin, struktur AG. Source: https://github.com/strukturag/libheif
- libde265: Copyright (C) 2013-2024 struktur AG, Dirk Farin. Source: https://github.com/strukturag/libde265
- libheif-js: Copyright (C) Kiril Vatev. Source: https://github.com/catdad-experiments/libheif-js

The complete corresponding source, with the Emscripten build that made the WebAssembly, is available on request from anthonyreimche@gmail.com, and upstream at the addresses above. `worker.js` loads the file as it is, so it can be replaced with a build of your own.
