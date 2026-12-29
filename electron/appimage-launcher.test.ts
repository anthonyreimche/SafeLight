// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Safelight 3.1 and earlier saved an AppImage update to the temp folder and
// started it from there, so the copy the user launches stayed old (#400). A
// newer copy started that way finds the one it was meant to replace and takes
// its place, or knows that the installed package started it (#458,
// appimage-launcher.cjs).

import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  ancestorProgram,
  desktopEntryProgram,
  inTempFolder,
  outdatedLauncher,
  replaceWith,
} from "./appimage-launcher.cjs";

describe("inTempFolder", () => {
  it("knows the copy an old updater saved straight into the temp folder", () => {
    expect(inTempFolder("/tmp/Safelight-3.2.11.AppImage", "/tmp")).toBe(true);
    expect(inTempFolder("/tmp/Safelight-3.2.11.AppImage", "/tmp/")).toBe(true);
  });

  it("leaves a copy anywhere else alone", () => {
    expect(inTempFolder("/home/a/Applications/Safelight-3.1.0.AppImage", "/tmp")).toBe(false);
    expect(inTempFolder("/tmp/sub/Safelight-3.2.11.AppImage", "/tmp")).toBe(false);
    expect(inTempFolder(undefined, "/tmp")).toBe(false);
  });
});

describe("desktopEntryProgram", () => {
  const entry = (exec: string) => `[Desktop Entry]\nType=Application\nName=Safelight\nExec=${exec}\nIcon=safelight\n`;

  it("reads the AppImage a launcher starts", () => {
    expect(desktopEntryProgram(entry("/home/a/Applications/Safelight-3.1.0.AppImage %U"))).toBe(
      "/home/a/Applications/Safelight-3.1.0.AppImage",
    );
  });

  it("reads a quoted path with spaces", () => {
    expect(desktopEntryProgram(entry('"/home/a/My Apps/safelight.appimage" %F'))).toBe("/home/a/My Apps/safelight.appimage");
  });

  it("reads past an env prefix", () => {
    expect(desktopEntryProgram(entry("env DESKTOPINTEGRATION=1 /home/a/Safelight.AppImage"))).toBe("/home/a/Safelight.AppImage");
  });

  it("reads the installed package a launcher starts", () => {
    expect(desktopEntryProgram(entry("/opt/Safelight/safelight %U"))).toBe("/opt/Safelight/safelight");
  });

  it("ignores Exec lines in other groups", () => {
    expect(
      desktopEntryProgram("[Desktop Entry]\nExec=/usr/bin/safelight\n[Desktop Action New]\nExec=/home/a/Safelight.AppImage\n"),
    ).toBe("/usr/bin/safelight");
    expect(desktopEntryProgram("")).toBeNull();
  });
});

describe("ancestorProgram", () => {
  // pid → [ppid, exe, environ]
  const procs: Record<number, [number, string, Record<string, string>]> = {
    300: [200, "/tmp/.mount_SafeliNEW/safelight", { APPIMAGE: "/tmp/Safelight-3.2.12.AppImage" }],
    200: [100, "/tmp/.mount_SafeliOLD/safelight", { APPIMAGE: "/home/a/Applications/Safelight-3.1.0.AppImage" }],
    100: [1, "/usr/bin/gnome-shell", {}],
  };
  const proc = {
    readText: (file: string) => {
      const [, pid, name] = /^\/proc\/(\d+)\/(\w+)$/.exec(file) ?? [];
      const p = procs[Number(pid)];
      if (!p) throw new Error("ENOENT");
      if (name === "stat") return `${pid} (safelight) S ${p[0]} 1 1 0 -1`;
      if (name === "environ") return Object.entries(p[2]).map(([k, v]) => `${k}=${v}\0`).join("");
      throw new Error("ENOENT");
    },
    readLink: (file: string) => {
      const p = procs[Number(/^\/proc\/(\d+)\/exe$/.exec(file)?.[1])];
      if (!p) throw new Error("ENOENT");
      return p[1];
    },
  };

  it("reads $APPIMAGE of the Safelight that started this one", () => {
    expect(ancestorProgram(300, "/tmp/.mount_SafeliNEW/safelight", proc)).toBe(
      "/home/a/Applications/Safelight-3.1.0.AppImage",
    );
  });

  it("reads the program itself when that Safelight is an installed package", () => {
    const [, exe, environ] = procs[200];
    procs[200][1] = "/opt/Safelight/safelight";
    procs[200][2] = {};
    try {
      expect(ancestorProgram(300, "/tmp/.mount_SafeliNEW/safelight", proc)).toBe("/opt/Safelight/safelight");
    } finally {
      procs[200][1] = exe;
      procs[200][2] = environ;
    }
  });

  it("finds nothing once that Safelight has quit", () => {
    procs[300][0] = 1;
    try {
      expect(ancestorProgram(300, "/tmp/.mount_SafeliNEW/safelight", proc)).toBeNull();
    } finally {
      procs[300][0] = 200;
    }
  });

  it("ignores a parent running another program", () => {
    expect(ancestorProgram(200, "/tmp/.mount_SafeliOLD/safelight", proc)).toBeNull();
  });
});

describe("outdatedLauncher", () => {
  const OLD = "/home/a/Applications/Safelight-3.1.0.AppImage";
  const SELF = "/tmp/Safelight-3.2.12.AppImage";
  const files: Record<string, number> = { [OLD]: 1000, [SELF]: 2000 };
  const base = {
    appImage: SELF,
    tmpDir: "/tmp",
    env: {} as Record<string, string | undefined>,
    ancestor: null as string | null,
    desktopEntries: [] as string[],
    startFolderAppImages: [] as string[],
    readDesktopFile: (_file: string): string | null => null,
    mtime: (file: string) => files[file] ?? null,
    canWrite: () => true,
    ownVersion: "3.3.0",
    packageVersion: (): string | null => null,
    isPackage: (program: string) => ["/opt/Safelight/safelight", "/usr/bin/safelight", "safelight"].includes(program),
  };
  const replaces = (file: string) => ({ kind: "appimage", file });
  const entry = (exec: string) => `[Desktop Entry]\nName=Safelight\nExec=${exec} %U\n`;

  it("takes the place of the Safelight that started it", () => {
    expect(outdatedLauncher({ ...base, ancestor: OLD })).toEqual(replaces(OLD));
  });

  it("does nothing for a copy that isn't in the temp folder", () => {
    expect(outdatedLauncher({ ...base, appImage: OLD, ancestor: "/home/a/other/Safelight.AppImage" })).toBeNull();
  });

  it("finds the launcher the old copy was started from once it has quit", () => {
    const env = { GIO_LAUNCHED_DESKTOP_FILE: "/home/a/.local/share/applications/safelight.desktop" };
    const readDesktopFile = (file: string) => (file === env.GIO_LAUNCHED_DESKTOP_FILE ? entry(OLD) : null);
    expect(outdatedLauncher({ ...base, env, readDesktopFile })).toEqual(replaces(OLD));
  });

  it("finds a desktop entry that starts a Safelight AppImage", () => {
    expect(outdatedLauncher({ ...base, desktopEntries: [entry("/usr/bin/gimp"), entry(OLD)] })).toEqual(replaces(OLD));
  });

  it("leaves a launcher alone when entries name different copies", () => {
    const other = "/home/a/AppImages/safelight.appimage";
    files[other] = 1500;
    try {
      expect(outdatedLauncher({ ...base, desktopEntries: [entry(OLD), entry(other)] })).toBeNull();
    } finally {
      delete files[other];
    }
  });

  it("finds the one older Safelight AppImage in the folder the old copy was started from", () => {
    files["/home/a/Applications/notes.AppImage"] = 500;
    try {
      expect(
        outdatedLauncher({ ...base, startFolderAppImages: ["/home/a/Applications/notes.AppImage", OLD] }),
      ).toEqual(replaces(OLD));
    } finally {
      delete files["/home/a/Applications/notes.AppImage"];
    }
  });

  it("leaves that folder alone when it holds several Safelight AppImages", () => {
    const older = "/home/a/Applications/Safelight-3.0.0.AppImage";
    files[older] = 900;
    try {
      expect(outdatedLauncher({ ...base, startFolderAppImages: [older, OLD] })).toBeNull();
    } finally {
      delete files[older];
    }
  });

  it("prefers a launcher over the start folder", () => {
    const other = "/home/a/Downloads/Safelight-3.0.0.AppImage";
    files[other] = 900;
    try {
      expect(outdatedLauncher({ ...base, desktopEntries: [entry(OLD)], startFolderAppImages: [other] })).toEqual(replaces(OLD));
    } finally {
      delete files[other];
    }
  });

  it("never replaces a launcher copy saved after this one, which may be newer", () => {
    files[OLD] = 3000;
    try {
      expect(outdatedLauncher({ ...base, desktopEntries: [entry(OLD)], startFolderAppImages: [OLD] })).toBeNull();
    } finally {
      files[OLD] = 1000;
    }
  });

  it("ignores entries for other AppImages, missing files, itself and other temp copies", () => {
    files["/home/a/Other.AppImage"] = 500;
    files["/tmp/Safelight-3.2.10.AppImage"] = 500;
    try {
      expect(
        outdatedLauncher({
          ...base,
          desktopEntries: [
            entry("/home/a/Other.AppImage"),
            entry("/home/a/gone/Safelight.AppImage"),
            entry(SELF),
            entry("/tmp/Safelight-3.2.10.AppImage"),
          ],
        }),
      ).toBeNull();
    } finally {
      delete files["/home/a/Other.AppImage"];
      delete files["/tmp/Safelight-3.2.10.AppImage"];
    }
  });

  it("leaves a copy in a folder it can't write to", () => {
    expect(outdatedLauncher({ ...base, ancestor: OLD, canWrite: () => false })).toBeNull();
  });

  // A package install of 3.1 updated the same way, so its launcher kept
  // opening the old version from /opt (#458).
  describe("with Safelight 3.1 installed from a package", () => {
    const PACKAGE = "/opt/Safelight/safelight";
    const installed = { ...base, packageVersion: () => "3.1.0" };
    const outdatedPackage = { kind: "package", version: "3.1.0" };
    const launchedBy = (exec: string) => ({
      env: { GIO_LAUNCHED_DESKTOP_FILE: "/usr/share/applications/safelight.desktop" },
      readDesktopFile: () => entry(exec),
    });

    it("knows the installed copy that started it", () => {
      expect(outdatedLauncher({ ...installed, ancestor: PACKAGE })).toEqual(outdatedPackage);
    });

    it.each([PACKAGE, "/usr/bin/safelight", "safelight"])("knows it from a launcher that starts %s", (exec) => {
      expect(outdatedLauncher({ ...installed, ...launchedBy(exec) })).toEqual(outdatedPackage);
    });

    it("knows it from the package alone when no AppImage could have started it", () => {
      expect(outdatedLauncher(installed)).toEqual(outdatedPackage);
    });

    it("leaves other AppImages alone when the package started it", () => {
      const others = { desktopEntries: [entry(OLD)], startFolderAppImages: [OLD] };
      expect(outdatedLauncher({ ...installed, ...others, ancestor: PACKAGE })).toEqual(outdatedPackage);
      expect(outdatedLauncher({ ...installed, ...others, ...launchedBy(PACKAGE) })).toEqual(outdatedPackage);
    });

    it("still takes the place of an AppImage the user keeps", () => {
      expect(outdatedLauncher({ ...installed, ancestor: OLD })).toEqual(replaces(OLD));
      expect(outdatedLauncher({ ...installed, ...launchedBy(OLD) })).toEqual(replaces(OLD));
      expect(outdatedLauncher({ ...installed, desktopEntries: [entry(OLD)] })).toEqual(replaces(OLD));
      expect(outdatedLauncher({ ...installed, startFolderAppImages: [OLD] })).toEqual(replaces(OLD));
    });

    it("isn't blamed for an AppImage that can't be replaced", () => {
      const canWrite = () => false;
      expect(outdatedLauncher({ ...installed, ancestor: OLD, canWrite })).toBeNull();
      expect(outdatedLauncher({ ...installed, ...launchedBy(OLD), canWrite })).toBeNull();
    });

    it("does nothing for an AppImage outside the temp folder", () => {
      expect(outdatedLauncher({ ...installed, appImage: OLD, ...launchedBy(PACKAGE) })).toBeNull();
    });

    it("has nothing to update once the package is this version or newer", () => {
      for (const version of ["3.3.0", "3.3.1"]) {
        expect(outdatedLauncher({ ...installed, packageVersion: () => version, ancestor: PACKAGE })).toBeNull();
      }
    });
  });
});

describe("replaceWith", () => {
  let dir = "";
  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true, force: true });
    dir = "";
  });

  it("puts a runnable copy of the new AppImage in the old one's place", async () => {
    dir = mkdtempSync(join(tmpdir(), "sl-launcher-"));
    const source = join(dir, "new.AppImage");
    const target = join(dir, "Safelight-3.1.0.AppImage");
    writeFileSync(source, "new build");
    writeFileSync(target, "old build");
    await replaceWith(source, target);
    expect(readFileSync(target, "utf8")).toBe("new build");
    expect(readFileSync(source, "utf8")).toBe("new build");
    if (process.platform !== "win32") expect(statSync(target).mode & 0o777).toBe(0o755);
    expect(readdirSync(dir).sort()).toEqual(["Safelight-3.1.0.AppImage", "new.AppImage"]);
  });

  it("keeps the old copy and leaves nothing behind when the copy fails", async () => {
    dir = mkdtempSync(join(tmpdir(), "sl-launcher-"));
    const target = join(dir, "Safelight-3.1.0.AppImage");
    writeFileSync(target, "old build");
    await expect(replaceWith(join(dir, "missing.AppImage"), target)).rejects.toThrow();
    expect(readFileSync(target, "utf8")).toBe("old build");
    expect(existsSync(join(dir, ".Safelight-3.1.0.AppImage.update"))).toBe(false);
  });
});
