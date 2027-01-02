// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Packages Safelight for Windows and Linux on ARM64 into release/. Run `npm run build` and
// `npm run icon` first. The Flatpak can only be made on an ARM64 computer.
//
//   node build-scripts/package-arm64.mjs              (this system's installers)
//   node build-scripts/package-arm64.mjs --unpacked   (only the app's folder, to try it)
//
// Safelight 3.2.7 and older update to the first .exe, .deb or .rpm on a release, which GitHub
// lists by name. The names below sort after the x64 ones, so those versions keep getting a
// file that runs.

import { execFileSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));

const SYSTEMS = {
  win32: {
    flag: "--win",
    targets: ["nsis"],
    names: { nsis: "Safelight Setup arm64 ${version}.${ext}" },
  },
  linux: {
    flag: "--linux",
    targets: ["AppImage", "deb", "rpm", "flatpak"],
    names: { appImage: "Safelight-${version}-arm64.${ext}", rpm: "safelight-arm64-${version}.${ext}" },
  },
};

export function builderArgs(platform, unpacked = false) {
  const system = SYSTEMS[platform];
  if (!system) throw new Error(`No ARM64 package for ${platform} here: a Mac's are made by package-mac.mjs.`);
  const names = Object.entries(system.names).map(([target, name]) => `-c.${target}.artifactName=${name}`);
  const made = unpacked ? ["dir"] : system.targets;
  return [system.flag, ...made, "--arm64", "--publish", "never", ...(unpacked ? [] : names)];
}

function main() {
  const cli = fileURLToPath(new URL("../node_modules/electron-builder/cli.js", import.meta.url));
  const args = builderArgs(process.platform, process.argv.includes("--unpacked"));
  execFileSync(process.execPath, [cli, ...args], {
    cwd: ROOT,
    // No Windows certificate: the installer is unsigned.
    env: { ...process.env, CSC_IDENTITY_AUTO_DISCOVERY: "false" },
    stdio: "inherit",
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
