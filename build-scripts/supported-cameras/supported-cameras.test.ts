// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildOptions, cameraNames, modelsMissing, sha256 } from "./camera-list.mjs";
import { BUILD, CAMERAS, DOCS_PAGE, SITE_DATA, SITE_PAGE, TRIED, WASM } from "./files.mjs";
import { byMaker, docsPage, siteData, sitePage } from "./pages.mjs";
import { newerReleases, report, wrapperRelease } from "./releases.mjs";

interface Tried {
  camera: string;
  files: string;
  result: "raw" | "preview";
  note?: string;
  safelight: string;
  unlisted?: true;
}

const text = (file: string) => readFileSync(file, "utf8").replace(/\r\n/g, "\n");
const bundled: { libraw: string; wasm: string; cameras: string[] } = JSON.parse(text(CAMERAS));
const tried: Tried[] = JSON.parse(text(TRIED));

const FIX = "See docs/dev/libraw-updates.md.";

describe("the supported cameras pages", () => {
  it("are for the LibRaw in the app", () => {
    expect(sha256(readFileSync(WASM)), `libraw.wasm was replaced without its camera list. ${FIX}`).toBe(bundled.wasm);
  });

  it("show the bundled LibRaw's cameras and the ones tried", () => {
    const run = `Run node build-scripts/supported-cameras/update.mjs. ${FIX}`;
    expect(text(DOCS_PAGE) === docsPage(bundled, tried), run).toBe(true);
    expect(text(SITE_PAGE) === sitePage(text(SITE_PAGE), bundled, tried), run).toBe(true);
    expect(text(SITE_DATA) === siteData(bundled, tried), run).toBe(true);
  });

  it("name the LibRaw the decoder says it holds", () => {
    expect(JSON.parse(text(BUILD))).toEqual({ libraw: bundled.libraw });
  });

  it("call a tried camera what LibRaw calls it, or say that LibRaw doesn't list it", () => {
    for (const { camera, unlisted } of tried) expect(bundled.cameras.includes(camera), camera).toBe(!unlisted);
    expect(new Set(tried.map((t) => t.camera)).size).toBe(tried.length);
  });
});

describe("LibRaw's camera list", () => {
  const list = [
    "static const char *static_camera_list[] = {",
    '\t"Hasselblad A6D-100c", // Aerial camera',
    '\t"Nikon Coolpix 700 (\\"DIAG RAW\\" hack)",',
    "#ifdef USE_X3FTOOLS",
    '\t"Sigma SD1",',
    "#else",
    '\t\t"Sigma sd Quattro (DNG only)",',
    "#endif",
    '\t"Zenit M",',
    "\tNULL",
    "};",
  ].join("\n");

  it("leaves out what the build can't read", () => {
    const always = ["Hasselblad A6D-100c", 'Nikon Coolpix 700 ("DIAG RAW" hack)'];
    expect(cameraNames(list, [])).toEqual([...always, "Sigma sd Quattro (DNG only)", "Zenit M"]);
    expect(cameraNames(list, ["USE_X3FTOOLS"])).toEqual([...always, "Sigma SD1", "Zenit M"]);
  });

  it("stops at a condition it doesn't know rather than guess", () => {
    expect(() => cameraNames("#if defined(A) && defined(B)\n#endif", [])).toThrow("#if defined(A)");
  });

  it("reads the build's options from the decoder itself", () => {
    expect(buildOptions(readFileSync(WASM))).toEqual([]);
    expect(buildOptions(Buffer.from("\0CAMMODEL\0"))).toEqual(["USE_X3FTOOLS"]);
  });

  it("finds the models a decoder from another release doesn't know", () => {
    const table = '{ LIBRAW_CAMERAMAKER_Nikon, "Z 9", 0, 0,\n{ LIBRAW_CAMERAMAKER_Nikon, "Z 99", 0, 0,';
    expect(modelsMissing(readFileSync(WASM), table, [])).toEqual(["Z 99"]);
  });

  it("goes under each maker, spelled the maker's way", () => {
    expect(byMaker(["Adobe Digital Negative (DNG)", "OM Digital Solutions OM-1", "FujiFilm X-T5", "AVT F-080C"])).toEqual([
      { maker: "AVT", models: [{ camera: "AVT F-080C", model: "F-080C" }] },
      { maker: "Fujifilm", models: [{ camera: "FujiFilm X-T5", model: "X-T5" }] },
      { maker: "OM Digital Solutions", models: [{ camera: "OM Digital Solutions OM-1", model: "OM-1" }] },
    ]);
  });
});

describe("the check for a newer LibRaw", () => {
  const release = (tag_name: string, more = {}) => ({ tag_name, published_at: "2026-10-26T11:27:10Z", ...more });

  it("lists the releases after the bundled one, newest first", () => {
    const releases = ["0.21.5b", "0.22.1", "0.22.2", "0.22.10", "0.21.5"].map((tag) => release(tag));
    releases.push(release("0.23.0", { prerelease: true }), release("snapshot-202701"));
    expect(newerReleases(releases, "0.22.1").map((r) => r.release)).toEqual(["0.22.10", "0.22.2"]);
    expect(newerReleases(releases, "0.21.5").map((r) => r.release)).toContain("0.21.5b");
    expect(newerReleases(releases, "0.22.10")).toEqual([]);
  });

  it("says which cameras a release adds and what the wrapper builds", () => {
    const script = "git clone --branch 0.22.1 --depth 1 https://github.com/LibRaw/LibRaw.git LibRawSource";
    const said = report({ libraw: "0.22.1", cameras: ["Zenit M"] }, [{ release: "0.23.0", date: "2027-01-05" }], {
      source: '"Sony ILCE-7M5 (A7 V)",\n"Zenit M",',
      options: [],
      wrapper: wrapperRelease(script),
    });
    expect(said).toContain("0.23.0  2027-01-05");
    expect(said).toContain("(1):\n  Sony ILCE-7M5 (A7 V)\n");
    expect(said).toContain("LibRaw-Wasm builds LibRaw 0.22.1.");
    expect(wrapperRelease("make")).toBeNull();
  });
});
