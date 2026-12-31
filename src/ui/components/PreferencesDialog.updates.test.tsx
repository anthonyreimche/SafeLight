// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Preferences ▸ Updates offers an in-app install only where this copy can take
// the release's asset, and Update & restart where it replaces itself (an
// AppImage); everywhere else (Flatpak, the browser build, a release without
// this platform's asset) it points at the release page.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { openPreferences, PreferencesDialog } from "./PreferencesDialog";
import { resetSettings, updateSettings } from "@/state/settings-store";
import type { NativeUpdatesBridge, UpdateSupport } from "@/extensions/types";

const mocks = vi.hoisted(() => ({ updates: null as NativeUpdatesBridge | null }));

vi.mock("@/native/privileged", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/native/privileged")>()),
  privilegedUpdates: () => mocks.updates,
}));

class SilentChannel {
  postMessage(): void {}
  addEventListener(): void {}
  removeEventListener(): void {}
}

const NEWER = (() => {
  const [major, minor, patch] = __APP_VERSION__.split(".").map(Number);
  return `${major}.${minor}.${patch + 1}`;
})();
const RELEASE_URL = `https://github.com/anthonyreimche/SafeLight/releases/tag/v${NEWER}`;

const desktop = (support: UpdateSupport) => {
  const bridge = {
    install: vi.fn((_repo: string, _tag: string) => Promise.resolve()),
    support: vi.fn((_names: string[]) => Promise.resolve(support)),
  };
  mocks.updates = bridge;
  return bridge;
};

beforeEach(() => {
  mocks.updates = null;
  localStorage.clear();
  resetSettings();
  vi.stubGlobal("BroadcastChannel", SilentChannel);
  vi.stubGlobal("open", vi.fn());
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({
      ok: true,
      json: async () => [
        {
          tag_name: `v${NEWER}`,
          html_url: RELEASE_URL,
          body: "Notes",
          draft: false,
          prerelease: false,
          assets: [{ name: `Safelight.Setup.${NEWER}.exe` }],
        },
      ],
    })),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

async function showReleases() {
  const user = userEvent.setup();
  render(<PreferencesDialog />);
  act(() => openPreferences("Updates"));
  await user.click(screen.getByRole("button", { name: "Load releases" }));
  await screen.findByText(`v${NEWER}`);
  await act(async () => {});
  return user;
}

describe("Preferences ▸ Updates ▸ Release history", () => {
  it("offers the install where this copy can take the release's asset", async () => {
    const bridge = desktop("install");
    const user = await showReleases();

    expect(bridge.support).toHaveBeenCalledWith([`Safelight.Setup.${NEWER}.exe`]);
    expect(screen.getByRole("button", { name: "View release" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Download" }));
    expect(bridge.install).toHaveBeenCalledWith("anthonyreimche/SafeLight", `v${NEWER}`);
  });

  // A Linux package goes to the software installer and Safelight stays open.
  it("says where the package went once it has opened", async () => {
    desktop("install");
    const user = await showReleases();

    await user.click(screen.getByRole("button", { name: "Download" }));
    expect(await screen.findByText("Opened in your software installer")).toBeTruthy();
    expect(screen.queryByText("Downloading…")).toBeNull();
  });

  // An AppImage takes the new version's place and Safelight starts again.
  it("updates and restarts a copy that can replace itself", async () => {
    const bridge = desktop("restart");
    const user = await showReleases();

    expect(screen.queryByRole("button", { name: "Download" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Update & restart" }));
    expect(bridge.install).toHaveBeenCalledWith("anthonyreimche/SafeLight", `v${NEWER}`);
    expect(await screen.findByText("Restarting…")).toBeTruthy();
  });

  // The store only has the newest version, so there is nothing to get for a row.
  it("only shows a snap what each release brought", async () => {
    desktop("store");
    await showReleases();

    expect(screen.getByRole("button", { name: "View release" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Download" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Open Snap Store" })).toBeNull();
  });

  it.each([
    ["a copy that can't install itself", () => void desktop("release-page")],
    ["the browser build", () => {}],
  ])("sends %s to the release page", async (_label, setup) => {
    setup();
    const user = await showReleases();

    expect(screen.queryByRole("button", { name: "Download" })).toBeNull();
    expect(screen.queryByRole("button", { name: "View release" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Open release page" }));
    expect(window.open).toHaveBeenCalledWith(RELEASE_URL, "_blank", "noopener,noreferrer");
  });
});

// #422: a tester goes back by choosing full releases only.
describe("Preferences ▸ Updates ▸ on a pre-release", () => {
  const entry = (version: string, prerelease = false) => ({
    tag_name: `v${version}`,
    html_url: `https://github.com/anthonyreimche/SafeLight/releases/tag/v${version}`,
    body: "Notes",
    draft: false,
    prerelease,
    assets: [{ name: `Safelight.Setup.${version}.exe` }],
  });

  const running = (version: string, releases: unknown[]) => {
    vi.stubGlobal("safelightNative", {
      appVersion: async () => version,
      releases: { fetch: async () => releases },
    });
  };

  async function openUpdates() {
    const user = userEvent.setup();
    updateSettings({ updateChannel: "all" });
    render(<PreferencesDialog />);
    act(() => openPreferences("Updates"));
    return user;
  }

  it("offers the latest full release when pre-releases are turned off", async () => {
    const bridge = desktop("install");
    running("3.4.0-beta.2", [entry("3.4.0-beta.2", true), entry("3.3.0")]);
    const user = await openUpdates();

    await user.click(screen.getByRole("radio", { name: "Stable only" }));
    await user.click(await screen.findByRole("button", { name: "Go back to v3.3.0" }));

    expect(bridge.install).toHaveBeenCalledWith("anthonyreimche/SafeLight", "v3.3.0");
  });

  it("stays put when that release can't open the catalogues", async () => {
    desktop("install");
    running("3.4.0-beta.2", [entry("3.2.4")]);
    const user = await openUpdates();

    await user.click(screen.getByRole("radio", { name: "Stable only" }));

    expect(await screen.findByText(/v3\.2\.4 can't open catalogues saved by this version/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Go back/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Download" })).toBeNull();
  });

  it("checks nothing when a full release is running", async () => {
    desktop("install");
    const fetchList = vi.fn(async () => [entry("3.3.0")]);
    vi.stubGlobal("safelightNative", { appVersion: async () => "3.3.0", releases: { fetch: fetchList } });
    const user = await openUpdates();

    await user.click(screen.getByRole("radio", { name: "Stable only" }));
    await act(async () => {});

    expect(fetchList).not.toHaveBeenCalled();
  });

  it("offers no download of an earlier release that can't open the catalogues", async () => {
    desktop("install");
    running("3.4.0-beta.2", [entry("3.2.4")]);
    const user = await openUpdates();

    await user.click(screen.getByRole("button", { name: "Load releases" }));
    await screen.findByText("v3.2.4");
    await act(async () => {});

    expect(screen.getByText("Can't open your catalogues")).toBeTruthy();
    expect(screen.getByRole("button", { name: "View release" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Download" })).toBeNull();
  });
});

describe("Preferences ▸ Updates ▸ Manual check", () => {
  it("sends a copy that can't install itself to the release page", async () => {
    desktop("release-page");
    const user = userEvent.setup();
    render(<PreferencesDialog />);
    act(() => openPreferences("Updates"));
    await user.click(screen.getByRole("button", { name: "Check now" }));
    await screen.findByText(`v${NEWER} is available`);
    await act(async () => {});

    expect(screen.queryByRole("button", { name: "Download" })).toBeNull();
    expect(screen.getByRole("button", { name: "Open release page" })).toBeTruthy();
  });

  it("says who updates a copy from the Microsoft Store, and offers no check of its own", async () => {
    desktop("microsoft-store");
    render(<PreferencesDialog />);
    act(() => openPreferences("Updates"));

    expect(await screen.findByText("The Microsoft Store keeps this copy of Safelight up to date.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Check now" })).toBeNull();
    expect(screen.queryByText("Check for updates on startup")).toBeNull();
    expect(screen.queryByText("Update channel")).toBeNull();
  });

  it("still shows a copy from the Microsoft Store what each release brought", async () => {
    desktop("microsoft-store");
    await showReleases();
    expect(screen.getByRole("button", { name: "View release" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Download" })).toBeNull();
  });

  it("sends a snap to its store", async () => {
    desktop("store");
    const user = userEvent.setup();
    render(<PreferencesDialog />);
    act(() => openPreferences("Updates"));
    await user.click(screen.getByRole("button", { name: "Check now" }));
    await user.click(await screen.findByRole("button", { name: "Open Snap Store" }));

    expect(window.open).toHaveBeenCalledWith("https://snapcraft.io/safelight", "_blank", "noopener,noreferrer");
    expect(screen.queryByRole("button", { name: "Download" })).toBeNull();
  });
});
