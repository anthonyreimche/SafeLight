// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The badges in a thumbnail's top-right corner, beside the flag: whether the
// photo is edited and its file type, each shown while Preferences ▸ Library asks
// for it, and each badge an extension registers, drawn for the cell's photo. The Library grid and the Filmstrip both
// draw their cells with Thumbnail, so both show them.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { CatalogPhoto } from "@/catalog/types";

vi.mock("@/state/thumbnail-loader", () => ({
  requestThumbnail: vi.fn(),
  cancelThumbnail: vi.fn(),
}));

import { catalogStorage, setCatalogStorage } from "@/catalog/storage";
import { installMemoryStorage, snapshot } from "@/catalog/stored-edit.fixtures";
import type { EditState } from "@/catalog/types";
import { registerThumbnailBadge, unregisterThumbnailBadge, useRegistry } from "@/extensions/registry";
import { DEFAULT_SETTINGS, updateSettings } from "@/state/settings-store";
import { Thumbnail } from "./Thumbnail";
import { BadgeMeasureProvider, badgeRowNeed, ThumbnailBadge, type BadgeMeasure } from "./ThumbnailBadge";

function photo(over: Partial<CatalogPhoto> = {}): CatalogPhoto {
  return {
    id: "p1",
    filename: "IMG_0001.NEF",
    relPath: "IMG_0001.NEF",
    folder: "",
    directoryHandle: null,
    fileHandle: null,
    thumbnailBlob: null,
    thumbnailUrl: null,
    width: 6000,
    height: 4000,
    fileSize: 1024,
    mimeType: "image/x-nikon-nef",
    rating: 0,
    colorLabel: "none",
    flag: "none",
    rotation: 0,
    keywords: [],
    dateCreated: 0,
    dateImported: 0,
    exif: {},
    ...over,
  };
}

/** A history with one step after the original. */
const edited = (photoId: string): EditState => ({
  photoId,
  stack: [snapshot("Original", {}), snapshot("Exposure", { exposure: 1 })],
  currentIndex: 1,
});

const cell = (p: CatalogPhoto) => (
  <Thumbnail photo={p} selected={false} active={false} size={120} onClick={() => {}} />
);

beforeEach(() => {
  // A cell without its preview watches for coming into view.
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  useRegistry.setState({ thumbnailBadges: {} });
  updateSettings({ thumbnailFileType: false, thumbnailEdited: true });
});

afterEach(() => {
  cleanup();
  setCatalogStorage(null);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("edited badge", () => {
  it("is on by default", () => {
    expect(DEFAULT_SETTINGS.thumbnailEdited).toBe(true);
  });

  it("marks a photo with an edit, and only that one", () => {
    installMemoryStorage(edited("a"));
    render(
      <>
        {cell(photo({ id: "a" }))}
        {cell(photo({ id: "b" }))}
      </>,
    );
    expect(screen.getAllByLabelText("Edited")).toHaveLength(1);
    expect(document.querySelector('[data-photo-id="a"] [aria-label="Edited"]')).toBeTruthy();
  });

  it("appears once an edit is stored, and goes when every step is undone", async () => {
    installMemoryStorage();
    render(cell(photo({ id: "a" })));
    expect(screen.queryByLabelText("Edited")).toBeNull();
    await act(async () => {
      await catalogStorage().putEditState(edited("a"));
    });
    expect(screen.getByLabelText("Edited")).toBeTruthy();
    await act(async () => {
      await catalogStorage().putEditState({ ...edited("a"), currentIndex: 0 });
    });
    expect(screen.queryByLabelText("Edited")).toBeNull();
  });

  it("hides while the preference is off", () => {
    installMemoryStorage(edited("a"));
    render(cell(photo({ id: "a" })));
    act(() => updateSettings({ thumbnailEdited: false }));
    expect(screen.queryByLabelText("Edited")).toBeNull();
  });

  it("sits between the extension badges and the file type", () => {
    installMemoryStorage(edited("a"));
    updateSettings({ thumbnailFileType: true });
    registerThumbnailBadge("ext.a", { id: "ext.a", component: () => <ThumbnailBadge>A</ThumbnailBadge> });
    const { container } = render(cell(photo({ id: "a", flag: "pick" })));
    const row = container.querySelector("[data-thumbnail-badges]");
    expect([...(row?.children ?? [])].map((c) => c.getAttribute("aria-label") ?? c.textContent)).toEqual([
      "A",
      "Edited",
      "NEF file",
      "Pick",
    ]);
  });
});

describe("the badge row in a small cell", () => {
  it("is held inside the cell: extension badges shrink with an ellipsis, Safelight's own marks keep their size", () => {
    installMemoryStorage(edited("a"));
    registerThumbnailBadge("ext.long", { id: "ext.long", component: () => <ThumbnailBadge title="Assigned to Barrie">Barrie</ThumbnailBadge> });
    const { container } = render(cell(photo({ id: "a", flag: "pick" })));
    const row = container.querySelector("[data-thumbnail-badges]")!;
    for (const cls of ["left-1", "right-1", "justify-end", "overflow-hidden"]) expect(row.classList.contains(cls)).toBe(true);
    const [extension] = [...row.children];
    expect(extension.classList.contains("min-w-0")).toBe(true);
    const badge = screen.getByLabelText("Assigned to Barrie");
    for (const cls of ["min-w-0", "overflow-hidden", "text-ellipsis", "whitespace-nowrap"]) expect(badge.classList.contains(cls)).toBe(true);
    expect(screen.getByLabelText("Edited").classList.contains("shrink-0")).toBe(true);
    expect(screen.getByLabelText("Pick").classList.contains("shrink-0")).toBe(true);
    unregisterThumbnailBadge("ext.long", "ext.long");
  });
});

describe("file type badge", () => {
  it("is off by default", () => {
    render(cell(photo()));
    expect(screen.queryByText("NEF")).toBeNull();
  });

  it("shows the file's extension in capitals once turned on", () => {
    updateSettings({ thumbnailFileType: true });
    render(cell(photo({ filename: "pair.jpeg" })));
    expect(screen.getByText("JPEG")).toBeTruthy();
  });

  it("follows the preference while the cell is shown", () => {
    render(cell(photo()));
    act(() => updateSettings({ thumbnailFileType: true }));
    expect(screen.getByText("NEF")).toBeTruthy();
  });

  it("shows nothing for a file without an extension", () => {
    updateSettings({ thumbnailFileType: true });
    const { container } = render(cell(photo({ filename: "README" })));
    expect(container.querySelector("[data-thumbnail-badges]")?.textContent ?? "").toBe("");
  });
});

describe("extension badges", () => {
  it("draws each registered badge for the cell's photo", () => {
    registerThumbnailBadge("ext.gps", {
      id: "ext.gps.badge",
      component: ({ photo: p }) => (p.exif.gpsLatitude !== undefined ? <ThumbnailBadge title="Has a location">GPS</ThumbnailBadge> : null),
    });
    render(
      <>
        {cell(photo({ id: "a", exif: { gpsLatitude: 49 } }))}
        {cell(photo({ id: "b" }))}
      </>,
    );
    expect(screen.getAllByText("GPS")).toHaveLength(1);
    expect(screen.getByTitle("Has a location")).toBeTruthy();
  });

  it("orders badges by `order`, the file type nearest the flag", () => {
    updateSettings({ thumbnailFileType: true });
    registerThumbnailBadge("ext.b", { id: "ext.b", order: 200, component: () => <ThumbnailBadge>B</ThumbnailBadge> });
    registerThumbnailBadge("ext.a", { id: "ext.a", order: 10, component: () => <ThumbnailBadge>A</ThumbnailBadge> });
    const { container } = render(cell(photo({ flag: "pick" })));
    const row = container.querySelector("[data-thumbnail-badges]");
    expect([...(row?.children ?? [])].map((c) => c.textContent)).toEqual(["A", "B", "NEF", "⚑"]);
  });

  it("keeps the cell when a badge throws", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    registerThumbnailBadge("ext.bad", {
      id: "ext.bad",
      component: () => {
        throw new Error("boom");
      },
    });
    registerThumbnailBadge("ext.ok", { id: "ext.ok", component: () => <ThumbnailBadge>OK</ThumbnailBadge> });
    render(cell(photo()));
    expect(screen.getByText("OK")).toBeTruthy();
    expect(screen.getByRole("option")).toBeTruthy();
  });

  it("goes when it is unregistered", () => {
    registerThumbnailBadge("ext.gps", { id: "ext.gps.badge", component: () => <ThumbnailBadge>GPS</ThumbnailBadge> });
    render(cell(photo()));
    expect(screen.getByText("GPS")).toBeTruthy();
    act(() => unregisterThumbnailBadge("ext.gps", "ext.gps.badge"));
    expect(screen.queryByText("GPS")).toBeNull();
  });
});

describe("missing original", () => {
  const imgOf = (container: HTMLElement): HTMLImageElement => {
    const img = container.querySelector("img");
    if (!img) throw new Error("the cell shows no preview");
    return img;
  };

  it("marks a photo whose original wasn't found, saying where it was in the tooltip", () => {
    render(cell(photo({ missing: true })));
    const badge = screen.getByLabelText(/^Original missing/);
    expect(badge.getAttribute("title")).toContain("IMG_0001.NEF");
    expect(badge.closest("[data-thumbnail-badges]")).toBeTruthy();
  });

  it("marks no photo whose original is there", () => {
    render(cell(photo()));
    expect(screen.queryByLabelText(/^Original missing/)).toBeNull();
  });

  it("dims its stored preview", () => {
    const { container } = render(cell(photo({ missing: true, thumbnailUrl: "blob:missing-1" })));
    fireEvent.load(imgOf(container));
    expect(imgOf(container).style.opacity).toBe("0.4");
  });

  it("shows a still mark, not a skeleton, when it has no stored preview", () => {
    const { container } = render(cell(photo({ missing: true })));
    expect(container.querySelector(".sl-breathe")).toBeNull();
  });
});

describe("a badge's short label", () => {
  // The badges' full labels need their text's width, whatever the boxes have
  // shrunk to: a fake measurer stands in for the canvas, 6 px a character.
  const measure = (available: number): BadgeMeasure => ({
    label: (_badge, text) => text.length * 6,
    natural: () => 10,
    available: () => available,
  });

  const register = () => {
    registerThumbnailBadge("ext.collab", { id: "ext.collab.stage", component: () => <ThumbnailBadge title="Stage: Edited" short="E">Edited</ThumbnailBadge> });
    registerThumbnailBadge("ext.collab", { id: "ext.collab.who", component: () => <ThumbnailBadge title="Assigned to Barrie" short="B">Barrie</ThumbnailBadge> });
  };
  const unregister = () => {
    unregisterThumbnailBadge("ext.collab", "ext.collab.stage");
    unregisterThumbnailBadge("ext.collab", "ext.collab.who");
  };

  it("takes the badge's place when the row is too narrow for every full label, the full one staying the tooltip", () => {
    register();
    // 61 px of row, as in a 72 px filmstrip cell; "Edited" and "Barrie" need 36 px each.
    render(<BadgeMeasureProvider value={measure(61)}>{cell(photo({ id: "a" }))}</BadgeMeasureProvider>);
    const stage = screen.getByLabelText("Stage: Edited");
    expect(stage.textContent).toBe("E");
    expect(stage.getAttribute("title")).toBe("Stage: Edited");
    expect(screen.getByLabelText("Assigned to Barrie").textContent).toBe("B");
    unregister();
  });

  it("isn't used while the full labels fit", () => {
    register();
    render(<BadgeMeasureProvider value={measure(400)}>{cell(photo({ id: "a" }))}</BadgeMeasureProvider>);
    expect(screen.getByLabelText("Stage: Edited").textContent).toBe("Edited");
    unregister();
  });
});

describe("the width a badge row needs", () => {
  it("counts each badge's full label, not the box it shrank to, and the marks as they are", () => {
    const row = document.createElement("div");
    const wrapper = document.createElement("div");
    const badge = document.createElement("div");
    badge.className = "sl-thumbnail-badge";
    badge.dataset.badgeFull = "Edited";
    badge.textContent = "E";
    wrapper.append(badge);
    const flag = document.createElement("div");
    row.append(wrapper, flag);
    const need = badgeRowNeed(row, { label: (_b, text) => text.length * 6, natural: () => 12, available: () => 0 });
    expect(need).toBe(36 + 12 + 2);
  });
});

