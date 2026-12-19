// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Safelight 3.1 and earlier saved an AppImage update to the temp folder and
// started it from there, so the copy the user launches stayed old (#400). A
// newer copy started that way finds the one it was meant to replace and takes
// its place (appimage-launcher.cjs).

import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  ancestorAppImage,
  desktopEntryAppImage,
  inTempFolder,
  launcherAppImage,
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

describe("desktopEntryAppImage", () => {
  const entry = (exec: string) => `[Desktop Entry]\nType=Application\nName=Safelight\nExec=${exec}\nIcon=safelight\n`;

  it("reads the AppImage a launcher starts", () => {
    expect(desktopEntryAppImage(entry("/home/a/Applications/Safelight-3.1.0.AppImage %U"))).toBe(
      "/home/a/Applications/Safelight-3.1.0.AppImage",
    );
  });

  it("reads a quoted path with spaces", () => {
    expect(desktopEntryAppImage(entry('"/home/a/My Apps/safelight.appimage" %F'))).toBe("/home/a/My Apps/safelight.appimage");
  });

  it("reads past an env prefix", () => {
    expect(desktopEntryAppImage(entry("env DESKTOPINTEGRATION=1 /home/a/Safelight.AppImage"))).toBe("/home/a/Safelight.AppImage");
  });

  it("ignores Exec lines in other groups, and programs that aren't AppImages", () => {
    expect(
      desktopEntryAppImage("[Desktop Entry]\nExec=/usr/bin/safelight\n[Desktop Action New]\nExec=/home/a/Safelight.AppImage\n"),
    ).toBeNull();
    expect(desktopEntryAppImage(entry("/opt/Safelight/safelight %U"))).toBeNull();
    expect(desktopEntryAppImage("")).toBeNull();
  });
});

describe("ancestorAppImage", () => {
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
    expect(ancestorAppImage(300, "/tmp/.mount_SafeliNEW/safelight", proc)).toBe(
      "/home/a/Applications/Safelight-3.1.0.AppImage",
    );
  });

  it("finds nothing once that Safelight has quit", () => {
    procs[300][0] = 1;
    try {
      expect(ancestorAppImage(300, "/tmp/.mount_SafeliNEW/safelight", proc)).toBeNull();
    } finally {
      procs[300][0] = 200;
    }
  });

  it("ignores a parent running another program", () => {
    expect(ancestorAppImage(200, "/tmp/.mount_SafeliOLD/safelight", proc)).toBeNull();
  });
});

describe("launcherAppImage", () => {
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
  };
  const entry = (exec: string) => `[Desktop Entry]\nName=Safelight\nExec=${exec} %U\n`;

  it("takes the place of the Safelight that started it", () => {
    expect(launcherAppImage({ ...base, ancestor: OLD })).toBe(OLD);
  });

  it("does nothing for a copy that isn't in the temp folder", () => {
    expect(launcherAppImage({ ...base, appImage: OLD, ancestor: "/home/a/other/Safelight.AppImage" })).toBeNull();
  });

  it("finds the launcher the old copy was started from once it has quit", () => {
    const env = { GIO_LAUNCHED_DESKTOP_FILE: "/home/a/.local/share/applications/safelight.desktop" };
    const readDesktopFile = (file: string) => (file === env.GIO_LAUNCHED_DESKTOP_FILE ? entry(OLD) : null);
    expect(launcherAppImage({ ...base, env, readDesktopFile })).toBe(OLD);
  });

  it("finds a desktop entry that starts a Safelight AppImage", () => {
    expect(launcherAppImage({ ...base, desktopEntries: [entry("/usr/bin/gimp"), entry(OLD)] })).toBe(OLD);
  });

  it("leaves a launcher alone when entries name different copies", () => {
    const other = "/home/a/AppImages/safelight.appimage";
    files[other] = 1500;
    try {
      expect(launcherAppImage({ ...base, desktopEntries: [entry(OLD), entry(other)] })).toBeNull();
    } finally {
      delete files[other];
    }
  });

  it("finds the one older Safelight AppImage in the folder the old copy was started from", () => {
    files["/home/a/Applications/notes.AppImage"] = 500;
    try {
      expect(
        launcherAppImage({ ...base, startFolderAppImages: ["/home/a/Applications/notes.AppImage", OLD] }),
      ).toBe(OLD);
    } finally {
      delete files["/home/a/Applications/notes.AppImage"];
    }
  });

  it("leaves that folder alone when it holds several Safelight AppImages", () => {
    const older = "/home/a/Applications/Safelight-3.0.0.AppImage";
    files[older] = 900;
    try {
      expect(launcherAppImage({ ...base, startFolderAppImages: [older, OLD] })).toBeNull();
    } finally {
      delete files[older];
    }
  });

  it("prefers a launcher over the start folder", () => {
    const other = "/home/a/Downloads/Safelight-3.0.0.AppImage";
    files[other] = 900;
    try {
      expect(launcherAppImage({ ...base, desktopEntries: [entry(OLD)], startFolderAppImages: [other] })).toBe(OLD);
    } finally {
      delete files[other];
    }
  });

  it("never replaces a launcher copy saved after this one, which may be newer", () => {
    files[OLD] = 3000;
    try {
      expect(launcherAppImage({ ...base, desktopEntries: [entry(OLD)], startFolderAppImages: [OLD] })).toBeNull();
    } finally {
      files[OLD] = 1000;
    }
  });

  it("ignores entries for other AppImages, missing files, itself and other temp copies", () => {
    files["/home/a/Other.AppImage"] = 500;
    files["/tmp/Safelight-3.2.10.AppImage"] = 500;
    try {
      expect(
        launcherAppImage({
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
    expect(launcherAppImage({ ...base, ancestor: OLD, canWrite: () => false })).toBeNull();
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
