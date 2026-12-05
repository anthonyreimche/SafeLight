// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Removing a photo whose original is missing changes what its folder counts.

import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ recount: vi.fn() }));

vi.mock(import("@/project/project-store"), async (importOriginal) => ({
  ...(await importOriginal()),
  recountMissingPhotos: h.recount,
}));

import { photo } from "@/catalog/stored-edit.fixtures";
import { installMemoryStorage } from "@/catalog/stored-edit.fixtures";
import { useCatalogStore } from "@/state/catalog-store";
import { updateSettings } from "@/state/settings-store";
import { removeFromCatalog } from "./use-culling-shortcuts";

beforeEach(() => {
  h.recount.mockClear();
  installMemoryStorage();
  updateSettings({ confirmRemovePhotos: false });
  useCatalogStore.setState({ photos: [photo("a"), { ...photo("b"), missing: true }] });
});

describe("removeFromCatalog", () => {
  it("counts the missing photos in the folder tree again once one is removed", async () => {
    await removeFromCatalog(["b"]);
    expect(useCatalogStore.getState().photos.map((p) => p.id)).toEqual(["a"]);
    expect(h.recount).toHaveBeenCalledTimes(1);
  });

  it("leaves the folder counts alone when no removed photo was missing", async () => {
    await removeFromCatalog(["a"]);
    expect(h.recount).not.toHaveBeenCalled();
  });
});
