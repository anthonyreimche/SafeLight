# Local patch to LibRaw's build

`worker.js`, `libraw.js` and `libraw.wasm` are a build of libraw-wasm (ybouane/LibRaw-Wasm) against LibRaw 0.22.1, kept minified as built except for the patch below. Apply it again whenever the build is replaced, unless upstream has fixed it. The package's own `index.js` isn't used: `src/libraw.ts` calls the worker.

## `worker.js`: say when a call ran out of memory (2026-12-31)

When the heap can't grow, LibRaw throws one of its own C++ errors, which reaches JavaScript without a message. The call then resolved `undefined`, exactly as for a file LibRaw can't read, so a RAW opened on a computer short of memory was taken for an unsupported one (#531).

Patch, in three places:

- `_emscripten_resize_heap` (minified `Ci`) sets `self.heapRefused=!0` before its last `return!1`, once every size it tried was refused. A heap at the build's own 2 GiB limit returns earlier and doesn't set it: that is the file's size, not the computer's memory.
- The worker's `onmessage` clears the flag before each call, and a call that answers nothing with it set fails.
- A failed call answers `{ error: "out of memory" }` when the flag is set.

Covered by `test/build.test.ts`, which runs the real worker and module.
