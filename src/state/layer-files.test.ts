import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { catalogStorage, setCatalogStorage, type CatalogStorage } from "@/catalog/storage";
import { LAYERS_KEY, type PixelLayer } from "@/catalog/pixel-layers";
import { installMemoryStorage, photo, snapshot } from "@/catalog/stored-edit.fixtures";
import { historyHooks } from "@/git/hooks";
import { safeName } from "@/project/fs";
import { useCatalogStore } from "./catalog-store";
import { sweepLayerFiles } from "./layer-files";

const X = "a".repeat(32);
const Y = "b".repeat(32);

const layer = (id: string): PixelLayer => ({
  id: `layer-${id[0]}`, name: "", by: "maker", visible: true, opacity: 1, blend: 0, turn: 0,
  pixels: { id, width: 2, height: 2 },
});
const holding = (...ids: string[]) => snapshot("Layer", {}, { [LAYERS_KEY]: ids.map(layer) });

let files: Map<string, Uint8Array>;
const fileOf = (owner: string, id: string) => `${safeName(owner)}.${LAYERS_KEY}.${id}.bin`;

function withFiles(storage: CatalogStorage): CatalogStorage {
  return {
    ...storage,
    getPhotoBlob: async (of, key) => files.get(`${safeName(of)}.${key}.bin`) ?? null,
    putPhotoBlob: async (of, key, data) => {
      const name = `${safeName(of)}.${key}.bin`;
      if (data) files.set(name, data);
      else files.delete(name);
    },
    listPhotoBlobFiles: async () => [...files.keys()],
  };
}

beforeEach(() => {
  files = new Map([
    [fileOf("one", X), new Uint8Array(8)],
    [fileOf("one", Y), new Uint8Array(8)],
    ["one.com.warp.field.bin", new Uint8Array(8)],
  ]);
  useCatalogStore.setState({ photos: [photo("one"), { ...photo("copy"), copyOf: "one" }] });
});
afterEach(() => vi.restoreAllMocks());

const install = (...seed: Parameters<typeof installMemoryStorage>) => {
  installMemoryStorage(...seed);
  setCatalogStorage(withFiles(catalogStorage()));
};

describe("sweepLayerFiles", () => {
  it("removes a file no step names, on the second look, and nothing else", async () => {
    install({ photoId: "one", stack: [snapshot("Original", {}), holding(X)], currentIndex: 1 });
    expect(await sweepLayerFiles()).toBe(true);
    expect(files.size).toBe(3);
    expect(await sweepLayerFiles()).toBe(false);
    expect([...files.keys()]).toEqual([fileOf("one", X), "one.com.warp.field.bin"]);
  });

  it("keeps what an undone step or a virtual copy names", async () => {
    install(
      { photoId: "one", stack: [snapshot("Original", {}), holding(X)], currentIndex: 0 },
      { photoId: "copy", stack: [holding(Y)], currentIndex: 0 },
    );
    await sweepLayerFiles();
    await sweepLayerFiles();
    expect(files.size).toBe(3);
  });

  it("keeps a file named between the looks", async () => {
    install({ photoId: "one", stack: [holding(X)], currentIndex: 0 });
    await sweepLayerFiles();
    await catalogStorage().putEditState({ photoId: "one", stack: [holding(X, Y)], currentIndex: 0 });
    await sweepLayerFiles();
    expect(files.has(fileOf("one", Y))).toBe(true);
  });

  it("keeps one the project's history leaves out for its size", async () => {
    install({ photoId: "one", stack: [holding(X)], currentIndex: 0 });
    vi.spyOn(historyHooks, "leavesOut").mockResolvedValue(true);
    await sweepLayerFiles();
    await sweepLayerFiles();
    expect(files.size).toBe(3);
  });

  it("leaves the files of a photo the catalogue doesn't hold", async () => {
    files.set(fileOf("elsewhere", X), new Uint8Array(8));
    install({ photoId: "one", stack: [holding(X, Y)], currentIndex: 0 });
    await sweepLayerFiles();
    await sweepLayerFiles();
    expect(files.has(fileOf("elsewhere", X))).toBe(true);
  });
});
