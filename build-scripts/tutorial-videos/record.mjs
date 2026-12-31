#!/usr/bin/env node
// Films the tutorial videos from a running Safelight and turns the films into
// MP4 files. See README.md beside this file for how to start Safelight for it.
//
//   node record.mjs film   <video|all> --port <n> --photos <folder> --answer <file> --work <dir>
//   node record.mjs encode <video|all> --work <dir> --out <dir>

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { App } from "./app.mjs";
import { scrubExif } from "./scrub-exif.mjs";
import { VIDEOS } from "./videos.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SIZE = { width: 1920, height: 1080, strip: 95, fps: 30, bitrate: 2_500_000 };
/** The name the viewer sees in the Folders panel. */
const FOLDER = "Autumn";
const VIEW = { width: 1536, height: (SIZE.height - SIZE.strip) / 1.25, scale: 1.25 };

function fail(message) {
  console.error(message);
  process.exit(1);
}

const [command, which, ...rest] = process.argv.slice(2);
const options = {};
for (let i = 0; i < rest.length; i += 2) options[rest[i].replace(/^--/, "")] = rest[i + 1];
const need = (name) => options[name] ?? fail(`Say --${name}.`);
const videos = which === "all" ? VIDEOS : VIDEOS.filter((v) => v.id === which);
if (!["film", "encode"].includes(command) || videos.length === 0) {
  fail(`Usage: record.mjs film|encode all|${VIDEOS.map((v) => v.id).join("|")} --work <dir> …`);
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

async function film(video) {
  const work = path.resolve(need("work"));
  const dir = path.join(work, video.id);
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
    await video.prepare?.(app, place);
    await app.roll(dir);
    await video.play(app, place);
    const { frames, start, end } = await app.stop();
    console.log(`${video.id}: filmed ${(end - start).toFixed(1)} s, ${frames.length} pictures`);
  } catch (e) {
    const { data } = await app.send("Page.captureScreenshot", { format: "jpeg", quality: 80 });
    fs.writeFileSync(path.join(work, `${video.id}-stopped.jpg`), Buffer.from(data, "base64"));
    fail(`${video.id}: ${e.message}\nWhat was on screen is in ${video.id}-stopped.jpg.`);
  } finally {
    app.close();
  }
}

function encode(video) {
  const dir = path.join(path.resolve(need("work")), video.id);
  const out = path.resolve(need("out"));
  fs.mkdirSync(out, { recursive: true });
  const job = path.join(dir, "job.json");
  fs.writeFileSync(job, JSON.stringify({ ...SIZE, dir, out: path.join(out, `${video.id}.mp4`), poster: video.poster, title: video.title }));
  const electron = createRequire(import.meta.url)("electron");
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.NODE_OPTIONS;
  const { status } = spawnSync(electron, [path.join(HERE, "encode.cjs"), job], { stdio: "inherit", env });
  if (status !== 0) fail(`${video.id} wasn't encoded.`);
}

for (const video of videos) {
  if (command === "film") await film(video);
  else encode(video);
}
