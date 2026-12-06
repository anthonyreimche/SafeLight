// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Installing an extension whose id only differs in case from an installed one
// must not land on top of it: Windows and macOS folder names fold case.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createInstaller } from "./install.cjs";

let root: string;
let pluginsDir: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "safelight-install-"));
  pluginsDir = path.join(root, "plugins");
  fs.mkdirSync(pluginsDir);
});

afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

type Trust = { repos: string[]; owners: string[]; reason: Record<string, string>; unchecked?: boolean };

function installerFor(id: string, trust: Trust = { repos: [], owners: [], reason: {} }) {
  const manifest = { id, name: "Thing", version: "1.0.0", main: "index.js" };
  const files = [
    { name: "safelight.json", data: Buffer.from(JSON.stringify(manifest)) },
    { name: "index.js", data: Buffer.from("export {};") },
  ];
  return createInstaller({
    pluginsDir: () => pluginsDir,
    pluginWorkDir: () => path.join(root, "work"),
    appVersion: () => "3.0.0",
    fetchTrustList: async () => trust,
    registryVersionsFor: async () => undefined,
    releases: {
      fetchTarballFiles: async () => files,
      fetchBuffer: async () => Buffer.alloc(0),
      releaseLists: { get: async () => [] },
    },
  } as never);
}

describe("installPlugin id case", () => {
  it("refuses an id that only differs in case from an installed folder", async () => {
    fs.mkdirSync(path.join(pluginsDir, "Acme.Tool"));
    await expect(installerFor("acme.tool").installPlugin("o/r#main")).rejects.toThrow(
      /Acme\.Tool/,
    );
    expect(fs.readdirSync(pluginsDir)).toEqual(["Acme.Tool"]);
  });

  it("still installs over the same id", async () => {
    fs.mkdirSync(path.join(pluginsDir, "acme.tool"));
    const manifest = await installerFor("acme.tool").installPlugin("o/r#main");
    expect(manifest.id).toBe("acme.tool");
  });

  it("installs when the plugins folder does not exist yet", async () => {
    fs.rmSync(pluginsDir, { recursive: true });
    const manifest = await installerFor("acme.tool").installPlugin("o/r#main");
    expect(manifest.id).toBe("acme.tool");
  });
});

describe("uninstallPlugin", () => {
  it("also removes an update still waiting to be settled", async () => {
    const installer = installerFor("acme.tool");
    await installer.installPlugin("o/r#main");
    await installer.installPlugin("o/r#main");
    expect(fs.existsSync(path.join(root, "work", "acme.tool", "prev"))).toBe(true);
    await installer.uninstallPlugin("acme.tool");
    expect(fs.existsSync(path.join(pluginsDir, "acme.tool"))).toBe(false);
    expect(fs.existsSync(path.join(root, "work", "acme.tool"))).toBe(false);
  });

  it("refuses a bad id", async () => {
    await expect(installerFor("acme.tool").uninstallPlugin("../x")).rejects.toThrow(
      "Bad extension id",
    );
  });
});

// The GUI installs several extensions at once; only the move into plugins/ is
// exclusive, the downloads must overlap.
describe("installPlugin locking", () => {
  const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

  function slowInstaller(log: string[], underLock: <T>(fn: () => Promise<T>) => Promise<T>) {
    return createInstaller({
      pluginsDir: () => pluginsDir,
      pluginWorkDir: () => path.join(root, "work"),
      appVersion: () => "3.0.0",
      fetchTrustList: async () => ({ repos: [], owners: [], reason: {} }),
      registryVersionsFor: async () => undefined,
      underLock,
      releases: {
        fetchTarballFiles: async (_owner: string, repo: string) => {
          log.push(`download ${repo}`);
          await delay(60);
          log.push(`downloaded ${repo}`);
          const manifest = { id: repo, name: "Thing", version: "1.0.0", main: "index.js" };
          return [
            { name: "safelight.json", data: Buffer.from(JSON.stringify(manifest)) },
            { name: "index.js", data: Buffer.from("export {};") },
          ];
        },
        fetchBuffer: async () => Buffer.alloc(0),
        releaseLists: { get: async () => [] },
      },
    } as never);
  }

  function exclusiveLock(log: string[]) {
    let held = false;
    return async <T>(fn: () => Promise<T>): Promise<T> => {
      while (held) await delay(1);
      held = true;
      log.push("lock");
      try {
        return await fn();
      } finally {
        log.push("unlock");
        held = false;
      }
    };
  }

  it("overlaps the downloads of concurrent installs", async () => {
    const log: string[] = [];
    const installer = slowInstaller(log, exclusiveLock(log));
    await Promise.all([installer.installPlugin("o/one#main"), installer.installPlugin("o/two#main")]);
    expect(log.indexOf("downloaded one")).toBeGreaterThan(log.indexOf("download two"));
    expect(log.indexOf("downloaded two")).toBeGreaterThan(log.indexOf("download one"));
    expect(log.slice(0, 2).sort()).toEqual(["download one", "download two"]);
  });

  it("holds the lock only for the move into plugins/", async () => {
    const log: string[] = [];
    await slowInstaller(log, exclusiveLock(log)).installPlugin("o/one#main");
    expect(log).toEqual(["download one", "downloaded one", "lock", "unlock"]);
    expect(fs.existsSync(path.join(pluginsDir, "one", "safelight.json"))).toBe(true);
  });

  it("keeps the swaps exclusive", async () => {
    const log: string[] = [];
    const installer = slowInstaller(log, exclusiveLock(log));
    await Promise.all([installer.installPlugin("o/one#main"), installer.installPlugin("o/two#main")]);
    const locks = log.filter((entry) => entry === "lock" || entry === "unlock");
    expect(locks).toEqual(["lock", "unlock", "lock", "unlock"]);
  });

  it("holds the lock for settle and uninstall", async () => {
    const log: string[] = [];
    const installer = slowInstaller(log, exclusiveLock(log));
    await installer.installPlugin("o/one#main");
    log.length = 0;
    await installer.settleUpdate("one", "keep");
    await installer.uninstallPlugin("one");
    expect(log).toEqual(["lock", "unlock", "lock", "unlock"]);
  });
});

// A first launch that can't reach the trust registry has no blocklist at all,
// so only Safelight's own extensions can be checked without it.
describe("installPlugin before the blocklist was ever fetched", () => {
  const unchecked: Trust = { repos: [], owners: [], reason: {}, unchecked: true };

  it("refuses a third-party repo and writes nothing", async () => {
    await expect(installerFor("acme.tool", unchecked).installPlugin("acme/tool#main")).rejects.toThrow(
      /only official extensions/,
    );
    expect(fs.readdirSync(pluginsDir)).toEqual([]);
  });

  it("installs an official repo, by its name or an alias", async () => {
    expect((await installerFor("acme.tool", unchecked).installPlugin("AnthonyReimche/crop#main")).id).toBe("acme.tool");
    expect(
      (await installerFor("acme.tool", unchecked).installPlugin("anthonyreimche/crop-and-straighten#main")).id,
    ).toBe("acme.tool");
  });

  it("installs a third-party repo once the blocklist is known", async () => {
    expect((await installerFor("acme.tool").installPlugin("acme/tool#main")).id).toBe("acme.tool");
  });
});

describe("installPlugin origin record", () => {
  it("writes where it came from beside the files, over any copy in the download", async () => {
    const { listInstalledManifestsAsync } = await import("../extension-origins.cjs");
    const manifest = await installerFor("acme.tool").installPlugin("Owner/Repo#main");
    expect(manifest.installedFrom).toEqual({ repo: "owner/repo", tag: null, asset: null, sha256: null, ref: "main" });
    const [listed] = await listInstalledManifestsAsync(pluginsDir);
    expect(listed.installedFrom).toEqual(manifest.installedFrom);
  });

  it("never passes on an installedFrom the manifest claims for itself", async () => {
    const { listInstalledManifestsAsync } = await import("../extension-origins.cjs");
    const dir = path.join(pluginsDir, "acme.forged");
    fs.mkdirSync(dir);
    const forged = { repo: "official/repo", tag: "v1", asset: "a.zip", sha256: "a".repeat(64), ref: null };
    fs.writeFileSync(
      path.join(dir, "safelight.json"),
      JSON.stringify({ id: "acme.forged", name: "F", version: "1.0.0", main: "i.js", installedFrom: forged }),
    );
    const [listed] = await listInstalledManifestsAsync(pluginsDir);
    expect(listed.installedFrom).toBeUndefined();
  });

  it("records the release zip and its SHA-256", async () => {
    const { createHash } = await import("node:crypto");
    const { makeZip } = await import("../test-zip");
    const manifest = { id: "acme.tool", name: "Thing", version: "1.2.0", main: "index.js" };
    const zipBytes = makeZip([
      { name: "tool/safelight.json", data: JSON.stringify(manifest) },
      { name: "tool/index.js", data: "export {};" },
    ]);
    const url = "https://github.com/owner/repo/releases/download/v1.2.0/tool.zip";
    const installer = createInstaller({
      pluginsDir: () => pluginsDir,
      pluginWorkDir: () => path.join(root, "work"),
      appVersion: () => "3.0.0",
      fetchTrustList: async () => ({ repos: [], owners: [], reason: {} }),
      registryVersionsFor: async () => undefined,
      releases: {
        fetchTarballFiles: async () => [],
        fetchBuffer: async () => zipBytes,
        releaseLists: {
          get: async () => [{ version: "1.2.0", tag: "v1.2.0", prerelease: false, zips: [{ name: "tool.zip", url }] }],
        },
        fetchManifestAt: async () => manifest,
      },
    } as never);
    const installed = await installer.installPlugin("owner/repo", "1.2.0");
    expect(installed.installedFrom).toEqual({
      repo: "owner/repo",
      tag: "v1.2.0",
      asset: "tool.zip",
      sha256: createHash("sha256").update(zipBytes).digest("hex"),
      ref: null,
    });
  });
});
