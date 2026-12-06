import { describe, expect, it } from "vitest";
import { lockForMirror, readLock } from "./lock-model";

const SHA = "a".repeat(64);
const entry = {
  version: "1.4.0",
  repo: "Owner/Film-Look",
  sha256: SHA.toUpperCase(),
  from: "release",
  name: "Film Look",
  minAppVersion: "3.2.9",
  kind: "pixels",
};

describe("readLock", () => {
  it("reads Off for anything that isn't a lock", () => {
    expect(readLock(undefined)).toEqual({ mode: "off", extensions: {} });
    expect(readLock("lock")).toEqual({ mode: "off", extensions: {} });
    expect(readLock({ mode: "frozen", extensions: {} }).mode).toBe("off");
  });

  it("keeps good entries and normalizes repo and hash case", () => {
    const lock = readLock({ mode: "lock", extensions: { "acme.film": entry }, recorded: { app: "3.2.10", at: "x" } });
    expect(lock).toEqual({
      mode: "lock",
      extensions: { "acme.film": { ...entry, repo: "owner/film-look", sha256: SHA } },
      recorded: { app: "3.2.10" },
    });
  });

  it("drops malformed entries and ids, and clears bad optional fields", () => {
    const lock = readLock({
      mode: "record",
      extensions: {
        "acme.ok": { ...entry, repo: "not a repo", sha256: "zz", kind: "odd", minAppVersion: "soon", name: " " },
        "acme.badversion": { ...entry, version: "one" },
        "acme.badfrom": { ...entry, from: "usb" },
        "x@1.0.0": entry,
        "acme.notobject": 3,
      },
    });
    expect(Object.keys(lock.extensions)).toEqual(["acme.ok"]);
    expect(lock.extensions["acme.ok"]).toEqual({
      version: "1.4.0",
      repo: null,
      sha256: null,
      from: "release",
      name: "acme.ok",
      kind: "unknown",
    });
  });

  it("believes accepted only from trusted storage", () => {
    const raw = { mode: "lock", extensions: {}, accepted: true };
    expect(readLock(raw).accepted).toBeUndefined();
    expect(readLock(raw, { trusted: true }).accepted).toBe(true);
  });
});

describe("lockForMirror", () => {
  it("never carries accepted", () => {
    expect(lockForMirror({ mode: "lock", extensions: {}, accepted: true })).toEqual({ mode: "lock", extensions: {} });
  });
});
