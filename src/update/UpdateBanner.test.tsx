// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The banner is driven end to end through the real update checker with only
// GitHub's response stubbed, because "is this release actually newer" is the
// whole point of it — mocking checkForUpdate would test nothing. Versions are
// derived from the running build rather than hard-coded, so the file survives a
// version bump.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useDownloads } from "@/state/downloads";
import { useSettings } from "@/state/settings-store";
import type { NativeUpdatesBridge } from "@/extensions/types";
import { getDismissedVersion, installVersion } from "./update-checker";
import { UpdateBanner } from "./UpdateBanner";

const mocks = vi.hoisted(() => ({ updates: null as NativeUpdatesBridge | null }));

// The install bridge is claimed once at renderer boot; null is the browser build.
vi.mock("@/native/privileged", () => ({
  claimPrivileged: () => {},
  privilegedUpdates: () => mocks.updates,
}));

// Matches APP_UPDATE_POLL_MS in UpdateBanner.
const POLL_MS = 3 * 60 * 60 * 1000;

const CURRENT = __APP_VERSION__;
const NEWER = (() => {
  const [major, minor, patch] = CURRENT.split(".").map(Number);
  return `${major}.${minor}.${patch + 1}`;
})();

const release = (version: string, prerelease = false) => ({
  tag_name: `v${version}`,
  html_url: `https://github.com/anthonyreimche/SafeLight/releases/tag/v${version}`,
  body: "",
  draft: false,
  prerelease,
  assets: [{ name: `Safelight.Setup.${version}.exe` }],
});

let fetchMock: ReturnType<typeof vi.fn>;

function serve(...releases: ReturnType<typeof release>[]) {
  fetchMock.mockResolvedValue({ ok: true, json: async () => releases });
}

/** Let the in-flight check settle, and run the clock forward when a test has
 *  faked it — user-event's own waits need the real clock, so only the polling
 *  tests switch over. */
const settle = (ms = 0) =>
  act(async () => {
    if (vi.isFakeTimers()) await vi.advanceTimersByTimeAsync(ms);
    else await new Promise((resolve) => setTimeout(resolve, ms));
  });

async function mount() {
  const view = render(<UpdateBanner />);
  await settle();
  return view;
}

const banner = () => screen.queryByRole("status");

beforeEach(() => {
  mocks.updates = null;
  useDownloads.setState({ running: [] });
  localStorage.clear();
  useSettings.setState({ checkForUpdates: true, updateChannel: "stable" });
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  // jsdom refuses to navigate; the banner opens the release page through it.
  vi.stubGlobal("open", vi.fn());
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("when it appears", () => {
  it("stays silent when the newest release is the build already running", async () => {
    serve(release(CURRENT));
    await mount();
    expect(banner()).toBeNull();
  });

  it("stays silent, without an unhandled rejection, when the release list is junk", async () => {
    const unhandled = vi.fn();
    process.on("unhandledRejection", unhandled);
    try {
      fetchMock.mockResolvedValue({ ok: true, json: async () => [null, 5, { tag_name: 7 }] });
      await mount();
      await settle(10);
      expect(unhandled).not.toHaveBeenCalled();
      expect(banner()).toBeNull();
    } finally {
      process.off("unhandledRejection", unhandled);
    }
  });

  it("stays silent when GitHub can't be reached", async () => {
    fetchMock.mockRejectedValue(new Error("offline"));
    await mount();
    expect(banner()).toBeNull();
  });

  it("announces a release that really is newer", async () => {
    serve(release(CURRENT), release(NEWER));
    await mount();
    expect(banner()?.textContent).toContain(`Safelight v${NEWER} is available.`);
  });

  // The starter opens the installed copy, so running the newest AppImage
  // beside it leaves it old (#458).
  it("offers this version's package while the installed copy is older", async () => {
    mocks.updates = {
      install: vi.fn(async () => {}),
      support: async () => "install",
      outdatedPackage: async () => "3.1.0",
    };
    serve(release(CURRENT));
    await mount();
    expect(banner()?.textContent).toContain(`Your installed Safelight is still v3.1.0. Update it to v${CURRENT}.`);
    await userEvent.setup().click(screen.getByRole("button", { name: "Download" }));
    expect(mocks.updates.install).toHaveBeenCalledWith("anthonyreimche/SafeLight", `v${CURRENT}`);
  });

  it("holds back a pre-release on the stable channel", async () => {
    serve(release(CURRENT), release(NEWER, true));
    await mount();
    expect(banner()).toBeNull();
  });

  it("offers that same pre-release once the channel asks for everything", async () => {
    useSettings.setState({ updateChannel: "all" });
    serve(release(CURRENT), release(NEWER, true));
    await mount();
    expect(banner()?.textContent).toContain(`Safelight v${NEWER} is available.`);
  });

  it("never reaches the network while the preference is off", async () => {
    useSettings.setState({ checkForUpdates: false });
    serve(release(NEWER));
    await mount();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(banner()).toBeNull();
  });

  // A version can be on GitHub for days before the Store has it.
  it("never looks for a release the Microsoft Store will bring", async () => {
    mocks.updates = { install: vi.fn(), support: vi.fn(async () => "microsoft-store" as const) };
    serve(release(NEWER));
    await mount();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(banner()).toBeNull();
  });

  it("retires a banner already on screen when the preference is turned off", async () => {
    serve(release(NEWER));
    await mount();
    expect(banner()).not.toBeNull();

    act(() => useSettings.setState({ checkForUpdates: false }));
    expect(banner()).toBeNull();
  });
});

describe("dismissing", () => {
  it("remembers a skipped release across launches", async () => {
    const user = userEvent.setup();
    serve(release(NEWER));
    const { unmount } = await mount();

    await user.click(screen.getByRole("button", { name: "Skip this release" }));
    expect(banner()).toBeNull();
    expect(getDismissedVersion()).toBe(NEWER);

    unmount();
    await mount();
    expect(banner()).toBeNull();
  });

  it("forgets a merely closed release at the next launch", async () => {
    const user = userEvent.setup();
    serve(release(NEWER));
    const { unmount } = await mount();

    await user.click(screen.getByRole("button", { name: "Close update notification" }));
    expect(banner()).toBeNull();
    expect(getDismissedVersion()).toBeNull();

    // Suppressed for the rest of this session, through any later re-check…
    act(() => useSettings.setState({ updateChannel: "all" }));
    await settle();
    expect(banner()).toBeNull();

    // …and offered again on the next launch.
    unmount();
    await mount();
    expect(banner()).not.toBeNull();
  });
});

describe("polling", () => {
  it("picks up a release published while the app was left open", async () => {
    vi.useFakeTimers();
    serve(release(CURRENT));
    await mount();
    expect(banner()).toBeNull();

    serve(release(CURRENT), release(NEWER));
    await settle(POLL_MS);
    expect(banner()?.textContent).toContain(`Safelight v${NEWER} is available.`);
  });

  it("stops once the banner is unmounted", async () => {
    vi.useFakeTimers();
    serve(release(CURRENT));
    const { unmount } = await mount();
    const callsWhileMounted = fetchMock.mock.calls.length;

    unmount();
    await settle(POLL_MS * 2);
    expect(fetchMock.mock.calls.length).toBe(callsWhileMounted);
  });
});

describe("acting on it", () => {
  const desktop = (support: Awaited<ReturnType<NonNullable<NativeUpdatesBridge["support"]>>>) => {
    const bridge = {
      install: vi.fn((_repo: string, _tag: string) => Promise.resolve()),
      support: vi.fn((_names: string[]) => Promise.resolve(support)),
    };
    mocks.updates = bridge;
    return bridge;
  };

  it("opens the release page for the version it is offering", async () => {
    const user = userEvent.setup();
    desktop("install");
    serve(release(NEWER));
    await mount();

    await user.click(screen.getByRole("button", { name: "View release" }));
    expect(window.open).toHaveBeenCalledWith(
      expect.stringContaining(`v${NEWER}`),
      "_blank",
      "noopener,noreferrer",
    );
  });

  it("offers the install when this copy can take this release's asset", async () => {
    const user = userEvent.setup();
    const bridge = desktop("install");
    serve(release(NEWER));
    await mount();

    expect(bridge.support).toHaveBeenCalledWith([`Safelight.Setup.${NEWER}.exe`]);
    await user.click(screen.getByRole("button", { name: "Download" }));
    expect(bridge.install).toHaveBeenCalledWith("anthonyreimche/SafeLight", `v${NEWER}`);
  });

  it("says the download failed, logs why, and keeps the offer", async () => {
    const user = userEvent.setup();
    const bridge = desktop("install");
    bridge.install.mockRejectedValue(new Error("Couldn't start the installer: Access is denied."));
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    serve(release(NEWER));
    await mount();

    await user.click(screen.getByRole("button", { name: "Download" }));
    await settle();
    const failure = within(banner() as HTMLElement).getByRole("alert");
    expect(failure.textContent).toBe("Couldn't download the update. Try again, or use View release.");
    expect(failure.className).toContain("text-danger");
    expect(logged).toHaveBeenCalledWith(
      "[update] couldn't install the update:",
      expect.objectContaining({ message: "Couldn't start the installer: Access is denied." }),
    );
    expect(screen.getByRole("button", { name: "Download" })).toBeTruthy();
  });

  // A Linux package goes to the software installer and Safelight stays open.
  it("shows a download started in the Extensions window", async () => {
    let finish: () => void = () => {};
    desktop("install").install.mockReturnValue(new Promise<void>((resolve) => (finish = resolve)));
    serve(release(NEWER));
    await mount();
    let taken: Promise<unknown> = Promise.resolve();
    act(() => void (taken = installVersion(`v${NEWER}`)));
    expect(banner()?.textContent).toContain("Downloading…");
    await settle();
    await act(async () => {
      finish();
      await taken;
    });
    screen.getByRole("button", { name: "Download" });
  });

  it("says where the package went once it has opened", async () => {
    const user = userEvent.setup();
    desktop("install");
    serve(release(NEWER));
    await mount();

    await user.click(screen.getByRole("button", { name: "Download" }));
    await settle();
    expect(banner()?.textContent).toContain("Opened in your software installer");
    expect(banner()?.textContent).not.toContain("Downloading");
    expect(screen.queryByRole("button", { name: "Download" })).toBeNull();
  });

  // An AppImage takes the new version's place and Safelight starts again.
  it("updates and restarts a copy that can replace itself", async () => {
    const user = userEvent.setup();
    const bridge = desktop("restart");
    bridge.install.mockReturnValue(new Promise<void>(() => {}));
    serve(release(NEWER));
    await mount();

    expect(screen.queryByRole("button", { name: "Download" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Update & restart" }));
    expect(bridge.install).toHaveBeenCalledWith("anthonyreimche/SafeLight", `v${NEWER}`);
    expect(banner()?.textContent).toContain("Downloading…");
  });

  it("says it is restarting once the update is in place", async () => {
    const user = userEvent.setup();
    desktop("restart");
    serve(release(NEWER));
    await mount();

    await user.click(screen.getByRole("button", { name: "Update & restart" }));
    await settle();
    expect(banner()?.textContent).toContain("Restarting…");
    expect(banner()?.textContent).not.toContain("software installer");
  });

  it("sends a snap to its store instead of downloading anything", async () => {
    const user = userEvent.setup();
    const bridge = desktop("store");
    serve(release(NEWER));
    await mount();

    expect(screen.getByRole("button", { name: "View release" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Download" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Open Snap Store" }));
    expect(window.open).toHaveBeenCalledWith("https://snapcraft.io/safelight", "_blank", "noopener,noreferrer");
    expect(bridge.install).not.toHaveBeenCalled();
  });

  it.each([
    ["a copy that can't install itself", () => void desktop("release-page")],
    ["the browser build", () => {}],
  ])("sends %s to the release page", async (_label, setup) => {
    const user = userEvent.setup();
    setup();
    serve(release(NEWER));
    await mount();

    expect(screen.queryByRole("button", { name: "Download" })).toBeNull();
    expect(screen.queryByRole("button", { name: "View release" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Open release page" }));
    expect(window.open).toHaveBeenCalledWith(
      expect.stringContaining(`v${NEWER}`),
      "_blank",
      "noopener,noreferrer",
    );
  });
});
