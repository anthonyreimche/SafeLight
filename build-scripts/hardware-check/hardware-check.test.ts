// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { describe, expect, test } from "vitest";
import { INTEGRATED_GRAPHICS as appPreset } from "../../src/diagnostics/integrated-gpu";
import { findJpegEnd, jpegDimensions } from "../../src/raw/raw-preview";
import { parseSmapsRollup, parseWindowsSample, peakOf, processTree } from "./memory.mjs";
import { INTEGRATED_GRAPHICS, busyPercent, problemsOf, publishable, tableRow } from "./record.mjs";
import { STANDARD_SET, syntheticRaw } from "./synthetic-raw.mjs";

const sample = (privateMB: number, gpuDedicatedMB: number | null, gpuSharedMB: number | null) => ({
  privateMB,
  workingMB: privateMB + 100,
  gpuDedicatedMB,
  gpuSharedMB,
});

const photo = {
  name: "a.dng",
  opened: { ms: 1500, width: 6000, height: 4000 },
  exported: { ms: 900, width: 6000, height: 4000, bytes: 5, failure: null, standIn: null, drawnWithout: [] as string[] },
};
const healthy = { crashes: [] as string[], errors: [] as string[] };
const passed = {
  photos: [photo],
  edit: { drawAndReadMs: 12, drawn: 20, asked: 20 },
  zoom: { drawn: true, shown: "100%" },
  health: healthy,
};

describe("the photos", () => {
  const small = { width: 64, height: 48, seed: 7 };

  test("the same seed gives the same bytes, another seed others", () => {
    expect(syntheticRaw(small).equals(syntheticRaw(small))).toBe(true);
    expect(syntheticRaw(small).equals(syntheticRaw({ ...small, seed: 8 }))).toBe(false);
  });

  test("each is a Bayer DNG whose samples fill the rest of the file", () => {
    const file = syntheticRaw(small);
    expect(file.toString("latin1", 0, 2)).toBe("II");
    const at = file.readUInt32LE(4);
    const tags = new Map<number, number>();
    const ids: number[] = [];
    for (let i = 0; i < file.readUInt16LE(at); i++) {
      const e = at + 2 + i * 12;
      ids.push(file.readUInt16LE(e));
      tags.set(ids[i], file.readUInt16LE(e + 2) === 3 ? file.readUInt16LE(e + 8) : file.readUInt32LE(e + 8));
    }
    expect(ids).toEqual([...ids].sort((a, b) => a - b));
    expect([tags.get(256), tags.get(257), tags.get(262)]).toEqual([64, 48, 32803]);
    expect(tags.get(273)! + tags.get(279)!).toBe(file.length);
  });

  test("the preview it carries is a JPEG ahead of the samples", () => {
    const file = syntheticRaw(small);
    const at = file.indexOf(Buffer.from([0xff, 0xd8, 0xff]));
    expect(jpegDimensions(file, at)).toEqual({ width: 1536, height: 1152 });
    expect(findJpegEnd(file, at)).toBeLessThanOrEqual(file.length - 64 * 48 * 2);
  });

  test("the standard set has three 24-megapixel frames and one of 45", () => {
    expect(STANDARD_SET.map((p) => Math.round((p.width * p.height) / 1e6))).toEqual([24, 24, 24, 45]);
  });
});

describe("memory", () => {
  test("a Windows line is read in MB, and anything else is no sample", () => {
    expect(parseWindowsSample("1048576000 2097152000 524288000 1048576\r")).toEqual({
      privateMB: 1000,
      workingMB: 2000,
      gpuDedicatedMB: 500,
      gpuSharedMB: 1,
    });
    expect(parseWindowsSample("0 0 0 0")).toBeNull();
    expect(parseWindowsSample("Get-Process : no")).toBeNull();
  });

  test("a process and all under it are found whatever order they are listed in", () => {
    const list = [
      { pid: 4, ppid: 3 },
      { pid: 3, ppid: 2 },
      { pid: 2, ppid: 1 },
      { pid: 9, ppid: 8 },
    ];
    expect(processTree(2, list).sort()).toEqual([2, 3, 4]);
  });

  test("Linux's private memory counts what was swapped out", () => {
    expect(parseSmapsRollup("Rss:   300 kB\nPrivate_Clean:  10 kB\nPrivate_Dirty:  200 kB\nSwap:   40 kB\n")).toEqual({
      privateKB: 250,
      workingKB: 300,
    });
  });

  test("the peak with graphics is of one moment, not of each figure's own", () => {
    expect(peakOf([sample(3000, 500, 0), sample(2000, 1800, 100)])).toMatchObject({
      privateMB: 3000,
      gpuDedicatedMB: 1800,
      withGraphicsMB: 3900,
    });
  });

  test("graphics memory that can't be read is null, not 0", () => {
    expect(peakOf([sample(3000, null, null)])).toMatchObject({ gpuDedicatedMB: null, withGraphicsMB: null });
    expect(peakOf([])).toBeNull();
  });
});

describe("the record", () => {
  test("the integrated settings are the ones Preferences sets", () => {
    expect(INTEGRATED_GRAPHICS).toEqual(appPreset);
  });

  test("the busy share is taken over the time between the readings", () => {
    const cpu = (idle: number, user: number) => ({ times: { user, nice: 0, sys: 0, idle, irq: 0 } });
    expect(busyPercent([cpu(100, 100)], [cpu(175, 125)])).toBe(25);
  });

  test("a run where every step finished has no problems", () => {
    expect(problemsOf(passed)).toEqual([]);
  });

  test("an export that is smaller, from a stand-in or missing a tool is a problem", () => {
    const made = (change: object) => problemsOf({ ...passed, photos: [{ ...photo, exported: { ...photo.exported, ...change } }] });
    expect(made({ width: 3000, height: 2000 })).toEqual(["a.dng was exported at 3000 × 2000, under its full size"]);
    expect(made({ standIn: "smaller" })).toEqual(["a.dng was exported from a stand-in (smaller)"]);
    expect(made({ bytes: 0 })).toEqual(["a.dng didn't export: no file came back"]);
    expect(made({ drawnWithout: ["safelight.masks"] })).toEqual(["a.dng was exported without safelight.masks"]);
  });

  test("a crash, an error, a failed edit and a window that stopped answering are problems", () => {
    expect(problemsOf({ ...passed, health: { ...healthy, crashes: ["GPU: crashed"] } })).toEqual(["a process ended: GPU: crashed"]);
    expect(problemsOf({ ...passed, health: { ...healthy, errors: ["shader failed"] } })).toEqual(["an error in the window: shader failed"]);
    expect(problemsOf({ ...passed, edit: { ...passed.edit, drawn: 18 } })).toEqual(["2 of 20 edits didn't draw"]);
    expect(problemsOf({ ...passed, zoom: { drawn: true, shown: "Fit" } })).toEqual(["the 100% view didn't draw (the zoom was Fit)"]);
    expect(problemsOf({ ...passed, health: { error: "the window closed" } })).toEqual(["Safelight stopped answering: the window closed"]);
  });

  test("a record whose times aren't comparable is written without them", () => {
    const record = { ...passed, startMs: 9000, timesComparable: false };
    expect(JSON.stringify(publishable(record))).not.toMatch(/ms"/i);
    expect(publishable(record).photos[0].exported.width).toBe(6000);
    expect(publishable({ ...record, timesComparable: true })).toEqual({ ...record, timesComparable: true });
  });

  test("the table leaves times out when other programs were busy", () => {
    const record = {
      date: "2026-12-31",
      settings: "default",
      backend: null,
      machine: { processor: "Test CPU", memoryMB: 8192 },
      about: { safelight: "3.3.1", graphics: { renderer: "ANGLE (Intel, Intel(R) UHD Graphics 620 (0x00005917) Direct3D11 vs_5_0 ps_5_0, D3D11)" } },
      memory: { privateMB: 2048, gpuDedicatedMB: 100, gpuSharedMB: 924 },
      timesComparable: true,
      problems: [],
      ...passed,
    };
    expect(tableRow(record)).toBe(
      "| 2026-12-31 | 3.3.1 | Test CPU, 8.0 GB | Intel(R) UHD Graphics 620 | default | passed | 2.0 GB | 1.0 GB | 1.5 s | 12 ms |",
    );
    expect(tableRow({ ...record, timesComparable: false })).toContain("| not comparable | not comparable |");
    const software = { renderer: "ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)" };
    expect(tableRow({ ...record, about: { ...record.about, graphics: software } })).toContain("| SwiftShader Device (Subzero) |");
    expect(tableRow({ ...record, commit: "abc1234" })).toContain("| 3.3.1 at abc1234 |");
  });
});
