/// <reference types="vitest/config" />
import path from "path";
import { readFileSync } from "fs";
import { availableParallelism } from "os";
import { defineConfig } from "vite";
import { configDefaults } from "vitest/config";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// Single source of truth for the app version: package.json (the same field
// electron-builder uses to name the installer). Inlined into the bundle as the
// __APP_VERSION__ global so the About panel never drifts from the build.
const pkg = JSON.parse(
  readFileSync(path.resolve(__dirname, "package.json"), "utf-8"),
) as { version: string };

// libraw-wasm runs in a Web Worker on shared memory, which needs the page to be
// cross-origin isolated (COOP/COEP). It also ships its own worker + .wasm using
// import.meta.url, so it must be excluded from Vite's dep pre-bundling.
const crossOriginIsolation = {
  "Cross-Origin-Opener-Policy": "same-origin",
  // `credentialless` keeps the page cross-origin-isolated (SharedArrayBuffer
  // stays enabled) while still loading no-cors cross-origin images without a
  // CORP header — the Extensions store's GitHub thumbnails, avatars, and remote
  // README images. Kept in sync with electron/app-protocol.cjs ISOLATION_HEADERS.
  "Cross-Origin-Embedder-Policy": "credentialless",
};

// Vendored LibRaw WASM built from ybouane/LibRaw-Wasm @ libraw 0.22.1.
// Replaces the pre-built binary in the npm package (which ships 0.20.x and
// misses Canon EOS R ISOBMFF / CR3 color-matrix support added in 0.21).
const LIBRAW_VENDOR = path.resolve(__dirname, "src/raw/vendor/libraw-wasm/index.js");

export default defineConfig({
  cacheDir: "node_modules/.vite-cache",
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@": "/src",
      "libraw-wasm": LIBRAW_VENDOR,
    },
  },
  optimizeDeps: {
    // Must stay excluded: libraw-wasm spawns a pthread Worker and references
    // libraw.wasm via import.meta.url — both break inside Vite's pre-bundler.
    exclude: ["libraw-wasm"],
  },
  server: { headers: crossOriginIsolation },
  preview: { headers: crossOriginIsolation },
  // Tests live alongside source, scoped to src/ so vitest never collects the
  // extension packages' self-contained node tests (extensions/**, run via their
  // own `npm test`). Split by extension rather than by directory: `.test.ts` is
  // pure logic and stays in node, `.test.tsx` renders components and needs a
  // DOM. WebGL tests need a real GPU context, so they live in
  // vitest.webgl.config.ts (`npm run test:webgl`) and are kept out of this run.
  test: {
    // Several catalogue-scale tests take 2-3 s under a full local run; a shared
    // CI runner is a few times slower, which put a different one past the 5 s
    // default on each push. A hang still fails, just later.
    testTimeout: process.env.CI ? 30_000 : 5_000,
    // One worker a core is slower than eight: on a 32-core PC the whole run took twice as
    // long with sixteen, ran the memory out beside other work, and left workers that
    // never started. Fewer also leaves room for what else the computer is doing.
    maxWorkers: Math.max(1, Math.min(8, availableParallelism() - 1)),
    // The dom project's vmThreads workers keep what each file leaves behind, and
    // are only restarted past their share of the machine's memory: a full run
    // grew one to ~3.7 GB, more than a worker's heap holds on CI's macOS runner,
    // which then died mid-run. Restart them well before that. Only the vm pools
    // read this, and only from the root config, not a project's.
    vmMemoryLimit: "1GB",
    projects: [
      {
        extends: true,
        test: {
          name: "unit",
          include: ["src/**/*.test.ts", "electron/**/*.test.ts", "build-scripts/**/*.test.ts", "site/**/*.test.ts"],
          // `.webgl.test.ts` and `.browser.test.ts` also match the include glob,
          // but those need a real GPU context / image decoder and run from
          // vitest.webgl.config.ts instead.
          exclude: [
            ...configDefaults.exclude,
            "src/**/*.webgl.test.ts",
            "src/**/*.browser.test.ts",
          ],
          environment: "node",
        },
      },
      {
        extends: true,
        test: {
          name: "dom",
          include: ["src/**/*.test.tsx"],
          // vmThreads: cheaper jsdom setup than the default pool. Each file runs
          // in a vm context, so `instanceof` against Node built-ins crosses realms.
          pool: "vmThreads",
          environment: "jsdom",
          setupFiles: ["src/test/setup-dom.ts"],
        },
      },
    ],
  },
  build: {
    rollupOptions: {
      // engine.html is the hidden page `slu` renders through (src/engine). A
      // second entry of the same build, so it shares the app's chunks, render
      // worker and wasm.
      input: {
        main: path.resolve(__dirname, "index.html"),
        engine: path.resolve(__dirname, "engine.html"),
      },
      output: {
        // Split heavy vendors into long-lived, separately-cached chunks so the
        // entry bundle stays under Vite's 500 kB warning threshold. libraw-wasm
        // is intentionally not matched here — it ships its own worker/.wasm.
        manualChunks(id) {
          if (!id.includes("node_modules")) return;
          // Reached only through a dynamic import (the HEIF workers carry their
          // own copy): in "vendor" it would load with the app.
          if (id.includes("libheif")) return "libheif";
          if (id.includes("dockview")) return "dockview";
          if (
            id.includes("react-dom") ||
            id.includes("react-router") ||
            id.includes("/scheduler/") ||
            /node_modules\/react\//.test(id)
          )
            return "react";
          return "vendor";
        },
      },
    },
  },
});
