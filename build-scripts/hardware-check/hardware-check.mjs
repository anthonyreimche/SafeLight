// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Runs Safelight through one fixed session on this computer and writes down
// what it took: see docs/dev/hardware-check.md.
//
//   node build-scripts/hardware-check/hardware-check.mjs
//     --app <file>        the Safelight to check (default: the installed one)
//     --core <folder>     check a source checkout that has been built instead
//     --settings <name>   default, or integrated for Preferences ▸ Performance ▸ Integrated graphics
//     --backend <name>    a graphics backend from Preferences ▸ Rendering, d3d11-warp say
//     --plugins <folder>  where the official extensions are copied from
//     --photos <folder>   your own photos instead of the standard set (copied, never opened in place)
//     --work <folder>     where the profile and photos go (default: a temporary folder, removed after)
//     --out <file>        the record (default: hardware-check-<date>-<settings>.json here)
//
// It has its own profile and folder, so it never touches the Safelight you use.
// It needs nothing but this folder and Node 22.

import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { peakOf, watchMemory } from "./memory.mjs";
import { BUSY_LIMIT_PERCENT, INTEGRATED_GRAPHICS, busyPercent, problemsOf, tableRow } from "./record.mjs";
import { STANDARD_SET, syntheticRaw } from "./synthetic-raw.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SETTINGS = { default: {}, integrated: INTEGRATED_GRAPHICS };
const LAUNCH_LIMIT_MS = 180_000;
// Longer than Safelight's own limits on a decode or an export, so what ends a
// slow one is Safelight and not the check.
const PHOTO_LIMIT_MS = 600_000;
const SETTLE_MS = 6_000;
const DRAG_MS = 6_000;
const READS = 20;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function fail(message) {
  console.error(`hardware-check: ${message}`);
  process.exit(1);
}

function installedApp() {
  if (process.platform === "win32") return path.join(process.env.LOCALAPPDATA ?? "", "Programs", "Safelight", "Safelight.exe");
  if (process.platform === "darwin") return "/Applications/Safelight.app/Contents/MacOS/Safelight";
  return "/opt/Safelight/safelight";
}

function installedPlugins() {
  const data =
    process.platform === "win32"
      ? process.env.APPDATA
      : process.platform === "darwin"
        ? path.join(os.homedir(), "Library", "Application Support")
        : (process.env.XDG_CONFIG_HOME ?? path.join(os.homedir(), ".config"));
  return path.join(data ?? "", "safelight", "plugins");
}

/** The program to start and its first arguments. */
function program(options) {
  if (!options.core) return { file: options.app ?? installedApp(), first: [] };
  const core = path.resolve(options.core);
  if (!fs.existsSync(path.join(core, "dist", "index.html"))) fail(`${core} isn't built: run npm run build there first`);
  return { file: createRequire(path.join(core, "package.json"))("electron"), first: [core] };
}

function makeProfile(profile, plugins, backend) {
  fs.mkdirSync(path.join(profile, "plugins"), { recursive: true });
  const official = fs.existsSync(plugins)
    ? fs.readdirSync(plugins).filter((id) => id.startsWith("safelight.") && id !== "safelight.devtools")
    : [];
  if (!official.includes("safelight.develop") || !official.includes("safelight.library")) {
    fail(`no official extensions in ${plugins}: start Safelight once and finish its setup, or name a folder with --plugins`);
  }
  for (const id of official) fs.cpSync(path.join(plugins, id), path.join(profile, "plugins", id), { recursive: true });
  fs.cpSync(path.join(HERE, "probe"), path.join(profile, "plugins", "safelight.devtools"), { recursive: true });
  if (backend) fs.writeFileSync(path.join(profile, "gpu-backend"), `${backend}\nchosen\n`);
}

function makePhotos(folder, from) {
  fs.mkdirSync(folder, { recursive: true });
  if (from) {
    for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
      if (entry.isFile()) fs.copyFileSync(path.join(from, entry.name), path.join(folder, entry.name));
    }
    return;
  }
  for (const photo of STANDARD_SET) {
    const file = path.join(folder, photo.name);
    if (!fs.existsSync(file)) fs.writeFileSync(file, syntheticRaw(photo));
  }
}

/** What the project keeps beside its photos: the catalogue and the preview cache. */
function projectMB(folder) {
  const project = path.join(folder, ".safelight");
  if (!fs.existsSync(project)) return 0;
  let bytes = 0;
  for (const entry of fs.readdirSync(project, { recursive: true, withFileTypes: true })) {
    if (entry.isFile()) bytes += fs.statSync(path.join(entry.parentPath, entry.name)).size;
  }
  return Math.round(bytes / 1024 / 1024);
}

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

/** Safelight's main window over the Chrome DevTools protocol. */
class Page {
  static async find(port) {
    const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
    const page = pages.find((p) => p.type === "page" && p.url.startsWith("app://") && !p.url.includes("engine"));
    if (!page) throw new Error("no window yet");
    const socket = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      socket.onopen = resolve;
      socket.onerror = () => reject(new Error("the window doesn't answer"));
    });
    return new Page(socket);
  }

  constructor(socket) {
    this.socket = socket;
    this.next = 1;
    this.waiting = new Map();
    socket.onmessage = (event) => {
      const answer = JSON.parse(event.data);
      const settle = this.waiting.get(answer.id);
      this.waiting.delete(answer.id);
      settle?.(answer);
    };
    socket.onclose = () => {
      for (const settle of this.waiting.values()) settle({ error: { message: "the window closed" } });
      this.waiting.clear();
    };
  }

  async evaluate(expression, limitMs = PHOTO_LIMIT_MS + 30_000) {
    const id = this.next++;
    const answer = await new Promise((resolve) => {
      const timer = setTimeout(() => resolve({ error: { message: `no answer within ${limitMs / 1000} s` } }), limitMs);
      this.waiting.set(id, (message) => {
        clearTimeout(timer);
        resolve(message);
      });
      this.socket.send(JSON.stringify({ id, method: "Runtime.evaluate", params: { expression, awaitPromise: true, returnByValue: true } }));
    });
    if (answer.error) throw new Error(answer.error.message);
    const { exceptionDetails, result } = answer.result;
    if (exceptionDetails) throw new Error((exceptionDetails.exception?.description ?? exceptionDetails.text).split("\n")[0]);
    return result.value;
  }

  call(method, ...args) {
    return this.evaluate(`window.safelightHardwareCheck.${method}(${args.map((a) => JSON.stringify(a)).join(", ")})`);
  }
}

async function windowWithPhotos(port, alive, wanted) {
  const deadline = Date.now() + LAUNCH_LIMIT_MS;
  let page = null;
  while (Date.now() < deadline) {
    if (!alive()) fail("Safelight closed while it was starting");
    try {
      page ??= await Page.find(port);
      const photos = await page.call("photos");
      if (photos.length >= wanted) return { page, photos };
    } catch {
      // The window or its extensions are still starting.
    }
    await sleep(250);
  }
  fail(`Safelight didn't show the photos within ${LAUNCH_LIMIT_MS / 1000} s`);
}

function machine() {
  const about = {
    system: `${os.type()} ${os.release()} ${os.arch()}`,
    processor: os.cpus()[0]?.model.trim() ?? "unknown",
    threads: os.cpus().length,
    memoryMB: Math.round(os.totalmem() / 1024 / 1024),
    freeMemoryMB: Math.round(os.freemem() / 1024 / 1024),
  };
  if (process.platform !== "win32") return about;
  const read = spawnSync(
    "powershell.exe",
    [
      "-NoProfile",
      "-NonInteractive",
      "-Command",
      "@{ graphics = @(Get-CimInstance Win32_VideoController | ForEach-Object { $_.Name + ' ' + $_.DriverVersion }); modules = @(Get-CimInstance Win32_PhysicalMemory | ForEach-Object { [string]($_.Capacity / 1GB) + ' GB at ' + $_.ConfiguredClockSpeed }) } | ConvertTo-Json -Compress",
    ],
    { encoding: "utf8", windowsHide: true },
  );
  try {
    return { ...about, ...JSON.parse(read.stdout) };
  } catch {
    return about;
  }
}

const settled = (promise) => promise.catch((e) => ({ error: e.message }));

/** The session: every step's figures, and the memory held during each. */
async function session(page, photos, memory) {
  const steps = {};
  const during = async (name, run) => {
    const from = memory.count();
    const result = await run();
    steps[name] = peakOf(memory.since(from));
    return result;
  };

  await during("library", () => sleep(SETTLE_MS));
  const results = photos.map(({ name }) => ({ name }));
  await during("open", async () => {
    for (const [i, photo] of photos.entries()) {
      const opened = await settled(page.call("open", photo.id, PHOTO_LIMIT_MS));
      if (opened.error) results[i].openError = opened.error;
      else results[i].opened = opened;
      await sleep(SETTLE_MS);
    }
  });
  const edit = await during("edit", () => settled(page.call("edit", DRAG_MS, READS)));
  const zoom = await during("zoom", () => settled(page.call("zoom", SETTLE_MS)));
  await during("export", async () => {
    for (const [i, photo] of photos.entries()) {
      const exported = await settled(page.call("exportPhoto", photo.id));
      if (exported.error) results[i].exportError = exported.error;
      else results[i].exported = exported;
    }
  });
  return { photos: results, edit, zoom, memoryBySteps: steps, health: await settled(page.call("health")) };
}

async function main() {
  const { values: options } = parseArgs({
    options: Object.fromEntries(
      ["app", "core", "settings", "backend", "plugins", "photos", "work", "out"].map((name) => [name, { type: "string" }]),
    ),
  });
  const settings = options.settings ?? "default";
  if (!Object.hasOwn(SETTINGS, settings)) fail(`--settings is ${Object.keys(SETTINGS).join(" or ")}`);
  const { file, first } = program(options);
  if (!fs.existsSync(file)) fail(`no Safelight at ${file}: name it with --app`);

  const work = path.resolve(options.work ?? fs.mkdtempSync(path.join(os.tmpdir(), "safelight-check-")));
  const profile = path.join(work, "profile");
  const folder = path.join(work, "photos");
  for (const old of [profile, path.join(folder, ".safelight")]) fs.rmSync(old, { recursive: true, force: true });
  console.log("Making the photos…");
  makeProfile(profile, options.plugins ?? installedPlugins(), options.backend);
  makePhotos(folder, options.photos);

  const about = machine();
  const cpus = os.cpus();
  await sleep(3_000);
  const busyBefore = busyPercent(cpus, os.cpus());
  if (busyBefore > BUSY_LIMIT_PERCENT) {
    console.log(`Other programs are using ${busyBefore}% of the processor, so this run's times won't be comparable.`);
  }

  const port = await freePort();
  const env = { ...process.env, SAFELIGHT_PACKAGED: "1" };
  delete env.ELECTRON_RUN_AS_NODE;
  // On Linux the graphics backend is remembered beside the profile, in the config folder.
  if (process.platform === "linux") env.XDG_CONFIG_HOME = path.join(work, "config");
  const launched = Date.now();
  const app = spawn(file, [...first, `--user-data-dir=${profile}`, `--remote-debugging-port=${port}`, folder], { env, stdio: "ignore" });
  const alive = () => app.exitCode === null && app.signalCode === null;
  const memory = watchMemory(app.pid);
  try {
    const wanted = fs.readdirSync(folder, { withFileTypes: true }).filter((e) => e.isFile()).length;
    const { page, photos } = await windowWithPhotos(port, alive, options.photos ? 1 : wanted);
    const startMs = Date.now() - launched;
    await page.call("use", SETTINGS[settings]);
    console.log("Opening, editing and exporting. Leave the window in front and the computer alone.");
    const window = await page.call("about");
    const run = await session(page, photos, memory);
    const record = {
      check: 1,
      date: new Date().toISOString().slice(0, 10),
      settings,
      backend: options.backend ?? null,
      photoSet: options.photos ? "own" : "standard",
      machine: about,
      about: window,
      busyBeforePercent: busyBefore,
      timesComparable: busyBefore <= BUSY_LIMIT_PERCENT,
      startMs,
      ...run,
      memory: peakOf(memory.since(0)),
      projectMB: projectMB(folder),
      problems: problemsOf(run),
    };
    const out = path.resolve(options.out ?? `hardware-check-${record.date}-${settings}.json`);
    fs.writeFileSync(out, `${JSON.stringify(record, null, 2)}\n`);
    console.log(record.problems.length ? `Failed:\n- ${record.problems.join("\n- ")}` : "Passed: every step finished.");
    console.log(`${tableRow(record)}\nRecord: ${out}`);
    process.exitCode = record.problems.length ? 1 : 0;
  } finally {
    memory.stop();
    if (alive()) {
      const closed = new Promise((resolve) => app.once("exit", resolve));
      app.kill();
      await Promise.race([closed, sleep(10_000)]);
    }
    if (!options.work) fs.rmSync(work, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 });
  }
}

await main();
