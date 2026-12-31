// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A photo measured off-screen (batch Auto) renders from the source Develop would
// use, by the same rules: a preview the load fell back on never stands for the
// photo's own pixels, and one that already shows an edit is never rendered over.
// The worker bridge and the decoder are faked.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DecodedImage, Fallback } from "@/catalog/load-image";
import type { CatalogPhoto } from "@/catalog/types";
import type { FloatCaptureOptions, FloatFrame } from "@/rendering/float-frame";
import { normalizeParams } from "@/catalog/types";
import { photo as fixture } from "@/catalog/stored-edit.fixtures";
import { denoiseBag } from "@/rendering/webgl/builtin-denoise";
import { registerProcessingStage, unregisterExtension } from "@/extensions/registry";
import type { ProcessingStageContribution } from "@/extensions/types";

const PER_PHOTO: ProcessingStageContribution = {
  id: "acme.per",
  name: "Per photo",
  phase: "effects",
  glsl: "",
  uniforms: [],
  textures: [{ key: "tex", kind: "lut", perPhoto: true }],
};

const h = vi.hoisted(() => ({
  photos: [] as CatalogPhoto[],
  /** The keys uploaded to the thumb renderer's source cache. */
  resident: new Set<string>(),
  /** Each source upload, and the edge it was held at. */
  uploads: [] as { key: string; maxEdge?: number }[],
  decoded: null as DecodedImage | null,
  decodes: 0,
  /** Loads the photo: by default `decoded`, counting a decode each time. */
  load: null as ((opts?: { background?: boolean; targetEdge?: number; minEdge?: number }) => DecodedImage | null) | null,
  asyncRenders: 0,
  /** The size of a frame the renderer refuses as too large to draw whole. */
  tooLarge: null as { width: number; height: number } | null,
  /** The as-shot temperature each render from the resident source was given. */
  sourceTemperatures: [] as number[],
  /** Every request the bridge was asked to render, and which of its calls took it. */
  requests: [] as { call: "source" | "bitmap" | "float"; request: Record<string, unknown> }[],
  /** What a float render answers when it isn't a miss. */
  floatFrame: null as FloatFrame | null,
  /** Whether a render from an image rejects, as one the worker failed does. */
  asyncFails: false,
  /** The worker's EXT_color_buffer_float flag, as the bridge reports it once ready. */
  pipelineFloat: true,
  /** needStageVariants: what a frame of a bag waits for, or null for nothing. */
  needVariants: (_bag: Record<string, unknown>): Promise<{ failure: string | null; release(): void }> | null => null,
}));

vi.mock("@/rendering/render-bridge", () => ({
  needStageVariants: (bag: Record<string, unknown>) => h.needVariants(bag),
  getRenderBridge: () => ({
    ready: Promise.resolve(),
    pipelineFloat: h.pipelineFloat,
    uploadSource: (_target: string, key: string, _image: unknown, maxEdge?: number) => {
      h.resident.add(key);
      h.uploads.push({ key, maxEdge });
    },
    renderThumbnailFromSource: async (opts: { key: string; asShotTemperature: number }) => {
      h.requests.push({ call: "source", request: opts });
      if (!h.resident.has(opts.key)) return null;
      if (h.tooLarge) throw new FrameTooLarge(h.tooLarge);
      h.sourceTemperatures.push(opts.asShotTemperature);
      return new Blob(["from source"]);
    },
    renderThumbnailAsync: async (opts: Record<string, unknown>) => {
      h.requests.push({ call: "bitmap", request: opts });
      h.asyncRenders++;
      if (h.tooLarge) throw new FrameTooLarge(h.tooLarge);
      if (h.asyncFails) throw new Error("thumbnail render failed");
      return new Blob(["from bitmap"]);
    },
    renderThumbnailFloat: async (opts: { key?: string }) => {
      h.requests.push({ call: "float", request: opts });
      if (opts.key !== undefined && !h.resident.has(opts.key)) return null;
      return h.floatFrame;
    },
  }),
}));
vi.mock("@/catalog/load-image", () => ({
  loadPhotoImage: async (_photo: CatalogPhoto, opts?: { background?: boolean; targetEdge?: number; minEdge?: number }) => {
    if (h.load) return h.load(opts);
    h.decodes++;
    return h.decoded;
  },
  photoSourceKey: (photo: CatalogPhoto) => `${photo.id}:${photo.rotation ?? 0}`,
}));
const startup = vi.hoisted(() => ({ starting: (_startedBy?: string): Promise<boolean> | null => null }));
vi.mock("@/extensions/startup", async (original) => ({
  ...(await original<typeof import("@/extensions/startup")>()),
  extensionsStarting: (startedBy?: string) => startup.starting(startedBy),
}));
vi.mock("./catalog-store", () => ({
  useCatalogStore: { getState: () => ({ photos: h.photos }) },
}));

import { renderPhotoFloatFrame, renderPhotoFrame } from "./headless-frame";
import { FrameTooLarge } from "@/rendering/render-bridge/requests";
import { useDevelopStore } from "./develop-store";
import { AMOUNT, DERIVED_EXT, TWICE, derivedStage } from "./render-look.fixtures";

const ID = "x";
const KEY = `${ID}:0`;
const NONE = { offline: false, unsupported: false, timedOut: false };
const frame = { width: 2, height: 2 } as unknown as ImageBitmap;

function fellBack(fallback: Fallback): DecodedImage & { kind: "bitmap" } {
  const bitmap = { width: 2, height: 2, close: vi.fn() } as unknown as ImageBitmap;
  return { kind: "bitmap", bitmap, fallback };
}

const measure = () => renderPhotoFrame(ID, normalizeParams({ exposure: 1 }));

beforeEach(() => {
  h.photos = [fixture(ID)];
  h.resident.clear();
  h.uploads = [];
  h.decoded = null;
  h.decodes = 0;
  h.load = null;
  h.asyncRenders = 0;
  h.tooLarge = null;
  h.sourceTemperatures = [];
  h.requests = [];
  h.floatFrame = null;
  h.asyncFails = false;
  h.pipelineFloat = true;
  h.needVariants = () => null;
  vi.stubGlobal("createImageBitmap", async () => frame);
});

afterEach(() => vi.unstubAllGlobals());

describe("measuring a photo off-screen", () => {
  it("measures nothing, and decodes nothing, when a stage texture its bag names can't be had", async () => {
    h.decoded = fellBack({ from: "embedded", ...NONE });
    const release = vi.fn();
    const asked: Record<string, unknown>[] = [];
    h.needVariants = (bag) => {
      asked.push(bag);
      return Promise.resolve({ failure: "Calibration couldn't make what this photo needs: gone", release });
    };
    await expect(renderPhotoFrame(ID, normalizeParams({}), { "acme.calib.table": "v1" })).resolves.toBeNull();
    expect(asked).toHaveLength(1);
    expect(h.requests).toEqual([]);
    expect(h.decodes).toBe(0);
    expect(release).toHaveBeenCalledTimes(1);
  });

  // Batch Auto commits what it measures, so a frame short of an effect would
  // leave wrong values on the photo.
  it("isn't drawn until the extensions have started, on behalf of the one that asked", async () => {
    const asked: (string | undefined)[] = [];
    startup.starting = (startedBy) => {
      asked.push(startedBy);
      return Promise.resolve(false);
    };
    try {
      expect(await renderPhotoFrame(ID, normalizeParams({}), {}, { startedBy: "batch" })).toBeNull();
      expect(asked).toEqual(["batch"]);
      expect(h.requests).toHaveLength(0);
    } finally {
      startup.starting = () => null;
    }
  });

  it("holds the stage textures its bag names across every source it tries", async () => {
    h.decoded = fellBack({ from: "embedded", ...NONE, timedOut: true });
    const events: string[] = [];
    h.needVariants = () => Promise.resolve({ failure: null, release: () => events.push("released") });
    const at = h.requests.length;
    await renderPhotoFrame(ID, normalizeParams({}), { "acme.calib.table": "v1" });
    expect(h.requests.length - at).toBe(2);
    expect(events).toEqual(["released"]);
  });

  it("never renders over a stored preview that already shows an edit", async () => {
    const stored = fellBack({ from: "stored-edited", ...NONE, offline: true });
    h.decoded = stored;

    await expect(measure()).resolves.toBeNull();

    expect(h.resident.size).toBe(0);
    expect(h.asyncRenders).toBe(0);
    expect(stored.bitmap.close).toHaveBeenCalled();
  });

  it("doesn't keep a preview the decode fell back on as the photo's source", async () => {
    h.decoded = fellBack({ from: "embedded", ...NONE, timedOut: true });

    await expect(measure()).resolves.toBe(frame);
    await measure();

    expect(h.resident.has(KEY)).toBe(false);
    expect(h.decodes).toBe(2);
  });

  it("starts one decode, not one per call, for a RAW whose decode timed out", async () => {
    // Background work passes a file over for the rest of the session once libraw
    // gave it no answer; work the user waits on would decode it again each time.
    let timedOut = false;
    h.load = (opts) => {
      if (timedOut && opts?.background) return null;
      h.decodes++;
      timedOut = true;
      return fellBack({ from: "embedded", ...NONE, timedOut: true });
    };

    for (let i = 0; i < 5; i++) await measure();

    expect(h.decodes).toBe(1);
  });

  it("asks a non-RAW photo's load for no more than the source it uploads, and a RAW's for all of it", async () => {
    const asked: ({ background?: boolean; targetEdge?: number } | undefined)[] = [];
    h.load = (opts) => {
      asked.push(opts);
      return null;
    };
    h.photos = [{ ...fixture(ID), filename: "IMG_1.JPG" }, { ...fixture("r"), filename: "IMG_2.NEF" }];

    await measure();
    await renderPhotoFrame("r", normalizeParams({ exposure: 1 }));

    expect(asked).toEqual([{ background: true, repeatable: true, targetEdge: 1280 }, { background: true, repeatable: true }]);
  });

  it("keeps a full decode as the photo's source", async () => {
    h.decoded = { kind: "float", data: new Float32Array(4), width: 2, height: 2 };

    await expect(measure()).resolves.toBe(frame);
    await measure();

    expect(h.resident.has(KEY)).toBe(true);
    expect(h.decodes).toBe(1);
  });

  it("renders a first touch at the as-shot white balance its decode learned", async () => {
    // A RAW whose import left its metadata pending has no as-shot white balance
    // until a decode reads one, which the load stores on the photo.
    h.load = () => {
      h.photos[0].exif.colorTemperature = 5200;
      return { kind: "float", data: new Float32Array(4), width: 2, height: 2 };
    };

    await measure();

    expect(h.sourceTemperatures).toEqual([5200]);
  });

  it("is null, not a failure, when rendering a preview once fails", async () => {
    h.decoded = fellBack({ from: "embedded", ...NONE, timedOut: true });
    h.asyncFails = true;

    await expect(measure()).resolves.toBeNull();

    expect(h.asyncRenders).toBe(1);
  });

  it("doesn't fall back on the grid's preview when it already shows an edit", async () => {
    h.photos = [{ ...fixture(ID), thumbnailBlob: new Blob(["edited"]), previewEdit: "e1" }];

    await expect(measure()).resolves.toBeNull();

    expect(h.asyncRenders).toBe(0);
  });
});

// A frame that carries data rather than a picture (a stage's measurement encoding,
// say) is read back byte for byte, so the extension can ask for it lossless. Every
// path a frame can take has to carry the ask to the renderer, and a frame asked for
// without it is encoded exactly as before: JPEG at 0.9.
describe("the encoding of a measured frame", () => {
  const params = normalizeParams({ exposure: 1 });
  const LAST_RESORT: [string, "source" | "bitmap", () => void] = [
    "the grid's preview, as a last resort",
    "bitmap",
    () => {
      h.photos = [{ ...fixture(ID), thumbnailBlob: new Blob(["preview"]) }];
    },
  ];
  const LOSSLESS_PATHS: [string, "source" | "bitmap", () => void][] = [
    ["the resident source", "source", () => void h.resident.add(KEY)],
    [
      "a first touch that uploads the source",
      "source",
      () => {
        h.decoded = { kind: "float", data: new Float32Array(4), width: 2, height: 2 };
      },
    ],
    [
      "a preview rendered once",
      "bitmap",
      () => {
        h.decoded = fellBack({ from: "embedded", ...NONE, timedOut: true });
      },
    ],
  ];
  const PATHS = [...LOSSLESS_PATHS, LAST_RESORT];

  it.each(LOSSLESS_PATHS)("asks for a lossless frame on %s", async (_label, call, arrange) => {
    arrange();

    await expect(
      renderPhotoFrame(ID, params, undefined, { lossless: true }),
    ).resolves.toBe(frame);

    expect(h.requests.at(-1)?.call).toBe(call);
    expect(h.requests.length).toBeGreaterThan(0);
    for (const { request } of h.requests) expect(request).toMatchObject({ lossless: true });
  });

  it.each(PATHS)("keeps JPEG at 0.9, with no new field, on %s", async (_label, call, arrange) => {
    arrange();

    await expect(measure()).resolves.toBe(frame);

    expect(h.requests.at(-1)?.call).toBe(call);
    for (const { request } of h.requests) {
      expect(request).not.toHaveProperty("lossless");
      expect(request).toMatchObject({ quality: 0.9 });
    }
  });

  it("treats lossless: false as no option at all", async () => {
    h.resident.add(KEY);

    await renderPhotoFrame(ID, params, undefined, { lossless: false });

    expect(h.requests).toHaveLength(1);
    expect(h.requests[0].request).not.toHaveProperty("lossless");
    expect(h.requests[0].request).toMatchObject({ quality: 0.9 });
  });

  it("hands the photo's stage params through alongside the option", async () => {
    h.resident.add(KEY);
    const bag = { "ext.stage.mode": 1 };

    await renderPhotoFrame(ID, params, bag, { lossless: true });

    expect(h.requests[0].request).toMatchObject({ contributedParams: bag, lossless: true });
  });
});

// The live Develop view draws with the photo's stage bag under the keys Safelight's
// built-in stages take from the params: the Detail panel's noise reduction, on by
// default. A measured frame draws with the same bag, or it measures a photo the
// user never sees.
describe("the stage bag of a measured frame", () => {
  const params = normalizeParams({ exposure: 1 });
  const bag = { "ext.stage.mode": 1 };
  const CALLS: [string, () => void][] = [
    ["the resident source", () => void h.resident.add(KEY)],
    [
      "the grid's preview, as a last resort",
      () => {
        h.photos = [{ ...fixture(ID), thumbnailBlob: new Blob(["preview"]) }];
      },
    ],
  ];

  it.each(CALLS)("carries the core noise reduction under the caller's bag on %s", async (_label, arrange) => {
    arrange();

    await renderPhotoFrame(ID, params, bag);

    expect(h.requests.length).toBeGreaterThan(0);
    for (const { request } of h.requests) {
      expect(request.contributedParams).toMatchObject({ ...bag, "builtin.denoise.colAmount": params.colorNR });
      expect(request.contributedParams).toEqual({ ...bag, ...denoiseBag(params) });
    }
  });

  it("takes the core keys from the params over the bag's, as the live view does", async () => {
    h.resident.add(KEY);

    await renderPhotoFrame(ID, params, { ...bag, "builtin.denoise.colAmount": 0 });

    expect(h.requests[0].request.contributedParams).toMatchObject({
      ...bag,
      "builtin.denoise.colAmount": params.colorNR,
    });
  });

  // SafeLight #278: without a bag of its own the frame drew with whatever the
  // renderer held, the open or last photo's stage values and textures.
  it("draws the photo's params alone when the caller gives no bag, never another photo's values", async () => {
    h.resident.add(KEY);

    await renderPhotoFrame(ID, params);
    await renderPhotoFloatFrame(ID, params);

    expect(h.requests.map((r) => r.request.contributedParams)).toEqual([denoiseBag(params), denoiseBag(params)]);
  });

  it("asks for, and draws, the photo's own variant of a per-photo texture", async () => {
    h.resident.add(KEY);
    registerProcessingStage("acme", PER_PHOTO);
    const asked: unknown[] = [];
    h.needVariants = (needs) => {
      asked.push(needs["acme.per.tex"]);
      return null;
    };
    try {
      await renderPhotoFrame(ID, params, bag);
    } finally {
      unregisterExtension("acme");
    }
    expect(asked).toEqual([ID]);
    expect(h.requests[0].request.contributedParams).toMatchObject({ "acme.per.tex": ID });
  });
});

// A frame asked for lossless carries data about the photo's own pixels, so one
// rendered from another source (the grid's camera JPEG) would be wrong rather
// than merely flat: there is no frame, and the caller reads that as not yet.
describe("a lossless frame with no source of the photo's own", () => {
  const params = normalizeParams({ exposure: 1 });
  const arrange = () => {
    h.photos = [{ ...fixture(ID), thumbnailBlob: new Blob(["preview"]) }];
  };

  it("is null, and the grid's preview is not rendered", async () => {
    arrange();

    await expect(renderPhotoFrame(ID, params, undefined, { lossless: true })).resolves.toBeNull();

    expect(h.asyncRenders).toBe(0);
    expect(h.requests.filter(({ call }) => call === "bitmap")).toEqual([]);
    expect(h.resident.size).toBe(0);
  });

  it("is null for a RAW the background load passed over", async () => {
    arrange();
    h.load = () => null;

    await expect(renderPhotoFrame(ID, params, undefined, { lossless: true })).resolves.toBeNull();

    expect(h.asyncRenders).toBe(0);
  });

  it("is still rendered once the photo's own source is resident", async () => {
    arrange();
    h.resident.add(KEY);

    await expect(renderPhotoFrame(ID, params, undefined, { lossless: true })).resolves.toBe(frame);
  });

  it("falls back on the grid's preview for a frame that is not lossless, as before", async () => {
    arrange();

    await expect(renderPhotoFrame(ID, params)).resolves.toBe(frame);
    await expect(renderPhotoFrame(ID, params, undefined, { lossless: false })).resolves.toBe(frame);

    expect(h.asyncRenders).toBe(2);
  });
});

// A float frame carries data about the photo's own pixels, as a lossless frame
// does: it takes the same sources, small, read at the point and in the space
// asked for, and never the grid's camera preview, which is another source.
describe("a float frame of a photo", () => {
  const params = normalizeParams({ exposure: 1 });
  const FLOAT = { point: "output", space: { encoding: "perceptual", primaries: "rec2020" } } as const;
  const FRAME: FloatFrame = { data: new Float32Array(4), width: 1, height: 1, space: FLOAT.space, point: FLOAT.point };
  const floats = (opts?: FloatCaptureOptions) => renderPhotoFloatFrame(ID, params, opts);

  beforeEach(() => {
    h.floatFrame = FRAME;
  });

  it("resolves the frame the resident source renders, small, at the point and in the space asked for", async () => {
    h.resident.add(KEY);

    await expect(floats(FLOAT)).resolves.toEqual({ ...FRAME, finalSource: true });

    expect(h.requests).toEqual([
      { call: "float", request: expect.objectContaining({ key: KEY, params, maxEdge: 640, float: FLOAT }) },
    ]);
    expect(h.requests[0].request).not.toHaveProperty("quality");
    expect(h.requests[0].request).not.toHaveProperty("lossless");
    expect(h.decodes).toBe(0);
  });

  it("decodes, uploads and renders again from the source on a miss", async () => {
    h.decoded = { kind: "float", data: new Float32Array(4), width: 2, height: 2 };

    await expect(floats(FLOAT)).resolves.toEqual({ ...FRAME, finalSource: true });

    expect(h.decodes).toBe(1);
    expect(h.resident.has(KEY)).toBe(true);
    expect(h.requests.map(({ call, request }) => [call, request.key, request.float])).toEqual([
      ["float", KEY, FLOAT],
      ["float", KEY, FLOAT],
    ]);
  });

  it("renders a preview the load fell back on once, from the image, as a lossless frame does", async () => {
    const preview = fellBack({ from: "embedded", ...NONE, timedOut: true });
    h.decoded = preview;

    await expect(floats(FLOAT)).resolves.toEqual({ ...FRAME, finalSource: false });

    expect(h.resident.size).toBe(0);
    expect(h.requests.at(-1)).toEqual({
      call: "float",
      request: expect.objectContaining({ image: { kind: "bitmap", bitmap: preview.bitmap }, maxEdge: 640, float: FLOAT }),
    });
  });

  it("is null, and never renders the grid's camera preview, for a photo with no source of its own", async () => {
    h.photos = [{ ...fixture(ID), thumbnailBlob: new Blob(["preview"]) }];
    const decodeBlob = vi.fn(async () => frame);
    vi.stubGlobal("createImageBitmap", decodeBlob);

    await expect(floats(FLOAT)).resolves.toBeNull();

    expect(decodeBlob).not.toHaveBeenCalled();
    expect(h.requests.filter(({ request }) => "image" in request)).toEqual([]);
    expect(h.asyncRenders).toBe(0);
  });

  it("is null for a photo the catalogue doesn't hold, asking the renderer nothing", async () => {
    await expect(renderPhotoFloatFrame("unknown", params, FLOAT)).resolves.toBeNull();

    expect(h.requests).toEqual([]);
    expect(h.decodes).toBe(0);
  });

  it("is null when the renderer reads no frame, as without float render targets", async () => {
    h.resident.add(KEY);
    h.floatFrame = null;

    await expect(floats(FLOAT)).resolves.toBeNull();
  });

  it("is null without float render targets, before any render or decode", async () => {
    // Every rung would read null there, and a null from a resident source starts
    // a decode: a call per photo of a selection would decode them all for nothing.
    h.pipelineFloat = false;
    h.floatFrame = null;
    h.decoded = { kind: "float", data: new Float32Array(4), width: 2, height: 2 };

    await expect(floats(FLOAT)).resolves.toBeNull();

    expect(h.requests).toEqual([]);
    expect(h.decodes).toBe(0);
    expect(h.resident.size).toBe(0);
  });

  it("draws the bag under the core noise reduction, as renderPhotoFrame draws its bag", async () => {
    h.resident.add(KEY);
    const bag = { "ext.stage.mode": 1, "builtin.denoise.colAmount": 0 };

    await floats({ ...FLOAT, paramBag: bag });

    expect(h.requests[0].request.contributedParams).toEqual({ ...bag, ...denoiseBag(params) });
    expect(h.requests[0].request.float).toEqual(FLOAT);
  });
});

// An extension that draws one photo into another (a composite) needs the other
// photo at the size the frame it lands in is drawn at, an export's full size
// among them. `maxEdge` asks for that size; without it a frame stays the small
// measuring frame it always was.
describe("a frame at the size asked for", () => {
  const params = normalizeParams({ exposure: 1 });
  const full = (): DecodedImage => ({ kind: "float", data: new Float32Array(4), width: 2, height: 2 });

  it("stays 640 px from the 1280 px source without a size", async () => {
    h.decoded = full();

    await measure();

    expect(h.uploads).toEqual([{ key: KEY, maxEdge: 1280 }]);
    for (const { request } of h.requests) expect(request).toMatchObject({ maxEdge: 640 });
  });

  it("draws at the edge asked for from a source held at that edge, apart from the measuring one", async () => {
    const asked: ({ background?: boolean; targetEdge?: number } | undefined)[] = [];
    h.photos = [{ ...fixture(ID), filename: "IMG_1.JPG" }];
    h.load = (opts) => {
      asked.push(opts);
      return full();
    };

    await expect(renderPhotoFrame(ID, params, undefined, { maxEdge: 4000 })).resolves.toBe(frame);

    expect(asked).toEqual([{ background: true, repeatable: true, targetEdge: 4000 }]);
    expect(h.uploads).toEqual([{ key: `${KEY}@4000`, maxEdge: 4000 }]);
    expect(h.requests.map(({ request }) => [request.key, request.maxEdge])).toEqual([
      [`${KEY}@4000`, 4000],
      [`${KEY}@4000`, 4000],
    ]);
  });

  it("asks a RAW's load for a source at least as large as the edge asked for, past a smaller cached preview", async () => {
    const asked: ({ background?: boolean; minEdge?: number } | undefined)[] = [];
    h.photos = [{ ...fixture(ID), filename: "DSC01318.ARW" }];
    h.load = (opts) => {
      asked.push(opts);
      return full();
    };

    await renderPhotoFrame(ID, params, undefined, { maxEdge: 5011 });
    await renderPhotoFrame(ID, params, undefined, { maxEdge: Infinity });

    expect(asked).toEqual([
      { background: true, repeatable: true, minEdge: 5011 },
      { background: true, repeatable: true, minEdge: Infinity },
    ]);
  });

  it.each([
    ["its own source", () => full()],
    ["a preview drawn once", () => fellBack({ from: "embedded", ...NONE })],
  ])("is null, with the reason said, when it is too large to draw whole from %s, and nothing smaller stands in", async (_name, decoded) => {
    h.photos = [{ ...fixture(ID), thumbnailBlob: new Blob(["camera preview"]) }];
    h.decoded = decoded();
    h.tooLarge = { width: 12000, height: 9000 };
    const warned = vi.spyOn(console, "warn").mockImplementation(() => {});

    await expect(renderPhotoFrame(ID, params, undefined, { maxEdge: Infinity })).resolves.toBeNull();

    expect(warned.mock.calls).toEqual([["[render] a 12000×9000 frame is more than the graphics card can draw whole"]]);
    expect(h.decodes).toBe(1);
    expect(h.requests).toHaveLength(2);
    warned.mockRestore();
  });

  it("reuses the measuring source for an edge it already covers", async () => {
    h.resident.add(KEY);

    await renderPhotoFrame(ID, params, undefined, { maxEdge: 1000.7 });

    expect(h.requests).toEqual([{ call: "source", request: expect.objectContaining({ key: KEY, maxEdge: 1000 }) }]);
    expect(h.decodes).toBe(0);
  });

  it("draws the photo at its own full size for Infinity, from a whole decode", async () => {
    const asked: ({ background?: boolean; targetEdge?: number } | undefined)[] = [];
    h.photos = [{ ...fixture(ID), filename: "IMG_1.JPG" }];
    h.load = (opts) => {
      asked.push(opts);
      return full();
    };

    await renderPhotoFrame(ID, params, undefined, { maxEdge: Infinity, lossless: true });

    expect(asked).toEqual([{ background: true, repeatable: true }]);
    expect(h.uploads).toEqual([{ key: `${KEY}@full`, maxEdge: Infinity }]);
    for (const { request } of h.requests) expect(request).toMatchObject({ maxEdge: Infinity, lossless: true });
  });

  it("reads a float frame at the edge asked for, up to 2048, from the measuring source while that is large enough", async () => {
    h.resident.add(KEY);
    h.resident.add(`${KEY}@2048`);
    for (const maxEdge of [1024, Infinity, undefined]) {
      await renderPhotoFloatFrame(ID, params, { point: "stage-input", stage: "acme.look", maxEdge });
    }
    expect(h.requests.map(({ request }) => [request.key, request.maxEdge])).toEqual([
      [KEY, 1024],
      [`${KEY}@2048`, 2048],
      [KEY, 640],
    ]);
  });

  it.each([0, -5, Number.NaN, "big"])("treats a maxEdge of %s as no size at all", async (maxEdge) => {
    h.resident.add(KEY);

    await renderPhotoFrame(ID, params, undefined, { maxEdge: maxEdge as number });

    expect(h.requests).toEqual([{ call: "source", request: expect.objectContaining({ key: KEY, maxEdge: 640 }) }]);
  });
});

// A frame of a photo that isn't open in Develop draws the computed values its
// stages work out from the bag it is handed, which a pasted photo's lacks; the
// photo open in Develop draws those Develop holds, the same ones.
describe("computed values in a measured frame", () => {
  const PASTED = { [AMOUNT]: 0.3 };
  const INITIAL = useDevelopStore.getState();
  const drawnBag = () => h.requests[0].request.contributedParams;
  let asked: number;

  beforeEach(() => {
    asked = 0;
    useDevelopStore.setState(INITIAL, true);
    registerProcessingStage(DERIVED_EXT, derivedStage(() => void asked++));
    h.resident.add(KEY);
  });

  afterEach(() => unregisterExtension(DERIVED_EXT));

  it("draws the value worked out for a pasted photo's bag", async () => {
    await renderPhotoFrame(ID, normalizeParams({}), PASTED);
    expect(drawnBag()).toMatchObject({ [AMOUNT]: 0.3, [TWICE]: 0.6 });
  });

  it("draws it in a float frame too", async () => {
    await renderPhotoFloatFrame(ID, normalizeParams({}), { paramBag: PASTED });
    expect(drawnBag()).toMatchObject({ [TWICE]: 0.6 });
  });

  it("draws the open photo's values from Develop, the same ones, without asking", async () => {
    useDevelopStore.setState({ photoId: ID, paramBag: { ...PASTED, [TWICE]: 0.6 } });
    await renderPhotoFrame(ID, normalizeParams({}), PASTED);
    expect(drawnBag()).toMatchObject({ [TWICE]: 0.6 });
    expect(asked).toBe(0);
  });

  it("draws the bag as handed for frames the stage's own extension begins while it is asked", async () => {
    unregisterExtension(DERIVED_EXT);
    const startedBy = DERIVED_EXT;
    registerProcessingStage(DERIVED_EXT, {
      ...derivedStage(),
      computeUniforms: async () => {
        if (++asked > 3) throw new Error("the stage recursed");
        await renderPhotoFrame(ID, normalizeParams({}), PASTED, { startedBy });
        await renderPhotoFloatFrame(ID, normalizeParams({}), { paramBag: PASTED, startedBy });
        return { twice: 1 };
      },
    });
    await renderPhotoFrame(ID, normalizeParams({}), PASTED);
    expect(asked).toBe(1);
    const bags = h.requests.map(({ request }) => request.contributedParams as Record<string, unknown>);
    expect(bags.map((bag) => bag[TWICE])).toEqual([undefined, undefined, 1]);
  });
});
