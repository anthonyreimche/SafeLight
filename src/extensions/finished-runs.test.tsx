// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.
// api.export.onExport and api.commands.onRun: what one extension did, told to
// another that keeps it, such as a recorder of actions.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CatalogPhoto } from "@/catalog/types";
import type { ExportResult, ExportSettings, FinishedExport } from "./api/export";

const exporting = vi.hoisted(() => ({ exportPhotos: vi.fn() }));
vi.mock("@/modules/export/export-image", async (original) => ({
  ...(await original<typeof import("@/modules/export/export-image")>()),
  exportPhotos: exporting.exportPhotos,
}));

import { noteCommandPermission } from "./command-permissions";
import { commandsAPI } from "./commands";
import { dropSubscriptions } from "./guard";
import { makeScopedAPI } from "./host";
import { registerCommand, unregisterExtension } from "./registry";
import type { FinishedCommand } from "./types";

class SilentChannel {
  postMessage(): void {}
  addEventListener(): void {}
  removeEventListener(): void {}
}

const photos = [{ id: "a" }, { id: "b" }] as CatalogPhoto[];
const settings: ExportSettings = { format: "image/jpeg", quality: 0.9, longEdge: 2048, bundle: false, delivery: "folder" };
const result: ExportResult = { exported: 2, failed: [], degradedTo8Bit: 0, reducedPrecision: 0 };
const silent = { print: () => {}, info: () => {}, warn: () => {}, progress: () => ({ update: () => {}, done: () => {} }) };

beforeEach(() => {
  vi.stubGlobal("BroadcastChannel", SilentChannel);
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  noteCommandPermission({ id: "recorder", permissions: { commands: true } });
  noteCommandPermission({ id: "terminal", permissions: { commands: true } });
});

afterEach(() => {
  dropSubscriptions("recorder");
  for (const id of ["recorder", "terminal", "gmic"]) {
    unregisterExtension(id);
    noteCommandPermission({ id });
  }
  exporting.exportPhotos.mockReset();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("api.export.onExport", () => {
  it("tells of another extension's export once it ends, without its folder handle", async () => {
    const seen: FinishedExport[] = [];
    makeScopedAPI("recorder").export.onExport((run) => seen.push(run));
    let finish: (r: ExportResult) => void = () => {};
    exporting.exportPhotos.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    const running = makeScopedAPI("safelight.export").export.exportPhotos(photos, settings, undefined, {} as FileSystemDirectoryHandle);
    expect(seen).toEqual([]);
    finish(result);
    expect(await running).toBe(result);
    expect(seen).toEqual([{ extensionId: "safelight.export", photoIds: ["a", "b"], jobs: [{ settings, folder: null }], results: [result] }]);
  });

  it("gives a run of several jobs whole", async () => {
    const seen: FinishedExport[] = [];
    makeScopedAPI("recorder").export.onExport((run) => seen.push(run));
    const png: ExportSettings = { ...settings, format: "image/png" };
    exporting.exportPhotos.mockResolvedValueOnce([result, result]);
    await makeScopedAPI("export-recipes").export.exportPhotos(photos, [{ settings }, { settings: png }]);
    expect(seen[0].jobs).toEqual([{ settings, folder: null }, { settings: png, folder: null }]);
    expect(seen[0].results).toEqual([result, result]);
  });

  it("says nothing of a run that rejects, and stops when unsubscribed", async () => {
    const seen: FinishedExport[] = [];
    const stop = makeScopedAPI("recorder").export.onExport((run) => seen.push(run));
    const other = makeScopedAPI("safelight.export");
    exporting.exportPhotos.mockRejectedValueOnce(new Error("no"));
    await expect(other.export.exportPhotos(photos, settings)).rejects.toThrow("no");
    stop();
    exporting.exportPhotos.mockResolvedValueOnce(result);
    await other.export.exportPhotos(photos, settings);
    expect(seen).toEqual([]);
  });

  it("keeps a listener that throws from the export", async () => {
    makeScopedAPI("recorder").export.onExport(() => {
      throw new Error("mine");
    });
    exporting.exportPhotos.mockResolvedValueOnce(result);
    await expect(makeScopedAPI("safelight.export").export.exportPhotos(photos, settings)).resolves.toBe(result);
  });
});

describe("api.commands.onRun", () => {
  const run = (words: string[]) => commandsAPI("terminal").run("gmic", { ...silent, words, photos });

  it("tells of a command that ended well, with who ran it", async () => {
    registerCommand("gmic", { name: "gmic", summary: "", usage: [], run: async (ctx) => void ctx.words.push("own") });
    const seen: FinishedCommand[] = [];
    commandsAPI("recorder").onRun((r) => seen.push(r));
    await run(["blur", "3"]);
    expect(seen).toEqual([{ name: "gmic", words: ["blur", "3"], photoIds: ["a", "b"], extensionId: "terminal" }]);
  });

  it("says nothing of a command that throws", async () => {
    registerCommand("gmic", { name: "gmic", summary: "", usage: [], run: async () => Promise.reject(new Error("bad pipeline")) });
    const seen: FinishedCommand[] = [];
    commandsAPI("recorder").onRun((r) => seen.push(r));
    await expect(run([])).rejects.toThrow("bad pipeline");
    expect(seen).toEqual([]);
  });

  it("needs the permission running commands needs", () => {
    expect(() => commandsAPI("plain").onRun(() => {})).toThrow(/permissions/);
  });
});
