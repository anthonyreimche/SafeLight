// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { describe, expect, it } from "vitest";
import { inOwnSnap, snapUserData } from "./snap.cjs";

const env = {
  SNAP: "/snap/safelight/12",
  SNAP_USER_DATA: "/home/a/snap/safelight/12",
  SNAP_USER_COMMON: "/home/a/snap/safelight/common",
};
const execPath = "/snap/safelight/12/app/safelight";

describe("inOwnSnap", () => {
  it("knows its own snap", () => {
    expect(inOwnSnap(execPath, env)).toBe(true);
    expect(inOwnSnap("/opt/Safelight/safelight", {})).toBe(false);
  });

  // A terminal inside another snap, such as an editor's, passes its own $SNAP on.
  it("isn't taken in by another snap's terminal", () => {
    expect(inOwnSnap("/opt/Safelight/safelight", { ...env, SNAP: "/snap/code/7" })).toBe(false);
    expect(inOwnSnap("/opt/Safelight/safelight", { ...env, SNAP: "/opt/Safe" })).toBe(false);
  });
});

describe("snapUserData", () => {
  // snapd copies the numbered folder at every update: up to 10 GB of cached
  // previews, and catalogues whose saved locations would name the old copy.
  it("keeps Safelight's data in the folder every version of the snap shares", () => {
    expect(snapUserData(execPath, env)).toBe("/home/a/snap/safelight/common/safelight");
  });

  it("leaves every other copy's data where it is", () => {
    expect(snapUserData("/opt/Safelight/safelight", {})).toBeNull();
    expect(snapUserData("/opt/Safelight/safelight", { ...env, SNAP: "/snap/code/7" })).toBeNull();
  });
});
