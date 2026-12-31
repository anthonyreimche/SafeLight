// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A browse card's tag reads "category · type": the first category and the
// type badge, from the registry's fields or, for live results, the topics.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { ExtensionCard, Shelf, StoreExpanded, cardTag } from "./StoreCards";
import { useExtStoreUI } from "./store-ui";
import { FALLBACK_VOCABULARY as V } from "./store-categories";
import type { ExtensionSearchResult } from "./types";

const result = (over: Partial<ExtensionSearchResult> = {}): ExtensionSearchResult => ({
  fullName: "acme/warp",
  description: "Warps.",
  stars: 2,
  updatedAt: "2026-01-01T00:00:00Z",
  ...over,
});

beforeEach(() => useExtStoreUI.setState({ vocabulary: V }));

describe("cardTag", () => {
  it("reads the registry's first category and type", () => {
    expect(cardTag(result({ categories: ["detail", "tone"], type: "pipeline" }), V)).toBe(
      "Detail and repair · Processing",
    );
  });

  it("reads the topics of a live result", () => {
    expect(cardTag(result({ topics: ["safelight-panel", "safelight-library"] }), V)).toBe("Library · Panel");
  });

  it("shows only the part it has, or nothing", () => {
    expect(cardTag(result({ categories: ["look"], type: null }), V)).toBe("Looks");
    expect(cardTag(result({ categories: [], type: "panel" }), V)).toBe("Panel");
    expect(cardTag(result({ categories: [], type: null }), V)).toBe("");
  });
});

describe("ExtensionCard", () => {
  it("says when a workspace runs a kept version in place of the installed one", async () => {
    const { useRunningPlugins } = await import("./running-plugins");
    useRunningPlugins.setState({ ids: ["acme.warp"], instances: [{ id: "acme.warp", source: "locked", name: "Warp", version: "1.0.4" }] });
    try {
      render(
        <ExtensionCard
          index={0}
          result={result({})}
          thumb={null}
          installing={false}
          disabled={false}
          onOpen={() => {}}
          onInstall={() => {}}
          manage={{
            id: "acme.warp",
            version: "1.0.5",
            enabled: true,
            locked: false,
            local: false,
            discontinued: null,
            onToggle: () => {},
            menu: [],
            onInstallReplacement: () => {},
          }}
        />,
      );
      const badge = screen.getByText("Workspace 1.0.4");
      expect(badge.getAttribute("title")).toBe(
        "The workspace open now uses version 1.0.4 in place of 1.0.5 until you leave it",
      );
    } finally {
      useRunningPlugins.setState({ ids: [], instances: [] });
    }
  });

  it("shows the tag on the card", () => {
    render(
      <ExtensionCard
        index={0}
        result={result({ categories: ["color"], type: "panel" })}
        thumb={null}
        installing={false}
        disabled={false}
        onOpen={() => {}}
        onInstall={() => {}}
      />,
    );
    screen.getByText("Colour · Panel");
    screen.getByText("warp");
  });

  it("shows the extension's own name over the repo name", () => {
    render(
      <ExtensionCard
        index={0}
        result={result({ fullName: "acme/Colour-Harmonizer", name: "Colour Harmony" })}
        thumb={null}
        installing={false}
        disabled={false}
        onOpen={() => {}}
        onInstall={() => {}}
      />,
    );
    screen.getByText("Colour Harmony");
    expect(screen.queryByText("Colour-Harmonizer")).toBeNull();
  });

  it.each(["picture", "text"] as const)("says on a %s card where the author says the AI model runs, or nothing", (layout) => {
    const card = (over: Partial<ExtensionSearchResult>) => (
      <ExtensionCard
        index={0}
        layout={layout}
        result={result(over)}
        thumb={null}
        installing={false}
        disabled={false}
        onOpen={() => {}}
        onInstall={() => {}}
      />
    );
    const { rerender } = render(card({ ai: "local" }));
    expect(screen.getByText("Local AI").getAttribute("title")).toMatch(/^Its author says /);
    rerender(card({ ai: "server" }));
    expect(screen.getByText("Online AI").getAttribute("title")).toMatch(/^Its author says it sends photos to a server/);
    rerender(card({}));
    expect(screen.queryByText(/\bAI\b/)).toBeNull();
  });

  it("gives a truncated tag its full text on hover", () => {
    render(
      <ExtensionCard
        index={0}
        result={result({ categories: ["export"], type: "pipeline" })}
        thumb={null}
        installing={false}
        disabled={false}
        onOpen={() => {}}
        onInstall={() => {}}
      />,
    );
    expect(screen.getByText("Export and sharing · Processing").getAttribute("title")).toBe(
      "Export and sharing · Processing",
    );
  });

  // A release made for a newer Safelight doesn't exist on this build: a card
  // never names it, and an extension with no version that runs here isn't shown.
  describe("when the latest needs a newer Safelight", () => {
    afterEach(() => vi.unstubAllGlobals());
    const blocked = result({ versions: { latest: { version: "2.0.0", from: "release", minAppVersion: "99.0.0" } } });
    const card = (onInstall = () => {}) =>
      render(
        <ExtensionCard
          index={0}
          result={blocked}
          thumb={null}
          installing={false}
          disabled={false}
          onOpen={() => {}}
          onInstall={onInstall}
        />,
      );

    it("isn't shown while nothing says an older version runs here", () => {
      const { container } = card();
      expect(container.textContent).toBe("");
    });

    it("offers the newest version that runs here without naming the newer one", async () => {
      const remoteManifest = vi.fn(async () => ({ version: "2.0.0", minAppVersion: "99.0.0", compatible: "1.4.0" }));
      vi.stubGlobal("safelightNative", { plugins: { remoteManifest } });
      const onInstall = vi.fn();
      card(onInstall);
      const install = (await screen.findByRole("button", { name: "Install" })) as HTMLButtonElement;
      expect(install.disabled).toBe(false);
      expect(install.title).toBe("");
      expect(screen.queryByText(/2\.0\.0|needs Safelight/i)).toBeNull();
      expect(remoteManifest).toHaveBeenCalledWith("acme/warp");
      install.click();
      expect(onInstall).toHaveBeenCalledTimes(1);
    });

    it("isn't shown when no version runs here", async () => {
      const remoteManifest = vi.fn(async () => ({ version: "2.0.0", minAppVersion: "99.0.0", compatible: null }));
      vi.stubGlobal("safelightNative", { plugins: { remoteManifest } });
      const { container } = card();
      await vi.waitFor(() => expect(remoteManifest).toHaveBeenCalled());
      await Promise.resolve();
      expect(container.textContent).toBe("");
    });

    it("asks nothing for an extension whose latest runs here", () => {
      const remoteManifest = vi.fn(async () => null);
      vi.stubGlobal("safelightNative", { plugins: { remoteManifest } });
      render(
        <ExtensionCard
          index={0}
          result={result()}
          thumb={null}
          installing={false}
          disabled={false}
          onOpen={() => {}}
          onInstall={() => {}}
        />,
      );
      expect(remoteManifest).not.toHaveBeenCalled();
    });
  });

  it("sets its own text size, so a detail-page shelf matches the browse grid", () => {
    const { container } = render(
      <ExtensionCard
        index={0}
        result={result()}
        thumb={null}
        installing={false}
        disabled={false}
        onOpen={() => {}}
        onInstall={() => {}}
      />,
    );
    expect(container.firstElementChild?.classList.contains("text-[11px]")).toBe(true);
  });
});

describe("Shelf", () => {
  const items = [result({ fullName: "acme/a" }), result({ fullName: "acme/b" })];
  const shelf = () => (
    <Shelf title="Popular" items={items} thumbs={{}} busy={null} onOpen={() => {}} onInstall={() => {}} />
  );

  it("scrolls sideways in the pop-up", () => {
    const { container } = render(shelf());
    expect(container.querySelector(".overflow-x-auto")).not.toBeNull();
  });

  it("wraps into a grid in the expanded store", () => {
    const { container } = render(<StoreExpanded.Provider value>{shelf()}</StoreExpanded.Provider>);
    expect(container.querySelector(".overflow-x-auto")).toBeNull();
    expect(container.querySelector(".grid")).not.toBeNull();
  });
});
