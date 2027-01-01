// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Moves the Arch package, safelight-bin in the Arch User Repository (AUR), to a release.
//
//   node build-scripts/publish-aur.mjs vX.Y.Z             publishes it
//   node build-scripts/publish-aur.mjs vX.Y.Z --dry-run   prints the files and sends nothing
//
// build-scripts/aur holds the package. Its version and checksum are set for the copy that is
// sent, so the ones in this repository may be older. Without the AUR_SSH_KEY secret nothing is
// sent. How to get it: .github/AUTOMATION.md.

import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const REPO = "anthonyreimche/SafeLight";
const AUR = "ssh://aur@aur.archlinux.org/safelight-bin.git";
/** Its fingerprint, SHA256:RFzBCUItH9LZS0cKB5UE6ceAYhBD5C8GeOBip8Z11+4, is on the AUR's home page. */
const AUR_HOST_KEY = "aur.archlinux.org ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIEuBKrPzbawxA/k2g6NcyV5jmqwJ2s+zpgZGZ7tpLIcN";
const FILES = ["PKGBUILD", ".SRCINFO", "LICENSE", "REUSE.toml"];

const fieldOf = (source, name) => new RegExp(`^\\s*${name} ?= ?(\\S+)$`, "m").exec(source ?? "")?.[1];

/** The version and checksum of the Arch file in a GitHub release. */
export function releasedPackage(release) {
  const version = /^v(\d+\.\d+\.\d+)$/.exec(release.tag_name)?.[1];
  if (!version) throw new Error(`${release.tag_name} isn't a full release's tag.`);
  if (release.prerelease || release.draft) {
    throw new Error(`${release.tag_name} is still a ${release.draft ? "draft" : "pre-release"}.`);
  }
  const name = `safelight-${version}.pacman`;
  const asset = release.assets.find((a) => a.name === name);
  if (!asset) throw new Error(`${release.tag_name} has no ${name}.`);
  const sha256 = /^sha256:([0-9a-f]{64})$/.exec(asset.digest ?? "")?.[1];
  if (!sha256) throw new Error(`GitHub has no checksum for ${name}.`);
  return { version, sha256 };
}

/** A PKGBUILD or .SRCINFO for `version`. */
export function withRelease(source, { version, sha256, pkgrel }) {
  const old = fieldOf(source, "pkgver");
  return source
    .split("\n")
    .map((line) => {
      if (/^\s*(pkgver|provides|noextract|source) ?=/.test(line)) return line.replaceAll(old, version);
      if (/^\s*pkgrel ?=/.test(line)) return line.replace(/\d+$/, String(pkgrel));
      if (/^\s*sha256sums ?=/.test(line)) return line.replace(/[0-9a-f]{64}/, sha256);
      return line;
    })
    .join("\n");
}

const isOlder = (a, b) => a.localeCompare(b, "en", { numeric: true }) < 0;

/** The files to send, by name, given what the AUR has; null when it has them already or has a
 *  later version. A change to the package alone counts pkgrel up, or nobody would be offered it. */
export function packageUpdate(files, published, release) {
  const has = fieldOf(published.PKGBUILD, "pkgver");
  if (has && isOlder(release.version, has)) return null;
  const at = (pkgrel) =>
    Object.fromEntries(
      Object.entries(files).map(([name, source]) => [
        name,
        name === "PKGBUILD" || name === ".SRCINFO" ? withRelease(source, { ...release, pkgrel }) : source,
      ]),
    );
  if (has !== release.version) return at(1);
  const pkgrel = Number(fieldOf(published.PKGBUILD, "pkgrel"));
  const same = at(pkgrel);
  return Object.keys(files).every((name) => same[name] === published[name]) ? null : at(pkgrel + 1);
}

const read = (dir) =>
  Object.fromEntries(
    FILES.filter((name) => existsSync(path.join(dir, name))).map((name) => [
      name,
      readFileSync(path.join(dir, name), "utf8").replace(/\r\n/g, "\n"),
    ]),
  );

async function main([tag, option]) {
  if (!tag) throw new Error("Usage: node build-scripts/publish-aur.mjs vX.Y.Z [--dry-run]");
  const dryRun = option === "--dry-run";
  const key = process.env.AUR_SSH_KEY?.trim();
  if (!key && !dryRun) {
    console.log("No AUR_SSH_KEY: the Arch package stays as it is.");
    return;
  }

  const answer = await fetch(`https://api.github.com/repos/${REPO}/releases/tags/${encodeURIComponent(tag)}`, {
    headers: {
      Accept: "application/vnd.github+json",
      ...(process.env.GITHUB_TOKEN && { Authorization: `Bearer ${process.env.GITHUB_TOKEN}` }),
    },
  });
  if (!answer.ok) throw new Error(`GitHub answered ${answer.status} for release ${tag}.`);
  const release = releasedPackage(await answer.json());
  const files = read(path.join(ROOT, "build-scripts", "aur"));

  if (dryRun) {
    for (const [name, source] of Object.entries(packageUpdate(files, {}, release))) console.log(`── ${name}\n${source}`);
    return;
  }

  const temp = mkdtempSync(path.join(tmpdir(), "safelight-aur-"));
  try {
    const keyFile = path.join(temp, "key");
    const hosts = path.join(temp, "hosts");
    const clone = path.join(temp, "safelight-bin");
    writeFileSync(keyFile, `${key}\n`, { mode: 0o600 });
    writeFileSync(hosts, `${AUR_HOST_KEY}\n`);
    const env = {
      ...process.env,
      GIT_SSH_COMMAND: `ssh -i "${keyFile}" -o IdentitiesOnly=yes -o StrictHostKeyChecking=yes -o UserKnownHostsFile="${hosts}"`,
    };
    const git = (...args) => execFileSync("git", args, { cwd: existsSync(clone) ? clone : temp, env, stdio: "inherit" });

    git("-c", "init.defaultBranch=master", "clone", AUR, clone);
    const update = packageUpdate(files, read(clone), release);
    if (!update) {
      console.log(`The Arch package already has v${release.version} or later.`);
      return;
    }
    for (const [name, source] of Object.entries(update)) writeFileSync(path.join(clone, name), source);
    const [, name, email] = /^(.+) <(.+)>$/.exec(JSON.parse(readFileSync(path.join(ROOT, "package.json"), "utf8")).author);
    git("add", ...Object.keys(update));
    git("-c", `user.name=${name}`, "-c", `user.email=${email}`, "commit", "-m", `Safelight ${release.version}-${fieldOf(update.PKGBUILD, "pkgrel")}`);
    git("push", "origin", "HEAD:master");
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main(process.argv.slice(2));
