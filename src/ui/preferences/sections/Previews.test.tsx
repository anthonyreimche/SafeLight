// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Preferences ▸ Previews ▸ Clear preview cache: it says "Cleared." only when
// the cache was cleared, and otherwise says how much was left behind.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { textIn } from "@/i18n/i18n.test-support";
import { updateSettings } from "@/state/settings-store";

const h = vi.hoisted(() => ({
  clear: (): Promise<{ failed: number }> => Promise.resolve({ failed: 0 }),
  native: false,
  /** What Rebuild thumbnails left to the grid to read again from a source. */
  refetched: 0,
  /** Whether the open project's catalogue is kept on this computer. */
  kept: false,
  moveBack: vi.fn(async () => true),
}));

vi.mock("@/raw/raw-cache", () => ({ clearRawCache: () => h.clear() }));
vi.mock("@/project/native-fs", () => ({
  isNativeFS: () => h.native,
  nativeFs: () => ({}),
}));

vi.mock("@/modules/library/import-photos", () => ({
  EAGER_CACHE_LIMIT: 1000,
  preDecodeRawsForCache: async () => {},
  rebuildThumbnails: async (photos: unknown[], onProgress?: (done: number, total: number) => void) => {
    onProgress?.(photos.length, photos.length);
    return { refetched: h.refetched };
  },
}));
vi.mock("@/project/project-store", () => ({
  projectPassSignal: () => undefined,
  useProjectStore: (select: (state: object) => unknown) =>
    select({ keptOnThisComputer: h.kept, moveCatalogueToFolder: h.moveBack, root: null }),
}));
vi.mock("./StoredCatalogsField", () => ({ StoredCatalogsField: () => null }));

const { PreviewsSection } = await import("./Previews");

const clickClear = () => fireEvent.click(screen.getByText("Clear preview cache"));

/** The field whose label is `label`: the label and what it holds. */
function fieldOf(label: string): HTMLElement {
  const field = screen.getByText(label).parentElement;
  if (!field) throw new Error(`No field labelled ${label}`);
  return field;
}

beforeEach(() => {
  h.clear = () => Promise.resolve({ failed: 0 });
  h.native = false;
  h.refetched = 0;
  h.kept = false;
});

afterEach(() => {
  updateSettings({ language: "system" });
});

describe("Catalogue location", () => {
  it("says it only applies to folders opened for the first time", () => {
    h.native = true;
    render(<PreviewsSection />);
    expect(screen.getByText(/Existing catalogues stay where they are/)).toBeTruthy();
  });
});

describe("A project kept on this computer", () => {
  it("offers to move its catalogue back to the folder", () => {
    h.native = true;
    h.kept = true;
    render(<PreviewsSection />);
    fireEvent.click(screen.getByText("Move it back to the folder…"));
    expect(h.moveBack).toHaveBeenCalledOnce();
  });

  it("says so, and why in a tooltip that names no extension", () => {
    h.native = true;
    h.kept = true;
    render(<PreviewsSection />);
    const line = screen.getByText("This project's catalogue is kept on this computer");
    expect(line.getAttribute("title")).toMatch(/other computers/i);
    expect(line.getAttribute("title")).not.toMatch(/Collab/);
  });

  it("says nothing for a project whose catalogue is in its folder", () => {
    h.native = true;
    render(<PreviewsSection />);
    expect(screen.queryByText(/kept on this computer/)).toBeNull();
  });

  it("shows it as the catalogue location, with the choice for new folders apart", () => {
    h.native = true;
    h.kept = true;
    render(<PreviewsSection />);
    const location = fieldOf("Catalogue location");
    expect(location.textContent).toContain("This project's catalogue is kept on this computer");
    expect(within(location).queryByRole("radio", { checked: true })).toBeNull();
    expect(within(fieldOf("Catalogue location for new folders")).getByRole("radio", { checked: true }).textContent).toBe(
      "In photo folder",
    );
  });

  it("shows the choice itself as the catalogue location for a project that isn't kept", () => {
    h.native = true;
    render(<PreviewsSection />);
    expect(within(fieldOf("Catalogue location")).getByRole("radio", { checked: true }).textContent).toBe("In photo folder");
    expect(screen.queryByText("Catalogue location for new folders")).toBeNull();
  });
});

describe("Project history", () => {
  it("names its name and e-mail fields for assistive technology", () => {
    h.native = true;
    render(<PreviewsSection />);
    expect(screen.getByRole("textbox", { name: "Your name" })).toBeTruthy();
    expect(screen.getByRole("textbox", { name: "Your e-mail" })).toBeTruthy();
  });

  it("explains the name in a tooltip that names no extension", () => {
    h.native = true;
    render(<PreviewsSection />);
    const name = screen.getByRole("textbox", { name: "Your name" });
    expect(name.getAttribute("title")).toMatch(/snapshot/i);
    expect(name.getAttribute("title")).not.toMatch(/Collab/);
    expect(screen.queryByText(/Collab/)).toBeNull();
  });
});

describe("Clear preview cache", () => {
  it("says it clears the cached previews of every project", () => {
    render(<PreviewsSection />);
    expect(screen.getByText(/clear the cached previews for all projects/)).toBeTruthy();
  });

  it("says Cleared when nothing was left behind", async () => {
    render(<PreviewsSection />);
    clickClear();
    expect(await screen.findByText("Cleared.")).toBeTruthy();
  });

  it("counts the previews it could not clear", async () => {
    h.clear = () => Promise.resolve({ failed: 3 });
    render(<PreviewsSection />);
    clickClear();
    expect(await screen.findByText("Couldn't clear 3 cached previews.")).toBeTruthy();
    expect(screen.queryByText("Cleared.")).toBeNull();
  });

  it("says so when the cache could not be reached", async () => {
    h.clear = () => Promise.reject(new Error("worker gone"));
    render(<PreviewsSection />);
    clickClear();
    expect(await screen.findByText("Couldn't clear the preview cache.")).toBeTruthy();
  });
});

const { useCatalogStore } = await import("@/state/catalog-store");

describe("Rebuild thumbnails", () => {
  const photos = [{ id: "a" }, { id: "b" }] as unknown as ReturnType<typeof useCatalogStore.getState>["photos"];

  it("says it rebuilt the previews of a folder", async () => {
    useCatalogStore.setState({ photos });
    render(<PreviewsSection />);
    fireEvent.click(screen.getByText("Rebuild thumbnails"));
    expect(await screen.findByText("Rebuilt 2.")).toBeTruthy();
  });

  it("says a source's previews download again as they come into view", async () => {
    h.refetched = 2;
    useCatalogStore.setState({ photos });
    render(<PreviewsSection />);
    fireEvent.click(screen.getByText("Rebuild thumbnails"));
    expect(await screen.findByText("Cleared 2 previews: each downloads again from its server when it comes into view.")).toBeTruthy();
  });
});

describe("Previews in another language", () => {
  it("switches its settings and history fields to the language chosen", () => {
    h.native = true;
    render(<PreviewsSection />);
    act(() => updateSettings({ language: "de" }));
    screen.getByText(textIn("de", "prefs.previews.source"));
    screen.getByRole("radio", { name: textIn("de", "prefs.previews.rawCache.asNeeded") });
    screen.getByRole("textbox", { name: textIn("de", "prefs.previews.history.name") });
  });

  it("counts what it could not clear in that language", async () => {
    h.clear = () => Promise.resolve({ failed: 3 });
    act(() => updateSettings({ language: "fr" }));
    render(<PreviewsSection />);
    fireEvent.click(screen.getByText(textIn("fr", "prefs.previews.clearCache")));
    expect(await screen.findByText(textIn("fr", "prefs.previews.clearFailedSome", { count: 3 }))).toBeTruthy();
  });
});
