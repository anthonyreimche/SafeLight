// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A grid preview drawn while an extension its edit uses is off shows the edit
// without it. It is drawn again once the extension is back (#618), and only it:
// a preview that lacks nothing costs nothing when an extension starts. The
// store, registry and edited-thumbnail run as they are; the worker bridge and
// the decoder are faked.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CatalogPhoto, DevelopParams, EditState, Mask } from "@/catalog/types";

interface Render {
  key: string;
  params: DevelopParams;
}

const bridge = vi.hoisted(() => ({
  ready: Promise.resolve(),
  availability: "ready",
  whenRenderQuiet: () => Promise.resolve(),
  renderThumbnailFromSource: vi.fn<(r: Render) => Promise<Blob | null>>(),
  renderThumbnailAsync: async () => null,
  uploadSource: () => {},
}));
vi.mock("@/rendering/render-bridge", () => ({ getRenderBridge: () => bridge, needStageVariants: () => null }));
vi.mock("@/catalog/load-image", () => ({
  loadPhotoImage: async () => null,
  photoSourceKey: (p: CatalogPhoto) => p.id,
}));
vi.mock("@/project/project-store", () => ({ useProjectStore: { getState: () => ({}) } }));
vi.mock("@/project/recent-edits", () => ({ noteRecentPreview: async () => {}, recordRecentEdit: async () => {} }));

import { editFingerprint } from "@/catalog/edit-fingerprint";
import { setCatalogStorage, type CatalogStorage } from "@/catalog/storage";
import { photo } from "@/catalog/stored-edit.fixtures";
import { normalizeParams } from "@/catalog/types";
import { ESSENTIAL_ADJUSTMENTS } from "@/extensions/essential-params";
import { registerPipeline, registerProcessingStage, registerThumbnailFinisher, unregisterExtension } from "@/extensions/registry";
import { useRunningPlugins } from "@/extensions/running-plugins";
import { useExternalPluginsSettled } from "@/extensions/startup";
import type { ProcessingStageContribution } from "@/extensions/types";
import { previewShowsEdit } from "@/hooks/preview-shows-edit";
import { registerMaskComponentKind, unregisterMaskComponentKindsOf } from "@/rendering/mask-component-kinds";
import { LAYERS_KEY } from "@/catalog/pixel-layers";
import { LAYERS_STAGE } from "@/rendering/webgl/stage-layers.fixtures";
import { useCatalogStore } from "./catalog-store";
import { lacksDrawablePart, undrawableParts, watchReturnedParts } from "./drawn-without";
import { refreshStoredThumbnails, regenerateEditedThumbnail } from "./edited-thumbnail";
import { previewFrameCrop, previewIsWanted } from "./framed-preview";
import { useSettings } from "./settings-store";

const EXT = "acme";
const ASSHOT = 6500;
const ESSENTIALS = ESSENTIAL_ADJUSTMENTS.map((e) => e.id);
const BORDER = { "acme.border.width": 4 };

const stage = (id: string): ProcessingStageContribution => ({
  id,
  name: id,
  phase: "scene-linear",
  priority: 50,
  glsl: "",
  uniforms: [{ key: "width", glslType: "float", default: 0 }],
});
const turnOn = () => registerProcessingStage(EXT, stage("acme.border"));
const turnOff = () => unregisterExtension(EXT);
const run = (ids: string[]) => useRunningPlugins.setState({ ids });

const look = (over: Partial<DevelopParams> = {}): DevelopParams => normalizeParams({ exposure: 1, ...over });
const RANGE = { id: "r", kind: "lumRange", mode: "add", invert: false, lumRange: { lo: 0, hi: 1, loFeather: 0, hiFeather: 0 } };
const withMask = (over: Partial<Mask>): DevelopParams =>
  look({
    masks: [
      { id: "m", name: "Mask 1", visible: true, invert: false, opacity: 100, adj: {}, panels: [], components: [RANGE], ...over } as unknown as Mask,
    ],
  });

const edits = new Map<string, EditState>();
const storage: CatalogStorage = {
  putPhoto: async () => {},
  putPhotos: async () => {},
  deletePhotos: async () => {},
  getEditState: vi.fn(async (id: string) => edits.get(id)),
  putEditState: async () => {},
  putEditStates: async () => {},
};

/** Every chain under way run to its next timer. */
async function settle(): Promise<void> {
  for (let i = 0; i < 20; i++) await new Promise((resolve) => setImmediate(resolve));
}
async function pass(ms: number): Promise<void> {
  await settle();
  await vi.advanceTimersByTimeAsync(ms);
  await settle();
}

/** `id` edited in Develop: the edit saved, and its preview drawn. */
async function edit(id: string, params: DevelopParams, paramBag: Record<string, unknown> = {}): Promise<void> {
  edits.set(id, {
    photoId: id,
    currentIndex: 1,
    stack: [
      { timestamp: 0, label: "Original", params: normalizeParams({}) },
      { timestamp: 1, label: "Edit", params, paramBag },
    ],
  });
  await regenerateEditedThumbnail(id, params, ASSHOT, paramBag);
  await settle();
}

const shown = (id: string) => useCatalogStore.getState().photos.find((p) => p.id === id) as CatalogPhoto;
const wanted = (id: string, params = look(), paramBag: Record<string, unknown> = BORDER) =>
  previewIsWanted(shown(id), { params, paramBag, historyIndex: 1 });
/** The photos drawn since last asked. */
const drawn = () => {
  const ids = bridge.renderThumbnailFromSource.mock.calls.map(([r]) => r.key);
  bridge.renderThumbnailFromSource.mockClear();
  return ids;
};

let stop: () => void;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  vi.stubGlobal("BroadcastChannel", class { postMessage() {} addEventListener() {} removeEventListener() {} });
  edits.clear();
  useExternalPluginsSettled.setState({ settled: true });
  setCatalogStorage(storage);
  vi.mocked(storage.getEditState).mockClear();
  useCatalogStore.setState({ photos: ["a", "b", "c"].map((id) => ({ ...photo(id), exif: { colorTemperature: ASSHOT } })) });
  bridge.renderThumbnailFromSource.mockReset();
  bridge.renderThumbnailFromSource.mockImplementation(async () => new Blob(["drawn"]));
  run(ESSENTIALS);
  stop = watchReturnedParts(refreshStoredThumbnails);
});

afterEach(() => {
  stop();
  turnOff();
  unregisterExtension("other");
  unregisterExtension("safelight.crop");
  unregisterMaskComponentKindsOf(EXT);
  useSettings.setState({ thumbnailCrop: "result" });
  setCatalogStorage(null);
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("a preview drawn while an extension its edit uses is off", () => {
  it("is drawn again once the extension is back, and no other is", async () => {
    await edit("a", look(), BORDER);
    await edit("b", look());
    turnOn();
    await edit("c", look(), BORDER);
    await pass(5000);
    drawn();
    turnOff();
    await edit("a", look({ exposure: 2 }), BORDER);
    expect(drawn()).toEqual(["a"]);

    turnOn();
    await pass(5000);

    expect(drawn()).toEqual(["a"]);
    expect(wanted("a", look({ exposure: 2 }))).toBe(true);
  });

  it("is the one wanted while the extension stays off, and not once it is back", async () => {
    stop();
    await edit("a", look(), BORDER);
    expect(wanted("a")).toBe(true);
    turnOn();
    expect(wanted("a")).toBe(false);
  });

  it("still shows the photo at once as it opens", async () => {
    stop();
    await edit("a", look(), BORDER);
    const open = { params: look(), paramBag: BORDER, historyIndex: 1 };
    expect(previewShowsEdit(shown("a"), open)).toBe(true);
    turnOn();
    expect(previewShowsEdit(shown("a"), open)).toBe(true);
    expect(previewShowsEdit(shown("a"), { ...open, params: look({ exposure: 2 }) })).toBe(false);
  });

  it("is drawn again when the extension comes back while it is being drawn", async () => {
    bridge.renderThumbnailFromSource.mockImplementationOnce(async () => {
      turnOn();
      return new Blob(["without"]);
    });
    await edit("a", look(), BORDER);
    await pass(5000);
    expect(wanted("a")).toBe(true);
    expect(await shown("a").thumbnailBlob?.text()).toBe("drawn");
  });

  it("is drawn again when a part only a mask uses is back", async () => {
    const params = withMask({ bag: BORDER });
    await edit("a", params);
    drawn();
    turnOn();
    await pass(5000);
    expect(drawn()).toEqual(["a"]);
  });

  it("is drawn again when whatever draws its pixel layers is back, and lacks nothing while it is on", async () => {
    const layers = { [LAYERS_KEY]: [{ id: "l", name: "", by: "x", visible: true, opacity: 1, blend: 0, turn: 0, pixels: { id: "a".repeat(32), width: 1, height: 1 } }] };
    await edit("a", look(), layers);
    drawn();
    registerProcessingStage(EXT, LAYERS_STAGE);
    await pass(5000);
    expect(drawn()).toEqual(["a"]);
    expect(lacksDrawablePart(shown("a").previewEdit)).toBe(false);
    expect(undrawableParts(look(), layers, ASSHOT)).toEqual([]);
  });

  it("is drawn again when the kind of one of its mask components is back", async () => {
    const component = { id: "c", kind: "extension", mode: "add", invert: false, extension: { type: "acme.sky", values: {} } };
    await edit("a", withMask({ components: [component] as unknown as Mask["components"] }));
    drawn();
    registerMaskComponentKind(EXT, { name: "sky", label: "Sky", create: () => ({}), coverage: async () => null });
    await pass(5000);
    expect(drawn()).toEqual(["a"]);
  });

  it("is drawn again when its tone mapper is back", async () => {
    await edit("a", look({ displayTransform: "acme.film" }));
    drawn();
    registerPipeline(EXT, { id: "acme.film", name: "Film", glsl: "" });
    await pass(5000);
    expect(drawn()).toEqual(["a"]);
  });

  it("is drawn again when the extension that finishes it is back", async () => {
    await edit("a", look(), { "acme.filters": ["x"] });
    drawn();
    registerThumbnailFinisher(EXT, { id: "acme.finish", describe: () => null, finish: async () => {} });
    await pass(5000);
    expect(drawn()).toEqual(["a"]);
  });

  it("is drawn again when one of Safelight's own tools is back", async () => {
    run(ESSENTIALS.filter((id) => id !== "safelight.transform"));
    await edit("a", look({ transform: { ...look().transform, perspectiveV: 20 } }));
    await edit("b", look());
    drawn();
    run(ESSENTIALS);
    await pass(5000);
    expect(drawn()).toEqual(["a"]);
  });

  it("keeps the crop it marks on a whole frame", async () => {
    useSettings.setState({ thumbnailCrop: "frame" });
    const { essentialStages } = await import("@/rendering/webgl/essential-stages.fixtures");
    registerProcessingStage("safelight.crop", essentialStages().find((s) => s.geometry)!);
    const crop = { x: 0.1, y: 0.2, width: 0.5, height: 0.6 };
    await edit("a", look({ crop }), BORDER);
    expect(previewFrameCrop(shown("a").previewEdit)).toEqual(crop);
    expect(wanted("a", look({ crop }))).toBe(true);
  });
});

describe("an extension that starts", () => {
  it("has nothing read or drawn when no preview lacks it", async () => {
    await edit("a", look());
    drawn();
    vi.mocked(storage.getEditState).mockClear();
    turnOn();
    await pass(5000);
    expect(drawn()).toEqual([]);
    expect(storage.getEditState).not.toHaveBeenCalled();
  });

  it("leaves previews that lack another", async () => {
    await edit("a", look(), { "gone.stage.x": 1 });
    drawn();
    turnOn();
    await pass(5000);
    expect(drawn()).toEqual([]);
  });

  it("has nothing drawn as Safelight launches: such a photo catches up as it opens", async () => {
    await edit("a", look(), BORDER);
    drawn();
    useExternalPluginsSettled.setState({ settled: false });
    turnOn();
    useExternalPluginsSettled.setState({ settled: true });
    registerProcessingStage("other", stage("other.stage"));
    await pass(5000);
    expect(drawn()).toEqual([]);
    expect(wanted("a")).toBe(false);
  });

  it("has a photo drawn once for the stages it registers one after another", async () => {
    await edit("a", look(), { ...BORDER, "acme.mat.width": 1 });
    drawn();
    turnOn();
    await pass(50);
    registerProcessingStage(EXT, stage("acme.mat"));
    await pass(5000);
    expect(drawn()).toEqual(["a"]);
  });
});

it("names a preview that lacks nothing by its edit alone, as before", async () => {
  turnOn();
  await edit("a", look(), BORDER);
  expect(shown("a").previewEdit).toBe(editFingerprint(look(), BORDER));
  turnOff();
  expect(wanted("a")).toBe(true);
});
