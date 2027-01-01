// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The newest release and the visitor's system, for the pages that offer the
// download: download.html, which starts it, and index.html, which names it.

(function (root) {
  "use strict";

  const API = "https://api.github.com/repos/anthonyreimche/SafeLight/releases/latest";

  /** Every kind of file a release carries, in list order. `target` marks the one a detected system downloads. */
  const KINDS = [
    { os: "Windows", kind: "Installer", test: /\.exe$/i, target: "windows" },
    { os: "macOS", kind: "Apple Silicon", test: /-arm64\.dmg$/i, target: "mac-arm" },
    { os: "macOS", kind: "Intel", test: /^(?!.*-arm64\.dmg$).*\.dmg$/i, target: "mac-intel" },
    { os: "Linux", kind: "AppImage", test: /\.AppImage$/i, target: "linux" },
    { os: "Linux", kind: "Debian and Ubuntu (.deb)", test: /\.deb$/i },
    { os: "Linux", kind: "Fedora and openSUSE (.rpm)", test: /\.rpm$/i },
    { os: "Linux", kind: "Arch (.pacman)", test: /\.pacman$/i },
    { os: "Linux", kind: "Flatpak", test: /\.flatpak$/i },
  ];

  const kindFor = (target) => KINDS.find((kind) => kind.target === target);

  /** "Windows", "macOS" or "Linux"; nothing for a phone or a system without a download. */
  function family(target) {
    const kind = target && kindFor(target);
    return kind ? kind.os : "";
  }

  function fileFor(release, target) {
    const kind = kindFor(target);
    return kind && release && Array.isArray(release.assets) ? release.assets.find((asset) => kind.test.test(asset.name)) : undefined;
  }

  const version = (release) => String(release.tag_name).replace(/^v/, "");

  /**
   * Browsers without userAgentData (Safari, Firefox) can't tell an Intel Mac
   * from Apple Silicon, so Apple Silicon is the default and the download page
   * offers the Intel file next to it.
   */
  function detectTarget() {
    const navigator = root.navigator;
    const data = navigator.userAgentData;
    const ua = navigator.userAgent;
    const platform = data ? data.platform : "";
    if ((data && data.mobile) || /Android|iPhone|iPad|iPod|CrOS/.test(ua) || platform === "Chrome OS") return Promise.resolve(null);
    if (platform === "Windows" || (!platform && /Windows/.test(ua))) return Promise.resolve("windows");
    if (platform === "macOS" || (!platform && /Macintosh/.test(ua))) {
      if (navigator.maxTouchPoints > 1) return Promise.resolve(null);
      if (!data) return Promise.resolve("mac-arm");
      return data
        .getHighEntropyValues(["architecture"])
        .catch(() => ({}))
        .then((hints) => (hints.architecture === "x86" ? "mac-intel" : "mac-arm"));
    }
    if (platform === "Linux" || (!platform && /Linux|X11/.test(ua))) return Promise.resolve("linux");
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
