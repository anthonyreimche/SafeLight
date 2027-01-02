/// <reference types="vitest/config" />
import path from "path";
import { readFileSync } from "fs";
import { defineConfig } from "vite";
import { playwright } from "@vitest/browser-playwright";
import tailwindcss from "@tailwindcss/vite";

// The renderer needs a real WebGL2 context, which neither node nor jsdom can
// provide (headless-gl is WebGL 1.0 only, and renderer.ts hard-requires 2.0:
// `#version 300 es`, texStorage2D, VAOs, RGBA16F). These specs therefore run in
// Playwright's Chromium — the same engine Electron ships — and are kept out of
// the default `npm test` run so it stays sub-second. Run with `npm run test:webgl`.

const pkg = JSON.parse(
  readFileSync(path.resolve(__dirname, "package.json"), "utf-8"),
) as { version: string };

export default defineConfig({
  cacheDir: "node_modules/.vite-cache",
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  // A spec that imports index.css itself gets the app's real Tailwind build,
  // to measure components as the app draws them.
  plugins: [tailwindcss()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
    },
  },
  optimizeDeps: {
    // Named up front: found mid-run, they make Vite reload the page, and a
    // spec that renders React then meets two copies of it on a fresh cache.
    include: ["react", "react-dom", "react-dom/client", "react/jsx-dev-runtime", "zustand", "zustand/react/shallow"],
  },
  test: {
    name: "webgl",
    // Nearly all of a test is SwiftShader compiling its programs: on GitHub the slowest
    // without a limit of its own takes 11 s, and its computers differ by half or more in
    // speed. As in vite.config.ts, a hang still fails there, just later.
    testTimeout: process.env.CI ? 30_000 : 15_000,
    // `.browser.test.ts` specs need Chromium's real image decoder rather than a
    // GL context, and ride along for the same reason: the engine Electron ships.
    include: ["src/**/*.webgl.test.ts", "src/**/*.browser.test.ts"],
    // One file at a time. Every page's GL goes through Chromium's one GPU
    // process, which takes the work in turn, so files run side by side only
    // queue behind each other's shader compiles: the run is no faster (136 s
    // with up to 12 files at once, 126 s one by one), and each test's
    // timer counts the other files' compiles (slowest test 22 s, against 4 s).
    fileParallelism: false,
    browser: {
      enabled: true,
      headless: true,
      // vitest 4.1 builds Chromium's launch options from the provider's own
      // `launchOptions` only; an instance-level `launch` is silently ignored.
      provider: playwright({
        launchOptions: {
          // SwiftShader is the only GL backend available on a headless CI box,
          // so name it rather than lean on the headless build's default (which
          // is SwiftShader on current Chromium, but not by any promise).
          args: [
            "--use-gl=angle",
            "--use-angle=swiftshader",
            "--enable-unsafe-swiftshader",
          ],
        },
      }),
      instances: [{ browser: "chromium" }],
    },
  },
});
