// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Fujifilm's X-Trans sensors take LibRaw's slowest interpolation, three passes,
// at the quality every RAW decodes at. Preferences ▸ Performance can trade it
// for one pass on Fujifilm files, which takes about half the time (#355); every
// other camera decodes as before. The pool is faked.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_SETTINGS, useSettings } from "@/state/settings-store";

const h = vi.hoisted(() => ({
  /** Settings handed to open(), in order. */
  settings: [] as (Record<string, unknown> | undefined)[],
  frame: { width: 4, height: 2 },
}));

vi.mock("./decode-pool", () => {
  const instance = {
    async open(_bytes: Uint8Array, settings?: Record<string, unknown>) {
      h.settings.push(settings);
    },
    async metadata() {
      return { ...h.frame, color_data: { cam_mul: [1, 1, 1, 1] } };
    },
    async imageData() {
      return { data: new Uint16Array(4 * 2 * 3).fill(12000), width: 4, height: 2 };
    },
  };
  return {
    acquireInstance: async () => instance,
    decodePoolFailure: () => undefined,
    releaseInstance: () => {},
    discardInstance: () => {},
  };
});

import { decodeRawFloatViaLibRaw } from "./libraw-wasm-adapter";

const MIB = 1024 * 1024;

function file(magic: string): ArrayBuffer {
  const buffer = new ArrayBuffer(2 * MIB);
  new Uint8Array(buffer).set(new TextEncoder().encode(magic));
  return buffer;
}

const RAF = "FUJIFILMCCD-RAW 0201FF383501";
// A Sony ARW opens as a little-endian TIFF.
const ARW = "II*\u0000";

beforeEach(() => {
  h.settings = [];
  h.frame = { width: 4, height: 2 };
  vi.stubGlobal("Worker", class {});
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  useSettings.setState({ fujifilmRawDecode: DEFAULT_SETTINGS.fujifilmRawDecode });
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("decodeRawFloatViaLibRaw, Fujifilm decode speed", () => {
  it("decodes a Fujifilm RAW at the best quality by default", async () => {
    expect(DEFAULT_SETTINGS.fujifilmRawDecode).toBe("best");

    await decodeRawFloatViaLibRaw(file(RAF));

    expect(h.settings[0]?.userQual).toBe(3);
  });

  it("decodes a Fujifilm RAW in one pass when Faster is picked", async () => {
    useSettings.setState({ fujifilmRawDecode: "faster" });

    await decodeRawFloatViaLibRaw(file(RAF));

    expect(h.settings[0]?.userQual).toBe(2);
  });

  it("knows a handed Fujifilm buffer before libraw takes it", async () => {
    useSettings.setState({ fujifilmRawDecode: "faster" });

    await decodeRawFloatViaLibRaw(file(RAF), undefined, true);

    expect(h.settings[0]?.userQual).toBe(2);
  });

  it("keeps one pass for a half-size reopen", async () => {
    useSettings.setState({ fujifilmRawDecode: "faster" });
    h.frame = { width: 6240, height: 4160 };

    await decodeRawFloatViaLibRaw(file(RAF), { targetEdge: 3000 });

    expect(h.settings).toHaveLength(2);
    expect(h.settings[1]).toMatchObject({ halfSize: true, userQual: 2 });
  });

  it("leaves other cameras at the best quality when Faster is picked", async () => {
    useSettings.setState({ fujifilmRawDecode: "faster" });

    await decodeRawFloatViaLibRaw(file(ARW));

    expect(h.settings[0]?.userQual).toBe(3);
  });
});
