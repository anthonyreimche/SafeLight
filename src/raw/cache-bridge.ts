// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { nativePathOf } from "@/project/native-fs";
import type { CachedPreview, EncodedEntry } from "./cache-encode";
import type { CacheListing, CacheRequest, CacheResponse, KeptEntry } from "./cache-worker";

let worker: Worker | null = null;
let ready: Promise<void> | null = null;
let nextId = 1;
// The folder the project last pointed the worker at, null included. A worker
// that replaces a failed one starts with no folder and the no-project scope,
// so it is told again before anything else.
let lastCacheDir: { dir: FileSystemDirectoryHandle | null } | null = null;

const pending = new Map<
  number,
  { resolve: (v: unknown) => void; reject: (e: Error) => void }
>();

function getWorker(): Worker {
  if (!worker) {
    const w = new Worker(new URL("./cache-worker.ts", import.meta.url), { type: "module" });
    worker = w;
    ready = new Promise<void>((resolve, reject) => {
      const fail = (err: Error) => {
        w.terminate();
        for (const p of pending.values()) p.reject(err);
        pending.clear();
        if (worker === w) {
          worker = null;
          ready = null;
        }
        reject(err);
      };
      w.onmessage = (e: MessageEvent<CacheResponse>) => {
        const msg = e.data;
        if (msg.type === "ready") {
          resolve();
          w.onmessage = handleMessage;
          return;
        }
        handleMessage(e);
      };
      w.onerror = (e) => fail(new Error(e.message || "cache worker failed"));
      w.onmessageerror = () => fail(new Error("cache worker message deserialization failed"));
    });
    if (lastCacheDir) pointAt(w, ready, lastCacheDir.dir);
  }
  return worker;
}

function handleMessage(e: MessageEvent<CacheResponse>) {
  const msg = e.data;
  if (!("id" in msg)) return;
  const id = (msg as { id: number }).id;
  const p = pending.get(id);
  if (!p) return;
  pending.delete(id);
  if (msg.type === "error") {
    p.reject(new Error(msg.message));
  } else {
    p.resolve(msg);
  }
}

function send<T>(msg: CacheRequest, transfer?: Transferable[]): Promise<T> {
  const w = getWorker();
  const r = ready!;
  return r.then(
    () =>
      new Promise<T>((resolve, reject) => {
        if ("id" in msg) {
          pending.set(msg.id, { resolve: resolve as (v: unknown) => void, reject });
        }
        try {
          if (transfer) w.postMessage(msg, transfer);
          else w.postMessage(msg);
        } catch (err) {
          if ("id" in msg) pending.delete(msg.id);
          reject(err instanceof Error ? err : new Error(String(err)));
        }
      }),
  );
}

let warnedCacheDir = false;

/** Chained onto `r` ahead of any request sent after it, so the worker has the
 *  folder before it serves one. */
function pointAt(w: Worker, r: Promise<void>, dir: FileSystemDirectoryHandle | null): void {
  r
    .then(() => {
      try {
        w.postMessage({ cmd: "setCacheDir", dir, scope: "" } satisfies CacheRequest);
      } catch {
        // Some environments (notably an Electron File System Access polyfill)
        // expose directory handles as plain objects that structuredClone can't
        // serialize, so postMessage throws DataCloneError. Fall back to the
        // worker's IndexedDB cache rather than crashing folder open. Every
        // project shares that cache, so scope it by the folder's absolute path;
        // never by dir.name, which is "raw" for every project.
        w.postMessage(
          { cmd: "setCacheDir", dir: null, scope: nativePathOf(dir) } satisfies CacheRequest,
        );
      }
    })
    .catch((err: unknown) => {
      if (warnedCacheDir) return;
      warnedCacheDir = true;
      console.warn("[cache-bridge] couldn't point the cache worker at the project's folder", err);
    });
}

export function setCacheDirOnWorker(dir: FileSystemDirectoryHandle | null): void {
  lastCacheDir = { dir };
  // A worker spawned here is pointed at the folder by getWorker itself.
  if (worker && ready) pointAt(worker, ready, dir);
  else getWorker();
}

/** The entry under `key`, with its centre sample only when `sample` asks for it
 *  (8 MB more to decompress and move). `keptOnly`: null for one that isn't kept. */
export async function workerReadCachedPreview(
  key: string,
  sample: boolean,
  keptOnly = false,
): Promise<CachedPreview | null> {
  const id = nextId++;
  const resp = await send<Extract<CacheResponse, { type: "read" }>>(
    { cmd: "read", id, key, sample, ...(keptOnly ? { keptOnly } : {}) },
  );
  return resp.data
    ? { data: resp.data, width: resp.width, height: resp.height, full: resp.full, sample: resp.sample }
    : null;
}

/** `entry`: the cache entry already built from `data` (the decode builds it off
 *  the main thread, frame-job.ts). It goes to the worker as it is and the frame
 *  stays where it is. Without one, the frame is copied across for the worker to
 *  encode, which copies it on this thread. `keep`: the entry stays until it is
 *  removed (workerDropKept). */
export async function workerWriteCachedPreview(
  key: string,
  data: Float32Array,
  width: number,
  height: number,
  maxEdge: number,
  entry?: EncodedEntry,
  keep = false,
): Promise<boolean> {
  const id = nextId++;
  const kept = keep ? { keep } : {};
  if (entry) {
    const stored = await send<Extract<CacheResponse, { type: "write" }>>(
      { cmd: "store", id, key, entry, ...kept },
      [entry.preview.data.buffer, entry.sample.data.buffer],
    );
    return stored.ok;
  }
  const copy = new Float32Array(data);
  const resp = await send<Extract<CacheResponse, { type: "write" }>>(
    { cmd: "write", id, key, data: copy, width, height, maxEdge, ...kept },
    [copy.buffer],
  );
  return resp.ok;
}

export async function workerWriteMarker(key: string, value: string): Promise<void> {
  const id = nextId++;
  await send<Extract<CacheResponse, { type: "mark" }>>({ cmd: "mark", id, key, value });
}

/** The text a marker holds, or null when there is none under `key`. */
export async function workerReadMarker(key: string): Promise<string | null> {
  const id = nextId++;
  const resp = await send<Extract<CacheResponse, { type: "peek" }>>({ cmd: "peek", id, key });
  return resp.value;
}

/** `spareKept`: an entry kept (workerKeep) stays. */
export async function workerDeleteCachedPreview(key: string, spareKept = false): Promise<void> {
  const id = nextId++;
  await send<Extract<CacheResponse, { type: "delete" }>>({ cmd: "delete", id, key, ...(spareKept ? { spareKept } : {}) });
}

export async function workerClearRawCache(): Promise<{ failed: number }> {
  const id = nextId++;
  const resp = await send<Extract<CacheResponse, { type: "clear" }>>({ cmd: "clear", id });
  return { failed: resp.failed };
}

/** Keep the complete entries there are under `keys`; answers their keys. */
export async function workerKeep(keys: string[]): Promise<string[]> {
  const id = nextId++;
  return (await send<Extract<CacheResponse, { type: "keep" }>>({ cmd: "keep", id, keys })).kept;
}

/** What is kept for the project, and what for every other. */
export async function workerKept(): Promise<{ here: KeptEntry[]; elsewhere: { count: number; bytes: number } }> {
  const id = nextId++;
  const { here, elsewhere } = await send<Extract<CacheResponse, { type: "kept" }>>({ cmd: "kept", id });
  return { here, elsewhere };
}

/** Remove what is kept for the project, or for every one. */
export async function workerDropKept(everywhere: boolean): Promise<void> {
  const id = nextId++;
  await send<Extract<CacheResponse, { type: "dropKept" }>>({ cmd: "dropKept", id, everywhere });
}

export async function workerCachedKeys(): Promise<CacheListing[]> {
  const id = nextId++;
  const resp = await send<Extract<CacheResponse, { type: "keys" }>>({ cmd: "keys", id });
  return resp.entries;
}
