// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Reading files again for the photo menu and api.library.importInPlace: every
// photo of a file follows it, and an edited one's preview gets its edit back.

import { afterEach, expect, it, vi } from "vitest";

vi.mock("@/state/broadcast", () => ({ broadcast: () => {}, onBroadcast: () => () => {}, WINDOW_ID: "test-window" }));
vi.mock("./import-passes", () => ({ reimportPhotos: vi.fn() }));
vi.mock("@/state/edited-thumbnail", () => ({ redrawEditedPreview: vi.fn(async () => {}) }));

import type { CatalogPhoto } from "@/catalog/types";
import { rawPhoto } from "@/raw/raw-photo.test-support";
import { useCatalogStore } from "@/state/catalog-store";
import { redrawEditedPreview } from "@/state/edited-thumbnail";
import { reimportPhotos } from "./import-passes";
import { readFilesAgain } from "./read-files-again";

const photo = (id: string, over: Partial<CatalogPhoto> = {}): CatalogPhoto => ({ ...rawPhoto("a.NEF"), id, ...over });
const master = photo("master");
const copy = photo("copy", { copyOf: "master" });
const other = photo("other");

afterEach(() => {
  useCatalogStore.setState({ photos: [] });
  vi.clearAllMocks();
});

const readFor = async (asked: CatalogPhoto) => {
  useCatalogStore.setState({ photos: [master, other, copy] });
  await readFilesAgain([asked], undefined);
  return vi.mocked(reimportPhotos).mock.lastCall!;
};

it("reads the photo and its virtual copies again, whichever was asked for, and no other", async () => {
  for (const asked of [master, copy]) expect((await readFor(asked))[0].map((p) => p.id)).toEqual(["master", "copy"]);
});

it("shows what each now holds, and draws the edit again over a new preview alone", async () => {
  const onReimported = (await readFor(other))[2]!;

  onReimported(other, { decodeError: "no" });
  expect(redrawEditedPreview).not.toHaveBeenCalled();
  onReimported(other, { fileRevision: "aa.1", thumbnailBlob: new Blob(["new"]) });

  expect(useCatalogStore.getState().photos.find((p) => p.id === "other")).toMatchObject({ fileRevision: "aa.1", decodeError: "no" });
  expect(vi.mocked(redrawEditedPreview).mock.calls).toEqual([["other"]]);
});
