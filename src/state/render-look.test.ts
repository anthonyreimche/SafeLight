// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Every render of a photo outside the live Develop view takes its bag from one
// step: the photo's edit with the computed values its stages work out for it,
// or, for the photo open in Develop, the values Develop holds. A pasted photo
// holds none, and draws them all the same. The decoder is faked.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DecodedImage, LoadImageOptions } from "@/catalog/load-image";
import type { CatalogPhoto } from "@/catalog/types";
import type { ComputeUniformsInput } from "@/extensions/types";

const decode = vi.hoisted(() => vi.fn<(photo: CatalogPhoto, opts?: LoadImageOptions) => Promise<DecodedImage | null>>());

vi.mock("@/catalog/load-image", () => ({ loadPhotoImage: decode }));
vi.mock("./edited-thumbnail", () => ({ regenerateEditedThumbnail: vi.fn() }));
vi.mock("./broadcast", () => ({ broadcast: vi.fn(), onBroadcast: () => () => {}, WINDOW_ID: "test-window" }));

import { asksStages, heldSource, renderBag } from "./render-look";
import { AMOUNT, DERIVED_EXT, TWICE, derivedStage } from "./render-look.fixtures";
import { photo as fixture } from "@/catalog/stored-edit.fixtures";
import { registerProcessingStage, unregisterExtension } from "@/extensions/registry";
import { useDevelopStore } from "./develop-store";

const INITIAL = useDevelopStore.getState();
const PASTED = { [AMOUNT]: 0.3 };
const photo = (over: Partial<CatalogPhoto> = {}): CatalogPhoto => ({ ...fixture("p"), width: 6000, height: 4000, ...over });

let asked: ComputeUniformsInput[];

beforeEach(() => {
  asked = [];
  useDevelopStore.setState(INITIAL, true);
  decode.mockReset();
  decode.mockResolvedValue(null);
  registerProcessingStage(DERIVED_EXT, derivedStage((input) => void asked.push(input)));
});

afterEach(() => unregisterExtension(DERIVED_EXT));

describe("the bag a render draws outside Develop", () => {
  it("works out the computed value a pasted photo's stored bag lacks", async () => {
    await expect(renderBag(photo(), PASTED)).resolves.toEqual({ [AMOUNT]: 0.3, [TWICE]: 0.6 });
    expect(asked.map((input) => input.paramBag)).toEqual([PASTED]);
  });

  it("replaces a stale stored value with the one worked out", async () => {
    await expect(renderBag(photo(), { ...PASTED, [TWICE]: 0.1 })).resolves.toMatchObject({ [TWICE]: 0.6 });
  });

  it("draws the values Develop holds for the open photo, the same as worked out, without asking", async () => {
    const worked = await renderBag(photo(), PASTED);
    asked = [];
    useDevelopStore.setState({ photoId: "p", paramBag: { ...PASTED, [TWICE]: 0.6 } });
    expect(asksStages("p")).toBe(false);
    await expect(renderBag(photo(), PASTED)).resolves.toEqual(worked);
    expect(asked).toEqual([]);
  });

  it("hands the bag back as it is when no stage works values out", async () => {
    unregisterExtension(DERIVED_EXT);
    expect(asksStages("p")).toBe(false);
    const bag = { [AMOUNT]: 0.3 };
    await expect(renderBag(photo(), bag)).resolves.toBe(bag);
  });

  // An export begun while the grid draws the photo again after a paste (#503).
  it("works the values out for each of two renders of one photo at once", async () => {
    unregisterExtension(DERIVED_EXT);
    let answer!: () => void;
    const held = new Promise<void>((resolve) => (answer = resolve));
    const stage = derivedStage();
    registerProcessingStage(DERIVED_EXT, {
      ...stage,
      computeUniforms: async (input) => {
        await held;
        return stage.computeUniforms?.(input);
      },
    });
    const both = Promise.all([renderBag(photo(), PASTED), renderBag(photo(), { [AMOUNT]: 0.5 })]);
    answer();
    await expect(both).resolves.toEqual([
      { [AMOUNT]: 0.3, [TWICE]: 0.6 },
      { [AMOUNT]: 0.5, [TWICE]: 1 },
    ]);
  });

  it("draws the bag as handed for a render a stage's own call begins for the photo", async () => {
    unregisterExtension(DERIVED_EXT);
    const nested: Record<string, unknown>[] = [];
    registerProcessingStage(DERIVED_EXT, {
      ...derivedStage(),
      computeUniforms: async ({ photo: p, paramBag }) => {
        nested.push(await renderBag(p, { ...paramBag }, DERIVED_EXT));
        return { twice: 1 };
      },
    });
    await expect(renderBag(photo(), PASTED)).resolves.toMatchObject({ [TWICE]: 1 });
    expect(nested).toEqual([PASTED]);
    await expect(renderBag(photo(), PASTED, DERIVED_EXT)).resolves.toMatchObject({ [TWICE]: 1 });
  });
});

describe("the source of a render drawn from a source it holds", () => {
  it("gives the photo's size, and decodes only when a stage asks for the sample", async () => {
    const source = await heldSource(photo())();
    expect(source.sourceSize).toEqual({ width: 6000, height: 4000 });
    expect(decode).not.toHaveBeenCalled();
    await expect(source.readSourceSample()).resolves.toBeNull();
    expect(decode).toHaveBeenCalledWith(expect.objectContaining({ id: "p" }), { sample: true, background: true, repeatable: true });
  });

  it("takes the size from the decode while the catalogue doesn't know it yet", async () => {
    const close = vi.fn();
    decode.mockResolvedValue({ kind: "bitmap", bitmap: { width: 300, height: 200, close } as unknown as ImageBitmap });
    const source = await heldSource(photo({ width: 0, height: 0 }))();
    expect(source.sourceSize).toEqual({ width: 300, height: 200 });
    expect(close).toHaveBeenCalled();
  });
});
