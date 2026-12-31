// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Packages the Mac disk images into release/. Run `npm run build` and `npm run icon` first.
//
//   node build-scripts/package-mac.mjs
//
// With the five secrets below, the app is signed with Apple's certificate and notarized,
// and opens like any other. With none, it is only sealed ("ad hoc"): macOS still warns the
// first time. Some but not all stops the build. How to get them: .github/AUTOMATION.md.

import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));

export const SECRETS = [
  "MAC_CSC_LINK",
  "MAC_CSC_KEY_PASSWORD",
  "APPLE_API_KEY",
  "APPLE_API_KEY_ID",
  "APPLE_API_ISSUER",
];

/** Whether `env` has what signing and notarizing need. Throws when it has only part of it:
 *  a signed app that isn't notarized is still blocked, so it must not pass for a finished one. */
export function hasCertificate(env) {
  const missing = SECRETS.filter((name) => !env[name]?.trim());
  if (missing.length === SECRETS.length) return false;
  if (missing.length > 0) {
    throw new Error(`Signing the Mac app needs all of its secrets. Missing: ${missing.join(", ")}.`);
  }
  return true;
}

/** electron-builder's environment. `keyFile` holds the notary key, which Apple's tool only
 *  takes as a file; null builds without a certificate. */
export function builderEnv(env, keyFile) {
  const { MAC_CSC_LINK, MAC_CSC_KEY_PASSWORD, APPLE_API_KEY, APPLE_API_KEY_ID, APPLE_API_ISSUER, ...rest } = env;
  // "false" makes electron-builder skip signing even when it was given a certificate.
  delete rest.CSC_IDENTITY_AUTO_DISCOVERY;
  if (keyFile === null) return { ...rest, CSC_IDENTITY_AUTO_DISCOVERY: "false" };
  return {
    ...rest,
    CSC_LINK: MAC_CSC_LINK,
    CSC_KEY_PASSWORD: MAC_CSC_KEY_PASSWORD,
    APPLE_API_KEY: keyFile,
    APPLE_API_KEY_ID,
    APPLE_API_ISSUER,
  };
}

/** Without a certificate, identity "-" seals the app. Left unsealed, macOS calls a
 *  downloaded copy damaged and offers no way to open it. */
export function builderArgs(signed) {
  return ["--mac", "--publish", "never", signed ? "-c.mac.forceCodeSigning=true" : "-c.mac.identity=-"];
}

/** The commands that have to pass before `app` may be released. */
export function checks(app, signed) {
  const seal = ["codesign", "--verify", "--deep", "--strict", app];
  if (!signed) return [seal];
  return [seal, ["xcrun", "stapler", "validate", app], ["spctl", "--assess", "--type", "execute", "--verbose", app]];
}

function main() {
  const signed = hasCertificate(process.env);
  console.log(signed ? "Signing and notarizing the Mac app." : "No Apple certificate: the Mac app is sealed, not signed.");
  const run = ([command, ...args], env = process.env) =>
    execFileSync(command, args, { cwd: ROOT, env, stdio: "inherit" });

  const temp = mkdtempSync(path.join(tmpdir(), "safelight-notary-"));
  try {
    const keyFile = signed ? path.join(temp, "key.p8") : null;
    if (keyFile) writeFileSync(keyFile, process.env.APPLE_API_KEY, { mode: 0o600 });
    run(["npx", "--no-install", "electron-builder", ...builderArgs(signed)], builderEnv(process.env, keyFile));
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }

  const release = path.join(ROOT, "release");
  const apps = readdirSync(release)
    .filter((name) => /^mac(-|$)/.test(name))
    .map((name) => path.join(release, name, "Safelight.app"));
  if (apps.length === 0) throw new Error("electron-builder left no Mac app in release/ to check.");
  for (const app of apps) {
    for (const command of checks(app, signed)) run(command);
    console.log(`Checked ${path.relative(ROOT, app)}`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
