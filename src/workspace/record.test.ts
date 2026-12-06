import { describe, expect, it } from "vitest";
import { canBringBack, versionsFrom, type RunningCopy } from "./record";

const SHA = "b".repeat(64);
const release = { repo: "owner/film", tag: "v1.4.0", asset: "film.zip", sha256: SHA, ref: null };

const copy = (
  id: string,
  source: RunningCopy["instance"]["source"],
  manifest: RunningCopy["manifest"],
): RunningCopy => ({ instance: { id, source, version: "1.4.0", name: id }, manifest });

describe("versionsFrom", () => {
  it("leaves built-ins out and records repo and hash only from installedFrom", () => {
    const out = versionsFrom(
      [
        copy("core.thing", "builtin", null),
        copy("acme.film", "installed", { name: "Film Look", minAppVersion: "3.2.8", installedFrom: release }),
        copy("acme.old", "installed", { name: "Old" }),
      ],
      { "acme.film": "pixels", "acme.old": "interface" },
    );
    expect(Object.keys(out)).toEqual(["acme.film", "acme.old"]);
    expect(out["acme.film"]).toEqual({
      version: "1.4.0",
      repo: "owner/film",
      sha256: SHA,
      from: "release",
      name: "Film Look",
      minAppVersion: "3.2.8",
      kind: "pixels",
    });
    expect(out["acme.old"]).toMatchObject({ repo: null, sha256: null, from: "release", kind: "interface" });
    expect(canBringBack(out["acme.film"])).toBe(true);
    expect(canBringBack(out["acme.old"])).toBe(false);
  });

  it("marks dev copies, branches and source archives, and unseen kinds as unknown", () => {
    const out = versionsFrom(
      [
        copy("acme.dev", "dev", { name: "Dev", installedFrom: release }),
        copy("acme.branch", "installed", { name: "B", installedFrom: { ...release, tag: null, asset: null, sha256: null, ref: "main" } }),
        copy("acme.src", "installed", { name: "S", installedFrom: { ...release, asset: null, sha256: null } }),
      ],
      {},
    );
    expect(out["acme.dev"]).toMatchObject({ from: "dev", repo: null, sha256: null, kind: "unknown" });
    expect(out["acme.branch"].from).toBe("branch");
    expect(out["acme.src"].from).toBe("source");
    expect(Object.values(out).some(canBringBack)).toBe(false);
  });
});
