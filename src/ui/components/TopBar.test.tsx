// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The SAFELIGHT brand text closes the project. Closing keeps every edit, so it
// asks first only when it would cut an import short.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { TopBar } from "./TopBar";
import { ConfirmDialogHost } from "./ConfirmDialog";
import { useProjectStore } from "@/project/project-store";
import { registerTopBarButton, unregisterExtension } from "@/extensions/registry";
import { usePins } from "@/extensions/pins";
import { useSeenUpdates } from "@/extensions/seen-updates";
import { useExtStoreUI, type ExtUpdateInfo } from "@/extensions/store-ui";
import { trackDownload, useDownloads } from "@/state/downloads";
import { dismissVersion, useCoreUpdate } from "@/update/update-checker";
import { closeExtensions, ExtensionsDialog } from "./ExtensionsDialog";

const closeProject = vi.fn();
const original = useProjectStore.getState().closeProject;

beforeEach(() => {
  closeProject.mockClear();
  window.history.replaceState({}, "", "/");
  useProjectStore.setState({ closeProject, opening: false, importDone: 0, importTotal: 0 });
});

afterEach(() => {
  useProjectStore.setState({ closeProject: original, opening: false, importDone: 0, importTotal: 0 });
});

function renderBar() {
  render(
    <>
      <TopBar />
      <ConfirmDialogHost />
    </>,
  );
}

describe("the SAFELIGHT brand text", () => {
  it("closes the project at once when nothing is being imported", async () => {
    renderBar();
    await userEvent.click(screen.getByRole("button", { name: "SAFELIGHT" }));
    expect(closeProject).toHaveBeenCalledTimes(1);
  });

  it("asks before closing a project that is still importing", async () => {
    useProjectStore.setState({ importDone: 40, importTotal: 100 });
    renderBar();
    await userEvent.click(screen.getByRole("button", { name: "SAFELIGHT" }));
    expect(closeProject).not.toHaveBeenCalled();

    await screen.findByRole("dialog", { name: "Close project" });
    await userEvent.click(await screen.findByRole("button", { name: "Close project" }));
    expect(closeProject).toHaveBeenCalledTimes(1);
  });

  it("keeps the project open when the question is declined", async () => {
    useProjectStore.setState({ opening: true });
    renderBar();
    await userEvent.click(screen.getByRole("button", { name: "SAFELIGHT" }));
    await userEvent.click(await screen.findByRole("button", { name: "Keep working" }));
    expect(closeProject).not.toHaveBeenCalled();
  });
});

// An extension's button sits with the built-in icons, its icon drawn as a mask
// in the bar's colour: the markup is never put into the page.
describe("extension top-bar buttons", () => {
  const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path id="sl-planted" d="M4 4h16v16H4z"/></svg>';

  afterEach(() => {
    unregisterExtension("acme");
    vi.restoreAllMocks();
  });

  it("shows the label and calls onClick", async () => {
    const onClick = vi.fn();
    registerTopBarButton("acme", { id: "acme.store", label: "Filter store", svg: SVG, onClick });
    renderBar();
    await userEvent.click(screen.getByRole("button", { name: "Filter store" }));
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Filter store" }).getAttribute("title")).toBe("Filter store");
  });

  it("never puts the svg markup into the page", () => {
    registerTopBarButton("acme", { id: "acme.store", label: "Filter store", svg: SVG, onClick: () => {} });
    renderBar();
    const button = screen.getByRole("button", { name: "Filter store" });
    expect(button.querySelector("svg, path")).toBeNull();
    expect(document.getElementById("sl-planted")).toBeNull();
    const icon = button.querySelector("span");
    expect(icon?.style.backgroundColor).toMatch(/^currentcolor$/i);
  });

  it("orders buttons by order, lower further left", () => {
    registerTopBarButton("acme", { id: "acme.b", label: "Second", svg: SVG, onClick: () => {}, order: 20 });
    registerTopBarButton("acme", { id: "acme.a", label: "First", svg: SVG, onClick: () => {}, order: 10 });
    renderBar();
    const labels = screen.getAllByRole("button").map((b) => b.getAttribute("aria-label"));
    expect(labels.indexOf("First")).toBeLessThan(labels.indexOf("Second"));
  });

  it("keeps the bar working when onClick throws", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    registerTopBarButton("acme", {
      id: "acme.broken",
      label: "Broken",
      svg: SVG,
      onClick: () => {
        throw new Error("boom");
      },
    });
    renderBar();
    await userEvent.click(screen.getByRole("button", { name: "Broken" }));
    expect(error).toHaveBeenCalledWith(expect.stringContaining("acme"), expect.any(Error));
    await userEvent.click(screen.getByRole("button", { name: "SAFELIGHT" }));
    expect(closeProject).toHaveBeenCalledTimes(1);
  });

  it("goes when its extension stops", () => {
    registerTopBarButton("acme", { id: "acme.store", label: "Filter store", svg: SVG, onClick: () => {} });
    renderBar();
    act(() => unregisterExtension("acme"));
    expect(screen.queryByRole("button", { name: "Filter store" })).toBeNull();
  });
});

// A dot on the Extensions button says something new can be updated since the
// window was last open; an arrow takes its place while something downloads.
describe("the Extensions button", () => {
  const update = (latestTag: string, over: Partial<ExtUpdateInfo> = {}): ExtUpdateInfo => ({
    latestTag,
    hasUpdate: true,
    failed: null,
    checkedAt: 0,
    ...over,
  });
  const core = (version: string) => ({
    update: { version, tag: `v${version}`, releasesUrl: "", assetNames: [] },
    skipped: null,
  });
  const button = () => screen.getByRole("button", { name: "Extensions" });
  const tag = () => button().querySelector("[data-tag]");
  const shows = () => tag()?.getAttribute("data-tag") ?? null;

  beforeEach(() => {
    localStorage.clear();
    useExtStoreUI.setState({ updates: {} });
    useCoreUpdate.setState({ update: null, skipped: null });
    useSeenUpdates.setState({ seen: {} });
    useDownloads.setState({ running: [] });
    usePins.setState({ pins: {} });
  });
  afterEach(() => act(closeExtensions));

  const mount = () =>
    render(
      <>
        <TopBar />
        <ExtensionsDialog />
      </>,
    );

  it("is plain with nothing to say", () => {
    useExtStoreUI.setState({ updates: { "acme.a": update("1.0.0", { hasUpdate: false }) } });
    mount();
    expect(shows()).toBeNull();
    expect(button().getAttribute("title")).toBe("Extensions");
  });

  it("marks updates until the window is opened, and again for a newer one", async () => {
    useExtStoreUI.setState({ updates: { "acme.a": update("1.1.0"), "acme.b": update("2.0.0") } });
    const { unmount } = mount();
    expect(shows()).toBe("updates");
    expect(button().getAttribute("title")).toBe("Extensions · 2 updates available");

    await userEvent.click(button());
    act(closeExtensions);
    expect(shows()).toBeNull();

    act(() => useExtStoreUI.setState({ updates: { "acme.a": update("1.2.0"), "acme.b": update("2.0.0") } }));
    expect(button().getAttribute("title")).toBe("Extensions · 1 update available");
    unmount();
    expect(JSON.parse(localStorage.getItem("sl_ext_updates_seen")!)).toEqual({ "acme.a": "1.1.0", "acme.b": "2.0.0" });
  });

  it("takes an update found while the window is open as seen", async () => {
    mount();
    await userEvent.click(button());
    act(() => useExtStoreUI.setState({ updates: { "acme.a": update("1.1.0") } }));
    act(closeExtensions);
    expect(shows()).toBeNull();
  });

  it("marks a new Safelight too, unless that version was skipped", () => {
    useCoreUpdate.setState(core("99.0.0"));
    mount();
    expect(shows()).toBe("updates");
    act(() => dismissVersion("99.0.0"));
    expect(shows()).toBeNull();
  });

  it("leaves out an extension kept at its version, and an update that didn't start here", () => {
    usePins.setState({ pins: { "acme.kept": "1.0.0" } });
    useExtStoreUI.setState({
      updates: {
        "acme.kept": update("1.1.0"),
        "acme.broken": update("2.0.0", { failed: { version: "2.0.0", error: "boom" } }),
      },
    });
    mount();
    expect(shows()).toBeNull();
  });

  it("shows a download in the dot's place while it runs", async () => {
    useExtStoreUI.setState({ updates: { "acme.a": update("1.1.0") } });
    mount();
    let finish: () => void = () => {};
    act(() => void trackDownload("acme/a", new Promise<void>((resolve) => (finish = resolve))));
    expect(shows()).toBe("downloading");
    expect(button().getAttribute("title")).toBe("Extensions · Downloading…");
    await act(async () => finish());
    expect(shows()).toBe("updates");
  });

  it("draws both in the theme's accent", () => {
    useExtStoreUI.setState({ updates: { "acme.a": update("1.1.0") } });
    mount();
    expect(tag()?.getAttribute("class")).toContain("bg-accent");
    act(() => useDownloads.setState({ running: ["acme/a"] }));
    expect(tag()?.getAttribute("class")).toContain("fill-accent");
  });
});
