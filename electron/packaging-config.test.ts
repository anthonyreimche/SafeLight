// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Linux packaging config. Setting build.deb.depends or build.flatpak.finishArgs
// replaces electron-builder's defaults instead of adding to them, so the
// defaults are restated here and must stay covered.

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import types from "./photo-types.json";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const pkg = JSON.parse(readFileSync(`${ROOT}package.json`, "utf8")) as {
  build: {
    deb: { depends: string[]; executableArgs: string[] };
    rpm: { executableArgs: string[] };
    pacman: { depends?: string[]; executableArgs: string[] };
    flatpak: { finishArgs: string[] };
    snapcraft: { base: string; core24: { confinement: string; plugs: unknown[]; environment: Record<string, string> } };
    linux: { mimeTypes: string[] };
  };
};
const flake = readFileSync(`${ROOT}flake.nix`, "utf8");
const pkgbuild = readFileSync(`${ROOT}build-scripts/aur/PKGBUILD`, "utf8");

// app-builder-lib FpmTarget.getDefaultDepends("deb")
const DEB_DEFAULTS = [
  "libgtk-3-0",
  "libnotify4",
  "libnss3",
  "libxss1",
  "libxtst6",
  "xdg-utils",
  "libatspi2.0-0",
  "libuuid1",
  "libsecret-1-0",
];

// app-builder-lib flatpakBuilderDefaults.finishArgs
const FLATPAK_DEFAULTS = [
  "--socket=wayland",
  "--socket=x11",
  "--share=ipc",
  "--device=dri",
  "--socket=pulseaudio",
  "--filesystem=home",
  "--share=network",
  "--talk-name=org.freedesktop.Notifications",
];

describe("deb package", () => {
  it("keeps electron-builder's default dependencies", () => {
    expect(pkg.build.deb.depends).toEqual(expect.arrayContaining(DEB_DEFAULTS));
  });

  it("adds audio and the gio trash helper", () => {
    expect(pkg.build.deb.depends).toEqual(
      expect.arrayContaining(["libasound2 | libasound2t64", "libglib2.0-bin", "xdg-utils"]),
    );
  });
});

describe("Arch package", () => {
  // electron-builder's own list names packages Arch has dropped, such as
  // http-parser, and pacman then refuses the whole file.
  it("needs what the AUR package needs, and what it offers as extras", () => {
    const list = (name: string) => {
      const block = new RegExp(`^${name}=\\(([^)]*)\\)`, "m").exec(pkgbuild)?.[1] ?? "";
      return [...block.matchAll(/^\s*'([^':]+)/gm)].map((m) => m[1]);
    };
    expect(list("depends")).toContain("gtk3");
    expect([...(pkg.build.pacman.depends ?? [])].sort()).toEqual([...list("depends"), ...list("optdepends")].sort());
  });
});

describe("flatpak package", () => {
  it("keeps the default sandbox holes and adds removable-media paths", () => {
    expect(pkg.build.flatpak.finishArgs).toEqual(
      expect.arrayContaining([
        ...FLATPAK_DEFAULTS,
        "--filesystem=/media",
        "--filesystem=/run/media",
        "--filesystem=/mnt",
      ]),
    );
  });
});

describe("snap package", () => {
  const { core24 } = pkg.build.snapcraft;

  // The Snap Store doesn't grant classic confinement for reaching files anywhere.
  it("stays confined and reaches photos at home and on external drives", () => {
    expect(core24.confinement).toBe("strict");
    expect(core24.plugs).toEqual(expect.arrayContaining(["home", "removable-media"]));
  });

  // Naming any plug drops the ones electron-builder would add, and Chromium
  // doesn't start without browser-support. As an object asking for allow-sandbox
  // the store would turn the snap away.
  it("lets Chromium, the extension library and sign-ins work", () => {
    expect(core24.plugs).toEqual(
      expect.arrayContaining(["browser-support", "network", "network-bind", "audio-playback"]),
    );
  });
});

describe("snap trash", () => {
  // On KDE Electron runs kioclient, which a snap doesn't have; gio hands the
  // photo to the desktop, so it lands in the person's own Trash.
  it("moves photos to the trash with gio on every desktop", () => {
    expect(pkg.build.snapcraft.core24.environment).toEqual({ ELECTRON_TRASH: "gio" });
  });
});

describe("desktop entry", () => {
  it.each(["deb", "rpm", "pacman"] as const)("%s opens every selected file (%%F)", (target) => {
    expect(pkg.build[target].executableArgs).toEqual(["%F"]);
  });

  it("flake.nix opens every selected file (%F)", () => {
    expect(flake).toMatch(/exec = "safelight %F";/);
  });

  it("flake.nix mime types are ones the app declares", () => {
    const block = /mimeTypes = \[([^\]]*)\]/.exec(flake)?.[1] ?? "";
    const listed = [...block.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
    const known = new Set(
      [...Object.values(types.standard), ...Object.values(types.raw)].filter(
        (m): m is string => m !== null,
      ),
    );
    expect(listed.length).toBeGreaterThan(0);
    expect(listed.filter((m) => !known.has(m) || !pkg.build.linux.mimeTypes.includes(m))).toEqual([]);
  });
});
