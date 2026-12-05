// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Locate… points a photo whose original is missing at the file the person picks,
// as other photo managers do: the record keeps its id, so its edits stay. Nothing
// is paired by content; the person says which file it is.

import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CatalogPhoto } from "@/catalog/types";

const h = vi.hoisted(() => ({
  confirms: [] as { title: string; message: string; confirmLabel?: string }[],
  confirmAnswers: [] as boolean[],
  choices: [] as { message: string; choices: readonly { value: string; label: string }[] }[],
  choiceAnswer: null as string | null,
  alerts: [] as { title: string; message: string }[],
  recount: vi.fn(),
}));

vi.mock("@/ui/components/ConfirmDialog", () => ({
  confirmDialog: async (o: { title: string; message: string; confirmLabel?: string }) => {
    h.confirms.push(o);
    return h.confirmAnswers.shift() ?? false;
  },
  choiceDialog: async (o: { message: string; choices: readonly { value: string; label: string }[] }) => {
    h.choices.push(o);
    return h.choiceAnswer;
  },
  alertDialog: async (o: { title: string; message: string }) => void h.alerts.push(o),
}));

vi.mock(import("@/project/project-store"), async (importOriginal) => ({
  ...(await importOriginal()),
  recountMissingPhotos: h.recount,
}));

import { installMemoryStorage, photo } from "@/catalog/stored-edit.fixtures";
import { useCatalogStore } from "@/state/catalog-store";
import { locateMissingPhoto, type LocateDeps, type PickedFile } from "./locate-missing";

const handle = (relPath: string) => ({ kind: "file", name: relPath.split("/").pop(), relPath }) as unknown as FileSystemFileHandle;
const dir = (folder: string) => ({ kind: "directory", folder }) as unknown as FileSystemDirectoryHandle;

const fileAt = (relPath: string, size = 2048): PickedFile => ({
  relPath,
  fileHandle: handle(relPath),
  directoryHandle: dir(relPath.includes("/") ? relPath.slice(0, relPath.lastIndexOf("/")) : ""),
  size,
});

const at = (id: string, relPath: string, over: Partial<CatalogPhoto> = {}): CatalogPhoto => ({
  ...photo(id),
  relPath,
  filename: relPath.slice(relPath.lastIndexOf("/") + 1),
  folder: relPath.includes("/") ? relPath.slice(0, relPath.lastIndexOf("/")) : "",
  ...over,
});

const missingAt = (id: string, relPath: string, over: Partial<CatalogPhoto> = {}) =>
  at(id, relPath, { missing: true, rating: 4, keywords: ["harbour"], ...over });

/** Deps over a disk holding `files`, the person picking `picked`, and photos `edited`. */
function deps(picked: string | "outside" | null, files: string[] = [], edited: string[] = []): LocateDeps {
  const disk = new Set(files);
  if (typeof picked === "string" && picked !== "outside") disk.add(picked);
  return {
    pick: async () => (picked === null || picked === "outside" ? picked : fileAt(picked)),
    fileAt: async (relPath) => (disk.has(relPath) ? fileAt(relPath) : null),
    hasEdits: (id) => edited.includes(id),
  };
}

const held = (id: string) => useCatalogStore.getState().photos.find((p) => p.id === id);
const ids = () => useCatalogStore.getState().photos.map((p) => p.id);

beforeEach(() => {
  h.confirms = [];
  h.confirmAnswers = [];
  h.choices = [];
  h.choiceAnswer = null;
  h.alerts = [];
  h.recount.mockClear();
  installMemoryStorage();
});

describe("Locate… for a photo whose original is missing", () => {
  it("relinks the record to the picked file, keeping its id, ratings and keywords", async () => {
    useCatalogStore.setState({ photos: [missingAt("m", "Day 1/DSC_1.NEF")] });

    await locateMissingPhoto("m", deps("Day 1/DSC_1-renamed.NEF"));

    expect(held("m")).toMatchObject({
      relPath: "Day 1/DSC_1-renamed.NEF",
      filename: "DSC_1-renamed.NEF",
      folder: "Day 1",
      fileSize: 2048,
      rating: 4,
      keywords: ["harbour"],
    });
    expect(held("m")?.missing).toBeUndefined();
    expect(held("m")?.fileHandle).not.toBeNull();
  });

  it("takes its virtual copies to the file with it", async () => {
    useCatalogStore.setState({
      photos: [missingAt("m", "DSC_1.NEF"), missingAt("m2", "DSC_1.NEF", { copyOf: "m", copyName: "copy" })],
    });

    await locateMissingPhoto("m2", deps("DSC_1b.NEF"));

    expect(held("m")).toMatchObject({ relPath: "DSC_1b.NEF" });
    expect(held("m2")).toMatchObject({ relPath: "DSC_1b.NEF", filename: "DSC_1b.NEF", copyName: "copy" });
    expect(held("m2")?.missing).toBeUndefined();
  });

  it("changes nothing when the person cancels the picker", async () => {
    const before = [missingAt("m", "DSC_1.NEF")];
    useCatalogStore.setState({ photos: before });
    await locateMissingPhoto("m", deps(null));
    expect(useCatalogStore.getState().photos).toBe(before);
  });

  it("refuses a file outside the project folder, saying why", async () => {
    useCatalogStore.setState({ photos: [missingAt("m", "DSC_1.NEF")] });
    await locateMissingPhoto("m", deps("outside"));
    expect(held("m")?.missing).toBe(true);
    expect(h.alerts).toHaveLength(1);
    expect(h.alerts[0].message).toMatch(/inside the project folder/);
  });

  describe("when the picked file is already in the catalogue as another photo", () => {
    beforeEach(() => {
      useCatalogStore.setState({ photos: [missingAt("m", "DSC_1.NEF"), at("d", "DSC_1-away.NEF")] });
    });

    it("offers to merge an unedited duplicate, then drops it for the missing record", async () => {
      h.confirmAnswers = [true];
      await locateMissingPhoto("m", deps("DSC_1-away.NEF"));

      expect(h.confirms[0].confirmLabel).toBe("Merge");
      expect(h.confirms[0].message).toContain("DSC_1-away.NEF");
      expect(ids()).toEqual(["m"]);
      expect(held("m")).toMatchObject({ relPath: "DSC_1-away.NEF", rating: 4 });
      expect(held("m")?.missing).toBeUndefined();
    });

    it("changes nothing when the merge is declined", async () => {
      await locateMissingPhoto("m", deps("DSC_1-away.NEF"));
      expect(ids()).toEqual(["m", "d"]);
      expect(held("m")?.missing).toBe(true);
    });

    it("asks which to keep when both have edits, naming both", async () => {
      h.choiceAnswer = "missing";
      await locateMissingPhoto("m", deps("DSC_1-away.NEF", [], ["m", "d"]));

      expect(h.choices[0].message).toContain("DSC_1.NEF");
      expect(h.choices[0].message).toContain("DSC_1-away.NEF");
      expect(h.choices[0].choices.map((c) => c.value)).toEqual(["other", "missing"]);
      expect(ids()).toEqual(["m"]);
      expect(held("m")).toMatchObject({ relPath: "DSC_1-away.NEF" });
    });

    it("keeps the other photo, removing the missing record, when that is the choice", async () => {
      h.choiceAnswer = "other";
      await locateMissingPhoto("m", deps("DSC_1-away.NEF", [], ["m", "d"]));
      expect(ids()).toEqual(["d"]);
      expect(held("d")).toMatchObject({ relPath: "DSC_1-away.NEF" });
      expect(h.recount).toHaveBeenCalled();
    });

    it("changes nothing when the choice is cancelled", async () => {
      await locateMissingPhoto("m", deps("DSC_1-away.NEF", [], ["d"]));
      expect(ids()).toEqual(["m", "d"]);
    });
  });

  describe("when the picked file is in another folder", () => {
    beforeEach(() => {
      useCatalogStore.setState({
        photos: [
          missingAt("a", "Old/A.NEF"),
          missingAt("b", "Old/B.NEF"),
          missingAt("c", "Old/C.NEF"),
          missingAt("x", "Elsewhere/A.NEF"),
          at("taken", "New/D.NEF"),
          missingAt("d", "Old/D.NEF"),
        ],
      });
    });

    it("offers to relink the other photos missing from the old folder found there by name", async () => {
      h.confirmAnswers = [true];
      await locateMissingPhoto("a", deps("New/A.NEF", ["New/B.NEF", "New/D.NEF"]));

      expect(h.confirms[0].confirmLabel).toBe("Relink 1");
      expect(h.confirms[0].message).toMatch(/“Old”/);
      expect(h.confirms[0].message).toMatch(/“New”/);
      expect(held("a")).toMatchObject({ relPath: "New/A.NEF" });
      expect(held("b")).toMatchObject({ relPath: "New/B.NEF" });
      expect(held("b")?.missing).toBeUndefined();
      expect(held("c")?.missing).toBe(true);
      expect(held("d")).toMatchObject({ relPath: "Old/D.NEF", missing: true });
      expect(held("x")).toMatchObject({ relPath: "Elsewhere/A.NEF", missing: true });
    });

    it("relinks only the picked photo when the offer is declined", async () => {
      await locateMissingPhoto("a", deps("New/A.NEF", ["New/B.NEF"]));
      expect(held("a")).toMatchObject({ relPath: "New/A.NEF" });
      expect(held("b")?.missing).toBe(true);
    });

    it("offers nothing when no other missing photo is found there", async () => {
      await locateMissingPhoto("a", deps("New/A.NEF"));
      expect(h.confirms).toEqual([]);
    });
  });
});
