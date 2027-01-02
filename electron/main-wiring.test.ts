// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The preload hands the fs:* and updates:install channels, and the extension
// install/uninstall/settle channels, only to core, once, at boot. main.cjs must
// register each through handlePrivileged, which refuses
// every document but the app's own top frame; a bare ipcMain registration would
// answer an extension's own page too. Every channel comes from the table in
// ipc/index.cjs, which runs here; main.cjs itself can't run under vitest, so the
// rest of its wiring is read as text.

import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, posix } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import { ipcChannels, registerIpc } from "./ipc/index.cjs";

const HERE = dirname(fileURLToPath(import.meta.url));
// Git checks sources out with CRLF on Windows runners.
const read = (file: string) => readFileSync(join(HERE, file), "utf8").replace(/\r\n/g, "\n");
const MAIN = read("main.cjs");
const PRELOAD = read("preload.cjs");
const SWITCHES = read("chromium-switches.cjs");
const STORE = readdirSync(join(HERE, "extension-store"))
  .filter((file) => file.endsWith(".cjs"))
  .map((file) => read(`extension-store/${file}`))
  .join("\n");
const ELECTRON_SOURCES = [
  ...readdirSync(HERE).filter((file) => file.endsWith(".cjs")),
  ...["ipc", "extension-store"].flatMap((dir) =>
    readdirSync(join(HERE, dir))
      .filter((file) => file.endsWith(".cjs"))
      .map((file) => `${dir}/${file}`),
  ),
].map(read);

const PRIVILEGED =
  /^(?:fs:.+|updates:.+|os-open:take|diagnostics:capturePage|gpu:.+|window:(?:setMaterial|setLanguage|languageFiles|keepLanguage|forgetLanguage|openApp|closeApp|focusMain)|net:.+|secrets:.+|sockets:.+|programs:.+|git:.+|devtools:sync-dev-folder|plugins:(?:install|uninstall|settle-update|readDisabled|writeDisabled|locked-.+)|mirror:.+)$/;

type Deps = Parameters<typeof ipcChannels>[0];
type Channel = ReturnType<typeof ipcChannels>[number];

/** The IPC table built on `deps`; building it calls none of them. */
function table(deps: Partial<Deps> = {}): Channel[] {
  return ipcChannels(deps as Deps);
}

function entry(channel: string, deps: Partial<Deps> = {}): Channel {
  const hit = table(deps).find((c) => c.channel === channel);
  expect(hit, `${channel} is in the IPC table`).toBeDefined();
  return hit!;
}

const NO_EVENT = {} as Parameters<Channel["handler"]>[0];

const privilegedChannels = () => table().filter((c) => c.privileged).map((c) => c.channel);
const publicChannels = () => table().filter((c) => !c.privileged).map((c) => c.channel);

/** Channels registered as `<callee>("channel"`, each as "line:channel". */
function registrations(source: string, callee: string): string[] {
  const call = new RegExp(`(?<![\\w$.])${callee}\\s*\\(\\s*(["'\`])([^"'\`]+)\\1`, "g");
  return [...source.matchAll(call)].map((m) => {
    const line = source.slice(0, m.index).split("\n").length;
    return `${line}:${m[2]}`;
  });
}

const channelOf = (entry: string) => entry.slice(entry.indexOf(":") + 1);

/** Privileged channels registered on ipcMain directly. */
function unguarded(source: string): string[] {
  return registrations(source, "ipcMain\\s*\\.\\s*(?:handle|handleOnce|on|once)").filter(
    (entry) => PRIVILEGED.test(channelOf(entry)),
  );
}

describe("privileged channel wiring in main.cjs", () => {
  it("registers no privileged channel on ipcMain directly", () => {
    expect(publicChannels()).toContain("plugins:list");
    expect(table().filter((c) => c.privileged !== PRIVILEGED.test(c.channel))).toEqual([]);
    for (const source of ELECTRON_SOURCES) expect(unguarded(source)).toEqual([]);
  });

  it("lists each channel once", () => {
    const channels = table().map((c) => c.channel);
    expect(channels.length).toBeGreaterThan(40);
    expect(new Set(channels).size).toBe(channels.length);
  });

  it("registers the whole table through one loop", () => {
    expect(MAIN).toMatch(/registerIpc\(channels, \{ ipcMain, handlePrivileged \}\)/);
    expect(MAIN).not.toMatch(/ipcMain\s*\.\s*handle\(\s*["'`]/);
    const handle = vi.fn();
    const handlePrivileged = vi.fn();
    const open = () => "open";
    const guarded = () => "guarded";
    registerIpc(
      [
        { channel: "a:open", privileged: false, handler: open },
        { channel: "fs:guarded", privileged: true, handler: guarded },
      ],
      { ipcMain: { handle }, handlePrivileged },
    );
    expect(handle.mock.calls).toEqual([["a:open", open]]);
    expect(handlePrivileged.mock.calls).toEqual([["fs:guarded", guarded]]);
  });

  it("answers every channel the preload invokes", () => {
    const invoked = registrations(PRELOAD, "ipcRenderer\\s*\\.\\s*invoke").map(channelOf);
    const channels = table().map((c) => c.channel);
    expect(invoked.filter((channel) => !channels.includes(channel))).toEqual([]);
  });

  it("guards every privileged channel the preload hands out", () => {
    const handedOut = registrations(PRELOAD, "ipcRenderer\\s*\\.\\s*invoke")
      .map(channelOf)
      .filter((channel) => PRIVILEGED.test(channel));
    const guarded = privilegedChannels();
    expect(handedOut).toContain("fs:write");
    expect(handedOut).toContain("updates:install");
    expect(handedOut).toContain("updates:support");
    expect(handedOut).toContain("diagnostics:capturePage");
    expect(handedOut).toContain("gpu:setSoftware");
    expect(handedOut).toContain("gpu:setBackend");
    expect(handedOut).toContain("os-open:take");
    for (const channel of [
      "plugins:install",
      "plugins:uninstall",
      "plugins:settle-update",
      "plugins:readDisabled",
      "plugins:writeDisabled",
      "mirror:writeSharedSettings",
      "mirror:writeDescriptors",
    ]) {
      expect(handedOut).toContain(channel);
      expect(guarded).toContain(channel);
    }
    expect(handedOut.filter((channel) => !guarded.includes(channel))).toEqual([]);
  });

  // Anything on the exposed object is reachable by every extension.
  it("leaves the extension install channels off the public bridge", () => {
    const publicSurface = PRELOAD.slice(PRELOAD.indexOf("contextBridge.exposeInMainWorld"));
    const exposed = registrations(publicSurface, "ipcRenderer\\s*\\.\\s*invoke").map(channelOf);
    expect(exposed).toContain("plugins:list");
    expect(exposed.filter((channel) => PRIVILEGED.test(channel))).toEqual([]);
  });

  it("routes handlePrivileged through the guard", () => {
    expect(MAIN).toMatch(
      /function handlePrivileged\(channel, handler\) \{\s*ipcMain\.handle\(channel, guardPrivileged\(channel, handler,/,
    );
  });

  // The guard judges the committed document; pushState fires
  // did-navigate-in-page, which must not feed it.
  it("records the committed URL on did-navigate for the guard", () => {
    expect(MAIN).toMatch(/\.on\("did-navigate", \(_event, url\) => \{\s*committedUrls\.set\(/);
    expect(MAIN).toMatch(/guardPrivileged\(channel, handler, \{ committedUrls \}\)/);
    expect(MAIN).not.toMatch(/\.on\(\s*["']did-navigate-in-page/);
  });

  it("flags a planted unguarded registration", () => {
    const planted = [
      'handlePrivileged("fs:read", read);',
      'ipcMain.handle("plugins:list", list);',
      'ipcMain.handle("fs:write", write);',
      "ipcMain.handle(\n  'updates:install',\n  install,\n);",
      'ipcMain . handleOnce( "fs:trash", trash);',
      'ipcMain.on("fs:remove", remove);',
    ].join("\n");
    expect(unguarded(planted)).toEqual([
      "3:fs:write",
      "4:updates:install",
      "8:fs:trash",
      "9:fs:remove",
    ]);
  });
});

// api.files saves through the save dialogue: only core may ask for it, so an
// extension's own page can't write a file of its choosing.
describe("save file channel", () => {
  it("is guarded and handed out only on the privileged bridge", () => {
    expect(privilegedChannels()).toContain("fs:saveFile");
    const privilegedSurface = PRELOAD.slice(0, PRELOAD.indexOf("contextBridge.exposeInMainWorld"));
    expect(registrations(privilegedSurface, "ipcRenderer\\s*\\.\\s*invoke").map(channelOf)).toContain(
      "fs:saveFile",
    );
  });
});

// The main process reads the recorded dev folder at the next launch, for the
// network origins its manifests declare: only core may choose it.
describe("dev folder channel", () => {
  it("is guarded and handed out only on the privileged bridge", () => {
    expect(privilegedChannels()).toContain("devtools:sync-dev-folder");
    const privilegedSurface = PRELOAD.slice(0, PRELOAD.indexOf("contextBridge.exposeInMainWorld"));
    expect(registrations(privilegedSurface, "ipcRenderer\\s*\\.\\s*invoke").map(channelOf)).toContain(
      "devtools:sync-dev-folder",
    );
  });

  it("records an absolute folder and refuses anything else", async () => {
    const dir = mkdtempSync(join(tmpdir(), "sl-dev-folder-"));
    try {
      const file = join(dir, "dev-folder.json");
      const { handler } = entry("devtools:sync-dev-folder", {
        devFolderFile: () => file,
        extensionConnectHosts: () => [],
      });
      await expect(handler(NO_EVENT, "Extensions")).rejects.toThrow("Bad folder");
      await expect(handler(NO_EVENT, 42)).rejects.toThrow("Bad folder");
      expect(existsSync(file)).toBe(false);
      await expect(handler(NO_EVENT, dir)).resolves.toEqual({ pending: [] });
      expect(JSON.parse(readFileSync(file, "utf8"))).toEqual({ folder: dir });
      await expect(handler(NO_EVENT, null)).resolves.toEqual({ pending: [] });
      expect(existsSync(file)).toBe(false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("reads the recorded folder before serving the first page", () => {
    expect(MAIN).toMatch(/await loadLaunchHosts\(\);[\s\S]*?serveAppProtocol\(/);
    expect(MAIN).not.toMatch(/listDevManifests\(readDevFolder\(/);
  });

  it("serves the dev folder's extension files from the folder it records, from launch on", async () => {
    expect(MAIN).toMatch(/const devFolder = await readDevFolder\(devFolderFile\(\)\);\s*devExtensions\.setFolder\(devFolder\);/);
    expect(MAIN).toMatch(/serveAppProtocol\(\{[^}]*devExtensionDir: devExtensions\.dirFor/);
    const dir = mkdtempSync(join(tmpdir(), "sl-dev-folder-"));
    try {
      const folders: (string | null)[] = [];
      const { handler } = entry("devtools:sync-dev-folder", {
        devFolderFile: () => join(dir, "dev-folder.json"),
        extensionConnectHosts: () => [],
        devExtensions: { setFolder: (f: string | null) => void folders.push(f) },
      });
      await handler(NO_EVENT, dir);
      await handler(NO_EVENT, null);
      expect(folders).toEqual([dir, null]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("Report an issue channels", () => {
  const handled = publicChannels();
  const invoked = registrations(PRELOAD, "ipcRenderer\\s*\\.\\s*invoke").map(channelOf);

  it("serves the crash list and opens issue links", () => {
    for (const channel of ["diagnostics:crashes", "report:openIssue"]) {
      expect(handled).toContain(channel);
      expect(invoked).toContain(channel);
    }
  });

  // A crash that the recovery gate ignores is still worth reporting, so the
  // record comes before any filtering.
  it("records every crash before deciding on recovery", () => {
    expect(MAIN).toMatch(/app\.on\("child-process-gone", \(_e, details\) => \{\s*crashLog\.record\(details\.type, details\);/);
    expect(MAIN).toMatch(/contents\.on\("render-process-gone", \(_ev, details\) => \{\s*crashLog\.record\("renderer", details\);/);
  });
});

// A VirtualBox guest whose GL driver can't hold WebGL2 left Develop blank on
// every launch: the probe had cached the hardware backend that started.
describe("GPU backend fallback", () => {
  it("takes its backends and switches from gpu-backend.cjs", () => {
    expect(MAIN).toMatch(/const ANGLE_BACKENDS = gpuLadder\(process\.platform, isWayland\);/);
    expect(SWITCHES).toMatch(/\.\.\.angleSwitches\(backend\),/);
  });

  // The slu engine starts Chromium with the same switches (engine-mode.cjs).
  it("appends every Chromium switch through chromium-switches.cjs", () => {
    expect(MAIN).toMatch(/appendSwitches\(app\.commandLine, chromiumSwitches\(backend, process\.platform, vulkanStarts\)\);/);
    expect(MAIN).not.toMatch(/appendSwitch\(/);
  });

  // Chromium starts Vulkan on Linux for WebGPU whatever ANGLE draws with; the
  // launch decides from the state an image model's graphics card left beside the cache.
  it("starts Vulkan as the image models' graphics card has asked", () => {
    expect(MAIN).toMatch(/const webgpuFile = webgpuStateFile\(backendCache\.file\);/);
    expect(MAIN).toMatch(/const vulkanStarts = startsVulkan\(process\.platform, backend, readWebgpuState\(\), app\.getVersion\(\)\);/);
    expect(MAIN).toMatch(/webgpuStateAfter\(readWebgpuState\(\), \{ vulkan: vulkanStarts, found \}, app\.getVersion\(\)\)/);
  });

  it("hears whether an image model found the graphics card through a guarded channel", () => {
    const graphicsCardFound = vi.fn((found: boolean) => ({ restart: !found }));
    const { privileged, handler } = entry("gpu:graphicsCardFound", { graphicsCardFound });
    expect(privileged).toBe(true);
    expect(handler(NO_EVENT, false)).toEqual({ restart: true });
    handler(NO_EVENT, "yes");
    expect(graphicsCardFound.mock.calls).toEqual([[false], [false]]);
    expect(registrations(PRELOAD, "ipcRenderer\\s*\\.\\s*invoke").map(channelOf)).toContain("gpu:graphicsCardFound");
    expect(MAIN).toMatch(/ipcChannels\(\{[^}]*\bgraphicsCardFound,/);
  });

  // Preferences offers backends Automatic never tries: the cache, the launch and
  // a pick all go through the wider list, and the rung index is -1 for such a pick.
  it("reads, starts on and accepts picks from the wider list", () => {
    expect(MAIN).toMatch(/const BACKEND_CHOICES = backendChoices\(process\.platform, isWayland\);/);
    expect(MAIN).toMatch(/parseBackendCache\(fs\.readFileSync\(file, "utf8"\), BACKEND_CHOICES\)/);
    expect(MAIN).toMatch(/const backend = launchBackend\(ANGLE_BACKENDS, BACKEND_CHOICES, startCache, relaunchIdx, startedAt, app\.getVersion\(\)\);/);
    expect(MAIN).toMatch(/const angleIdx = ANGLE_BACKENDS\.indexOf\(backend\);/);
    expect(MAIN).toMatch(/if \(choice !== null && !BACKEND_CHOICES\.includes\(choice\)\) return gpuBackendState\(\);/);
    expect(MAIN).toMatch(/backendState\(\s*backend,\s*readCache\(\),\s*ANGLE_BACKENDS,\s*Date\.now\(\),\s*app\.getVersion\(\),\s*BACKEND_CHOICES,/);
  });

  // Windows and macOS VMs lose WebGL too; the ladder was Linux-only.
  it("runs the ladder on every platform", () => {
    expect(MAIN).not.toMatch(/let fallBack = /);
    expect(MAIN).toMatch(/const fallBack = \(reason, why\) => \{/);
    expect(MAIN).not.toMatch(/appendSwitch\("use-angle", "d3d11"\)/);
  });

  // A blocklisted driver stays out of a launch the cache sends to software.
  it("ignores the GPU blocklist only through the ladder's switches", () => {
    for (const source of [MAIN, SWITCHES]) expect(source).not.toMatch(/ignore-gpu-blocklist/);
  });

  // Forced on in software, GPU rasterization drew the page through SwiftShader too.
  it("asks for the graphics card's speed-ups only through the ladder's switches", () => {
    expect(SWITCHES).toMatch(/\.\.\.graphicsCardSwitches\(backend\)\.map\(\(\[name\]\) => \[name\]\),/);
    for (const name of ["force_high_performance_gpu", "enable-gpu-rasterization", "enable-zero-copy"]) {
      for (const source of [MAIN, SWITCHES]) expect(source).not.toContain(name);
    }
  });

  it("keeps the cache under userData, never a relative path", () => {
    expect(MAIN).toMatch(/backendCacheFiles\(\s*userDataDir\(\),\s*process\.platform,\s*process\.env\s*\)/);
    expect(MAIN).not.toMatch(/process\.env\.HOME \|\| ""/);
  });

  it("probes only until the first window opens", () => {
    expect(MAIN).toMatch(/app\.on\("browser-window-created", \(\) => \{\s*windowOpened = true;/);
  });

  it("moves the next launch to software once WebGL2 is lost", () => {
    expect(MAIN).toMatch(
      /app\.on\("gpu-info-update", \(\) => \{\s*if \(!webgl2Lost\(app\.getGPUFeatureStatus\(\)\)\) return;\s*if \(!fallBack\("webgl2-unavailable", /,
    );
  });

  // A VM retrying the graphics card usually loses WebGL2 without the GPU
  // process crashing, so only this notices; without acting now, Develop stays
  // blank for the whole session.
  it("acts on lost WebGL2 now: relaunches in software before a window, else offers a restart", () => {
    expect(MAIN).toMatch(
      /fallBack\("webgl2-unavailable", [^)]*\)\) return;\s*if \(windowOpened\) offerRestart\("gpu"\);\s*else relaunchOn\(reverted \? undefined : ANGLE_BACKENDS\.length - 1\);/,
    );
    expect(MAIN).toMatch(/clearCache\(\);\s*relaunchOn\(angleIdx \+ 1\);/);
  });

  // A backend changed in Preferences is on trial until the user keeps it;
  // failing first, the next launch goes back to the selection that worked.
  it("sends a change that fails before it is kept back to the selection that worked", () => {
    const revert = /const revertTrial = \(why, because\) => \{[\s\S]*?\n\};/.exec(MAIN)?.[0] ?? "";
    expect(revert).toMatch(/if \(fellBack \|\| kept \|\| startCache\.elsewhere\) return false;/);
    expect(revert).toMatch(/const back = revertCache\(startCache, Date\.now\(\), app\.getVersion\(\), because\);/);
    expect(revert).toMatch(/clearTimeout\(keepTimer\);\s*keepBy = null;/);
    expect(revert).toMatch(/fellBack = true;\s*reverted = true;\s*writeCache\(back\);/);
    expect(MAIN).toMatch(/const fallBack = \(reason, why\) => \{\s*if \(revertTrial\(why, "failed"\)\) return true;/);
    // Before a window opens, the graphics process dying relaunches on the
    // selection that worked, which the cache now names, rather than the next rung.
    expect(MAIN).toMatch(
      /if \(revertTrial\("[^"]+", "failed"\)\) relaunchOn\(\);\s*else if \(angleIdx \+ 1 < ANGLE_BACKENDS\.length\) \{\s*clearCache\(\);\s*relaunchOn\(angleIdx \+ 1\);/,
    );
  });

  // A window that opens but draws nothing reports no error, and nobody can see
  // its Keep to press it: the change goes back once the time is up, through a
  // normal quit so pending writes finish.
  it("goes back from a change nobody keeps in time, restarting cleanly", () => {
    const wait = /const awaitKeep = \(\) => \{[\s\S]*?\n\};/.exec(MAIN)?.[0] ?? "";
    expect(wait).toMatch(
      /if \(startCache\.revertTo === undefined \|\| startCache\.elsewhere \|\| kept \|\| fellBack \|\| keepBy !== null\) return;/,
    );
    expect(wait).toMatch(/keepBy = Date\.now\(\) \+ CONFIRM_WITHIN_MS;/);
    expect(wait).toMatch(/if \(revertTrial\([^;]*, "unkept"\)\) restartNow\(\);/);
    expect(MAIN).toMatch(/const restartNow = \(\) => \{\s*app\.relaunch\(relaunchWith\(\)\);\s*app\.quit\(\);\s*\};/);
    // The time starts when the main window opens, not at launch, and before its
    // page loads, so the page reads the deadline the bar counts down to.
    const create = functionSource("createWindow");
    expect(create).toMatch(/appWindows\.setMain\(win\);\s*(?:\/\/[^\n]*\n\s*)*awaitKeep\(\);/);
    expect(create.indexOf("awaitKeep();")).toBeLessThan(create.indexOf('win.loadURL("app://bundle/index.html")'));
  });

  it("keeps a change, or goes back at once, through guarded channels", () => {
    const keepChange = vi.fn(() => ({ keepBy: null }));
    const revertChange = vi.fn(() => ({ keepBy: null }));
    for (const [channel, fn] of [
      ["gpu:keepChange", keepChange],
      ["gpu:revertChange", revertChange],
    ] as const) {
      const { privileged, handler } = entry(channel, { keepChange, revertChange });
      expect(privileged).toBe(true);
      expect(handler(NO_EVENT, "anything")).toEqual({ keepBy: null });
      expect(fn.mock.calls).toEqual([[]]);
      expect(registrations(PRELOAD, "ipcRenderer\\s*\\.\\s*invoke").map(channelOf)).toContain(channel);
    }
    expect(MAIN).toMatch(/ipcChannels\(\{[^}]*\bkeepChange,\s*revertChange,/);
    const keep = /const keepChange = \(\) => \{[\s\S]*?\n\};/.exec(MAIN)?.[0] ?? "";
    expect(keep).toMatch(/clearTimeout\(keepTimer\);\s*keepBy = null;/);
    expect(keep).toMatch(
      /if \(!kept && startCache\.revertTo !== undefined && !fellBack && !userChose && !startCache\.elsewhere\) writeCache\(provenCache\(readCache\(\)\)\);/,
    );
    expect(keep).toMatch(/kept = true;/);
    expect(MAIN).toMatch(/const revertChange = \(\) => \{\s*if \(revertTrial\("[^"]+", null\)\) restartNow\(\);/);
  });

  // A change in Preferences or a notice takes effect at the next start: the
  // user can restart from there, through a normal quit so pending writes finish.
  it("restarts Safelight through a guarded channel", () => {
    const restartApp = vi.fn();
    const { privileged, handler } = entry("gpu:restart", { restartApp });
    expect(privileged).toBe(true);
    handler(NO_EVENT, "anything");
    expect(restartApp.mock.calls).toEqual([[]]);
    expect(registrations(PRELOAD, "ipcRenderer\\s*\\.\\s*invoke").map(channelOf)).toContain("gpu:restart");
    expect(MAIN).toMatch(/ipcChannels\(\{[^}]*\brestartApp: restartNow,/);
  });

  // Preferences names the change this launch went back from until the user
  // changes the setting again, and says when a change on trial must be kept by.
  it("names what this launch went back from until the setting changes", () => {
    expect(MAIN).toMatch(/BACKEND_CHOICES,\s*\{\s*reverted: userChose \? null : startCache\.reverted \?\? null,\s*keepBy,?\s*\},?\s*\)/);
  });

  // WebGL2 starts, but Safelight's own shader can't be built on it: no GPU
  // process crashes and Chromium keeps reporting WebGL2, so only the renderer knows.
  it("moves the next launch to software when the renderer says it can't start, through a guarded channel", () => {
    const rendererFailed = vi.fn(() => ({ software: false, nextSoftware: true, reason: "renderer-failed" }));
    const { privileged, handler } = entry("gpu:rendererFailed", { rendererFailed });
    expect(privileged).toBe(true);
    expect(handler(NO_EVENT, "stock program failed to link")).toEqual({
      software: false,
      nextSoftware: true,
      reason: "renderer-failed",
    });
    expect(rendererFailed.mock.calls).toEqual([["stock program failed to link"]]);
    expect(registrations(PRELOAD, "ipcRenderer\\s*\\.\\s*invoke").map(channelOf)).toContain("gpu:rendererFailed");
    expect(MAIN).toMatch(/ipcChannels\(\{[^}]*\brendererFailed,/);
  });

  // Preferences ▸ Rendering ▸ Graphics backend. Anything that isn't a backend
  // name reaches main as Automatic, never as a string to pass to Chromium.
  it("hands the picked backend to main through a guarded channel", () => {
    const setGraphicsBackend = vi.fn((choice: string | null) => ({ choice }));
    const { privileged, handler } = entry("gpu:setBackend", { setGraphicsBackend });
    expect(privileged).toBe(true);
    expect(handler(NO_EVENT, "vulkan")).toEqual({ choice: "vulkan" });
    handler(NO_EVENT, null);
    handler(NO_EVENT, { use: "gl" });
    expect(setGraphicsBackend.mock.calls).toEqual([["vulkan"], [null], [null]]);
    expect(registrations(PRELOAD, "ipcRenderer\\s*\\.\\s*invoke").map(channelOf)).toContain("gpu:setBackend");
    expect(MAIN).toMatch(/ipcChannels\(\{[^}]*\bsetGraphicsBackend,/);
    // A change in Preferences mustn't stop this session falling back if its
    // GPU fails later.
    const setter = /const setGraphicsBackend = \(choice\) => \{[\s\S]*?\n\};/.exec(MAIN)?.[0] ?? "";
    expect(setter).toMatch(/userChose = true;/);
    expect(setter).not.toMatch(/fellBack\s*=/);
    const software = /const setSoftwareRendering = \(on\) => \{[\s\S]*?\n\};/.exec(MAIN)?.[0] ?? "";
    expect(software).not.toMatch(/fellBack/);
    // Main writes only a backend this platform offers, on trial back to the
    // selection that last worked.
    expect(setter).toMatch(/^const setGraphicsBackend = \(choice\) => \{\s*if \(choice !== null && !BACKEND_CHOICES\.includes\(choice\)\) return gpuBackendState\(\);/);
    // Changing the setting shows this launch's window draws: it stops waiting.
    expect(setter).toMatch(/clearTimeout\(keepTimer\);\s*keepBy = null;\s*kept = true;\s*const target = revertTargetFor\(startCache, kept, fellBack\);/);
    expect(setter).toMatch(/writeCache\(pickCache\(choice \?\? AUTOMATIC, target, Date\.now\(\), app\.getVersion\(\)\)\);/);
  });

  // The renderer failing steps down the ladder and keeps the app version beside a
  // software fallback, so the launch-count retry can't walk back into the failure.
  it("steps a renderer failure down the ladder and starts with the app version", () => {
    expect(MAIN).toMatch(/reason === "renderer-failed" \? rendererFallbackFor\(ANGLE_BACKENDS, backend\)/);
    // A rung Safelight stepped to itself isn't a change on trial.
    expect(MAIN).toMatch(/readyCache\(next, provenCache\(startCache\), Date\.now\(\)\)/);
    expect(MAIN).toMatch(/fallbackCache\(reason, Date\.now\(\), app\.getVersion\(\)\)/);
    expect(MAIN).toMatch(/launchBackend\(ANGLE_BACKENDS, BACKEND_CHOICES, startCache, relaunchIdx, startedAt, app\.getVersion\(\)\)/);
    expect(MAIN).toMatch(/retriesHardware\(startCache, startedAt, app\.getVersion\(\)\)/);
  });

  // Already in software, fallBack changes nothing and no restart is offered.
  it("falls back and offers a restart only when that changes where the next launch goes", () => {
    expect(MAIN).toMatch(
      /const rendererFailed = \(detail\) => \{\s*if \(fallBack\("renderer-failed", [^;]*\)\) offerRestart\("gpu"\);\s*return gpuBackendState\(\);\s*\};/,
    );
  });

  it("moves the next launch to software once GPU crash recovery gives up", () => {
    expect(MAIN).toMatch(
      /if \(recover === "ok"\) for \(const win of windows\) win\.webContents\.reload\(\);\s*else if \(recover === "spent"\) \{\s*fallBack\(/,
    );
  });

  // A second instance hands off to the first and quits; it must not rewrite
  // the cache the running copy depends on.
  it("caches the working backend only in the instance that holds the lock", () => {
    const lock = MAIN.indexOf("if (!app.requestSingleInstanceLock()) {");
    const write = MAIN.search(/app\.whenReady\(\)\.then\(async \(\) => \{\s*cacheWorkingBackend\(\);/);
    expect(lock).toBeGreaterThanOrEqual(0);
    expect(write).toBeGreaterThan(lock);
    expect(MAIN.match(/writeCache\(readyCache\(/g)).toHaveLength(1);
    expect(MAIN).toMatch(/const cacheWorkingBackend = \(\) => \{\s*if \(!fellBack && !userChose && !startCache\.elsewhere\) writeCache\(readyCache\(/);
  });
});

// Once reloading stops helping, the user gets a way out instead of a black
// window and a line in a console they can't see.
describe("unrecoverable windows", () => {
  it("offers a restart once a recovery budget is spent", () => {
    expect(MAIN).toMatch(/else if \(recover === "spent"\) \{\s*fallBack\("gpu-crashes", [^)]*\);\s*offerRestart\("gpu"\);/);
    expect(MAIN).toMatch(/if \(recover === "ok"\) contents\.reload\(\);\s*else if \(recover === "spent"\) offerRestart\("renderer"\);/);
  });

  it("retries a failed main-window load once, then offers a restart", () => {
    const source = functionSource("createWindow");
    expect(source).toMatch(/\.on\("did-fail-load", \(_e, errorCode, description, url, isMainFrame\) => \{/);
    expect(source).toMatch(/if \(!isMainFrameLoadFailure\(errorCode, isMainFrame\)\) return;/);
    expect(source).toMatch(/if \(loadRetry\.tryRecover\(\) === "ok"\)[^;]*loadURL\(/);
    expect(source).toMatch(/else offerRestart\("load"\);/);
  });

  it("asks through a native dialogue and relaunches without a probe rung", () => {
    const source = functionSource("offerRestart");
    expect(source).toMatch(/const gpu = gpuBackendState\(\);\s*const softwareNext = gpu\.nextSoftware && !gpu\.software;/);
    // A change on trial that failed goes back, which the dialogue says instead.
    expect(source).toMatch(/dialog\s*\.showMessageBox\(restartPrompt\(kind === "gpu" && reverted \? "revert" : kind, softwareNext\)\)/);
    expect(source).toMatch(/if \(response === RESTART\) app\.relaunch\(relaunchWith\(\)\);/);
    expect(source).toMatch(/app\.quit\(\);/);
  });
});

// electron-builder ships only the files package.json lists; a local module
// main.cjs requires but the list leaves out works in development and stops the
// installed app at startup.
// The local files a module pulls in, following require() through every local
// .cjs it reaches. Paths are relative to electron/.
function localRequires(file: string, seen = new Set<string>()): Set<string> {
  if (seen.has(file)) return seen;
  seen.add(file);
  for (const m of read(file).matchAll(/require\(\s*["'](\.{1,2}\/[^"']+)["']\s*\)/g)) {
    const dep = posix.normalize(posix.join(posix.dirname(file), m[1]));
    if (dep.endsWith(".cjs")) localRequires(dep, seen);
    else seen.add(dep);
  }
  return seen;
}

/** Whether package.json's `files` takes in `file`, by name or with its whole folder. */
const isPacked = (files: readonly string[], file: string) => files.includes(file) || files.includes(file.replace(/[^/]+$/, "*"));

describe("packaged electron files", () => {
  it("lists every local module main.cjs and preload.cjs require, however deep", () => {
    const pkg = JSON.parse(readFileSync(join(HERE, "..", "package.json"), "utf8")) as {
      build: { files: string[] };
    };
    const required = [...localRequires("main.cjs", localRequires("preload.cjs"))].map(
      (file) => `electron/${file}`,
    );
    expect(required).toContain("electron/gpu-backend.cjs");
    expect(required).toContain("electron/ipc/fs.cjs");
    expect(required).toContain("electron/extension-store/install.cjs");
    expect(required).toContain("electron/official-extensions.json");
    expect(required.filter((file) => !isPacked(pkg.build.files, file))).toEqual([]);
  });
});

describe("snap wiring", () => {
  it("moves the data folder before anything reads or fills it", () => {
    const at = MAIN.indexOf('app.setPath("userData", snapData)');
    expect(at).toBeGreaterThan(0);
    for (const later of ["getPath(", "installMainErrorHandlers(", "requestSingleInstanceLock(", "readCache()"]) {
      expect(MAIN.indexOf(later)).toBeGreaterThan(at);
    }
  });
});

describe("plugins lock wiring", () => {
  it("builds the extension store through the shared factory", () => {
    expect(MAIN).toMatch(/const extensionStore = createExtensionStore\(\{[^}]*\bpluginsDir,\s*pluginWorkDir,/);
    expect(MAIN).not.toMatch(/createInstaller\(/);
  });

  it("sweeps the plugin work area under the plugins lock, waiting at most 3 s", () => {
    expect(MAIN).toMatch(
      /await withLock\(\s*pluginsLockFile\(userData\(\)\),\s*"safelight",\s*async \(\) => sweepPluginWork\(\{ pluginsDir: pluginsDir\(\), workDir: pluginWorkDir\(\) \}\),\s*\{ waitMs: 3000 \},?\s*\)/,
    );
    expect(MAIN).toMatch(/await registerIpcChannels\(\);\s*createWindow\(\);/);
  });

  it("gives back the locks it still holds once the last writes have landed, as it quits", () => {
    const quit = MAIN.slice(MAIN.indexOf('app.on("will-quit"'));
    expect(quit).toMatch(/releaseHeldLocksSync\(\)/);
    expect(quit.indexOf("releaseHeldLocksSync()")).toBeGreaterThan(quit.indexOf("fileWriter.activePaths()"));
  });

  it("registers the three project lock channels as privileged", () => {
    for (const channel of ["fs:lockProject", "fs:refreshProjectLock", "fs:releaseProjectLock"])
      expect(privilegedChannels()).toContain(channel);
  });
});

describe("extension disk caches", () => {
  const files = [
    "trustCacheFile",
    "searchCacheFile",
    "registryIndexFile",
    "ogCacheFile",
    "iconCacheFile",
  ];

  it.each(files)("persists %s through the atomic writer", (name) => {
    for (const source of [MAIN, STORE])
      expect(source).not.toMatch(new RegExp(`writeFile\\(\\s*${name}\\(`));
    expect(STORE).toMatch(new RegExp(`fileWriter\\s*\\.write\\(\\s*${name}\\(`));
  });
});

describe("extension release channels", () => {
  const handled = publicChannels();
  const invoked = registrations(PRELOAD, "ipcRenderer\\s*\\.\\s*invoke").map(channelOf);

  it("serves release lists and a release's manifest", () => {
    for (const channel of ["plugins:releases", "plugins:manifest-at"]) {
      expect(handled).toContain(channel);
      expect(invoked).toContain(channel);
    }
  });

  it("passes a chosen version through to the installer", async () => {
    const installPlugin = vi.fn(async () => ({}));
    const { handler } = entry("plugins:install", { store: { installPlugin } as Partial<Deps["store"]> as Deps["store"] });
    await handler(NO_EVENT, "owner/repo", 2);
    await handler(NO_EVENT, "owner/repo", null);
    expect(installPlugin.mock.calls).toEqual([
      ["owner/repo", "2"],
      ["owner/repo", undefined],
    ]);
    expect(PRELOAD).toMatch(/install: \(spec, version\) =>/);
  });

  // A different extension installed later under the same id must not inherit
  // the folders, server addresses and files the one they uninstalled had.
  describe("what an extension was given", () => {
    const KEPT_FILE = new TextEncoder().encode("model");
    const KEPT_SHA = createHash("sha256").update(KEPT_FILE).digest("hex");

    function given() {
      const userData = mkdtempSync(join(tmpdir(), "safelight-uninstall-"));
      const out = mkdtempSync(join(tmpdir(), "safelight-uninstall-out-"));
      const store = {
        installPlugin: vi.fn(async () => ({})),
        settleUpdate: vi.fn(async () => null),
        uninstallPlugin: vi.fn(async (id: unknown) => {
          if (id === "bad id") throw new Error("Bad extension id");
        }),
      };
      const declares = { permissions: { userOrigins: true } };
      const safeStorage = {
        isEncryptionAvailable: () => true,
        encryptString: (text: string) => Buffer.from(text, "utf8"),
        decryptString: (bytes: Buffer) => bytes.toString("utf8"),
      } as Partial<Deps["safeStorage"]> as Deps["safeStorage"];
      const channels = table({
        safeStorage,
        store: store as Partial<Deps["store"]> as Deps["store"],
        userData: () => userData,
        fileWriter: {
          write: async (p: string, bytes: Uint8Array) => {
            mkdirSync(dirname(p), { recursive: true });
            writeFileSync(p, bytes);
          },
        },
        dialog: {
          showOpenDialog: async () => ({ canceled: false, filePaths: [out] }),
          showMessageBox: async () => ({ response: 0 }),
        } as Partial<Deps["dialog"]> as Deps["dialog"],
        BrowserWindow: { fromWebContents: () => null } as Partial<Deps["BrowserWindow"]> as Deps["BrowserWindow"],
        listPlugins: () => [
          { id: "ext.a", name: "A", ...declares },
          { id: "ext.b", name: "B", ...declares },
        ],
        devFolderFile: () => join(userData, "dev-folder.json"),
      } as Partial<Deps>);
      const call = (channel: string, ...args: unknown[]) =>
        channels.find((c) => c.channel === channel)!.handler({ sender: {} } as Parameters<Channel["handler"]>[0], ...args);
      const cleanup = () => {
        rmSync(userData, { recursive: true, force: true });
        rmSync(out, { recursive: true, force: true });
      };
      return { call, out, cleanup, userData };
    }

    async function giveBoth({ call, userData }: ReturnType<typeof given>) {
      const a = (await call("fs:pickKeptFolder", "ext.a", null)) as { token: string };
      const b = (await call("fs:pickKeptFolder", "ext.b", null)) as { token: string };
      await call("net:requestOrigin", "ext.a", "http://nas:2283");
      await call("net:requestOrigin", "ext.b", "http://nas:2283");
      await call("secrets:set", "ext.a", "token", "secret-a");
      await call("secrets:set", "ext.b", "token", "secret-b");
      for (const id of ["ext.a", "ext.b"]) {
        mkdirSync(join(userData, "extension-files", id), { recursive: true });
        writeFileSync(join(userData, "extension-files", id, KEPT_SHA), KEPT_FILE);
      }
      return { a: a.token, b: b.token };
    }

    it("is forgotten when it is uninstalled, and only its own", async () => {
      const rig = given();
      const { call, out, cleanup } = rig;
      try {
        const tokens = await giveBoth(rig);
        await call("plugins:uninstall", "ext.a");
        await expect(call("fs:keptFolder", "ext.a", tokens.a)).resolves.toEqual({ error: "unknown" });
        await expect(call("net:hasOrigin", "ext.a", "http://nas:2283")).resolves.toBe(false);
        await expect(call("secrets:get", "ext.a", "token")).resolves.toBeNull();
        await expect(call("net:fileStatus", "ext.a", KEPT_SHA)).resolves.toBe("missing");
        await expect(call("net:fileStatus", "ext.b", KEPT_SHA)).resolves.toBe("ready");
        await expect(call("fs:keptFolder", "ext.b", tokens.b)).resolves.toEqual({ path: out });
        await expect(call("net:hasOrigin", "ext.b", "http://nas:2283")).resolves.toBe(true);
        await expect(call("secrets:get", "ext.b", "token")).resolves.toBe("secret-b");
      } finally {
        cleanup();
      }
    });

    it("is kept through an update, and when the uninstall fails", async () => {
      const rig = given();
      const { call, out, cleanup } = rig;
      try {
        const tokens = await giveBoth(rig);
        await call("plugins:install", "owner/a", "2.0.0");
        await call("plugins:settle-update", "ext.a", "keep");
        await expect(call("plugins:uninstall", "bad id")).rejects.toThrow("Bad extension id");
        await expect(call("fs:keptFolder", "ext.a", tokens.a)).resolves.toEqual({ path: out });
        await expect(call("net:hasOrigin", "ext.a", "http://nas:2283")).resolves.toBe(true);
        await expect(call("secrets:get", "ext.a", "token")).resolves.toBe("secret-a");
        await expect(call("net:fileStatus", "ext.a", KEPT_SHA)).resolves.toBe("ready");
      } finally {
        cleanup();
      }
    });
  });

  it("asks the update check for pre-releases on request", async () => {
    const fetchRemoteManifest = vi.fn(async () => null);
    const store = { fetchRemoteManifest } as Partial<Deps["store"]> as Deps["store"];
    const { handler } = entry("plugins:remote-manifest", { store });
    await handler(NO_EVENT, "owner/repo", { prerelease: 1 });
    await handler(NO_EVENT, "owner/repo");
    expect(fetchRemoteManifest.mock.calls).toEqual([
      ["owner/repo", { prerelease: true }],
      ["owner/repo", { prerelease: false }],
    ]);
  });
});

/**
 * The text of function `name` in `source` (main.cjs by default), up to the
 * closing brace at its own indent.
 */
function functionSource(name: string, source = MAIN): string {
  const head = new RegExp(`^([ \\t]*)(?:async )?function ${name}\\(`, "m").exec(source);
  expect(head, `${name} is defined`).not.toBeNull();
  const start = head!.index;
  const close = new RegExp(`\\r?\\n${head![1]}\\}\\r?\\n`).exec(source.slice(start));
  expect(close, `${name} ends at a brace on its own indent`).not.toBeNull();
  return source.slice(start, start + close!.index + close![0].length);
}

describe("extension download bounds", () => {
  // fetchWithTimeout stops its timer once headers arrive, so a body that
  // stalls afterwards would hang the awaiting install or update check for
  // good. An AbortSignal.timeout stays armed while the body is read.
  for (const [name, file] of [
    ["fetchManifestAt", "extension-store/releases.cjs"],
    ["fetchReleaseListLive", "extension-store/releases.cjs"],
    ["loadRegistryIndex", "extension-store/registry.cjs"],
    ["fetchBuffer", "extension-store/releases.cjs"],
    ["fetchTarballFiles", "extension-store/releases.cjs"],
  ]) {
    it(`${name} bounds the body read`, () => {
      const source = functionSource(name, read(file));
      expect(source).toMatch(/AbortSignal\.timeout\(/);
      expect(source).not.toMatch(/fetchWithTimeout\s*\(/);
    });
  }
});

describe("extension install and search wiring", () => {
  it("validates the repo before the ban gate and any fetch", () => {
    const source = functionSource("installPlugin", read("extension-store/install.cjs"));
    const valid = source.indexOf("validRepo(");
    expect(valid).toBeGreaterThanOrEqual(0);
    expect(valid).toBeLessThan(source.indexOf("bannedReason("));
    expect(valid).toBeLessThan(source.indexOf("fetchTrustList("));
  });

  it("serves the store vocabulary from the cached registry index", async () => {
    const source = functionSource("storeVocabulary", read("extension-store/registry.cjs"));
    expect(source).toMatch(/await fetchRegistryIndex\(false\)/);
    expect(source).toMatch(/registryIndexCache \? registryIndexCache\.vocabulary : null/);
    const storeVocabulary = vi.fn(async () => ({ topics: [] }));
    const store = { storeVocabulary } as Partial<Deps["store"]> as Deps["store"];
    const { privileged, handler } = entry("plugins:store-vocabulary", { store });
    expect(privileged).toBe(false);
    expect(await handler(NO_EVENT)).toEqual({ topics: [] });
    expect(PRELOAD).toMatch(/vocabulary: \(\) => ipcRenderer\.invoke\("plugins:store-vocabulary"\)/);
  });
});

describe("in-app updater", () => {
  const source = () => functionSource("installRelease");

  it("installs only Safelight's own releases", () => {
    expect(source()).toMatch(/if \(repo !== SAFELIGHT_REPO\) throw /);
  });

  it("refuses where this copy can't install itself", () => {
    expect(source()).toMatch(/const method = selfInstallMethod\(updateHost\(\)\);\s*if \(!method\) throw /);
  });

  it("refuses a release with no published checksum before downloading", () => {
    const s = source();
    expect(s).toMatch(/const expected = sha256Digest\(asset\.digest\);\s*if \(!expected\) throw new Error\(say\("update\.noChecksum"\)\)/);
    expect(s.indexOf("sha256Digest(")).toBeLessThan(s.indexOf("browser_download_url"));
  });

  it("streams the download through the checksum before running it", () => {
    const s = source();
    expect(s).not.toMatch(/arrayBuffer\(/);
    const check = s.indexOf("await downloadVerified(");
    expect(check).toBeGreaterThanOrEqual(0);
    expect(check).toBeLessThan(s.indexOf("launchDownloaded("));
  });

  // Ubuntu's App Center is a snap with a private /tmp, so it can't open a
  // package saved to temp.
  it("saves the download under Downloads, not temp", () => {
    expect(source()).toMatch(/app\.getPath\("downloads"\)/);
    expect(source()).not.toMatch(/app\.getPath\("temp"\)/);
  });

  it("quits only once launchDownloaded has seen the installer start", () => {
    expect(source()).toMatch(/await launchDownloaded\(/);
    expect(source()).not.toMatch(/^\s*(?:setTimeout\(\(\) => )?app\.quit\(\)/m);
    expect(source()).not.toMatch(/spawn\(/);
  });

  it("bounds the release metadata fetch", () => {
    expect(source()).toMatch(
      /releases\/tags\/\$\{encodeURIComponent\(tag\)\}`,\s*\{[^}]*\},\s*signal: AbortSignal\.timeout\(30_000\)/,
    );
  });

  it("clears earlier downloads before saving the new one", () => {
    const s = source();
    const clear = s.indexOf("await emptyDir(dir)");
    expect(clear).toBeGreaterThanOrEqual(0);
    expect(clear).toBeLessThan(s.indexOf("await downloadVerified("));
  });

  it("runs one install at a time", async () => {
    expect(MAIN).toMatch(/const installReleaseOnce = oneAtATime\(installRelease\);/);
    expect(MAIN).toMatch(/ipcChannels\(\{[^}]*\binstallReleaseOnce,/);
    const installReleaseOnce = vi.fn(async () => {});
    const { privileged, handler } = entry("updates:install", { installReleaseOnce });
    expect(privileged).toBe(true);
    await handler(NO_EVENT, "anthonyreimche/SafeLight", 3);
    expect(installReleaseOnce.mock.calls).toEqual([["anthonyreimche/SafeLight", "3"]]);
  });

  it("tells the banner what this copy supports", () => {
    const updateHost = vi.fn(() => ({ platform: "win32", execPath: "C:\\Safelight\\Safelight.exe", env: {}, osRelease: "" }));
    const { privileged, handler } = entry("updates:support", { updateHost });
    expect(privileged).toBe(true);
    handler(NO_EVENT, ["Safelight-Setup.exe"]);
    expect(updateHost).toHaveBeenCalledTimes(1);
    expect(PRELOAD).toMatch(/support: \(assetNames\) =>/);
  });
});

// Without an application menu macOS loses Cmd+Q and the Edit shortcuts
// (copy and paste in text fields).
describe("application menu", () => {
  it("keeps the standard app, edit and window menus on macOS only", () => {
    expect(MAIN).toMatch(/process\.platform === "darwin"\s*\?\s*Menu\.buildFromTemplate\(macMenu\(app\.name\)\)\s*:\s*null/);
    expect(MAIN).toMatch(/app\.whenReady\(\)\.then\(async \(\) => \{\s*cacheWorkingBackend\(\);\s*setMenu\(\);/);
    expect(MAIN).not.toMatch(/Menu\.setApplicationMenu\(null\)/);
  });

  it("is built again when the language changes", () => {
    expect(MAIN).toMatch(/if \(languageSetting\.choose\(setting\)\) setMenu\(\);/);
  });
});

// A prompt can come before any window, so the kept setting is what main speaks
// from the start; the window only reports a change of it.
describe("the main process's language", () => {
  it("is the kept setting from the start, and the window's once it reports", () => {
    expect(MAIN).toMatch(/speak\(languageSetting\.language\);/);
    expect(MAIN.indexOf("speak(languageSetting.language)")).toBeLessThan(MAIN.indexOf("app.whenReady()"));
    expect(MAIN).toMatch(/^    chooseLanguage,$/m);
  });
});

// A photo or folder opened from the OS reaches the first instance three ways:
// its own command line, a second launch's, and macOS's open-file (which can fire
// before ready). The renderer pulls what is waiting, so a path that arrived
// before it subscribed is not lost.
describe("opening paths from the OS", () => {
  it("reads the command line of the first launch and of a second one", () => {
    expect(MAIN).toMatch(/queueOsOpen\(argvPaths\(process\.argv, \{ defaultApp: process\.defaultApp, cwd: process\.cwd\(\) \}\)\)/);
    expect(MAIN).toMatch(
      /app\.on\("second-instance", \(_e, argv, workingDirectory\) => \{\s*queueOsOpen\(argvPaths\(argv, \{ defaultApp: process\.defaultApp, cwd: workingDirectory \}\)\);/,
    );
  });

  it("brings the main window forward on a second launch, not a pop-out", () => {
    expect(MAIN).toMatch(/app\.on\("second-instance"[^]*?appWindows\.focusMain\(\);\s*\}\);/);
  });

  it("listens for open-file from the first line of the lock branch, ahead of ready", () => {
    expect(MAIN).toMatch(/app\.on\("open-file", \(event, filePath\) => \{\s*event\.preventDefault\(\);\s*queueOsOpen\(\[filePath\]\);/);
    expect(MAIN.indexOf('app.on("open-file"')).toBeLessThan(MAIN.indexOf("app.whenReady()"));
  });

  it("hands the waiting target over once, through the guarded channel", () => {
    expect(privilegedChannels()).toContain("os-open:take");
    expect(registrations(PRELOAD, "ipcRenderer\\s*\\.\\s*invoke").map(channelOf)).toContain("os-open:take");
    expect(MAIN).toMatch(/function takeOsOpen\(\) \{\s*const target = pendingOsOpen;\s*pendingOsOpen = null;\s*return target;/);
    const takeOsOpen = vi.fn(() => ({ folder: "/photos" }));
    expect(entry("os-open:take", { takeOsOpen }).handler(NO_EVENT)).toEqual({ folder: "/photos" });
  });

  it("tells the windows when another target arrives, over a channel the public bridge does not carry", () => {
    expect(MAIN).toMatch(/webContents\.send\("os-open:request"\)/);
    const privilegedSurface = PRELOAD.slice(0, PRELOAD.indexOf("contextBridge.exposeInMainWorld"));
    const publicSurface = PRELOAD.slice(PRELOAD.indexOf("contextBridge.exposeInMainWorld"));
    expect(privilegedSurface).toContain('"os-open:request"');
    expect(publicSurface).not.toContain("os-open");
  });

  // A relaunch after a GPU fallback is not a second request to open the file.
  it("relaunches without the paths the OS asked to open", () => {
    expect(MAIN).toMatch(/const relaunchArgv = \(\) => withoutPaths\(process\.argv, \{ defaultApp: process\.defaultApp \}\);/);
    expect(MAIN).toMatch(/relaunchOptions\(relaunchArgv\(\), appEnv\(\), rung\)/);
    expect(MAIN).toMatch(/app\.relaunch\(relaunchWith\(rung\)\);/);
    expect(MAIN).not.toMatch(/relaunchArgs\(process\.argv/);
  });

  // The stat that resolves a request is async; the later request must win.
  it("takes a request's place in line before it waits on the disk", () => {
    expect(MAIN).toMatch(/const landOsOpen = createRequestOrder\(\);/);
    expect(MAIN).toMatch(/const lands = landOsOpen\(\);\s*const target = await openTargetFor\(paths\);\s*if \(!target \|\| !lands\(\)\) return;/);
  });

  it("ships the helper", () => {
    const pkg = JSON.parse(readFileSync(join(HERE, "..", "package.json"), "utf8"));
    expect(pkg.build.files).toContain("electron/os-open.cjs");
  });
});

// Under software rendering or a Wayland session Chromium may never paint a
// hidden window, so ready-to-show alone left Safelight with no window at all.
describe("window reveal", () => {
  it("shows every window through revealWhenReady, never on ready-to-show alone", () => {
    expect(MAIN).not.toMatch(/\.once\("ready-to-show"/);
    expect(MAIN).toMatch(/revealWhenReady\(win, \(\) => \{/);
    expect(read("app-windows.cjs")).toMatch(/revealWhenReady\(win, \(\) => win\.show\(\)\)/);
  });
});

// A page that window.opens the app's index holds the new window's object and
// can claim its privileged bridge before the window's own bundle does, so the
// pop-outs come from the main process, asked for by core alone.
describe("app pop-out windows", () => {
  const CHANNELS = ["window:openApp", "window:closeApp", "window:focusMain"];

  it("lets nothing open a window with the preload through window.open", () => {
    expect(MAIN).not.toMatch(/overrideBrowserWindowOptions/);
    expect(MAIN).not.toMatch(/action:\s*["']allow["']/);
    expect(MAIN).not.toMatch(/did-create-window/);
  });

  it("opens, closes and focuses through guarded channels only core is handed", () => {
    expect(privilegedChannels()).toEqual(expect.arrayContaining(CHANNELS));
    const privilegedSurface = PRELOAD.slice(0, PRELOAD.indexOf("contextBridge.exposeInMainWorld"));
    const publicSurface = PRELOAD.slice(PRELOAD.indexOf("contextBridge.exposeInMainWorld"));
    expect(registrations(privilegedSurface, "ipcRenderer\\s*\\.\\s*invoke").map(channelOf)).toEqual(
      expect.arrayContaining(CHANNELS),
    );
    for (const channel of CHANNELS) expect(publicSurface).not.toContain(channel);
  });

  it("hands each request to the main process's window registry", () => {
    const appWindows = { open: vi.fn(), close: vi.fn(), focusMain: vi.fn() };
    entry("window:openApp", { appWindows }).handler(NO_EVENT, "module", "library");
    entry("window:closeApp", { appWindows }).handler(NO_EVENT, "devtools", null);
    entry("window:focusMain", { appWindows }).handler(NO_EVENT);
    expect(appWindows.open.mock.calls).toEqual([[{ kind: "module", module: "library" }]]);
    expect(appWindows.close.mock.calls).toEqual([[{ kind: "devtools", module: null }]]);
    expect(appWindows.focusMain).toHaveBeenCalledOnce();
    expect(MAIN).toMatch(/ipcChannels\(\{[^}]*\bappWindows,/);
  });

  it("ties the pop-outs to the main window", () => {
    expect(functionSource("createWindow")).toMatch(/appWindows\.setMain\(win\);/);
  });
});

// `slu` starts the app with --engine for export and preview (engine-mode.cjs).
// Nothing of the app's own start may run first: it reads and writes the app's
// userData (the backend cache among it) and takes the single-instance lock.
describe("engine mode branch", () => {
  const BRANCH = 'if (process.argv.includes("--engine")) {\n  require("./engine-mode.cjs").run();\n  return;\n}';

  it("hands over to engine-mode.cjs before anything else runs", () => {
    const at = MAIN.indexOf(BRANCH);
    expect(at).toBeGreaterThan(0);
    expect(MAIN.slice(0, at).replace(/^\/\/.*$/gm, "").trim()).toBe("");
    for (const later of ['require("electron")', "getPath(", "installMainErrorHandlers(", "requestSingleInstanceLock(", "readCache()"]) {
      expect(MAIN.indexOf(later)).toBeGreaterThan(at);
    }
  });

  it("ships engine mode and everything it requires", () => {
    const pkg = JSON.parse(readFileSync(join(HERE, "..", "package.json"), "utf8")) as { build: { files: string[] } };
    const engine = [...localRequires("engine-mode.cjs")].map((file) => `electron/${file}`);
    expect(engine).toContain("electron/chromium-switches.cjs");
    expect(engine.filter((file) => !isPacked(pkg.build.files, file))).toEqual([]);
  });
});

describe("main process error handling", () => {
  it("installs the rejection handler before anything else runs, and catches a failed startup", () => {
    expect(MAIN).toMatch(/installMainErrorHandlers\(process, crashLog, console\.error\);/);
    expect(MAIN).toMatch(/app\.whenReady\(\)\.then\(async \(\) => \{[\s\S]*?\}\)\.catch\(\(e\) => \{[\s\S]*?dialog\.showErrorBox\([\s\S]*?app\.quit\(\);/);
  });
});

describe("program channels", () => {
  const privilegedSurface = PRELOAD.slice(0, PRELOAD.indexOf("contextBridge.exposeInMainWorld"));
  const publicSurface = PRELOAD.slice(PRELOAD.indexOf("contextBridge.exposeInMainWorld"));

  it("answers only the app's own document, and is handed out on the privileged bridge alone", () => {
    const channels = [
      "programs:pick",
      "programs:locate",
      "programs:list",
      "programs:forget",
      "programs:run",
      "programs:open",
      "programs:cancel",
    ];
    const handedOut = registrations(privilegedSurface, "ipcRenderer\s*\.\s*invoke").map(channelOf);
    for (const channel of channels) {
      expect(privilegedChannels()).toContain(channel);
      expect(handedOut).toContain(channel);
    }
  });

  it("listens for a program's output on the privileged surface only", () => {
    expect(privilegedSurface).toMatch(/ipcRenderer\.on\("programs:output"/);
    expect(publicSurface).not.toMatch(/programs:/);
  });

  it("stops what is running as the app quits, and as the engine stops", () => {
    expect(MAIN).toMatch(/onShutdown: \(stop\) => void shutdownHooks\.push\(stop\)/);
    expect(MAIN).toMatch(/app\.on\("will-quit", async \(event\) => \{\s*for \(const stop of shutdownHooks\) stop\(\);/);
    const engine = read("engine-mode.cjs");
    expect(engine).toMatch(/stopping = true;\s*for \(const hook of shutdownHooks\) hook\(\);/);
    expect(engine).toMatch(/onShutdown: \(hook\) => void shutdownHooks\.push\(hook\)/);
  });
});

// Safelight 3.1 and earlier started an AppImage update from the temp folder,
// so the copy the user launches stayed old (#400).
describe("outdated launcher", () => {
  it("is found before Electron loads, while the copy that started this one may still run", () => {
    const found = MAIN.indexOf("const outdated = findOutdatedLauncher();");
    expect(found).toBeGreaterThan(-1);
    expect(found).toBeLessThan(MAIN.indexOf('require("electron")'));
  });

  it("restarts and updates from the copy this one replaced", () => {
    expect(MAIN).toMatch(/replaceWith\(process\.env\.APPIMAGE, outdated\.file\)\.then\(\s*\(\) => \{\s*appImagePath = outdated\.file;/);
    expect(MAIN).toMatch(/const relaunchWith = \(rung\) => relaunchOptions\(relaunchArgv\(\), appEnv\(\), rung\);/);
    expect(MAIN).toMatch(/execPath: process\.execPath,\s*env: appEnv\(\),/);
  });

  it("updates the installed package that started this one, and names its version (#458)", () => {
    expect(MAIN).toMatch(/const outdatedPackage = outdated\?\.kind === "package" \? outdated\.version : null;/);
    expect(MAIN).toMatch(/startedByPackage: outdatedPackage !== null,/);
    expect(MAIN).toMatch(/ipcChannels\(\{[^}]*\boutdatedPackage,/);
    const { privileged, handler } = entry("updates:outdated-package", { outdatedPackage: "3.1.0" });
    expect(privileged).toBe(true);
    expect(handler(NO_EVENT)).toBe("3.1.0");
    expect(PRELOAD).toMatch(/outdatedPackage: \(\) => ipcRenderer\.invoke\("updates:outdated-package"\)/);
  });
});

describe("a copy from the Microsoft Store", () => {
  // Data written to AppData first would be deleted with the app.
  it("has its data folder before anything asks where that is", () => {
    const set = MAIN.indexOf('require("./store-copy.cjs").useStoreDataFolder(app, process);');
    expect(set).toBeGreaterThan(0);
    expect(MAIN.indexOf('getPath("userData")')).toBeGreaterThan(set);
  });

  it("tells the updater the Store updates it", () => {
    expect(MAIN).toMatch(/windowsStore: process\.windowsStore === true,/);
  });
});

// Electron denies whatever this handler doesn't grant: with "fullscreen" left
// out, F and a slideshow's full screen did nothing (#439).
describe("permissions the app's pages are granted", () => {
  const granted = () => {
    const list = /const ALLOWED_PERMISSIONS = new Set\(\[([\s\S]*?)\]\);/.exec(MAIN)?.[1] ?? "";
    return [...list.replace(/\/\/.*$/gm, "").matchAll(/"([^"]+)"/g)].map((m) => m[1]).sort();
  };

  it("are the file, clipboard, storage and full-screen ones, and keeping the display on", () => {
    expect(granted()).toEqual([
      "clipboard-sanitized-write",
      "file-system-access",
      "fileSystem",
      "fullscreen",
      "persistent-storage",
      "screen-wake-lock",
    ]);
  });
});
