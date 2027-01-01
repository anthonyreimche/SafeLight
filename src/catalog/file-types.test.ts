// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Files that aren't photos and stand in the Library as one: which names they
// have, the still an extension gives of each, and what a run remembers of them
// for the next, whose project opens before its extensions start.

import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FileStill, FileTypeContribution } from "@/extensions/api/library";

const store = new Map<string, string>();
const localStorage = { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => void store.set(key, value) };

const handle = (name: string, bytes = 50) =>
  ({ kind: "file", name, getFile: vi.fn(async () => new File([new Uint8Array(bytes)], name, { lastModified: 77 })) }) as unknown as FileSystemFileHandle;

const PNG = new Blob(["png"], { type: "image/png" });
const clip = (still: Partial<FileStill> | null = {}, over: Partial<FileTypeContribution> = {}): FileTypeContribution => ({
  id: "clips",
  label: "Video",
  extensions: [".mov", ".MP4"],
  still: async () => still && { image: PNG, mimeType: "video/quicktime", ...still },
  ...over,
});

/** The module as a new launch loads it, its extensions still starting. */
async function launch() {
  vi.resetModules();
  const types = await import("./file-types");
  const { isSupportedName } = await import("./photo-names");
  const { noteExtensionsStarting, useExternalPluginsSettled } = await import("@/extensions/startup");
  let started = () => {};
  noteExtensionsStarting(new Promise<void>((resolve) => (started = resolve)));
  return {
    ...types,
    isSupportedName,
    settle() {
      useExternalPluginsSettled.setState({ settled: true });
      started();
    },
  };
}

beforeEach(() => {
  store.clear();
  vi.stubGlobal("window", {});
  vi.stubGlobal("localStorage", localStorage);
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

describe("a registered file type", () => {
  it("makes its files ones the Library takes, until its extension stops", async () => {
    const m = await launch();
    expect(m.isSupportedName("a.mov")).toBe(false);
    m.registerFileType("ext", clip());
    expect(["a.MOV", "b.mp4"].every(m.isSupportedName)).toBe(true);
    m.dropFileTypes("ext");
    expect(m.isSupportedName("a.mov")).toBe(false);
  });

  it("covers nothing Safelight opens itself, or another type covers", async () => {
    const m = await launch();
    m.registerFileType("ext", clip({}, { extensions: [".jpg", ".cr3", ".mov", "mkv"] }));
    m.registerFileType("other", clip({}, { id: "more", extensions: [".mov"] }));
    m.registerFileType("other", clip({}, { extensions: [".avi"] }));
    expect(m.hasRunningFileType("a.jpg")).toBe(false);
    expect(m.hasRunningFileType("a.mov")).toBe(true);
    expect(m.hasRunningFileType("a.avi")).toBe(false);
    expect(console.warn).toHaveBeenCalledTimes(6);
  });
});

describe("the picture of a file", () => {
  it("is a photo's own file", async () => {
    const m = await launch();
    const photo = handle("a.jpg");
    const file = await m.readPicture(photo);
    expect(file.size).toBe(50);
    expect(m.factsOf(file)).toBeUndefined();
  });

  it("is the extension's still, under the file's name, with what it says of the file", async () => {
    const m = await launch();
    m.registerFileType("ext", clip({ taken: 5, exif: { cameraMake: "Canon" } }));
    const file = await m.readPicture(handle("a.mov"));
    expect([file.name, file.type, await file.text(), file.lastModified]).toEqual(["a.mov", "image/png", "png", 77]);
    expect(m.factsOf(file)).toEqual({ size: 50, mimeType: "video/quicktime", taken: 5, exif: { cameraMake: "Canon" } });
  });

  it("is empty for a file without a still, or with one no decoder reads", async () => {
    const m = await launch();
    for (const still of [null, { image: null }, { image: new Blob(["x"], { type: "image/bmp" }) }]) {
      m.registerFileType("ext", clip(still));
      const file = await m.readPicture(handle("a.mov"));
      expect(file.size).toBe(0);
      expect(m.factsOf(file)?.size).toBe(50);
    }
  });
});

describe("the next launch", () => {
  async function lastRun() {
    const m = await launch();
    m.registerFileType("ext", clip());
    m.settle();
  }

  it("takes the files in before the extension starts, and waits for it to read one", async () => {
    await lastRun();
    const m = await launch();
    expect(m.isSupportedName("a.mov")).toBe(true);
    expect(m.hasRunningFileType("a.mov")).toBe(false);
    const reading = m.readPicture(handle("a.mov"));
    m.registerFileType("ext", clip());
    m.settle();
    expect((await reading).type).toBe("image/png");
  });

  it("lets go of a type whose extension is no longer there", async () => {
    await lastRun();
    const m = await launch();
    const file = handle("a.mov");
    const reading = m.readPicture(file);
    m.settle();
    await expect(reading).rejects.toThrow(/a\.mov/);
    expect(file.getFile).not.toHaveBeenCalled();
    expect(m.isSupportedName("a.mov")).toBe(false);
    expect((await launch()).isSupportedName("a.mov")).toBe(false);
  });
});
