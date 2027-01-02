// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// api.network.cachedFile over the privileged bridge: the extension asking is
// named by core, the spec is checked before anything is sent, a download's
// progress reaches its caller, and every failure comes back as a reason the
// person can read.

import { afterEach, describe, expect, it, vi } from "vitest";
import type { NativeFileProgress, NativeFileResult, NativeNetBridge } from "./api/native-bridge";

const h = vi.hoisted(() => ({ net: null as NativeNetBridge | null }));
vi.mock("@/native/privileged", () => ({ privilegedNet: () => h.net }));

import { networkAPI } from "./network";
import { onCachedFileReady } from "./cached-file";
import { useDownloads } from "@/state/downloads";

const SHA = "7ce5e6dd5ca4496bab5b995dc14b6c5218d48f75c0abbb5c90093473614c033f";
const SPEC = { url: "https://huggingface.co/m/resolve/abc/model.onnx", sha256: SHA, bytes: 10, name: "Sky model" };

function bridge(opts: { download?: (downloadId: string) => Promise<NativeFileResult>; load?: () => Promise<unknown> } = {}) {
  const listeners = new Set<(p: NativeFileProgress) => void>();
  const net = {
    requestOrigin: vi.fn(async () => true),
    hasOrigin: vi.fn(async () => true),
    revokeOrigin: vi.fn(async () => {}),
    fetch: vi.fn(),
    abort: vi.fn(async () => {}),
    fileStatus: vi.fn(async () => "missing" as const),
    fileDownload: vi.fn(async (_id: string, downloadId: string) => (opts.download ? opts.download(downloadId) : { ok: true as const })),
    fileLoad: vi.fn(async () => (opts.load ? opts.load() : new Uint8Array([1, 2, 3]))),
    fileRemove: vi.fn(async () => {}),
    onFileProgress: vi.fn((cb: (p: NativeFileProgress) => void) => {
      listeners.add(cb);
      return () => void listeners.delete(cb);
    }),
  };
  h.net = net as unknown as NativeNetBridge;
  const progress = (p: NativeFileProgress) => listeners.forEach((cb) => cb(p));
  return { net, progress, listeners };
}

afterEach(() => {
  h.net = null;
});

describe("api.network.cachedFile", () => {
  it("refuses a spec that isn't https, has no SHA-256 or no name", () => {
    const api = networkAPI("ai-select");
    expect(() => api.cachedFile({ ...SPEC, url: "http://huggingface.co/m" })).toThrow(TypeError);
    expect(() => api.cachedFile({ ...SPEC, url: "not a url" })).toThrow(TypeError);
    expect(() => api.cachedFile({ ...SPEC, sha256: "abc" })).toThrow(TypeError);
    expect(() => api.cachedFile({ ...SPEC, name: " " })).toThrow(TypeError);
    expect(() => api.cachedFile({ ...SPEC, bytes: -1 })).toThrow(TypeError);
    expect(() => api.cachedFile({ ...SPEC, sha256: SHA.toUpperCase() })).not.toThrow();
  });

  it("names the extension it belongs to, with the hash in lower case and the address, so a copy another extension downloaded from a declared origin counts", async () => {
    const { net } = bridge();
    const file = networkAPI("ai-select").cachedFile({ ...SPEC, sha256: SHA.toUpperCase() });
    await expect(file.status()).resolves.toBe("missing");
    await file.download();
    await file.load();
    await file.remove();
    expect(net.fileStatus).toHaveBeenCalledWith("ai-select", SHA, 10, SPEC.url);
    expect(net.fileDownload).toHaveBeenCalledWith("ai-select", expect.any(String), { url: SPEC.url, sha256: SHA, bytes: 10 });
    expect(net.fileLoad).toHaveBeenCalledWith("ai-select", SHA, SPEC.url);
    expect(net.fileRemove).toHaveBeenCalledWith("ai-select", SHA);
  });

  it("tells core when a download finishes, by the file's hash, and not when it fails", async () => {
    const heard: string[] = [];
    const off = onCachedFileReady((sha) => heard.push(sha));
    bridge();
    await networkAPI("ai-select").cachedFile(SPEC).download();
    bridge({ download: async () => ({ error: { kind: "status", message: "the server answered 404" } }) });
    await expect(networkAPI("ai-select").cachedFile({ ...SPEC, sha256: "b".repeat(64) }).download()).rejects.toThrow();
    off();
    bridge();
    await networkAPI("ai-select").cachedFile(SPEC).download();
    expect(heard).toEqual([SHA]);
  });

  it("hands back the kept bytes as an ArrayBuffer of their own", async () => {
    const backing = new Uint8Array([9, 9, 1, 2, 3, 9]);
    bridge({ load: async () => backing.subarray(2, 5) });
    const bytes = await networkAPI("ai-select").cachedFile(SPEC).load();
    expect(bytes).toBeInstanceOf(ArrayBuffer);
    expect([...new Uint8Array(bytes)]).toEqual([1, 2, 3]);
  });

  it("passes on the progress of its own download only, and stops listening after", async () => {
    let finish = (_r: NativeFileResult) => {};
    const { progress, listeners } = bridge({ download: () => new Promise((r) => (finish = r)) });
    const seen: [number, number][] = [];
    const pending = networkAPI("ai-select").cachedFile(SPEC).download({ onProgress: (r, t) => seen.push([r, t]) });
    await vi.waitFor(() => expect(listeners.size).toBe(1));
    const [, downloadId] = vi.mocked(h.net!.fileDownload!).mock.calls[0];
    progress({ downloadId, received: 4, total: 10 });
    progress({ downloadId: "someone-else", received: 1, total: 99 });
    progress({ downloadId, received: 10, total: 10 });
    finish({ ok: true });
    await pending;
    expect(seen).toEqual([
      [4, 10],
      [10, 10],
    ]);
    expect(listeners.size).toBe(0);
  });

  it("counts as one of Safelight's downloads while it runs", async () => {
    let finish: (r: NativeFileResult) => void = () => {};
    bridge({ download: () => new Promise((resolve) => (finish = resolve)) });
    const done = networkAPI("ai-select").cachedFile(SPEC).download();
    await vi.waitFor(() => expect(useDownloads.getState().running).toEqual(["ai-select"]));
    finish({ ok: true });
    await done;
    expect(useDownloads.getState().running).toEqual([]);
  });

  it("names each download uniquely, so another window's never shares its id", async () => {
    const { net } = bridge();
    await networkAPI("ai-select").cachedFile(SPEC).download();
    await networkAPI("ai-select").cachedFile(SPEC).download();
    const [a, b] = net.fileDownload.mock.calls.map((c) => c[1]);
    expect(a).not.toBe(b);
    expect(a).toMatch(/^ai-select#[0-9a-f-]{36}$/);
  });

  it("joins a download already under way for the same file", async () => {
    let finish = (_r: NativeFileResult) => {};
    const { net } = bridge({ download: () => new Promise((r) => (finish = r)) });
    const a = networkAPI("ai-select").cachedFile(SPEC).download();
    const b = networkAPI("ai-select").cachedFile(SPEC).download();
    await vi.waitFor(() => expect(net.fileDownload).toHaveBeenCalledTimes(1));
    finish({ ok: true });
    await expect(Promise.all([a, b])).resolves.toEqual([undefined, undefined]);
    expect(net.fileDownload).toHaveBeenCalledTimes(1);
  });

  it("stops the download once every caller waiting on it aborts", async () => {
    const { net } = bridge({ download: () => new Promise(() => {}) });
    const one = new AbortController();
    const two = new AbortController();
    const a = networkAPI("ai-select").cachedFile(SPEC).download({ signal: one.signal });
    const b = networkAPI("ai-select").cachedFile(SPEC).download({ signal: two.signal });
    await vi.waitFor(() => expect(net.fileDownload).toHaveBeenCalledTimes(1));
    one.abort();
    await expect(a).rejects.toMatchObject({ name: "AbortError" });
    expect(net.abort).not.toHaveBeenCalled();
    two.abort();
    await expect(b).rejects.toMatchObject({ name: "AbortError" });
    const [, downloadId] = net.fileDownload.mock.calls[0];
    expect(net.abort).toHaveBeenCalledWith(downloadId);
  });

  it("doesn't start for a signal already aborted", async () => {
    const { net } = bridge();
    await expect(networkAPI("ai-select").cachedFile(SPEC).download({ signal: AbortSignal.abort() })).rejects.toMatchObject({
      name: "AbortError",
    });
    expect(net.fileDownload).not.toHaveBeenCalled();
  });

  it("says why a download failed, naming the file", async () => {
    const fail = async (error: { kind: string; message: string }) => {
      bridge({ download: async () => ({ error }) as NativeFileResult });
      return networkAPI("ai-select").cachedFile(SPEC).download();
    };
    await expect(fail({ kind: "mismatch", message: "x" })).rejects.toThrow(
      "The download of “Sky model” isn't the expected file, so it wasn't kept.",
    );
    await expect(fail({ kind: "status", message: "the server answered 404" })).rejects.toThrow(
      "“Sky model” couldn't be downloaded: the server answered 404.",
    );
    await expect(fail({ kind: "refused", message: "Safelight hasn't been allowed to connect to https://x" })).rejects.toThrow(
      "“Sky model” couldn't be downloaded: Safelight hasn't been allowed to connect to https://x.",
    );
    await expect(fail({ kind: "disk", message: "the file couldn't be written (ENOSPC)" })).rejects.toThrow(
      "“Sky model” couldn't be kept on this computer: the file couldn't be written (ENOSPC).",
    );
    await expect(fail({ kind: "timeout", message: "no answer within 1800 s" })).rejects.toMatchObject({ name: "TimeoutError" });
    await expect(fail({ kind: "aborted", message: "stopped" })).rejects.toMatchObject({ name: "AbortError" });
  });

  it("says when the file isn't kept, or was damaged and removed", async () => {
    bridge({ load: async () => ({ error: { kind: "missing", message: "x" } }) });
    await expect(networkAPI("ai-select").cachedFile(SPEC).load()).rejects.toThrow("“Sky model” isn't downloaded yet.");
    bridge({ load: async () => ({ error: { kind: "damaged", message: "x" } }) });
    await expect(networkAPI("ai-select").cachedFile(SPEC).load()).rejects.toThrow(
      "The kept copy of “Sky model” was damaged and has been removed. Download it again.",
    );
  });
});

describe("api.network.cachedFile in the browser build", () => {
  it("keeps nothing, and says downloads need the desktop app", async () => {
    const file = networkAPI("ai-select").cachedFile(SPEC);
    await expect(file.status()).resolves.toBe("missing");
    await expect(file.download()).rejects.toMatchObject({ name: "NotSupportedError" });
    await expect(file.load()).rejects.toMatchObject({ name: "NotSupportedError" });
    await expect(file.remove()).resolves.toBeUndefined();
  });
});
