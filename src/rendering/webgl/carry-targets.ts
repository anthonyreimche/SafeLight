// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The carry targets of a split develop program (program-chain.ts): RGBA16F
// texture arrays, each layer a draw buffer of its framebuffer. A link's carry
// is what the next link reads back at the same pixel, so a carry is the size
// of the draw's own target. A chain of two links needs one array; longer ones
// write one while reading the other.

import { created, drainErrors } from "./gl-resources";

export interface CarryArray {
  tex: WebGLTexture;
  fbo: WebGLFramebuffer;
  /** The layers attached as draw buffers now. */
  attached: number;
}

interface SizedCarries {
  w: number;
  h: number;
  layers: number;
  slots: [CarryArray | null, CarryArray | null];
}

// The sizes kept at once: a frame draws its chain at the canvas's size, and
// again at the prepasses' size for a stage that reads the current image, so
// both are kept rather than made again each frame.
const KEPT_SIZES = 3;

export class CarryTargets {
  private readonly gl: WebGL2RenderingContext;
  // Least recently used first.
  private sizes: SizedCarries[] = [];

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
  }

  /** The framebuffer of array `slot` at w×h, `layers` of its layers drawn to,
   *  for a chain whose carries need up to `maxLayers`. Null when the array
   *  can't be allocated or completed. */
  target(slot: 0 | 1, w: number, h: number, layers: number, maxLayers: number): CarryArray | null {
    const sized = this.sized(w, h, maxLayers);
    const array = sized.slots[slot] ?? this.allocate(sized, slot);
    if (!array) return null;
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, array.fbo);
    if (array.attached !== layers) {
      for (let i = 0; i < sized.layers; i++) {
        gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, i < layers ? array.tex : null, 0, i);
      }
      gl.drawBuffers(Array.from({ length: sized.layers }, (_, i) => (i < layers ? gl.COLOR_ATTACHMENT0 + i : gl.NONE)));
      array.attached = layers;
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
        array.attached = -1;
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        return null;
      }
    }
    return array;
  }

  /** Makes the first `slots` arrays at w×h with `maxLayers` layers, ahead of a
   *  chain's draws. False when the GPU refuses one. */
  reserve(w: number, h: number, maxLayers: number, slots: 1 | 2): boolean {
    const sized = this.sized(w, h, maxLayers);
    for (const slot of slots === 2 ? ([0, 1] as const) : ([0] as const)) {
      if (!sized.slots[slot] && !this.allocate(sized, slot)) return false;
    }
    return true;
  }

  /** The texture array `slot` holds at w×h, for the next link to read. */
  texture(slot: 0 | 1, w: number, h: number): WebGLTexture | null {
    return this.sizes.find((s) => s.w === w && s.h === h)?.slots[slot]?.tex ?? null;
  }

  // The arrays at w×h, made room for: kept with fewer layers than asked, they
  // are made again.
  private sized(w: number, h: number, layers: number): SizedCarries {
    const at = this.sizes.findIndex((s) => s.w === w && s.h === h);
    let sized = at >= 0 ? this.sizes.splice(at, 1)[0] : null;
    if (sized && sized.layers < layers) {
      this.free(sized);
      sized = null;
    }
    sized ??= { w, h, layers, slots: [null, null] };
    this.sizes.push(sized);
    while (this.sizes.length > KEPT_SIZES) this.free(this.sizes.shift()!);
    return sized;
  }

  private allocate(sized: SizedCarries, slot: 0 | 1): CarryArray | null {
    const gl = this.gl;
    // Errors from before go to drainErrors' record, so what follows is the
    // allocation's.
    drainErrors(gl);
    const tex = created(gl.createTexture());
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.RGBA16F, sized.w, sized.h, sized.layers);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
    let refused = false;
    for (let error = gl.getError(); error !== gl.NO_ERROR; error = gl.getError()) refused = true;
    if (refused) {
      gl.deleteTexture(tex);
      return null;
    }
    const array: CarryArray = { tex, fbo: created(gl.createFramebuffer()), attached: 0 };
    sized.slots[slot] = array;
    return array;
  }

  private free(sized: SizedCarries): void {
    const gl = this.gl;
    for (const a of sized.slots) {
      if (!a) continue;
      gl.deleteFramebuffer(a.fbo);
      gl.deleteTexture(a.tex);
    }
  }

  release(): void {
    for (const s of this.sizes) this.free(s);
    this.sizes = [];
  }
}
