// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// What the store window learns about extensions that need a newer Safelight
// than this one (#565): each search result carries the versions the registry
// read, and the starter kits leave out what can't run here.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createExtensionStore } from "./index.cjs";

let userData: string;
beforeEach(() => {
  userData = fs.mkdtempSync(path.join(os.tmpdir(), "safelight-store-"));
});
afterEach(() => fs.rmSync(userData, { recursive: true, force: true }));

const latest = (repo: string, version: string, minAppVersion: string) => ({
  version,
  tag: `v${version}`,
  from: "release",
  minAppVersion,
  zips: [`https://github.com/${repo}/releases/download/v${version}/x.zip`],
});
const release = (version: string) => ({ tag_name: `v${version}`, draft: false, prerelease: false, assets: [] });

const REGISTRY = {
  schemaVersion: 2,
  extensions: [
    { fullName: "acme/runs", latest: latest("acme/runs", "1.0.0", "3.0.0") },
    { fullName: "acme/older", latest: latest("acme/older", "2.0.0", "3.3.1") },
    { fullName: "acme/none", latest: latest("acme/none", "1.0.0", "3.3.1") },
    { fullName: "acme/unread", latest: latest("acme/unread", "1.0.0", "3.3.1") },
    {
      fullName: "acme/listed",
      latest: latest("acme/listed", "2.0.0", "3.3.1"),
      older: [latest("acme/listed", "1.5.0", "3.2.0"), latest("acme/listed", "1.0.0", "2.6.0")],
    },
    { fullName: "acme/listed-none", latest: latest("acme/listed-none", "1.0.0", "3.3.1"), older: [] },
  ],
};
const kit = (id: string, ...repos: string[]) => ({ id, name: id, extensions: repos.map((repo) => ({ repo, name: repo })) });
const KITS = {
  schema: 1,
  kits: [kit("mixed", "Acme/Runs", "acme/older", "acme/none", "acme/unread", "acme/unlisted"), kit("empty", "acme/none")],
};

const ANSWERS: Record<string, unknown> = {
  "https://api.github.com/repos/acme/older/releases?per_page=30": [release("2.0.0"), release("1.4.0")],
  "https://api.github.com/repos/acme/none/releases?per_page=30": [release("1.0.0")],
  "https://raw.githubusercontent.com/acme/older/v1.4.0/safelight.json": { version: "1.4.0", minAppVersion: "3.2.0" },
};

function storeOn(appVersion: string) {
  const asked: string[] = [];
  const store = createExtensionStore({
    net: {
      fetch: async (url: string) => {
        asked.push(url);
        if (url.endsWith("/registry.json")) return Response.json(REGISTRY);
        if (url.endsWith("/kits.json")) return Response.json(KITS);
        return url in ANSWERS ? Response.json(ANSWERS[url]) : new Response("", { status: 500 });
      },
    },
    userData: () => userData,
    fileWriter: { write: async () => undefined },
    appVersion: () => appVersion,
    pluginsDir: () => path.join(userData, "plugins"),
    pluginWorkDir: () => path.join(userData, "plugins-update"),
  });
  return { store, asked };
}

describe("a search result", () => {
  it("carries the versions the registry read, without their download addresses", async () => {
    const { store } = storeOn("3.3.0");
    const results = (await store.searchExtensions("", undefined)) as { fullName: string; versions: unknown }[];
    expect(results.find((r) => r.fullName === "acme/none")?.versions).toEqual({
      latest: { version: "1.0.0", tag: "v1.0.0", from: "release", minAppVersion: "3.3.1" },
    });
    expect(results.find((r) => r.fullName === "acme/listed")?.versions).toEqual({
      latest: { version: "2.0.0", tag: "v2.0.0", from: "release", minAppVersion: "3.3.1" },
    });
  });
});

describe("the version that runs here", () => {
  const askedGitHub = (asked: string[]) => asked.filter((url) => !url.endsWith("/registry.json"));

  it("comes from the registry's older versions, with nothing asked of GitHub", async () => {
    const { store, asked } = storeOn("3.3.0");
    expect(await store.fetchRemoteManifest("acme/listed")).toMatchObject({ version: "2.0.0", compatible: "1.5.0" });
    expect(await store.fetchRemoteManifest("acme/listed-none")).toMatchObject({ compatible: null });
    expect(askedGitHub(asked)).toEqual([]);
  });

  it("is the older one on a much older Safelight", async () => {
    const { store, asked } = storeOn("3.0.0");
    expect(await store.fetchRemoteManifest("acme/listed")).toMatchObject({ compatible: "1.0.0" });
    expect(askedGitHub(asked)).toEqual([]);
  });

  it("is asked of GitHub once when the registry doesn't list the older versions", async () => {
    const { store, asked } = storeOn("3.3.0");
    expect(await store.fetchRemoteManifest("acme/older")).toMatchObject({ compatible: "1.4.0" });
    expect(asked.filter((url) => url.includes("api.github.com"))).toHaveLength(1);
  });

  it("finds an older release's tag for its manifest without asking for the list", async () => {
    const { store, asked } = storeOn("3.3.0");
    await store.fetchReleaseManifest("acme/listed", "1.5.0").catch(() => null);
    expect(asked.filter((url) => url.includes("api.github.com"))).toEqual([]);
  });
});

describe("the starter kits", () => {
  const repos = async (store: ReturnType<typeof storeOn>["store"]) => {
    const { kits } = (await (store.kits as { get(): Promise<unknown> }).get()) as typeof KITS;
    return kits.map((k) => k.extensions.map((e) => e.repo));
  };

  it("leave out an extension with no version known to run here", async () => {
    expect(await repos(storeOn("3.3.0").store)).toEqual([["Acme/Runs", "acme/older", "acme/unlisted"], []]);
  });

  it("ask GitHub nothing when every latest version runs here", async () => {
    const { store, asked } = storeOn("3.3.1");
    expect(await repos(store)).toEqual(KITS.kits.map((k) => k.extensions.map((e) => e.repo)));
    expect(asked.filter((url) => url.includes("api.github.com"))).toEqual([]);
  });
});
