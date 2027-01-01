# How these files were made

`libraw.js`, `libraw.wasm` and `worker.js` are LibRaw 0.22.3, built with the scripts in this extension's `libraw-build/` folder. LibRaw's source is unchanged. The code between LibRaw and JavaScript (`libraw-build/wrapper/`) is LibRaw-Wasm's at commit `dfcc4dd` (1.3.1), with one change that matters here, described below.

The LibRaw 0.22.1 in `earlier/0.22.1/` is LibRaw-Wasm 1.3.1's own build, minified as it came, with the same change made in `worker.js`. Those are the files Safelight 3.3 had.

## Say when a call ran out of memory (2026-12-31)

When the heap can't grow, LibRaw throws one of its own C++ errors, which reaches JavaScript without a message. The call then resolved `undefined`, exactly as for a file LibRaw can't read, so a RAW opened on a computer short of memory was taken for an unsupported one (#531).

- `_emscripten_resize_heap` sets `self.heapRefused` before its last `return false`, once every size it tried was refused. A heap at the build's own 2 GiB limit returns earlier and doesn't set it: that is the file's size, not the computer's memory. `libraw-build/scripts/patch-glue.mjs` makes this change.
- The worker's `onmessage` clears the flag before each call, and a call that answers nothing with it set fails.
- A failed call answers `{ error: "out of memory" }` when the flag is set.

Covered by `test/build.test.ts`, which runs the real workers and modules.
