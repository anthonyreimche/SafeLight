// The press kit page (site/press.html): what it links to is there, what it says
// about a file is true, and the kit's own copy of the words matches the page.

import { existsSync, readFileSync, readdirSync } from "node:fs";
import sharp from "sharp";
import { describe, expect, test } from "vitest";

const site = (path: string) => new URL(path, import.meta.url);
const pages = readdirSync(site(".")).filter((f) => f.endsWith(".html"));
const press = readFileSync(site("press.html"), "utf8");
const kit = readFileSync(site("press/safelight-press-kit.zip"));

/** The text of a piece of the page, without its links to read more. */
const plain = (html: string) =>
  html
    .replace(/<a class="see"[^>]*>[^<]*<\/a>/g, "")
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();

/** Every `download` link on the page: the file, and the line of details beside it. */
const downloads = [...press.matchAll(/<a [^>]*href="(press\/[^"]+)" download[^>]*>([\s\S]*?)<\/a>(?:\s*<span class="spec">([^<]*)<\/span>)?/g)].map(
  ([, file, , spec = ""]) => ({ file, spec }),
);

describe("site pages", () => {
  test.each(pages)("%s links only to files in the repository", (page) => {
    const html = readFileSync(site(page), "utf8");
    const local = [...html.matchAll(/(?:href|src)="([^"'#:]+)(?:#[^"]*)?"/g), ...html.matchAll(/url\(([^)"':]+)\)/g)].map((m) => m[1]);
    expect(local.filter((path) => !existsSync(site(path)))).toEqual([]);
  });

  test.each(pages)("%s leads to the press kit", (page) => {
    expect(readFileSync(site(page), "utf8")).toContain('href="press.html"');
  });
});

describe("press kit", () => {
  test("offers the pictures, the logo and the whole kit", () => {
    const kinds = downloads.map((d) => d.file.split(".").pop());
    expect(kinds.filter((k) => k === "jpg")).toHaveLength(5);
    expect(kinds).toEqual(expect.arrayContaining(["svg", "png", "zip"]));
  });

  test.each(downloads)("$file is the size the page says", async ({ file, spec }) => {
    const bytes = readFileSync(site(file));
    const megabytes = `${(bytes.length / 1e6).toFixed(1)} MB`;
    if (/\.(jpg|png)$/.test(file)) {
      const { width, height } = await sharp(bytes).metadata();
      expect(spec).toContain(`${width} × ${height}`);
    }
    expect(spec).toContain(megabytes);
  });

  test("pictures carry no metadata", async () => {
    for (const { file } of downloads.filter((d) => /\.(jpg|png)$/.test(d.file))) {
      const { exif, xmp, iptc } = await sharp(readFileSync(site(file))).metadata();
      expect([file, exif, xmp, iptc]).toEqual([file, undefined, undefined, undefined]);
    }
  });

  test("the kit holds every file on the page, unchanged", () => {
    const missing = downloads.filter((d) => !d.file.endsWith(".zip") && !kit.includes(readFileSync(site(d.file))));
    expect(missing).toEqual([]);
  });

  test("the kit's text says what the page says", () => {
    const text = readFileSync(site("press/safelight-words-and-facts.txt"), "utf8");
    expect(kit.includes(Buffer.from(text))).toBe(true);
    const words = [...press.matchAll(/<(p|div) [^>]*data-words[^>]*>([\s\S]*?)<\/\1>/g)].flatMap(([, , html]) =>
      html.split("</p>").map(plain).filter(Boolean),
    );
    const facts = [...press.matchAll(/<dt>([\s\S]*?)<\/dt>\s*<dd>([\s\S]*?)<\/dd>/g)].map(([, dt, dd]) => `${plain(dt)}: ${plain(dd)}`);
    expect(words.length).toBeGreaterThan(3);
    expect(facts.length).toBeGreaterThan(6);
    const said = text.replace(/\s+/g, " ");
    expect([...words, ...facts].filter((line) => !said.includes(line))).toEqual([]);
  });
});
