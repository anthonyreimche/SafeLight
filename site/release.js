// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The newest release and the visitor's system, for the pages that offer the
// download: download.html, which starts it, and index.html, which names it.

(function (root) {
  "use strict";

  const API = "https://api.github.com/repos/anthonyreimche/SafeLight/releases/latest";

  // Only ARM files name their processor in a way all kinds share.
  const arm = (extension) => new RegExp(`(?:arm64|aarch64).*\\.${extension}$`, "i");
  const x64 = (extension) => new RegExp(`^(?!.*(?:arm64|aarch64)).*\\.${extension}$`, "i");

  /** Every kind of file a release carries, in list order. `target` marks the one a detected system downloads. */
  const KINDS = [
    { os: "Windows", kind: "Installer", test: x64("exe"), target: "windows" },
    { os: "Windows", kind: "Installer for ARM", test: arm("exe"), target: "windows-arm" },
    { os: "macOS", kind: "Apple Silicon", test: arm("dmg"), target: "mac-arm" },
    { os: "macOS", kind: "Intel", test: x64("dmg"), target: "mac-intel" },
    { os: "Linux", kind: "AppImage", test: x64("AppImage"), target: "linux" },
    { os: "Linux", kind: "Debian and Ubuntu (.deb)", test: x64("deb") },
    { os: "Linux", kind: "Fedora and openSUSE (.rpm)", test: x64("rpm") },
    { os: "Linux", kind: "Arch (.pacman)", test: x64("pacman") },
    { os: "Linux", kind: "Flatpak", test: x64("flatpak") },
    { os: "Linux", kind: "AppImage for ARM", test: arm("AppImage"), target: "linux-arm" },
    { os: "Linux", kind: "Debian and Ubuntu on ARM (.deb)", test: arm("deb") },
    { os: "Linux", kind: "Fedora on ARM (.rpm)", test: arm("rpm") },
    { os: "Linux", kind: "Flatpak for ARM", test: arm("flatpak") },
  ];

  /** Windows on ARM runs the x64 installer too, slower. */
  const INSTEAD = { "windows-arm": "windows" };

  const kindFor = (target) => KINDS.find((kind) => kind.target === target);

  /** "Windows", "macOS" or "Linux"; nothing for a phone or a system without a download. */
  function family(target) {
    const kind = target && kindFor(target);
    return kind ? kind.os : "";
  }

  function fileFor(release, target) {
    const kind = kindFor(target);
    if (!kind || !release || !Array.isArray(release.assets)) return undefined;
    const file = release.assets.find((asset) => kind.test.test(asset.name));
    return file || (INSTEAD[target] ? fileFor(release, INSTEAD[target]) : undefined);
  }

  const version = (release) => String(release.tag_name).replace(/^v/, "");

  /** The processor Chrome and Edge report: "x86", "arm", or "" when they don't say. */
  const architecture = (data) =>
    data
      .getHighEntropyValues(["architecture"])
      .catch(() => ({}))
      .then((hints) => hints.architecture || "");

  /**
   * Browsers without userAgentData (Safari, Firefox) can't tell an Intel Mac
   * from Apple Silicon, so Apple Silicon is the default and the download page
   * offers the Intel file next to it. Firefox says x64 on Windows on ARM too.
   */
  function detectTarget() {
    const navigator = root.navigator;
    const data = navigator.userAgentData;
    const ua = navigator.userAgent;
    const platform = data ? data.platform : "";
    if ((data && data.mobile) || /Android|iPhone|iPad|iPod|CrOS/.test(ua) || platform === "Chrome OS") return Promise.resolve(null);
    if (platform === "Windows" || (!platform && /Windows/.test(ua))) {
      if (!data) return Promise.resolve("windows");
      return architecture(data).then((processor) => (processor === "arm" ? "windows-arm" : "windows"));
    }
    if (platform === "macOS" || (!platform && /Macintosh/.test(ua))) {
      if (navigator.maxTouchPoints > 1) return Promise.resolve(null);
      if (!data) return Promise.resolve("mac-arm");
      return architecture(data).then((processor) => (processor === "x86" ? "mac-intel" : "mac-arm"));
    }
    if (platform === "Linux" || (!platform && /Linux|X11/.test(ua))) {
      if (!data) return Promise.resolve(/aarch64|arm64/.test(ua) ? "linux-arm" : "linux");
      return architecture(data).then((processor) => (processor === "arm" ? "linux-arm" : "linux"));
    }
    return Promise.resolve(null);
  }

  function latest() {
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), 8000);
    return fetch(API, { headers: { Accept: "application/vnd.github+json" }, signal: abort.signal })
      .then((response) => {
        if (!response.ok) throw new Error("GitHub answered " + response.status);
        return response.json();
      })
      .finally(() => clearTimeout(timer));
  }

  root.SafelightRelease = { KINDS, family, fileFor, version, detectTarget, latest };
})(typeof window === "undefined" ? globalThis : window);
