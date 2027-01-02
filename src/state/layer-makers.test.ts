// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A layer made before the edit under it changed: which changes count, and its
// maker making it again. The store, history and registry run as they are; the
// photo's pixels and the layer's files are faked.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./broadcast", () => ({ broadcast: vi.fn(), onBroadcast: () => () => {}, WINDOW_ID: "test-window" }));
vi.mock("./edited-thumbnail", () => ({ regenerateEditedThumbnail: vi.fn(), refreshStoredThumbnails: vi.fn() }));
vi.mock("@/modules/library/import-passes", () => ({ settlePendingMetadata: async () => {} }));

let stored = 0;
vi.mock("./layer-files", () => ({
  storePixels: vi.fn(async () => ({ id: String(stored++).padStart(32, "0"), width: 30, height: 20 })),
  readPixels: vi.fn(async () => null),
  sweepLayerFilesSoon: vi.fn(),
}));
vi.mock("./headless-frame", () => ({
  renderPhotoStageSource: vi.fn(async () => ({ data: new Uint8ClampedArray(4), width: 1, height: 1 })),
}));

import { layersIn, type PixelLayer } from "@/catalog/pixel-layers";
import { catalogStorage } from "@/catalog/storage";
import { installMemoryStorage, photo } from "@/catalog/stored-edit.fixtures";
import { freshParams, type DevelopParams, type Mask } from "@/catalog/types";
import type { LayerInput, LayerMaker, ProcessingStageContribution } from "@/extensions/types";
import { CORE_EXTENSION_ID } from "@/extensions/core-extension";
import { registerLayerMaker, registerProcessingStage, unregisterExtension } from "@/extensions/registry";
import { useRunningPlugins } from "@/extensions/running-plugins";
import { LAYERS_STAGE } from "@/rendering/webgl/stage-layers.fixtures";
import { useCatalogStore } from "./catalog-store";
import { useDevelopStore } from "./develop-store";
import { renderPhotoStageSource } from "./headless-frame";
import { layerInputKey } from "./layer-input-key";
import { outdatedLayers, remakeLayer } from "./layer-makers";
import { addLayer, layerInput, listLayers, removeLayer, updateLayer } from "./pixel-layers";

const MAKER = "acme.maker";
const DRAWS = "acme.draws";
const INITIAL = useDevelopStore.getState();
const s = () => useDevelopStore.getState();
const open = () => layersIn(s().paramBag);
const labels = () => s().history.map((h) => h.label);
const picture = new Blob(["png"]);

const stage = (id: string, over: Partial<ProcessingStageContribution> = {}): ProcessingStageContribution => ({
  id,
  name: id,
  phase: "scene-linear",
  glsl: "lin *= amount;",
  uniforms: [{ key: "amount", glslType: "float", default: 1 }],
  ...over,
});

const mask = (over: Partial<Mask> = {}): Mask =>
  ({
    id: "m",
    name: "Sky",
    visible: true,
    invert: false,
    opacity: 100,
    adj: Object.fromEntries(
      ["exposure", "contrast", "highlights", "shadows", "whites", "blacks", "saturation", "vibrance", "temperature", "tint", "texture", "clarity", "dehaze", "sharpness"].map((k) => [k, 0]),
    ),
    panels: [],
    components: [{ id: "c", kind: "radial", mode: "add", invert: false, radial: { cx: 0.5, cy: 0.5, rx: 0.3, ry: 0.3, feather: 0.5, angle: 0 } }],
    ...over,
  }) as Mask;

const make = vi.fn<LayerMaker["make"]>();

beforeEach(async () => {
  stored = 0;
  vi.stubGlobal("ImageData", class {});
  useDevelopStore.setState(INITIAL, true);
  useCatalogStore.setState({ photos: [photo("open"), { ...photo("copy"), copyOf: "open" }, photo("other")] });
  installMemoryStorage();
  registerProcessingStage(DRAWS, LAYERS_STAGE);
  make.mockReset().mockResolvedValue(picture);
  registerLayerMaker(MAKER, { make });
  await s().loadEdit("open", 5000);
});
afterEach(() => {
  [DRAWS, MAKER, "acme.tone", "acme.grain", "acme.look"].forEach(unregisterExtension);
  vi.unstubAllGlobals();
});

describe("the edit a layer was made from", () => {
  const key = (params: Partial<DevelopParams> = {}, paramBag: Record<string, unknown> = {}) =>
    layerInputKey({ params: { ...freshParams(5000), ...params }, paramBag });

  beforeEach(() => {
    registerProcessingStage("acme.tone", stage("acme.tone"));
    registerProcessingStage("acme.tone", stage("acme.tone.auto", { uniforms: [{ key: "level", glslType: "float", default: 0, computed: true }] }));
    registerProcessingStage("acme.grain", stage("acme.grain", { phase: "effects", priority: 60, space: { encoding: "perceptual" }, glsl: "c *= amount;" }));
    registerProcessingStage("acme.look", stage("acme.look", { phase: "output-encode", viewOnly: true, space: { encoding: "perceptual" }, glsl: "c *= amount;" }));
  });

  it("is another once a setting under the layers changes", () => {
    const keys = [
      key(),
      key({ exposure: 1 }),
      key({}, { "acme.tone.amount": 2 }),
      key({}, { "acme.tone.points": [1, 2] }),
      key({}, { "acme.tone:state": { mode: "off" } }),
      key({ masks: [mask({ adj: { ...mask().adj, exposure: 1 } })] }),
      key({ masks: [mask({ bag: { "acme.tone.amount": 2 } })] }),
    ];
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("is the same whatever is done to the frame, over the layers or for the view alone", () => {
    const grain = { ...freshParams(5000).grain, amount: 40 };
    const vignette = { ...freshParams(5000).vignette, amount: -40 };
    for (const same of [
      key({ straighten: 3, crop: { x: 0.1, y: 0.1, width: 0.5, height: 0.5 }, grain, vignette }),
      key({}, { "acme.grain.amount": 3 }),
      key({}, { "acme.look.f.one": { on: true } }),
      key({}, { "acme.grain:state": { mode: "off" } }),
      key({}, { "core.layers": [{ id: "x" }] }),
    ])
      expect(same).toBe(key());
  });

  it("is the same whatever layers there are, beside Safelight's own stages too", () => {
    registerProcessingStage(CORE_EXTENSION_ID, stage("core.own"));
    expect(key({}, { "core.layers": [{ id: "x" }] })).toBe(key());
    unregisterExtension(CORE_EXTENSION_ID);
  });

  it("is the same for a mask that adjusts nothing, such as one made to limit a layer", () => {
    expect(key({ masks: [mask()] })).toBe(key());
    expect(key({ masks: [mask({ bag: { "acme.grain.amount": 2 } })] })).toBe(key());
    const adj = { ...mask().adj, exposure: 1 };
    expect(key({ masks: [mask({ adj, visible: false })] })).toBe(key());
    expect(key({ masks: [mask({ adj, name: "Renamed" })] })).toBe(key({ masks: [mask({ adj })] }));
  });

  it("is the same for a value back at its default, or worked out for the photo", () => {
    expect(key({}, { "acme.tone.amount": 1 })).toBe(key());
    expect(key({}, { "acme.tone.auto.level": 0.7 })).toBe(key());
  });

  it("leaves out what an extension that is off would do, as the photo does", () => {
    unregisterExtension("acme.grain");
    expect(key({}, { "acme.grain.amount": 3 })).toBe(key());
  });

  it("can't be told while nothing draws layers", () => {
    unregisterExtension(DRAWS);
    expect(key()).toBeNull();
  });
});

describe("a layer made before the latest edits", () => {
  const made = async (name = "Dream"): Promise<string> => {
    const from = await layerInput();
    return addLayer(MAKER, picture, { from: from!, name, opacity: 0.4, blend: 3, mask: "m", recipe: { amount: 3 } });
  };
  const edit = async (exposure = 1) => {
    s().setParam("exposure", exposure);
    await s().commitEdit("Exposure");
  };
  const outdated = () => outdatedLayers(open(), { params: s().params, paramBag: s().paramBag }, "open");

  it("is told once the edit under it changed, until undone", async () => {
    const id = await made();
    expect(outdated()).toEqual([]);
    await edit();
    expect(outdated()).toEqual([{ id, updating: false, blocked: null }]);
    s().undo();
    expect(outdated()).toEqual([]);
  });

  it("is made again by its maker from the photo as it is now, its settings and recipe kept, in one step", async () => {
    const id = await made();
    await edit();
    const before = open()[0];
    await remakeLayer(id);
    expect(make).toHaveBeenCalledWith(expect.objectContaining({ photoId: "open", key: expect.any(String) }), before, expect.any(AbortSignal));
    expect(open()[0]).toMatchObject({ id, name: "Dream", opacity: 0.4, blend: 3, mask: "m", recipe: { amount: 3 } });
    expect(open()[0].pixels.id).not.toBe(before.pixels.id);
    expect(outdated()).toEqual([]);
    expect(labels()).toEqual(["Original", "Add layer", "Exposure", "Update layer"]);
    expect(s().history[3]).toMatchObject({ source: MAKER, detail: "Dream" });
    s().undo();
    expect(open()[0].pixels.id).toBe(before.pixels.id);
  });

  it("asks for the photo no larger than the layer's own picture", async () => {
    const id = await made();
    await remakeLayer(id);
    expect(vi.mocked(renderPhotoStageSource).mock.lastCall?.[4]).toBe(30);
  });

  it("says why it can't be made again: its maker is off, has no way to, or refuses this one", async () => {
    const id = await made();
    await edit();
    registerLayerMaker(MAKER, { blocked: (l: PixelLayer) => `no ${l.name} here`, make });
    expect(outdated()).toEqual([{ id, updating: false, blocked: "no Dream here" }]);
    await expect(remakeLayer(id)).rejects.toThrow("no Dream here");
    unregisterExtension(MAKER);
    expect(outdated()[0].blocked).toMatch(/Only acme\.maker.*Turn it on/);
    await expect(remakeLayer(id)).rejects.toThrow(/Only acme\.maker/);
    useRunningPlugins.setState({ ids: [MAKER] });
    expect(outdated()[0].blocked).toBe("acme.maker, which made this layer, can't make it again.");
    useRunningPlugins.setState({ ids: [] });
    expect(make).not.toHaveBeenCalled();
  });

  it("takes a maker whose refusal throws as one that can't", async () => {
    const id = await made();
    await edit();
    registerLayerMaker(MAKER, { blocked: () => { throw new Error("bad recipe"); }, make });
    expect(outdated()).toEqual([{ id, updating: false, blocked: "bad recipe" }]);
  });

  describe("while its maker works", () => {
    let finish: (made: Blob) => void;
    let fail: (e: unknown) => void;
    const running = async () => {
      const id = await made();
      await edit();
      make.mockImplementation(() => new Promise((resolve, reject) => ([finish, fail] = [resolve, reject])));
      return id;
    };
    const atWork = () => vi.waitFor(() => expect(make).toHaveBeenCalled());

    it("says so, and a second ask joins the run", async () => {
      const id = await running();
      const first = remakeLayer(id);
      const second = remakeLayer(id);
      await atWork();
      expect(outdated()).toEqual([{ id, updating: true, blocked: null }]);
      finish(picture);
      await Promise.all([first, second]);
      expect(make).toHaveBeenCalledTimes(1);
      expect(labels().filter((l) => l === "Update layer")).toHaveLength(1);
      expect(outdated()).toEqual([]);
    });

    it("keeps the layer as it was when it fails or is stopped", async () => {
      const id = await running();
      const before = open()[0];
      const failing = remakeLayer(id);
      await atWork();
      fail(new Error("no filter"));
      await expect(failing).rejects.toThrow("no filter");
      make.mockClear();
      const stop = new AbortController();
      const stopped = remakeLayer(id, { signal: stop.signal });
      await atWork();
      stop.abort();
      finish(picture);
      await expect(stopped).rejects.toMatchObject({ name: "AbortError" });
      expect(open()).toEqual([before]);
      expect(labels()).not.toContain("Update layer");
      expect(outdated()[0].updating).toBe(false);
    });

    it("updates the photo it was asked for when another is open by the end", async () => {
      const id = await running();
      const work = remakeLayer(id);
      await atWork();
      await s().loadEdit("other", 5000);
      finish(picture);
      await work;
      expect(open()).toEqual([]);
      expect(labels()).toEqual(["Original"]);
      const held = await catalogStorage().getEditState("open");
      expect(held?.stack.map((e) => e.label)).toEqual(["Original", "Add layer", "Exposure", "Update layer"]);
    });

    it("says it was made before an edit that came during the run", async () => {
      const id = await running();
      const work = remakeLayer(id);
      await atWork();
      await edit(2);
      finish(picture);
      await work;
      expect(outdated().map((o) => o.id)).toEqual([id]);
    });

    it("makes no step for a layer, or a photo, gone by the end", async () => {
      const id = await running();
      const work = remakeLayer(id);
      await atWork();
      await removeLayer(MAKER, id);
      finish(picture);
      await work;
      expect(labels().at(-1)).toBe("Remove layer");
      s().undo();
      make.mockClear();
      const lost = remakeLayer(id);
      await atWork();
      await s().loadEdit("other", 5000);
      useCatalogStore.setState({ photos: [photo("other")] });
      finish(picture);
      await lost;
    });

    it("keeps what is changed on the layer during the run", async () => {
      const id = await running();
      const work = remakeLayer(id);
      await atWork();
      await updateLayer(MAKER, id, { opacity: 0.9, name: "Mine" });
      finish(picture);
      await work;
      expect(open()[0]).toMatchObject({ opacity: 0.9, name: "Mine" });
    });
  });

  it("leaves a virtual copy's layer as it is when the original's is made again", async () => {
    const id = await made();
    const look = { params: s().params, paramBag: s().paramBag };
    await s().loadEdit("copy", 5000);
    await s().restoreEdit(look, "Copied");
    const before = open()[0];
    await remakeLayer(id, { photoId: "open" });
    expect((await listLayers("open"))[0].pixels.id).not.toBe(before.pixels.id);
    expect(open()[0]).toEqual(before);
  });

  it("isn't told of one whose edit isn't known", async () => {
    const [{ madeFrom: _madeFrom, ...unknown }] = [await made().then(() => open()[0])];
    await edit();
    expect(outdatedLayers([unknown], { params: s().params, paramBag: s().paramBag }, "open")).toEqual([]);
  });
});

describe("a layer added with values of its maker's own", () => {
  const input = async (): Promise<LayerInput> => (await layerInput())!;
  const off = (bag: Readonly<Record<string, unknown>>) => ({ "acme.look.f.one": { ...(bag["acme.look.f.one"] as object), on: false } });

  it("sets them in the same step, which one undo takes back", async () => {
    s().setDynParam("acme.look.f.one", { on: true, size: 2 });
    await s().commitEdit("On");
    await addLayer(MAKER, picture, { from: await input(), also: off });
    expect(s().paramBag["acme.look.f.one"]).toEqual({ on: false, size: 2 });
    expect(labels()).toEqual(["Original", "On", "Add layer"]);
    s().undo();
    expect(s().paramBag["acme.look.f.one"]).toEqual({ on: true, size: 2 });
    expect(open()).toEqual([]);
  });

  it("sets them on a photo that isn't open, from the values it holds", async () => {
    s().setDynParam("acme.look.f.one", { on: true, size: 2 });
    await s().commitEdit("On");
    const from = await input();
    await s().loadEdit("other", 5000);
    await addLayer(MAKER, picture, { from, also: off });
    const held = (await catalogStorage().getEditState("open"))?.stack.at(-1);
    expect(held?.paramBag?.["acme.look.f.one"]).toEqual({ on: false, size: 2 });
    expect(layersIn(held?.paramBag)).toHaveLength(1);
    expect(s().paramBag).toEqual({});
  });

  it("can't touch the layers through them", async () => {
    await addLayer(MAKER, picture, { from: await input(), also: () => ({ "core.layers": [] }) });
    expect(open()).toHaveLength(1);
  });
});

it("keeps the turn the photo had when it was read, for a photo turned during the run", async () => {
  const from = (await layerInput())!;
  useCatalogStore.setState({ photos: [{ ...photo("open"), rotation: 90 }] });
  await addLayer(MAKER, picture, { from });
  expect(open()[0].turn).toBe(0);
});
