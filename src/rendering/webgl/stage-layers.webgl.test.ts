// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A photo's pixel layers on the real renderer: where a picture lies, how its
// opacity, blend mode, alpha, mask and order act, what a picture is made from,
// and that a photo without layers draws as if nothing could draw them.

import { describe, expect, it } from "vitest";
import { LAYERS_KEY, type PixelLayer } from "@/catalog/pixel-layers";
import { CURRENT_PROCESS_VERSION, type DevelopParams, type Mask } from "@/catalog/types";
import { defaultMaskAdjustments } from "@/catalog/defaults";
import { blend } from "../blend-modes";
import type { Vec3 } from "../stage-space";
import { premultiplied } from "../render-bridge/pixel-layers";
import type { WebGLRenderer, WebGLRendererOpts } from "./renderer";
import { layersUniforms, type LayersTextureData } from "./stage-layers";
import { LAYERS_STAGE, LAYERS_TEXTURE } from "./stage-layers.fixtures";
import {
  OPEN_PROBE, basicStagesFor, cropStages, differing, drainGlErrors, expectColour, floatImage, glErrorsDuring, glHarness, identityParams,
  liveFrame, masksStagesFor, pixelAt, withRenderer, type Frame,
} from "./webgl.test-support";

const W = 24;
const H = 16;
/** What the probe transform hands the display stages as it is. */
const GREY = 0.2;
const AS_DRAWN = { encoding: "perceptual", primaries: "rec709" } as const;

type Rgba = readonly [number, number, number, number];
type Picture = (x: number, y: number) => Rgba;
const RED: Rgba = [255, 0, 0, 255];
const BLUE: Rgba = [0, 0, 255, 255];
const NONE: Rgba = [0, 0, 0, 0];

const P = 16;
const Q = 16;

interface Drawn {
  picture: Picture;
  layer?: Partial<PixelLayer>;
}

/** What core hands the renderer for these layers, bottom to top, each `P`×`Q`. */
function holding(r: WebGLRenderer, drawn: readonly Drawn[], { masks = [], rotation = 0 }: { masks?: Mask[]; rotation?: number } = {}): void {
  const size = P * Q * 4;
  const data = new Uint8Array(size * drawn.length);
  const layers = drawn.map(({ picture, layer }, i): PixelLayer => {
    const straight = new Uint8ClampedArray(size);
    for (let y = 0; y < Q; y++) for (let x = 0; x < P; x++) straight.set(picture(x, y), (y * P + x) * 4);
    premultiplied(straight, data.subarray(i * size, (i + 1) * size));
    return {
      id: `layer-${i}`, name: "", by: "test", visible: true, opacity: 1, blend: 0, turn: 0,
      pixels: { id: String(i).repeat(32), width: P, height: Q },
      ...layer,
    };
  });
  const texture: LayersTextureData = { data, width: P, height: Q, layers: drawn.length, format: "rgba8", version: 1 };
  r.setStageTextures({ [`${LAYERS_TEXTURE}#v`]: texture });
  const bag = { [LAYERS_KEY]: layers };
  r.setContributedParams({
    ...bag,
    [LAYERS_TEXTURE]: "v",
    ...layersUniforms(LAYERS_TEXTURE, bag, masks, rotation, (id) => Number(id[0])),
  });
}

function onGrey<T>(fn: (r: WebGLRenderer) => T, over: Partial<DevelopParams> = {}, opts: WebGLRendererOpts = {}): T {
  return withRenderer(
    { stages: [...basicStagesFor(CURRENT_PROCESS_VERSION), ...cropStages(), ...masksStagesFor(CURRENT_PROCESS_VERSION), LAYERS_STAGE], pipeline: OPEN_PROBE, skipDormantStages: true, ...opts },
    (r) => {
      r.setImage(floatImage(W, H, () => [GREY, GREY, GREY]));
      r.setParams(identityParams({ processVersion: CURRENT_PROCESS_VERSION, ...over }));
      return fn(r);
    },
  );
}

function read(r: WebGLRenderer): Frame {
  const frame = r.readFloatFrame("pre-output", Infinity, AS_DRAWN);
  if (!frame) throw new Error("no frame");
  return frame;
}

const frameOf = (drawn: readonly Drawn[], over: Partial<DevelopParams> = {}, held: Parameters<typeof holding>[2] = {}): Frame =>
  onGrey((r) => {
    holding(r, drawn, held);
    return read(r);
  }, over);

const at = (f: Frame, u: number, v: number): Vec3 => pixelAt(f, Math.floor(u * f.width), Math.floor(v * f.height));
const grey: Vec3 = [GREY, GREY, GREY];
/** Within half a code of an 8-bit picture, and the frame's own rounding. */
const CLOSE = 3e-3;

/** Red top left, blue bottom right, nothing elsewhere. */
const corners: Picture = (x, y) => (x < P / 2 && y < Q / 2 ? RED : x >= P / 2 && y >= Q / 2 ? BLUE : NONE);

/** The right half of the photo. */
const MASK: Mask = {
  id: "m", name: "", visible: true, invert: false, opacity: 100, panels: [], adj: defaultMaskAdjustments(),
  components: [{ id: "c", kind: "linear", mode: "add", invert: false, linear: { x0: 0.5, y0: 0, x1: 0.5 + 1e-4, y1: 0 } }],
};

describe("a photo without layers", () => {
  it("leaves the stage out, and draws the same pixels as without it", () => {
    const [withStage, dormant] = onGrey((r) => [liveFrame(r), r.dormantStages]);
    expect(dormant).toContain(LAYERS_STAGE.id);
    const without = onGrey(liveFrame, {}, { stages: [...basicStagesFor(CURRENT_PROCESS_VERSION), ...cropStages(), ...masksStagesFor(CURRENT_PROCESS_VERSION)] });
    expect(differing(withStage, without)).toBe(0);
  });

  it("is as dormant with every layer hidden, at no opacity, or limited by a mask that's gone", () => {
    for (const layer of [{ visible: false }, { opacity: 0 }, { mask: "gone" }]) {
      onGrey((r) => {
        holding(r, [{ picture: () => RED, layer }]);
        r.render();
        expect(r.dormantStages).toContain(LAYERS_STAGE.id);
      });
    }
  });

  it("draws in a program that holds the stage all the same", () => {
    onGrey((r) => expectColour(at(read(r), 0.5, 0.5), grey, "the photo", CLOSE), {}, { skipDormantStages: false });
  });
});

describe("a layer", () => {
  it("lies over the photo the way round it was made, and leaves what it doesn't cover", () => {
    const f = frameOf([{ picture: corners }]);
    expectColour(at(f, 0.1, 0.1), [1, 0, 0], "top left", CLOSE);
    expectColour(at(f, 0.9, 0.9), [0, 0, 1], "bottom right", CLOSE);
    expectColour(at(f, 0.9, 0.1), grey, "top right", CLOSE);
    expectColour(at(f, 0.1, 0.9), grey, "bottom left", CLOSE);
  });

  it("raises no GL error", () => {
    onGrey((r) => {
      const { gl } = glHarness();
      drainGlErrors(gl);
      expect(glErrorsDuring(gl, () => {
        holding(r, [{ picture: corners }]);
        r.render();
      })).toEqual([]);
    });
  });

  it("covers by its opacity times its alpha, with no fringe of the clear pixels' colour", () => {
    const half = frameOf([{ picture: () => RED, layer: { opacity: 0.5 } }]);
    const mixed: Vec3 = [(1 + GREY) / 2, GREY / 2, GREY / 2];
    expectColour(at(half, 0.5, 0.5), mixed, "half opacity", CLOSE);
    const faint = frameOf([{ picture: () => [255, 0, 0, 128], layer: {} }]);
    expectColour(at(faint, 0.5, 0.5), mixed, "half alpha", 5e-3);
    // Across the red's edge the photo may only come through, never the clear
    // pixels' black: green stays between the red's and the photo's in step.
    const f = frameOf([{ picture: corners }]);
    for (let x = 0; x < W; x++) {
      const [r, g] = pixelAt(f, x, 1);
      const cover = (r - GREY) / (1 - GREY);
      expect(Math.abs(g - GREY * (1 - cover))).toBeLessThan(0.02);
    }
  });

  it("blends with the photo by its mode", () => {
    for (const mode of [1, 2, 11, 15]) {
      const f = frameOf([{ picture: () => [200, 100, 50, 255], layer: { blend: mode } }]);
      expectColour(at(f, 0.5, 0.5), blend(mode, grey, [200 / 255, 100 / 255, 50 / 255]), `mode ${mode}`, 5e-3);
    }
  });

  it("is drawn over those below it, whatever the order of their pixels", () => {
    const red: Drawn = { picture: () => RED };
    const blue: Drawn = { picture: () => BLUE };
    expectColour(at(frameOf([red, blue]), 0.5, 0.5), [0, 0, 1], "blue on top", CLOSE);
    expectColour(at(frameOf([blue, red]), 0.5, 0.5), [1, 0, 0], "red on top", CLOSE);
    expectColour(at(frameOf([red, { ...blue, layer: { visible: false } }]), 0.5, 0.5), [1, 0, 0], "blue hidden", CLOSE);
  });

  it("stays on the same part of the photo through a crop", () => {
    const f = frameOf([{ picture: corners }], { crop: { x: 0.5, y: 0.5, width: 0.5, height: 0.5 } });
    expectColour(at(f, 0.5, 0.5), [0, 0, 1], "the blue corner fills the frame", CLOSE);
  });

  it("turns with the photo", () => {
    const f = frameOf([{ picture: corners }], {}, { rotation: 90 });
    expectColour(at(f, 0.9, 0.1), [1, 0, 0], "the red corner, top right", CLOSE);
    expectColour(at(f, 0.1, 0.9), [0, 0, 1], "the blue corner, bottom left", CLOSE);
  });

  it("covers only the part of the photo it was made of", () => {
    const rightHalf = [2, 0, -1, 0, 1, 0, 0, 0, 1];
    const f = frameOf([{ picture: corners, layer: { place: rightHalf } }]);
    expectColour(at(f, 0.25, 0.1), grey, "left half", CLOSE);
    expectColour(at(f, 0.6, 0.1), [1, 0, 0], "the picture's top left", CLOSE);
    expectColour(at(f, 0.9, 0.9), [0, 0, 1], "the picture's bottom right", CLOSE);
  });

  it("is drawn on a photo at each older processing, and by a program split into links", () => {
    const red: Drawn[] = [{ picture: corners, layer: { mask: "m" } }];
    const through = (processVersion: number, opts: WebGLRendererOpts = {}): Frame =>
      onGrey((r) => {
        holding(r, red, { masks: [MASK] });
        const frame = read(r);
        expect(r.programLinks > 1).toBe(opts.programLimits !== undefined);
        return frame;
      }, { processVersion, masks: [MASK] }, opts);
    for (const version of [1, 2]) expectColour(at(through(version), 0.9, 0.9), [0, 0, 1], `version ${version}`, CLOSE);
    const split = through(CURRENT_PROCESS_VERSION, { programLimits: { samplers: 8, rows: 200, text: 1 } });
    expectColour(at(split, 0.9, 0.9), [0, 0, 1], "split", CLOSE);
    expectColour(at(split, 0.1, 0.1), grey, "split, not covered", CLOSE);
  });

  it("shows through its mask alone, and isn't drawn through a hidden one", () => {
    const drawn: Drawn[] = [{ picture: () => RED, layer: { mask: "m" } }];
    const through = (masks: Mask[]) => frameOf(drawn, { masks }, { masks });
    const f = through([MASK]);
    expectColour(at(f, 0.9, 0.5), [1, 0, 0], "covered", CLOSE);
    expectColour(at(f, 0.1, 0.5), grey, "not covered", CLOSE);
    const hidden = through([{ ...MASK, visible: false }]);
    expectColour(at(hidden, 0.9, 0.5), grey, "the mask hidden", CLOSE);
  });
});

describe("readStageSource", () => {
  const split = (x: number, y: number): Vec3 => [x < W / 2 ? 0.1 : 0.4, y < H / 2 ? 0.1 : 0.4, 0.2];
  const source = (r: WebGLRenderer, maxEdge = Infinity) => {
    r.setImage(floatImage(W, H, split));
    const read = r.readStageSource(LAYERS_STAGE.id, maxEdge);
    if (!read) throw new Error("no source");
    return read;
  };
  const code = ({ data, width }: { data: Uint8ClampedArray; width: number }, x: number, y: number): number[] => [...data.subarray((y * width + x) * 4, (y * width + x) * 4 + 4)];

  it("is the whole photo ahead of the layers, its rows from the top, whatever the crop", () => {
    onGrey(
      (r) => {
        const read = source(r);
        expect([read.width, read.height]).toEqual([W, H]);
        for (const [x, y] of [[2, 2], [W - 2, 2], [2, H - 2]]) {
          const [red, green, blue, alpha] = code(read, x, y);
          const want = split(x, y).map((v) => v * 255);
          expect(Math.abs(red - want[0]) + Math.abs(green - want[1]) + Math.abs(blue - want[2])).toBeLessThan(3);
          expect(alpha).toBe(255);
        }
      },
      { crop: { x: 0.5, y: 0.5, width: 0.5, height: 0.5 }, straighten: 10 },
    );
  });

  it("is averaged down to the edge asked for", () => {
    onGrey((r) => {
      const read = source(r, W / 2);
      expect([read.width, read.height]).toEqual([W / 2, H / 2]);
      expect(Math.abs(code(read, 1, 1)[0] - split(0, 0)[0] * 255)).toBeLessThan(2);
    });
  });

  it("has none of the layers in it, and leaves the frame as it was", () => {
    onGrey((r) => {
      r.setImage(floatImage(W, H, split));
      holding(r, [{ picture: () => RED }]);
      const before = liveFrame(r);
      const read = r.readStageSource(LAYERS_STAGE.id, Infinity);
      expect(read && code(read, 2, 2)[0]).toBeLessThan(200);
      expect(differing(liveFrame(r), before)).toBe(0);
    });
  });

  it("is null for a stage that isn't there", () => {
    onGrey((r) => expect(r.readStageSource("test.missing", Infinity)).toBeNull());
  });
});
