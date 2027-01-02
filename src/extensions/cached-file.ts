// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// api.network.cachedFile: a large file an extension needs (a model) downloaded
// once and kept. On the desktop the main process downloads, checks and keeps it
// (electron/extension-files.cjs), over the privileged bridge core holds, so the
// id it names is the calling extension's own. The browser build keeps nothing.

import type { CachedFile, CachedFileSpec } from "./api/network";
import type { NativeFileProgress, NativeFileResult, NativeNetBridge } from "./api/native-bridge";
import { privilegedNet } from "@/native/privileged";
import { trackDownload } from "@/state/downloads";

const SHA256 = /^[0-9a-f]{64}$/;

type FileBridge = Required<Pick<NativeNetBridge, "fileStatus" | "fileDownload" | "fileLoad" | "fileRemove" | "onFileProgress" | "abort">>;

function fileBridge(): FileBridge | null {
  const net = privilegedNet();
  return net?.fileStatus && net.fileDownload && net.fileLoad && net.fileRemove && net.onFileProgress ? (net as FileBridge) : null;
}

const abortError = () => new DOMException("The download was stopped.", "AbortError");

/** `spec` checked as cachedFile checks it, the hash in lower case; throws a
 *  TypeError naming the field that is wrong. */
export function checkedSpec(spec: CachedFileSpec): Required<Pick<CachedFileSpec, "url" | "sha256" | "name">> & { bytes?: number } {
  let url: URL;
  try {
    url = new URL(String(spec?.url));
  } catch {
    throw new TypeError("A cached file's url must be an https address.");
  }
  if (url.protocol !== "https:") throw new TypeError("A cached file's url must be an https address.");
  const sha256 = String(spec.sha256).toLowerCase();
  if (!SHA256.test(sha256)) throw new TypeError("A cached file's sha256 must be 64 hex digits.");
  const name = typeof spec.name === "string" ? spec.name.trim() : "";
  if (!name) throw new TypeError("A cached file needs a name to show the person.");
  const { bytes } = spec;
  if (bytes !== undefined && !(Number.isSafeInteger(bytes) && bytes > 0)) throw new TypeError("A cached file's bytes must be a whole number above 0.");
  return { url: url.href, sha256, name, bytes };
}

function downloadFailure(name: string, error: Extract<NativeFileResult, { error: unknown }>["error"]): Error {
  if (error.kind === "aborted") return abortError();
  if (error.kind === "timeout") return new DOMException(`“${name}” took too long to download (${error.message}).`, "TimeoutError");
  if (error.kind === "mismatch") return new Error(`The download of “${name}” isn't the expected file, so it wasn't kept.`);
  if (error.kind === "disk") return new Error(`“${name}” couldn't be kept on this computer: ${error.message}.`);
  return new Error(`“${name}” couldn't be downloaded: ${error.message}.`);
}

/** One download under way, shared by every caller asking for the same file. */
interface Running {
  done: Promise<void>;
  downloadId: string;
  waiting: number;
  listeners: Set<(received: number, total: number) => void>;
}

const running = new Map<string, Running>();
const readyListeners = new Set<(sha256: string) => void>();

/** Hear any extension's download of a cached file finish, by the file's
 *  SHA-256 (image-models asks for the masks that waited on it again). */
export function onCachedFileReady(listener: (sha256: string) => void): () => void {
  readyListeners.add(listener);
  return () => void readyListeners.delete(listener);
}

function start(bridge: FileBridge, extensionId: string, file: ReturnType<typeof checkedSpec>, key: string): Running {
  // Unique across windows: the main process keys a download's stop by it.
  const downloadId = `${extensionId}#${crypto.randomUUID()}`;
  const listeners = new Set<(received: number, total: number) => void>();
  const unsubscribe = bridge.onFileProgress((p: NativeFileProgress) => {
    if (p.downloadId === downloadId) for (const cb of listeners) cb(p.received, p.total);
  });
  const entry: Running = { done: Promise.resolve(), downloadId, waiting: 0, listeners };
  const files = bridge.fileDownload(extensionId, downloadId, { url: file.url, sha256: file.sha256, bytes: file.bytes });
  entry.done = trackDownload(extensionId, files)
    .then((result) => {
      if ("error" in result) throw downloadFailure(file.name, result.error);
      for (const listener of readyListeners) listener(file.sha256);
    })
    .finally(() => {
      unsubscribe();
      if (running.get(key) === entry) running.delete(key);
    });
  running.set(key, entry);
  return entry;
}

/** The cached file `spec` of extension `extensionId`. */
export function cachedFileAPI(extensionId: string, spec: CachedFileSpec): CachedFile {
  const file = checkedSpec(spec);
  const key = `${extensionId}\n${file.sha256}`;
  const desktopOnly = () =>
    new DOMException(`“${file.name}” can only be downloaded and kept in the Safelight desktop app.`, "NotSupportedError");

  return {
    status: async () => {
      const bridge = fileBridge();
      if (!bridge) return "missing";
      return (await bridge.fileStatus(extensionId, file.sha256, file.bytes, file.url)) === "ready" ? "ready" : "missing";
    },

    download: async ({ onProgress, signal } = {}) => {
      const bridge = fileBridge();
      if (!bridge) throw desktopOnly();
      if (signal?.aborted) throw abortError();
      const entry = running.get(key) ?? start(bridge, extensionId, file, key);
      const listener = onProgress ? (received: number, total: number) => onProgress(received, total) : null;
      if (listener) entry.listeners.add(listener);
      entry.waiting++;
      let onAbort = () => {};
      const stopped = new Promise<never>((_, reject) => {
        onAbort = () => {
          if (--entry.waiting === 0) {
            // A caller arriving while the stop is on its way starts afresh.
            if (running.get(key) === entry) running.delete(key);
            void bridge.abort(entry.downloadId);
          }
          reject(abortError());
        };
        signal?.addEventListener("abort", onAbort, { once: true });
      });
      try {
        await Promise.race([entry.done, stopped]);
        entry.waiting--;
      } finally {
        signal?.removeEventListener("abort", onAbort);
        if (listener) entry.listeners.delete(listener);
      }
    },

    load: async () => {
      const bridge = fileBridge();
      if (!bridge) throw desktopOnly();
      const bytes = await bridge.fileLoad(extensionId, file.sha256, file.url);
      if (!(bytes instanceof Uint8Array)) {
        if (bytes.error.kind === "damaged")
          throw new Error(`The kept copy of “${file.name}” was damaged and has been removed. Download it again.`);
        throw new Error(`“${file.name}” isn't downloaded yet.`);
      }
      const { buffer, byteOffset, byteLength } = bytes;
      return byteOffset === 0 && byteLength === buffer.byteLength && buffer instanceof ArrayBuffer
        ? buffer
        : (buffer.slice(byteOffset, byteOffset + byteLength) as ArrayBuffer);
    },

    remove: async () => {
      await fileBridge()?.fileRemove(extensionId, file.sha256);
    },
  };
}
