#!/usr/bin/env node
// Films the user guide's snippets from a running Safelight, and cuts the films
// into looping pictures. See README.md beside this file for how to start
// Safelight for it.
//
//   node record.mjs film <scene|all> --port <n> --photos <folder> --answer <file> --work <dir>
//   node record.mjs cut  <scene|all> --work <dir> --out <dir>

import fs from "node:fs";
import path from "node:path";
import { App } from "./app.mjs";
import { SCENES } from "./scenes.mjs";
import { scrubExif } from "./scrub-exif.mjs";
import { writeSnippet } from "./snippet.mjs";

/** The window: small, so the controls are large beside the photo, and sharp when cropped. */
const VIEW = { width: 1280, height: 760, scale: 2 };
/** The name the reader sees in the Folders panel. */
const FOLDER = "Autumn";

function fail(message) {
  console.error(message);
  process.exit(1);
}

const [command, which, ...rest] = process.argv.slice(2);
const options = {};
for (let i = 0; i < rest.length; i += 2) options[rest[i].replace(/^--/, "")] = rest[i + 1];
const need = (name) => options[name] ?? fail(`Say --${name}.`);
const scenes = which === "all" ? SCENES : SCENES.filter((s) => s.id === which);
if (!["film", "cut"].includes(command) || scenes.length === 0) {
  fail(`Usage: record.mjs film|cut all|${SCENES.map((s) => s.id).join("|")} --work <dir> …`);
}

/** A fresh copy of the sample photos without names, serial numbers and locations; the ones given are only read. */
function copyPhotos(work) {
  const from = path.resolve(need("photos"));
  const to = path.join(work, FOLDER);
  fs.rmSync(path.join(to, ".safelight"), { recursive: true, force: true });
  fs.mkdirSync(to, { recursive: true });
  for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
    if (!entry.isFile() || fs.existsSync(path.join(to, entry.name))) continue;
    const photo = fs.readFileSync(path.join(from, entry.name));
    scrubExif(photo);
    fs.writeFileSync(path.join(to, entry.name), photo);
  }
  return to;
}

async function film(scene) {
  const work = path.resolve(need("work"));
  const dir = path.join(work, scene.id);
  fs.rmSync(dir, { recursive: true, force: true });
  const answer = need("answer");
  const app = await App.connect(need("port"));
  try {
    await app.resize(VIEW);
    await app.toWelcome();
    const photos = copyPhotos(work);
    const exports = path.join(work, "Exports");
    fs.rmSync(exports, { recursive: true, force: true });
    fs.mkdirSync(exports);
    const pickNext = (folder) => fs.writeFileSync(answer, folder);
    pickNext(photos);
    const place = { photos, exports, pickNext };
    await scene.prepare(app, place);
    await app.roll(dir);
    await scene.play(app, place);
    const { frames, steps } = await app.stop();
    console.log(`${scene.id}: filmed ${steps.map((s) => s.id).join(", ")} (${frames.length} pictures)`);
  } catch (e) {
    const { data } = await app.send("Page.captureScreenshot", { format: "jpeg", quality: 80 });
    fs.writeFileSync(path.join(work, `${scene.id}-stopped.jpg`), Buffer.from(data, "base64"));
    fail(`${scene.id}: ${e.message}\nWhat was on screen is in ${scene.id}-stopped.jpg.`);
  } finally {
    app.close();
  }
}

async function cut(scene) {
  const dir = path.join(path.resolve(need("work")), scene.id);
  const out = path.resolve(need("out"));
  fs.mkdirSync(out, { recursive: true });
  const footage = JSON.parse(fs.readFileSync(path.join(dir, "film.json"), "utf8"));
  for (const step of footage.steps) {
    const { id, width, height, seconds, kilobytes } = await writeSnippet(dir, footage, step, out);
    console.log(`${id}: width="${width}" style="aspect-ratio:${width}/${height}", ${seconds.toFixed(1)} s, ${kilobytes} KB`);
  }
}

for (const scene of scenes) await (command === "film" ? film(scene) : cut(scene));
