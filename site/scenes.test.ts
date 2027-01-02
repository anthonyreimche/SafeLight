// The one-screen pages (site/index.html and site/developers.html) and the two
// scripts they share, loaded the way a page loads them: as plain scripts that
// add to window.

import { existsSync, readFileSync, readdirSync } from "node:fs";
import { runInNewContext } from "node:vm";
import sharp from "sharp";
import { describe, expect, test } from "vitest";

type Result = "raw" | "preview" | "listed";
interface Maker {
  maker: string;
  models: [string, ("raw" | "preview")?][];
}
interface Asset {
  name: string;
  size: number;
}
interface SiteWindow {
  SafelightCameras: { listed: number; tried: number; makers: Maker[] };
  SafelightScenes: {
    findCamera(makers: Maker[], typed: string): { name: string; result: Result } | null;
    sized(src: string, pixels: number): string;
    lookPicture(chosen: { colours: string; sliders: string; tools: string }): string;
    ANSWERS: Record<Result, string>;
  };
  SafelightRelease: {
    family(target: string | null): string;
    fileFor(release: { assets: Asset[] } | null, target: string): Asset | undefined;
    version(release: { tag_name: string }): string;
  };
}

const site = (path: string) => new URL(path, import.meta.url);
const text = (path: string) => readFileSync(site(path), "utf8");
const window = {} as SiteWindow;
for (const script of ["cameras.js", "release.js", "scenes.js"]) runInNewContext(text(script), { window });
const { SafelightCameras: cameras, SafelightScenes: scenes, SafelightRelease: release } = window;

const attributes = (html: string, name: string) => [...html.matchAll(new RegExp(`\\s${name}="([^"]*)"`, "g"))].map((m) => m[1]);
const PAGES = ["index.html", "developers.html"];

describe.each(PAGES)("%s", (page) => {
  const html = text(page);
  const ids = attributes(html, "data-scene");

  test("lists every scene but the last, and nothing else", () => {
    expect(attributes(html, "data-show")).toEqual(ids.slice(0, -1));
    expect(new Set(ids).size).toBe(ids.length);
  });

  test("plays a tour of its own scenes that ends on the last one", () => {
    const tour = attributes(html, "data-tour")[0].split(" ");
    expect(tour.filter((id) => !ids.includes(id))).toEqual([]);
    expect(tour.at(-1)).toBe(ids.at(-1));
    expect(tour[0]).toBe(ids[0]);
  });

  test("opens on its first scene's words and colours", () => {
    const [skin, first] = attributes(html, "data-skin");
    expect(skin).toBe(first);
    expect(html).toContain(`<em id="more">${attributes(html, "data-more")[0]}</em>`);
    expect(html).toContain(`<em id="less">${attributes(html, "data-less")[0]}</em>`);
  });

  test("has colours for every theme it names", () => {
    const css = text("look.css");
    expect([...new Set(attributes(html, "data-skin"))].filter((skin) => !css.includes(`[data-skin=${skin}]{--bg`))).toEqual([]);
  });

  test("has every picture in both sizes", () => {
    const pictures = attributes(html, "data-src");
    expect(pictures.length).toBeGreaterThan(20);
    expect(pictures.flatMap((p) => [p, scenes.sized(p, 800)]).filter((p) => !existsSync(site(p)))).toEqual([]);
  });
});

describe("every page", () => {
  const pages = readdirSync(site(".")).filter((file) => file.endsWith(".html") && file !== "labs.html");
  const css = text("look.css");

  test.each(pages)("%s wears a theme that has colours, and carries the menu", (page) => {
    const html = text(page);
    expect(html).toContain('<link rel="stylesheet" href="look.css">');
    expect(css).toContain(`[data-skin=${attributes(html, "data-skin")[0]}]{--bg`);
    expect([...html.slice(0, html.indexOf("</nav>")).matchAll(/<a [^>]*>([^<]+)<\/a>/g)].map((m) => m[1])).toEqual(["Extensions", "Manual", "Developers", "Download"]);
  });

  test("the library and the download have colours for every theme they put on", () => {
    const worn = [...text("extensions.html").matchAll(/: \["[^"]+", "[^"]+", "([a-z-]+)", "[a-z]+"\]/g), ...text("download.html").matchAll(/(?:Windows|macOS|Linux): "([a-z-]+)"/g)].map((m) => m[1]);
    expect(worn).toHaveLength(14);
    expect(worn.filter((skin) => !css.includes(`[data-skin=${skin}]{--bg`))).toEqual([]);
  });
});

describe("the pictures", () => {
  test("there is one for every look a visitor can choose", () => {
    const html = text("index.html");
    const choices = (kind: string) => [...html.matchAll(new RegExp(`data-choice="${kind}" data-value="([^"]+)"`, "g"))].map((m) => m[1]);
    const looks = choices("colours").flatMap((colours) =>
      choices("sliders").flatMap((sliders) => choices("tools").map((tools) => scenes.lookPicture({ colours, sliders, tools }))),
    );
    expect(looks).toHaveLength(8 * 4 * 5);
    expect(looks.flatMap((p) => [p, scenes.sized(p, 800)]).filter((p) => !existsSync(site(p)))).toEqual([]);
  });

  test("none is left that no page shows", () => {
    const shown = new Set(PAGES.flatMap((page) => [...text(page).matchAll(/src="(img\/scenes\/[^"]+)"/g)].map((m) => m[1])));
    const kept = readdirSync(site("img/scenes")).map((file) => `img/scenes/${file.replace("-s.avif", ".avif")}`);
    expect([...new Set(kept)].filter((p) => !shown.has(p))).toEqual([]);
  });

  test("they carry no metadata", async () => {
    for (const file of readdirSync(site("img/scenes"))) {
      const { exif, xmp, iptc } = await sharp(readFileSync(site(`img/scenes/${file}`))).metadata();
      expect([file, exif, xmp, iptc]).toEqual([file, undefined, undefined, undefined]);
    }
  });

  test("a small window takes the half-size one", () => {
    expect(scenes.sized("img/scenes/night.avif", 1060)).toBe("img/scenes/night-s.avif");
    expect(scenes.sized("img/scenes/night.avif", 1855)).toBe("img/scenes/night.avif");
  });
});

describe("the camera search", () => {
  const makers: Maker[] = [
    { maker: "Nikon", models: [["Z 6"], ["Z 6II", "raw"], ["Z 6III"], ["D3400", "raw"]] },
    { maker: "Sigma", models: [["fp", "preview"], ["fp L"]] },
  ];

  test.each([
    ["z 6 ii", "Nikon Z 6II", "raw"],
    ["Z6", "Nikon Z 6", "listed"],
    ["nikon d3400", "Nikon D3400", "raw"],
    ["FP", "Sigma fp", "preview"],
  ])("%s is the %s", (typed, name, result) => {
    expect(scenes.findCamera(makers, typed)).toEqual({ name, result });
  });

  test("finds nothing for a camera that isn't listed, or for no letters at all", () => {
    expect(scenes.findCamera(makers, "Brownie")).toBeNull();
    expect(scenes.findCamera(makers, " - ")).toBeNull();
  });

  test("has an answer for every result in the list", () => {
    const results = new Set(cameras.makers.flatMap((m) => m.models.map(([, result]) => result ?? "listed")));
    expect([...results].filter((result) => !scenes.ANSWERS[result])).toEqual([]);
    expect(cameras.listed).toBeGreaterThan(1000);
  });
});

describe("the download button", () => {
  const assets = ["Safelight.Setup.3.3.0.exe", "Safelight-3.3.0-arm64.dmg", "Safelight-3.3.0.dmg", "Safelight-3.3.0.AppImage"].map((name) => ({ name, size: 1 }));

  test.each([
    ["windows", "Windows", "Safelight.Setup.3.3.0.exe"],
    ["mac-arm", "macOS", "Safelight-3.3.0-arm64.dmg"],
    ["mac-intel", "macOS", "Safelight-3.3.0.dmg"],
    ["linux", "Linux", "Safelight-3.3.0.AppImage"],
  ])("%s gets the file for %s", (target, family, file) => {
    expect(release.family(target)).toBe(family);
    expect(release.fileFor({ assets }, target)?.name).toBe(file);
  });

  test("names no system for a phone, and no file when GitHub doesn't answer", () => {
    expect(release.family(null)).toBe("");
    expect(release.fileFor(null, "windows")).toBeUndefined();
    expect(release.version({ tag_name: "v3.3.0" })).toBe("3.3.0");
  });
});
