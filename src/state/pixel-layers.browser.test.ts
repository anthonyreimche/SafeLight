// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The pixels of a layer with a real canvas and PNG codec: from the picture
// handed in, through its file, to what each frame of the photo is given to draw.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LAYERS_KEY, layersIn, type PixelLayer } from "@/catalog/pixel-layers";
import { catalogStorage, setCatalogStorage } from "@/catalog/storage";
import { installMemoryStorage, photo } from "@/catalog/stored-edit.fixtures";
import { registerProcessingStage, unregisterExtension } from "@/extensions/registry";
import { awaitsFirstLayers, exportStageVariants, getStageTextures, liveLayersBag, needStageVariants, noteLiveStageBag, subscribePixelLayers, useMissingLayerPixels } from "@/rendering/render-bridge";
import { EXPORT_LAYERS, packedLayersSize, SHARED_LAYERS_BYTES } from "@/rendering/render-bridge/pixel-layers";
import { frameStageBag } from "@/rendering/stage-bag";
import { LAYERS_STAGE, LAYERS_TEXTURE } from "@/rendering/webgl/stage-layers.fixtures";
import { MAX_LAYERS_BYTES, type LayersTextureData } from "@/rendering/webgl/stage-layers";
import { useCatalogStore } from "./catalog-store";
import { useDevelopStore } from "./develop-store";
import { addLayer, layerPicture, removeLayer, updateLayer } from "./pixel-layers";

const DRAWS = "acme.draws";
const INITIAL = useDevelopStore.getState();
let files: Map<string, Uint8Array>;

const s = () => useDevelopStore.getState();
const open = () => layersIn(s().paramBag);
const bag = () => frameStageBag(s().params, s().paramBag, "open");
const solid = (width: number, height: number, rgba: readonly number[]): ImageData =>
  new ImageData(Uint8ClampedArray.from({ length: width * height * 4 }, (_, i) => rgba[i % 4]), width, height);
const from = { photoId: "open", image: new ImageData(1, 1), key: "k", turn: 0 };

function held(name: unknown): LayersTextureData {
  return getStageTextures()[`${LAYERS_TEXTURE}#${String(name)}`] as LayersTextureData;
}

async function drawn(of: Record<string, unknown>): Promise<LayersTextureData> {
  const lease = await needStageVariants(of);
  expect(lease?.failure).toBeNull();
  const texture = held(of[LAYERS_TEXTURE]);
  lease?.release();
  return texture;
}

beforeEach(async () => {
  files = new Map();
  useDevelopStore.setState(INITIAL, true);
  useCatalogStore.setState({ photos: [photo("open")] });
  installMemoryStorage();
  setCatalogStorage({
    ...catalogStorage(),
    getPhotoBlob: async (of, key) => files.get(`${of}/${key}`) ?? null,
    putPhotoBlob: async (of, key, data) => void (data ? files.set(`${of}/${key}`, data) : files.delete(`${of}/${key}`)),
  });
  registerProcessingStage(DRAWS, LAYERS_STAGE);
  await s().loadEdit("open", 5000);
});
afterEach(() => unregisterExtension(DRAWS));

describe("a layer's pixels", () => {
  it("come back from their file as they went in, and are one file for one picture", async () => {
    const picture = solid(3, 2, [10, 20, 30, 255]);
    picture.data.set([255, 0, 128, 255], 0);
    const id = await addLayer("acme", picture, { from });
    await addLayer("acme", picture, { from });
    expect(files.size).toBe(1);
    expect([...files.keys()][0]).toBe(`open/${LAYERS_KEY}.${open()[0].pixels.id}`);
    const back = await layerPicture(id);
    const ctx = new OffscreenCanvas(3, 2).getContext("2d")!;
    ctx.drawImage(back!, 0, 0);
    expect([...ctx.getImageData(0, 0, 3, 2).data]).toEqual([...picture.data]);
  });

  it("are packed a slice each, at the largest one's size, their colour times their alpha", async () => {
    await addLayer("acme", solid(4, 2, [200, 100, 50, 255]), { from });
    await addLayer("acme", solid(2, 1, [255, 255, 255, 51]), { from });
    const texture = await drawn(bag());
    expect([texture.width, texture.height, texture.layers]).toEqual([4, 2, 2]);
    const slices = [texture.data.subarray(0, 4), texture.data.subarray(32, 36)].map((d) => [...d]);
    expect(slices).toContainEqual([200, 100, 50, 255]);
    expect(slices).toContainEqual([51, 51, 51, 51]);
  });

  it("aren't read again for a change of opacity, order or blending", async () => {
    const id = await addLayer("acme", solid(2, 2, [1, 2, 3, 255]), { from });
    const before = bag();
    await updateLayer("acme", id, { opacity: 0.5, blend: 3 });
    const after = bag();
    expect(after[LAYERS_TEXTURE]).toBe(before[LAYERS_TEXTURE]);
    expect(after[`${LAYERS_TEXTURE}.info`]).not.toEqual(before[`${LAYERS_TEXTURE}.info`]);
  });
});

describe("what a frame waits for", () => {
  it("is nothing without layers, with none showing, or with nothing to draw them", async () => {
    expect(needStageVariants(bag())).toBeNull();
    const id = await addLayer("acme", solid(2, 2, [1, 2, 3, 255]), { from });
    const lease = await needStageVariants(bag());
    expect(lease).not.toBeNull();
    lease?.release();
    await updateLayer("acme", id, { visible: false });
    expect(needStageVariants(bag())).toBeNull();
    await updateLayer("acme", id, { visible: true });
    unregisterExtension(DRAWS);
    expect(needStageVariants(bag())).toBeNull();
  });

  it("is a copy of its own for an export, let go once it is drawn", async () => {
    await addLayer("acme", solid(2, 2, [1, 2, 3, 255]), { from });
    const copies = exportStageVariants(bag());
    const lease = await needStageVariants({ ...bag(), ...copies });
    const name = copies[LAYERS_TEXTURE];
    expect(held(name).width).toBe(2);
    lease?.release();
    expect(held(name)).toBeUndefined();
  });

  it("fails an export whose layer's pixels are missing, and draws the view without it", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    await addLayer("acme", solid(2, 2, [1, 2, 3, 255]), { from });
    const gone: PixelLayer = { ...open()[0], id: "gone", name: "Haze", pixels: { id: "e".repeat(32), width: 2, height: 2 } };
    s().setDynParam(LAYERS_KEY, [...open(), gone]);
    const texture = await drawn(bag());
    expect(texture.layers).toBe(2);
    expect([...useMissingLayerPixels.getState()]).toEqual([gone.pixels.id]);
    const lease = await needStageVariants({ ...bag(), ...exportStageVariants(bag()) });
    expect(lease?.failure).toMatch(/“Haze” aren't on this computer/);
    lease?.release();
    s().setDynParam(LAYERS_KEY, [open()[0], { ...gone, visible: false }]);
    const hidden = await needStageVariants({ ...bag(), ...exportStageVariants(bag()) });
    expect(hidden?.failure).toBeNull();
    hidden?.release();
  });
});

it("the live view keeps the layers it had until the next are read", async () => {
  await addLayer("acme", solid(2, 2, [1, 2, 3, 255]), { from });
  await drawn(bag());
  const first = liveLayersBag(bag());
  expect(first[`${LAYERS_TEXTURE}.count`]).toBe(1);
  const second = await addLayer("acme", solid(2, 2, [9, 9, 9, 255]), { from });
  const next = bag();
  const meanwhile = liveLayersBag(next);
  expect(meanwhile[LAYERS_TEXTURE]).toBe(first[LAYERS_TEXTURE]);
  expect(meanwhile[`${LAYERS_TEXTURE}.count`]).toBe(1);
  await vi.waitFor(() => expect(liveLayersBag(next)[LAYERS_TEXTURE]).toBe(next[LAYERS_TEXTURE]));
  expect(liveLayersBag(next)[`${LAYERS_TEXTURE}.count`]).toBe(2);
  await removeLayer("acme", second);
  await vi.waitFor(() => expect(liveLayersBag(bag())[LAYERS_TEXTURE]).toBe(first[LAYERS_TEXTURE]));
});

it("has the live view wait for a photo's first layers alone, and not for long", async () => {
  // As the view does: what it draws is told again once layers land.
  const show = () => noteLiveStageBag(liveLayersBag(bag()));
  const stop = subscribePixelLayers(show);
  await addLayer("acme", solid(2, 2, [7, 7, 7, 255]), { from });
  show();
  expect(awaitsFirstLayers()).toBe(true);
  await vi.waitFor(() => expect(awaitsFirstLayers()).toBe(false));
  await addLayer("acme", solid(2, 2, [8, 8, 8, 255]), { from });
  show();
  expect(awaitsFirstLayers()).toBe(false);
  liveLayersBag({});
  setCatalogStorage({ ...catalogStorage(), getPhotoBlob: () => new Promise(() => {}) });
  s().setDynParam(LAYERS_KEY, [{ ...open()[0], pixels: { id: "d".repeat(32), width: 2, height: 2 } }]);
  show();
  expect(awaitsFirstLayers()).toBe(true);
  await vi.waitFor(() => expect(awaitsFirstLayers()).toBe(false), { timeout: 2_000 });
  show();
  expect(awaitsFirstLayers()).toBe(false);
  stop();
});

it("holds the live view's layers while they are hidden, and lets them go with the photo", async () => {
  const id = await addLayer("acme", solid(2, 2, [1, 2, 3, 255]), { from });
  const show = () => noteLiveStageBag(liveLayersBag(bag()));
  show();
  const name = bag()[LAYERS_TEXTURE];
  await vi.waitFor(() => expect(held(name)).toBeDefined());
  show();
  await updateLayer("acme", id, { visible: false });
  show();
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(held(name)).toBeDefined();
  noteLiveStageBag(liveLayersBag({}));
  await vi.waitFor(() => expect(held(name)).toBeUndefined());
});

describe("what an export is refused or held to", () => {
  const exported = async () => {
    const lease = await needStageVariants({ ...bag(), ...exportStageVariants(bag()) });
    lease?.release();
    return lease?.failure;
  };

  it("is refused for missing pixels one of two layers of them shows", async () => {
    await addLayer("acme", solid(2, 2, [1, 2, 3, 255]), { from });
    const gone: PixelLayer = { ...open()[0], id: "gone", name: "Haze", visible: false, pixels: { id: "e".repeat(32), width: 2, height: 2 } };
    s().setDynParam(LAYERS_KEY, [open()[0], gone, { ...gone, id: "shown", visible: true }]);
    expect(await exported()).toMatch(/“Haze” aren't on this computer/);
    s().setDynParam(LAYERS_KEY, [open()[0], gone, { ...gone, id: "shown", visible: true, opacity: 0 }]);
    expect(await exported()).toBeNull();
  });

  it("fits what one texture may take with upright pictures among wide ones", () => {
    const wide = { width: 5016, height: 3344 };
    const tall = { width: 3344, height: 5016 };
    const pictures = [wide, tall, wide, tall];
    const { width, height } = packedLayersSize(pictures, EXPORT_LAYERS);
    expect(width * height * 4 * pictures.length).toBeLessThanOrEqual(MAX_LAYERS_BYTES);
    expect(packedLayersSize([wide, wide, wide, wide], EXPORT_LAYERS)).toEqual(wide);
  });
});

it("stores a long panorama no wider than a graphics card takes", async () => {
  await addLayer("acme", solid(10_000, 10, [1, 2, 3, 255]), { from });
  expect(open()[0].pixels).toMatchObject({ width: 8192, height: 8 });
});

it("is drawn by one stage when two extensions draw layers, and by the other once that one is off", async () => {
  const OTHER = { ...LAYERS_STAGE, id: "other.layers" };
  registerProcessingStage("acme.other", OTHER);
  await addLayer("acme", solid(2, 2, [1, 2, 3, 255]), { from });
  const counts = () => [LAYERS_TEXTURE, "other.layers.layers"].map((key) => bag()[`${key}.count`] ?? 0);
  expect(counts()).toEqual([1, 0]);
  unregisterExtension(DRAWS);
  expect(counts()).toEqual([0, 1]);
  unregisterExtension("acme.other");
});

describe("packedLayersSize", () => {
  const big = { width: 4096, height: 2731 };
  const MB = 1024 * 1024;
  it.each([1, 2, 3, 4])("holds %i layer(s) to what any card can take with their mip levels", (n) => {
    const { width, height } = packedLayersSize(Array.from({ length: n }, () => big), { edge: 4096, bytes: SHARED_LAYERS_BYTES });
    expect(width * height * 4 * n * (4 / 3)).toBeLessThanOrEqual(128 * MB);
    expect(width).toBeGreaterThanOrEqual(n < 3 ? 4096 : 3060);
  });

  it("is the pictures' own size without limits", () => {
    expect(packedLayersSize([{ width: 10, height: 40 }, { width: 30, height: 20 }])).toEqual({ width: 30, height: 40 });
  });
});
