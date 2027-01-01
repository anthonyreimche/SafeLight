import { describe, expect, it } from "vitest";
import {
  LAYERS_KEY,
  layerMaskSlot,
  layersIn,
  pixelIdsIn,
  withLayers,
  withoutLayers,
  type PixelLayer,
} from "./pixel-layers";

const PIXELS = "0123456789abcdef0123456789abcdef";

const layer = (over: Partial<PixelLayer> = {}): PixelLayer => ({
  id: "a",
  name: "Dream",
  by: "maker",
  visible: true,
  opacity: 1,
  blend: 0,
  pixels: { id: PIXELS, width: 30, height: 20 },
  turn: 0,
  ...over,
});

describe("layersIn", () => {
  it("reads the layers a bag holds, the same list while the bag's value is the same", () => {
    const bag = { [LAYERS_KEY]: [layer(), layer({ id: "b", opacity: 0.5, mask: "m1" })] };
    expect(layersIn(bag)).toEqual(bag[LAYERS_KEY]);
    expect(layersIn({ ...bag })).toBe(layersIn(bag));
  });

  it("is empty for a bag without layers or with something else under the key", () => {
    expect(layersIn({})).toEqual([]);
    expect(layersIn(undefined)).toEqual([]);
    expect(layersIn({ [LAYERS_KEY]: "no" })).toEqual([]);
  });

  it("leaves out an entry it can't read, and holds the others to what can be drawn", () => {
    const list = layersIn({
      [LAYERS_KEY]: [
        null,
        layer({ pixels: { id: "../../catalog", width: 3, height: 2 } }),
        { ...layer(), opacity: 7, blend: -1, turn: "x", place: [1, 2] },
      ],
    });
    expect(list).toEqual([layer({ opacity: 1, blend: 0, turn: 0 })]);
  });

  it("takes no more than four", () => {
    const many = Array.from({ length: 6 }, (_, i) => layer({ id: `l${i}` }));
    expect(layersIn({ [LAYERS_KEY]: many }).map((l) => l.id)).toEqual(["l0", "l1", "l2", "l3"]);
  });
});

describe("withLayers and withoutLayers", () => {
  it("drops the key with the last layer", () => {
    expect(withLayers({ "a.b": 1, [LAYERS_KEY]: [layer()] }, [])).toEqual({ "a.b": 1 });
    expect(withLayers({ "a.b": 1 }, [layer()])).toEqual({ "a.b": 1, [LAYERS_KEY]: [layer()] });
  });

  it("hands back a bag without layers as it is", () => {
    const bag = { "a.b": 1 };
    expect(withoutLayers(bag)).toBe(bag);
  });
});

it("names every pixel file the steps of a history hold", () => {
  const other = "f".repeat(32);
  const steps = [
    {},
    { paramBag: { [LAYERS_KEY]: [layer()] } },
    { paramBag: { [LAYERS_KEY]: [layer(), layer({ id: "b", pixels: { id: other, width: 1, height: 1 } })] } },
  ];
  expect([...pixelIdsIn(steps)].sort()).toEqual([PIXELS, other].sort());
});

describe("layerMaskSlot", () => {
  const masks = [{ id: "m1" }, { id: "m2" }];
  it("is the mask's place, -1 without a mask, and null once the mask is gone", () => {
    expect(layerMaskSlot(layer({ mask: "m2" }), masks)).toBe(1);
    expect(layerMaskSlot(layer(), masks)).toBe(-1);
    expect(layerMaskSlot(layer({ mask: "gone" }), masks)).toBeNull();
  });
});
