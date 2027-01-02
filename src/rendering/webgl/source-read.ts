// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A part of the source a photo develops from, read back as it is stored
// (api.develop.readSource).

import type { FrameRect } from "@/raw/native-frame";
import { SCRATCH_UNIT } from "./gl-resources";
import { createProgram } from "./program-cache";
import { PASS_VERTEX_SHADER } from "./stage-injection";

export interface SourceRead {
  /** RGBA floats, rows from the top, nothing clipped. */
  data: Float32Array;
  width: number;
  height: number;
  /** Whether the values are proportional to light, as a RAW's are; false for
   *  a photo stored display-encoded. */
  linear: boolean;
  /** False while the camera preview stands in for the photo's own decode. */
  finalSource: boolean;
}

export interface SourceCopy {
  /** Draws the part of `tex` that `rect` covers over the bound framebuffer. */
  draw(tex: WebGLTexture, rect: Readonly<FrameRect>): void;
  dispose(): void;
}

// texture() picks the mip level the reduction calls for.
const COPY_SHADER = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D uFrom;
uniform vec4 uRect;
void main() { fragColor = vec4(texture(uFrom, uRect.xy + vUv * uRect.zw).rgb, 1.0); }
`;

export function sourceCopyProgram(gl: WebGL2RenderingContext): SourceCopy {
  const program = createProgram(gl, PASS_VERTEX_SHADER, COPY_SHADER, "the source's copy");
  const from = gl.getUniformLocation(program, "uFrom");
  const at = gl.getUniformLocation(program, "uRect");
  return {
    draw(tex, rect) {
      gl.useProgram(program);
      gl.activeTexture(gl.TEXTURE0 + SCRATCH_UNIT);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.uniform1i(from, SCRATCH_UNIT);
      gl.uniform4f(at, rect.x, rect.y, rect.w, rect.h);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
      gl.activeTexture(gl.TEXTURE0);
    },
    dispose: () => gl.deleteProgram(program),
  };
}
