// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// @vitest-environment jsdom

// api.files: the OS save dialogue on the desktop (fs:saveFile), a download in
// the browser, where a cancel can't be seen; and a byte range of a large file.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NativeFsBridge } from "@/extensions/types";

const h = vi.hoisted(() => ({ fs: null as Partial<NativeFsBridge> | null }));
vi.mock("@/native/privileged", () => ({ privilegedFs: () => h.fs }));

import { nativeDirectoryHandle } from "@/project/native-fs";
import { readRange, saveBytes, saveText } from "./files";

const decode = (bytes: Uint8Array) => new TextDecoder().decode(bytes);

describe("on the desktop", () => {
  let saveFile: ReturnType<typeof vi.fn<(name: string, data: Uint8Array) => Promise<boolean>>>;

  beforeEach(() => {
    saveFile = vi.fn(async () => true);
    h.fs = { saveFile };
  });
  afterEach(() => {
    h.fs = null;
  });

  it("saves text as UTF-8 through the save dialogue", async () => {
    await expect(saveText("Café.txt", "crème brûlée")).resolves.toBe(true);
    const [name, data] = saveFile.mock.calls[0];
    expect(name).toBe("Café.txt");
    expect(ArrayBuffer.isView(data)).toBe(true);
    expect(decode(data)).toBe("crème brûlée");
  });

  it("answers false when the person cancels", async () => {
    saveFile.mockResolvedValue(false);
    await expect(saveText("a.txt", "x")).resolves.toBe(false);
  });

  it("saves a Blob's bytes", async () => {
    await saveBytes("look.cube", new Blob(["LUT_3D_SIZE 2"]));
    expect(decode(saveFile.mock.calls[0][1])).toBe("LUT_3D_SIZE 2");
  });

  it("sends only a view's own bytes", async () => {
    const backing = new Uint8Array([9, 1, 2, 3, 9]);
    await saveBytes("part.bin", backing.subarray(1, 4));
    const sent = saveFile.mock.calls[0][1];
    expect([...sent]).toEqual([1, 2, 3]);
    expect(sent.byteLength).toBe(sent.buffer.byteLength);
  });

  it("passes a failed write on", async () => {
    saveFile.mockRejectedValue(new Error("EACCES: permission denied"));
    await expect(saveText("a.txt", "x")).rejects.toThrow("EACCES");
  });
});

describe("in the browser", () => {
  let clicked: { name: string; blob: Blob | undefined }[];
  let blobs: Map<string, Blob>;

  beforeEach(() => {
    h.fs = null;
    clicked = [];
    blobs = new Map();
    let n = 0;
    vi.spyOn(URL, "createObjectURL").mockImplementation((blob) => {
      const url = `blob:test/${n++}`;
      blobs.set(url, blob as Blob);
      return url;
    });
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      clicked.push({ name: this.download, blob: blobs.get(this.href) });
    });
  });
  afterEach(() => vi.restoreAllMocks());

  it("downloads text typed as given, and answers true", async () => {
    await expect(saveText("layouts.json", "{}", "application/json")).resolves.toBe(true);
    expect(clicked).toHaveLength(1);
    expect(clicked[0].name).toBe("layouts.json");
    expect(clicked[0].blob?.type).toBe("application/json");
    expect(await clicked[0].blob?.text()).toBe("{}");
  });

  it("types text as plain text by default", async () => {
    await saveText("notes.txt", "hi");
    expect(clicked[0].blob?.type).toBe("text/plain;charset=utf-8");
  });

  it("keeps a Blob's own type unless another is given", async () => {
    await saveBytes("a.png", new Blob(["x"], { type: "image/png" }));
    await saveBytes("b.bin", new Blob(["x"], { type: "image/png" }), "application/octet-stream");
    await saveBytes("c.bin", new Uint8Array([1]));
    await saveBytes("d.bin", new Blob(["x"]));
    expect(clicked.map((c) => c.blob?.type)).toEqual([
      "image/png",
      "application/octet-stream",
      "application/octet-stream",
      "application/octet-stream",
    ]);
  });

  it("falls back to a download on a desktop build without the save channel", async () => {
    h.fs = {};
    await expect(saveText("a.txt", "x")).resolves.toBe(true);
    expect(clicked).toHaveLength(1);
  });
});

describe("readRange", () => {
  afterEach(() => {
    h.fs = null;
  });

  it("asks the desktop for the range alone", async () => {
    const read = vi.fn(async (_path: string, range?: { start: number; end: number }) => {
      if (!range) throw new Error("read whole");
      return { data: new Uint8Array(range.end - range.start).fill(7), mtimeMs: 42, size: 5_000_000_000 };
    });
    h.fs = { read, exists: async () => true };
    const file = await nativeDirectoryHandle("/catalogues").getFileHandle("big.db");
    const { data, size, lastModified } = await readRange(file, 4_999_999_990, 5_000_000_000);
    expect([...data]).toEqual(Array(10).fill(7));
    expect({ size, lastModified }).toEqual({ size: 5_000_000_000, lastModified: 42 });
    expect(read).toHaveBeenCalledExactlyOnceWith("/catalogues/big.db", { start: 4_999_999_990, end: 5_000_000_000 });
  });

  it("slices the file in the browser", async () => {
    const whole = new File([new Uint8Array([1, 2, 3, 4])], "a.bin", { lastModified: 9 });
    const file = { kind: "file", name: "a.bin", getFile: async () => whole } as unknown as FileSystemFileHandle;
    const { data, size, lastModified } = await readRange(file, 1, 3);
    expect([...data]).toEqual([2, 3]);
    expect({ size, lastModified }).toEqual({ size: 4, lastModified: 9 });
  });
});
