// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A photo whose file was read again with other contents (CatalogPhoto
// .fileRevision) loads anew wherever decoded pixels are kept by key, and what a
// load begun before then learned or decoded is not kept (#493).

import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/state/broadcast", () => ({ broadcast: () => {}, onBroadcast: () => () => {}, WINDOW_ID: "test-window" }));

import { rawPhoto } from "@/raw/raw-photo.test-support";
import { useCatalogStore } from "@/state/catalog-store";
import { fileReadAgainSince, rememberLearned } from "./decode-learned";
import { photoSourceKey } from "./load-image";
import { setCatalogStorage, type CatalogStorage } from "./storage";
import type { CatalogPhoto } from "./types";

afterEach(() => useCatalogStore.setState({ photos: [] }));

describe("photoSourceKey", () => {
  it.each(["a.tif", "a.jpg", "a.png", "a.heic", "a.NEF"])("changes with the contents of %s", (name) => {
    const photo = { ...rawPhoto(name), rotation: 0 };
    const key = photoSourceKey(photo);
    expect(photoSourceKey({ ...photo, fileRevision: "aa.1" })).not.toBe(key);
    expect(photoSourceKey({ ...photo, fileRevision: "bb.2" })).not.toBe(photoSourceKey({ ...photo, fileRevision: "aa.1" }));
  });

  it("stays as it was for a photo never read again", () => {
    expect(photoSourceKey({ ...rawPhoto("a.NEF"), id: "p", rotation: 90 })).toBe("p:90");
  });
});

describe("a load begun before the file was read again", () => {
  const before = rawPhoto("a.NEF");
  const store = (photo: CatalogPhoto) => {
    const putPhoto = vi.fn(async () => {});
    setCatalogStorage({ putPhoto } as unknown as CatalogStorage);
    useCatalogStore.setState({ photos: [photo] });
    return putPhoto;
  };

  it("is told from one of the file as it is now", () => {
    store({ ...before, fileRevision: "aa.1" });
    expect(fileReadAgainSince(before)).toBe(true);
    expect(fileReadAgainSince({ ...before, fileRevision: "aa.1" })).toBe(false);
  });

  it("stores nothing of what it learned", () => {
    const putPhoto = store({ ...before, fileRevision: "aa.1" });
    rememberLearned({ ...before }, { baselineExposure: 1.5 });
    expect(putPhoto).not.toHaveBeenCalled();
    rememberLearned({ ...before, fileRevision: "aa.1" }, { baselineExposure: 1.5 });
    expect(putPhoto).toHaveBeenCalledTimes(1);
  });
});
