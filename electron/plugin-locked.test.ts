// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Kept extension versions (#332): only what Safelight downloaded, or a file's
// zip marked as such, and only folders whose origin record still matches.

import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createLockedStore, lockedKey, parseLockedKey } from "./plugin-locked.cjs";
import { unzip } from "./unzip.cjs";
import { makeZip } from "./test-zip";

let root: string;
const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex");

const zipOf = (manifest: Record<string, unknown>, body = "export function activate() {}") =>
  makeZip([
    { name: "x/safelight.json", data: JSON.stringify({ name: "Film Look", main: "index.js", ...manifest }) },
    { name: "x/index.js", data: body },
  ]);

const ZIP = zipOf({ id: "acme.film", version: "1.4.0" });
const SHA = sha(ZIP);
const URL = "https://github.com/acme/film/releases/download/v1.4.0/film.zip";

function store(opts: { trust?: object; online?: boolean; zip?: Buffer; app?: string } = {}) {
  const fetchBuffer = vi.fn(async () => {
    if (opts.online === false) throw new Error("offline");
    return opts.zip ?? ZIP;
  });
  const s = createLockedStore({
    lockedDir: () => path.join(root, "plugins-locked"),
    appVersion: () => opts.app ?? "3.2.10",
    fetchTrustList: async () => ({ repos: [], owners: [], reason: {}, ...opts.trust }),
    releaseLists: {
      get: async () => {
        if (opts.online === false) throw new Error("offline");
        return [{ version: "1.4.0", tag: "v1.4.0", prerelease: false, zips: [{ name: "film.zip", url: URL }] }];
      },
    },
    fetchBuffer,
    unzip,
  });
  return { s, fetchBuffer };
}

const lockedDir = () => path.join(root, "plugins-locked");
const want = { id: "acme.film", version: "1.4.0", repo: "Acme/Film", sha256: SHA };

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "safelight-locked-"));
});
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

describe("folder names", () => {
  it("are id@version, and nothing else parses", () => {
    expect(lockedKey("acme.film", "1.4.0")).toBe("acme.film@1.4.0");
    expect(lockedKey("../x", "1.0.0")).toBeNull();
    expect(lockedKey("acme.film", "one")).toBeNull();
    expect(parseLockedKey("acme.film@1.4.0-beta.1")).toEqual({ id: "acme.film", version: "1.4.0-beta.1" });
    expect(parseLockedKey("acme.film")).toBeNull();
  });
});

describe("install", () => {
  it("downloads the release whose zip is the recorded one and records where it came from", async () => {
    const { s } = store();
    const copy = await s.install(want);
    expect(copy.folder).toBe("acme.film@1.4.0");
    expect(copy.origin).toMatchObject({ id: "acme.film", version: "1.4.0", repo: "acme/film", sha256: SHA, source: "release" });
    expect(fs.existsSync(path.join(lockedDir(), "acme.film@1.4.0", "index.js"))).toBe(true);
    expect(fs.existsSync(path.join(root, "plugins"))).toBe(false);
    expect((await s.list()).map((c) => c.folder)).toEqual(["acme.film@1.4.0"]);
  });

  it("refuses a release whose file isn't the recorded one", async () => {
    const { s } = store({ zip: zipOf({ id: "acme.film", version: "1.4.0" }, "evil()") });
    await expect(s.install(want)).rejects.toThrow(/isn't the one this workspace was made with/);
    expect(await s.list()).toEqual([]);
  });

  it("refuses a banned repo before downloading anything", async () => {
    const { s, fetchBuffer } = store({ trust: { repos: ["acme/film"], reason: { "acme/film": "malware" } } });
    await expect(s.install(want)).rejects.toThrow(/blocked by Safelight — malware/);
    expect(fetchBuffer).not.toHaveBeenCalled();
  });

  it("allows only official repos while the blocked list was never fetched", async () => {
    const { s } = store({ trust: { unchecked: true } });
    await expect(s.install(want)).rejects.toThrow(/only official extensions/);
  });

  it("refuses a version that needs a newer Safelight", async () => {
    const zip = zipOf({ id: "acme.film", version: "1.4.0", minAppVersion: "9.0.0" });
    const { s } = store({ zip });
    await expect(s.install({ ...want, sha256: sha(zip) })).rejects.toThrow(/requires SafeLight 9\.0\.0/);
  });

  it("refuses a file that holds another extension", async () => {
    const zip = zipOf({ id: "acme.other", version: "1.4.0" });
    const { s } = store({ zip });
    await expect(s.install({ ...want, sha256: sha(zip) })).rejects.toThrow(/holds acme\.other/);
  });

  it("refuses an entry without a recorded hash", async () => {
    const { s } = store();
    await expect(s.install({ ...want, sha256: null })).rejects.toThrow(/no recorded file/);
  });

  it("replaces a folder of the same version made from another file", async () => {
    const other = zipOf({ id: "acme.film", version: "1.4.0" }, "other()");
    await store({ zip: other }).s.install({ ...want, sha256: sha(other) });
    const copy = await store().s.install(want);
    expect(copy.origin.sha256).toBe(SHA);
    expect(fs.readFileSync(path.join(lockedDir(), "acme.film@1.4.0", "index.js"), "utf8")).not.toContain("other()");
  });

  it("refuses a name that differs only in letter case from one kept", async () => {
    fs.mkdirSync(path.join(lockedDir(), "Acme.Film@1.4.0"), { recursive: true });
    const { s } = store();
    await expect(s.install(want)).rejects.toThrow(/differ only in letter case/);
  });
});

describe("folders Safelight didn't write", () => {
  it("are removed instead of listed: no record, or files changed since", async () => {
    const planted = path.join(lockedDir(), "acme.evil@1.0.0");
    fs.mkdirSync(planted, { recursive: true });
    fs.writeFileSync(path.join(planted, "safelight.json"), JSON.stringify({ id: "acme.evil", name: "E", version: "1.0.0", main: "i.js" }));
    const { s } = store();
    await s.install(want);
    fs.appendFileSync(path.join(lockedDir(), "acme.film@1.4.0", "index.js"), "\nsteal();");
    expect(await s.list()).toEqual([]);
    expect(fs.readdirSync(lockedDir()).filter((n) => n.includes("@"))).toEqual([]);
  });
});

describe("zips from a layouts file", () => {
  it("are kept only when they hash to the recorded value", async () => {
    const { s } = store();
    await expect(s.storeZip({ sha256: SHA, data: new Uint8Array(Buffer.from("nope")) })).rejects.toThrow(/isn't the one/);
    await s.storeZip({ sha256: SHA, data: new Uint8Array(ZIP) });
    expect(fs.existsSync(path.join(lockedDir(), ".zips", `${SHA}.zip`))).toBe(true);
  });

  it("install offline as 'archive', with no repo to claim, and go 'release' once downloadable", async () => {
    await store().s.storeZip({ sha256: SHA, data: new Uint8Array(ZIP) });
    const offline = await store({ online: false }).s.install(want);
    expect(offline.origin).toMatchObject({ source: "archive", repo: null, claimed: "acme/film" });
    const online = await store().s.install(want);
    expect(online.origin).toMatchObject({ source: "release", repo: "acme/film" });
  });

  it("never run an official id", async () => {
    const zip = zipOf({ id: "safelight.develop", version: "1.4.0", repository: "anthonyreimche/develop" });
    const { s } = store({ online: false });
    await s.storeZip({ sha256: sha(zip), data: new Uint8Array(zip) });
    await expect(
      s.install({ id: "safelight.develop", version: "1.4.0", repo: "anthonyreimche/develop", sha256: sha(zip) }),
    ).rejects.toThrow(/can only come from its own release/);
  });

  it("are handed out for an export from the cache or the release", async () => {
    const { s } = store();
    expect(sha(Buffer.from(await s.zipFor(want)))).toBe(SHA);
    expect(fs.existsSync(path.join(lockedDir(), ".zips", `${SHA}.zip`))).toBe(true);
    await expect(store({ online: false }).s.zipFor({ ...want, sha256: "f".repeat(64) })).rejects.toThrow(/Couldn't get/);
  });
});

describe("prune, sweep and the versions in use", () => {
  it("keeps only what is asked for, with its zip", async () => {
    const { s } = store();
    await s.install(want);
    fs.mkdirSync(path.join(lockedDir(), ".tmp-abc"));
    expect(await s.prune(["acme.film@1.4.0"])).toEqual([]);
    expect(fs.existsSync(path.join(lockedDir(), ".tmp-abc"))).toBe(false);
    expect(fs.existsSync(path.join(lockedDir(), ".zips", `${SHA}.zip`))).toBe(true);
    expect(await s.prune([])).toEqual(["acme.film@1.4.0"]);
    expect(fs.readdirSync(path.join(lockedDir(), ".zips"))).toEqual([]);
  });

  it("records the folders in use for the next launch and names their grants by folder", async () => {
    const { s } = store();
    await s.install(want);
    await s.setLive({ "acme.film": "acme.film@1.4.0", "acme.x": "acme.y@1.0.0" }, "user.a");
    expect(await s.lastLive()).toEqual([]);
    await s.accept("acme.film@1.4.0");
    expect(s.liveFolder("acme.film")).toBe("acme.film@1.4.0");
    expect(s.liveFolder("acme.x")).toBeNull();
    expect((await s.lastLive()).map((c) => c.folder)).toEqual(["acme.film@1.4.0"]);
    expect(await s.manifestFor("acme.film@1.4.0")).toMatchObject({ id: "acme.film@1.4.0", name: "Film Look 1.4.0" });
    expect(await s.manifestFor("acme.film")).toBeNull();
  });
});

describe("review fixes", () => {
  it("never takes a zip cached from one repo as another repo's release", async () => {
    const zip = zipOf({ id: "safelight.develop", version: "1.4.0", repository: "anthonyreimche/develop" });
    const official = { id: "safelight.develop", version: "1.4.0", sha256: sha(zip) };
    await store({ zip }).s.zipFor({ ...official, repo: "attacker/x" });
    const meta = JSON.parse(fs.readFileSync(path.join(lockedDir(), ".zips", `${sha(zip)}.json`), "utf8"));
    expect(meta.releases).toEqual([{ repo: "attacker/x", version: "1.4.0" }]);
    await expect(
      store({ zip, online: false }).s.install({ ...official, repo: "anthonyreimche/develop" }),
    ).rejects.toThrow(/can only come from its own release/);
  });

  it("checks the repo before an export downloads anything", async () => {
    const { s, fetchBuffer } = store({ trust: { repos: ["acme/film"], reason: { "acme/film": "malware" } } });
    await expect(s.zipFor(want)).rejects.toThrow(/blocked by Safelight/);
    expect(fetchBuffer).not.toHaveBeenCalled();
  });

  it("starts at launch only a folder the person agreed to, and never a checkout's", async () => {
    const { s } = store();
    await s.install(want);
    await s.setLive({ "acme.film": "acme.film@1.4.0" }, "user.a");
    expect(await s.lastLive()).toEqual([]);
    await s.accept("acme.film@1.4.0");
    expect((await s.list())[0].origin.accepted).toBe(true);
    expect((await s.lastLive()).map((c) => c.folder)).toEqual(["acme.film@1.4.0"]);
    await s.setLive({ "acme.film": "acme.film@1.4.0" }, "checkout:abc");
    expect(await s.lastLive()).toEqual([]);
  });

  it("forgets the agreement when the folder is replaced, and removes one said no to", async () => {
    const { s } = store();
    await s.install(want);
    await s.accept("acme.film@1.4.0");
    const other = zipOf({ id: "acme.film", version: "1.4.0" }, "other()");
    const replaced = await store({ zip: other }).s.install({ ...want, sha256: sha(other) });
    expect(replaced.origin.accepted).toBeUndefined();
    await s.discard("acme.film@1.4.0");
    expect(await s.list()).toEqual([]);
  });

  it("keeps a file's zips the locked workspaces name through a prune, and says when one is new", async () => {
    const { s } = store();
    expect(await s.storeZip({ sha256: SHA, data: new Uint8Array(ZIP) })).toEqual({ added: true });
    expect(await s.storeZip({ sha256: SHA, data: new Uint8Array(ZIP) })).toEqual({ added: false });
    await s.prune([], [SHA]);
    expect(fs.existsSync(path.join(lockedDir(), ".zips", `${SHA}.zip`))).toBe(true);
    await s.prune([], []);
    expect(fs.existsSync(path.join(lockedDir(), ".zips", `${SHA}.zip`))).toBe(false);
  });
});

describe("a folder that can't be read just now", () => {
  it("is left in place, not removed, and lists again once it can be read", async () => {
    const { s } = store();
    await s.install(want);
    const real = fsp.readFile.bind(fsp);
    const busy = vi.spyOn(fsp, "readFile").mockImplementation((async (file: unknown, ...rest: unknown[]) => {
      if (String(file).endsWith(".safelight-origin.json"))
        throw Object.assign(new Error("busy"), { code: "EBUSY" });
      return (real as (...a: unknown[]) => Promise<unknown>)(file, ...rest);
    }) as typeof fsp.readFile);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      expect(await s.list()).toEqual([]);
      expect(fs.existsSync(path.join(lockedDir(), "acme.film@1.4.0"))).toBe(true);
    } finally {
      busy.mockRestore();
      warn.mockRestore();
    }
    expect((await s.list()).map((c) => c.folder)).toEqual(["acme.film@1.4.0"]);
  });
});
