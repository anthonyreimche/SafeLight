// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { makeZip } from "../../electron/test-zip";
import { bundle, problems, readRecord } from "./bundled.mjs";

const manifest = { id: "acme.reader", name: "Reader", version: "1.0.0", main: "dist/index.js" };
const zipOf = (version: string, more: { name: string; data: string }[] = [], around = "") =>
  makeZip([
    { name: `${around}safelight.json`, data: JSON.stringify({ ...manifest, version }) },
    { name: `${around}dist/index.js`, data: `export const v = "${version}";` },
    ...more,
  ]);

let root: string;
const file = (name: string) => path.join(root, "public/bundled-extensions/acme.reader", name);
beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), "bundled-"));
  mkdirSync(path.join(root, "src/extensions"), { recursive: true });
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe("bundling a release", () => {
  it("unpacks the zip and records the release and its files", () => {
    bundle(root, zipOf("1.0.0", [], "Reader-1.0.0/"), { tag: "v1.0.0", asset: "Reader-1.0.0.zip" });
    expect(readFileSync(file("dist/index.js"), "utf8")).toBe('export const v = "1.0.0";');
    const [entry] = readRecord(root);
    expect(entry.manifest).toEqual(manifest);
    expect(entry.release).toMatchObject({ tag: "v1.0.0", asset: "Reader-1.0.0.zip" });
    expect(Object.keys(entry.files)).toEqual(["dist/index.js", "safelight.json"]);
    expect(problems(root)).toEqual([]);
  });

  it("replaces the copy it had, leaving none of its files", () => {
    bundle(root, zipOf("1.0.0", [{ name: "dist/old.wasm", data: "old" }]), { tag: "v1.0.0", asset: "a.zip" });
    bundle(root, zipOf("1.1.0"), { tag: "v1.1.0", asset: "b.zip" });
    expect(readRecord(root).map((e: { manifest: { version: string } }) => e.manifest.version)).toEqual(["1.1.0"]);
    expect(problems(root)).toEqual([]);
  });

  it("refuses a zip that writes outside its folder, and one without its bundle", () => {
    expect(() => bundle(root, zipOf("1.0.0", [{ name: "../../x.js", data: "" }]), { tag: "v1", asset: "a.zip" })).toThrow(/outside/);
    const empty = makeZip([{ name: "safelight.json", data: JSON.stringify(manifest) }]);
    expect(() => bundle(root, empty, { tag: "v1", asset: "a.zip" })).toThrow("the zip holds no dist/index.js");
  });

  it("finds a file changed, added or lost since", () => {
    bundle(root, zipOf("1.0.0", [{ name: "LICENSE", data: "GPL" }]), { tag: "v1.0.0", asset: "a.zip" });
    writeFileSync(file("dist/index.js"), "changed");
    writeFileSync(file("extra.js"), "");
    rmSync(file("LICENSE"));
    expect(problems(root)).toEqual([
      "acme.reader/extra.js isn't in its release",
      "acme.reader/LICENSE is missing",
      "acme.reader/dist/index.js isn't the release's",
    ]);
  });
});

describe("the copies in this repository", () => {
  const repo = path.resolve(import.meta.dirname, "../..");

  it("are their releases' files, unchanged", () => {
    expect(problems(repo)).toEqual([]);
  });

  it("are all from published releases", () => {
    for (const { release } of readRecord(repo)) expect(release.tag).toMatch(/^v\d/);
  });
});
