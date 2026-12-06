// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Preferences ▸ Previews ▸ Clear preview cache: it says "Cleared." only when
// the cache was cleared, and otherwise says how much was left behind.

import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

const h = vi.hoisted(() => ({
  clear: (): Promise<{ failed: number }> => Promise.resolve({ failed: 0 }),
  native: false,
  /** What Rebuild thumbnails left to the grid to read again from a source. */
  refetched: 0,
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
vi.mock("@/project/project-store", () => ({ projectPassSignal: () => undefined }));
vi.mock("./StoredCatalogsField", () => ({ StoredCatalogsField: () => null }));

const { PreviewsSection } = await import("./Previews");

const clickClear = () => fireEvent.click(screen.getByText("Clear preview cache"));

beforeEach(() => {
  h.clear = () => Promise.resolve({ failed: 0 });
  h.native = false;
  h.refetched = 0;
});

describe("Catalogue location", () => {
  it("says it only applies to folders opened for the first time", () => {
    h.native = true;
    render(<PreviewsSection />);
    expect(screen.getByText(/Existing catalogues stay where they are/)).toBeTruthy();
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
