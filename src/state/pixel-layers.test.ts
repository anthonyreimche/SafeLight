// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Changing a photo's pixel layers: each change is one history step, on the open
// photo and on one that isn't, and the layers stay with their photo: no copied
// setting, pasted look or preset takes them along or takes them away.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./broadcast", () => ({ broadcast: vi.fn(), onBroadcast: () => () => {}, WINDOW_ID: "test-window" }));
vi.mock("./edited-thumbnail", () => ({ regenerateEditedThumbnail: vi.fn(), refreshStoredThumbnails: vi.fn() }));
vi.mock("@/modules/library/import-passes", () => ({ settlePendingMetadata: async () => {} }));

const PIXELS = ["a", "b", "c", "d", "e", "f"].map((c) => c.repeat(32));
let stored = 0;
vi.mock("./layer-files", () => ({
  storePixels: vi.fn(async () => ({ id: PIXELS[stored++], width: 30, height: 20 })),
  readPixels: vi.fn(async () => null),
  sweepLayerFilesSoon: vi.fn(),
}));

import { LAYERS_KEY, layersIn } from "@/catalog/pixel-layers";
import { defaultCopy, pasteLook } from "@/catalog/paste-look";
import { copySettingsSource, pasteSettings } from "@/catalog/paste-settings";
import { catalogStorage } from "@/catalog/storage";
import { installMemoryStorage, photo } from "@/catalog/stored-edit.fixtures";
import { freshParams } from "@/catalog/types";
import { registerProcessingStage, unregisterExtension } from "@/extensions/registry";
import { LAYERS_STAGE } from "@/rendering/webgl/stage-layers.fixtures";
import { useCatalogStore } from "./catalog-store";
import { useDevelopStore } from "./develop-store";
import { storePixels } from "./layer-files";
import { addLayer, layersDrawnBy, listLayers, moveLayer, removeLayer, replaceLayer, updateLayer } from "./pixel-layers";
import type { LayerInput } from "@/extensions/types";

const MAKER = "acme.maker";
const INITIAL = useDevelopStore.getState();
const s = () => useDevelopStore.getState();
const open = () => layersIn(s().paramBag);
const labels = () => s().history.map((h) => h.label);
const picture = new Blob(["png"]);
const from: LayerInput = { photoId: "open", image: {} as ImageData, key: "k", turn: 0 };

beforeEach(async () => {
  stored = 0;
  useDevelopStore.setState(INITIAL, true);
  useCatalogStore.setState({ photos: [photo("open"), { ...photo("copy"), copyOf: "open" }, photo("other")] });
  installMemoryStorage();
  await s().loadEdit("open", 5000);
});
afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe("a change to the open photo's layers", () => {
  it("adds a layer on top as one step in its maker's name, which undo takes away", async () => {
    await addLayer(MAKER, picture, { from, name: "First" });
    const id = await addLayer(MAKER, picture, { from, name: "Second", opacity: 0.5, blend: 2, recipe: { amount: 3 } });
    expect(open().map((l) => l.name)).toEqual(["First", "Second"]);
    expect(open()[1]).toMatchObject({ id, by: MAKER, opacity: 0.5, blend: 2, visible: true, recipe: { amount: 3 }, madeFrom: "k", turn: 0 });
    expect(open()[1]).not.toHaveProperty("place");
    expect(labels()).toEqual(["Original", "Add layer", "Add layer"]);
    expect(s().history[2]).toMatchObject({ source: MAKER, detail: "Second" });
    s().undo();
    expect(open()).toHaveLength(1);
    s().undo();
    expect(s().paramBag).not.toHaveProperty(LAYERS_KEY);
    s().redo();
    expect(open()).toHaveLength(1);
  });

  it("keeps a layer's place in the order, its blend mode, opacity and mask when its pixels are replaced", async () => {
    const id = await addLayer(MAKER, picture, { from, opacity: 0.4, blend: 3, mask: "m" });
    await addLayer(MAKER, picture, { from });
    await replaceLayer(MAKER, id, picture, { from: { ...from, key: "later" }, recipe: 7 });
    expect(open()[0]).toMatchObject({ id, opacity: 0.4, blend: 3, mask: "m", madeFrom: "later", recipe: 7, pixels: { id: PIXELS[2] } });
    s().undo();
    expect(open()[0].pixels.id).toBe(PIXELS[0]);
  });

  it("is the layer of whoever made its picture last, with a recipe of theirs alone", async () => {
    const id = await addLayer(MAKER, picture, { from, name: "Dream", recipe: { amount: 3 } });
    await replaceLayer("other.maker", id, picture, { from });
    expect(open()[0]).toMatchObject({ id, name: "Dream", by: "other.maker" });
    expect(open()[0]).not.toHaveProperty("recipe");
    await replaceLayer("third.maker", id, picture, { from, recipe: 7 });
    expect(open()[0]).toMatchObject({ by: "third.maker", recipe: 7 });
  });

  it("draws a drag without steps and takes it whole as one", async () => {
    const id = await addLayer(MAKER, picture, { from });
    for (const opacity of [0.9, 0.6, 0.3]) {
      const moving = updateLayer(MAKER, id, { opacity }, { live: true });
      expect(open()[0].opacity).toBe(opacity);
      await moving;
    }
    expect(labels()).toEqual(["Original", "Add layer"]);
    await updateLayer(MAKER, id, { opacity: 0.3 });
    expect(labels()).toEqual(["Original", "Add layer", "Layer opacity"]);
    expect(s().history[2].detail).toBe("acme.maker · 30%");
    s().undo();
    expect(open()[0].opacity).toBe(1);
  });

  it("moves and removes layers, a step each, and no step for a move to where it is", async () => {
    const a = await addLayer(MAKER, picture, { from, name: "a" });
    await addLayer(MAKER, picture, { from, name: "b" });
    await addLayer(MAKER, picture, { from, name: "c" });
    await moveLayer(MAKER, a, 99);
    expect(open().map((l) => l.name)).toEqual(["b", "c", "a"]);
    await moveLayer(MAKER, a, 2);
    await removeLayer(MAKER, a);
    expect(open().map((l) => l.name)).toEqual(["b", "c"]);
    expect(labels().slice(4)).toEqual(["Move layer", "Remove layer"]);
  });

  it("takes no fifth layer, and stores nothing for it", async () => {
    for (let i = 0; i < 4; i++) await addLayer(MAKER, picture, { from });
    await expect(addLayer(MAKER, picture, { from })).rejects.toThrow(/up to 4 layers/);
    expect(storePixels).toHaveBeenCalledTimes(4);
    expect(open()).toHaveLength(4);
  });

  it("leaves no step when its pixels can't be stored", async () => {
    vi.mocked(storePixels).mockRejectedValueOnce(new Error("disk full"));
    await expect(addLayer(MAKER, picture, { from })).rejects.toThrow("disk full");
    expect(labels()).toEqual(["Original"]);
  });

  it("files a virtual copy's pixels under its original", async () => {
    await s().loadEdit("copy", 5000);
    await addLayer(MAKER, picture, { from: { ...from, photoId: "copy" } });
    expect(storePixels).toHaveBeenCalledWith(catalogStorage(), "open", picture);
  });
});

it("changes a photo that isn't open through its stored edit, one step each", async () => {
  const id = await addLayer(MAKER, picture, { from: { ...from, photoId: "other" }, name: "Away" });
  await updateLayer(MAKER, id, { blend: 4 }, { photoId: "other" });
  expect((await listLayers("other"))[0]).toMatchObject({ name: "Away", blend: 4 });
  const held = await catalogStorage().getEditState("other");
  expect(held?.stack.map((e) => e.label)).toEqual(["Original", "Add layer", "Layer blend mode"]);
  expect(held?.stack[1].source).toBe(MAKER);
  expect(held?.stack.map((e) => e.detail)).toEqual([undefined, "Away", "Away · Darken"]);
  expect(open()).toEqual([]);
});

describe("the layers stay with their photo", () => {
  const layered = async () => {
    await addLayer(MAKER, picture, { from });
    s().setDynParam("acme.tone.amount", 3);
    await s().commitEdit("Tone");
    return { params: s().params, paramBag: s().paramBag };
  };

  it("out of what Copy Settings offers and copies", async () => {
    const look = await layered();
    expect(defaultCopy(look).paramBag).toEqual({ "acme.tone.amount": 3 });
    expect((await copySettingsSource("open"))?.paramBag).toEqual({ "acme.tone.amount": 3 });
  });

  it("on a photo that is pasted onto", async () => {
    const look = await layered();
    const clip = { params: {}, paramBag: { ...look.paramBag, "acme.tone.amount": 9 } };
    expect(pasteLook({ params: freshParams(5000), paramBag: {} }, clip).paramBag).toEqual({ "acme.tone.amount": 9 });
    await pasteSettings(["open"], { ...clip, sourceName: "x", fieldCount: 1 });
    expect(open()).toHaveLength(1);
  });

  it("out of a preset and its preview, and on the photo one is applied to", async () => {
    const look = await layered();
    const kept = new Map<string, string>();
    vi.stubGlobal("localStorage", { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) });
    const { usePresetsStore } = await import("./presets-store");
    usePresetsStore.getState().add("Look", {}, undefined, look.paramBag);
    expect(usePresetsStore.getState().presets.at(-1)?.paramBag).toEqual({ "acme.tone.amount": 3 });
    const others = { [LAYERS_KEY]: [], "acme.tone.amount": 5 };
    s().setPreviewParams({}, others);
    expect(layersIn(s().previewParamBag ?? {})).toHaveLength(1);
    await s().applyPreset(s().params, others);
    expect(open()).toHaveLength(1);
    expect(s().paramBag["acme.tone.amount"]).toBe(5);
  });

  it("gone with Reset, which undo brings back", async () => {
    await layered();
    await s().reset();
    expect(open()).toEqual([]);
    s().undo();
    expect(open()).toHaveLength(1);
  });
});

it("names the extension that draws them, or none", () => {
  expect(layersDrawnBy()).toBeNull();
  registerProcessingStage("acme.draws", LAYERS_STAGE);
  expect(layersDrawnBy()?.id).toBe("acme.draws");
  unregisterExtension("acme.draws");
  expect(layersDrawnBy()).toBeNull();
});
