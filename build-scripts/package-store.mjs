// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Packages Safelight for the Microsoft Store into release/, as an .appx the Store signs.
// Run `npm run build` and `npm run icon` first.
//
//   node build-scripts/package-store.mjs            (skips until package.json has the identity)
//   node build-scripts/package-store.mjs --trial    (a made-up identity, to try on this PC)
//
// The identity is Partner Center's, in package.json under build.appx: .github/AUTOMATION.md.

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const IDENTITY = ["identityName", "publisher", "publisherDisplayName"];

export const TRIAL = {
  identityName: "Safelight.Trial",
  publisher: "CN=Safelight Trial",
  publisherDisplayName: "Safelight trial",
};

/** The three values Partner Center gives a reserved name, or null before there is one. */
export function storeIdentity(appx) {
  const missing = IDENTITY.filter((name) => !appx[name]);
  if (missing.length === IDENTITY.length) return null;
  if (missing.length > 0) throw new Error(`package.json's build.appx has no ${missing.join(" or ")}.`);
  return Object.fromEntries(IDENTITY.map((name) => [name, appx[name]]));
}

export function builderArgs(identity) {
  const settings = Object.entries(identity).map(([name, value]) => `-c.appx.${name}=${value}`);
  return ["--win", "appx", "--x64", "--publish", "never", ...settings];
}

function main() {
  const { build } = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  const identity = process.argv.includes("--trial") ? TRIAL : storeIdentity(build.appx);
  if (!identity) {
    console.log("No Microsoft Store identity in package.json yet: no Store package made.");
    return;
  }
  const cli = fileURLToPath(new URL("../node_modules/electron-builder/cli.js", import.meta.url));
  execFileSync(process.execPath, [cli, ...builderArgs(identity)], { cwd: ROOT, stdio: "inherit" });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
