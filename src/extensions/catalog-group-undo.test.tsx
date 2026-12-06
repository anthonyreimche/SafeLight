// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// api.catalog.groupUndo: an extension's command that writes the catalogue in
// several calls (a keyword rename adds the new name, then takes the old one off)
// is one undo step, and the extension hears when that step is undone or redone.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { makeScopedAPI } from "./host";
import { installMemoryStorage, photo } from "@/catalog/stored-edit.fixtures";
import { setCatalogStorage } from "@/catalog/storage";
import { useCatalogStore } from "@/state/catalog-store";
import { canUndoMetadata } from "@/state/metadata-undo";

class FakeChannel {
  postMessage(): void {}
  addEventListener(): void {}
  removeEventListener(): void {}
}

const catalog = () => useCatalogStore.getState();
const keywords = () => catalog().photos.map((p) => p.keywords);

beforeEach(() => {
  vi.stubGlobal("BroadcastChannel", FakeChannel);
  installMemoryStorage();
  useCatalogStore.setState({
    photos: [{ ...photo("a"), keywords: ["beach"] }, { ...photo("b"), keywords: ["beach"] }],
  });
});

afterEach(() => {
  setCatalogStorage(null);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("api.catalog.groupUndo", () => {
  it("makes an extension's several writes one undo step", async () => {
    const api = makeScopedAPI("acme.keywords");

    const result = await api.catalog.groupUndo("rename of keyword “beach”", async () => {
      await catalog().addKeywords(["a", "b"], ["shore"]);
      await catalog().removeKeywords(["a", "b"], ["beach"]);
      return "renamed";
    });

    expect(result).toBe("renamed");
    await catalog().undoMetadata();
    expect(keywords()).toEqual([["beach"], ["beach"]]);
    expect(canUndoMetadata()).toBe(false);
  });

  it("tells the extension of the undo and redo, and a hook that throws stops nothing", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const api = makeScopedAPI("acme.keywords");
    const onRedo = vi.fn();

    await api.catalog.groupUndo("deletion of keyword “beach”", () => catalog().removeKeywords(["a"], ["beach"]), {
      onUndo: () => {
        throw new Error("tree gone");
      },
      onRedo,
    });

    await expect(catalog().undoMetadata()).resolves.toBe(true);
    expect(keywords()).toEqual([["beach"], ["beach"]]);
    await catalog().redoMetadata();
    expect(onRedo).toHaveBeenCalledTimes(1);
    expect(keywords()).toEqual([[], ["beach"]]);
  });
});
