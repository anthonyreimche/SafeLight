// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// What a panel hears of the layers made before the latest edits: with each step,
// not during a drag, and when their maker comes or goes.

import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("./broadcast", () => ({ broadcast: vi.fn(), onBroadcast: () => () => {}, WINDOW_ID: "test-window" }));
vi.mock("./edited-thumbnail", () => ({ regenerateEditedThumbnail: vi.fn(), refreshStoredThumbnails: vi.fn() }));
vi.mock("@/modules/library/import-passes", () => ({ settlePendingMetadata: async () => {} }));
vi.mock("./layer-files", () => ({
  storePixels: vi.fn(async () => ({ id: "0".repeat(32), width: 3, height: 2 })),
  readPixels: vi.fn(async () => null),
  sweepLayerFilesSoon: vi.fn(),
}));

import { installMemoryStorage, photo } from "@/catalog/stored-edit.fixtures";
import { registerLayerMaker, registerProcessingStage, unregisterExtension } from "@/extensions/registry";
import { useExternalPluginsSettled } from "@/extensions/startup";
import { LAYERS_STAGE } from "@/rendering/webgl/stage-layers.fixtures";
import { useCatalogStore } from "./catalog-store";
import { useDevelopStore } from "./develop-store";
import { layerInputKey } from "./layer-input-key";
import { useOutdatedLayers } from "./layer-makers";
import { addLayer } from "./pixel-layers";

const s = () => useDevelopStore.getState();

beforeEach(async () => {
  useCatalogStore.setState({ photos: [photo("open")] });
  installMemoryStorage();
  registerProcessingStage("acme.draws", LAYERS_STAGE);
  registerLayerMaker("acme.maker", { make: async () => new Blob() });
  useExternalPluginsSettled.setState({ settled: true });
  await s().loadEdit("open", 5000);
});
afterEach(() => ["acme.draws", "acme.maker"].forEach(unregisterExtension));

it("follows the photo's steps and the layer's maker", async () => {
  const key = layerInputKey({ params: s().params, paramBag: {} })!;
  const from = { photoId: "open", image: {} as ImageData, key, turn: 0 };
  let id = "";
  const { result } = renderHook(() => useOutdatedLayers());
  await act(async () => void (id = await addLayer("acme.maker", new Blob(), { from })));
  expect(result.current).toEqual([]);

  act(() => s().setParam("exposure", 1));
  expect(result.current).toEqual([]);
  await act(async () => s().commitEdit("Exposure"));
  expect(result.current).toEqual([{ id, updating: false, blocked: null }]);

  act(() => unregisterExtension("acme.maker"));
  expect(result.current[0].blocked).toMatch(/acme\.maker/);
  act(() => s().undo());
  expect(result.current).toEqual([]);
});
