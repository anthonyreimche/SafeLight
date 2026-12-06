// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Large files an extension downloads once and keeps (api.network.cachedFile),
// such as a segmentation model. A file is named by the SHA-256 its extension
// pins: it is downloaded from an origin the manifest declares, through the same
// gate as api.network.fetch (net-access.cjs), streamed to disk while it is
// hashed, and kept only when the hash matches, at
// <userData>/extension-files/<extension id>/<sha256>. Every read hashes it
// again, and a copy that no longer matches is removed. A partial file a crash
// leaves behind is swept before the extension's next download. Kept here rather than in
// the page's IndexedDB so the `slu` engine, which has its own browser profile
// but reads the app's userData, finds the same files, and so uninstalling the
// extension drops them. The renderer reaches this through the privileged
// bridge only, which core wraps with the asking extension's own id.

"use strict";

const path = require("node:path");
const fs = require("node:fs");
const { createHash, randomUUID } = require("node:crypto");
const { VALID_ID } = require("./extension-origins.cjs");
const { retry: retryTransient } = require("./plugin-files.cjs");

const VALID_SHA256 = /^[0-9a-f]{64}$/;
/** A download may take this long in all: a large model on a slow line. */
const DOWNLOAD_TIMEOUT_MS = 30 * 60_000;
const PROGRESS_EVERY_MS = 100;
const DIR = "extension-files";
const PART_NAME = /\.part$/;
const READ_CHUNK = 1024 * 1024;
// Windows holds a file the indexer or antivirus is reading for a moment.
const RM = { recursive: true, force: true, maxRetries: 5, retryDelay: 100 };

const failure = (kind, message) => ({ error: { kind, message } });
const diskFailure = (doing, e) => failure("disk", `${doing} (${(e && e.code) || (e instanceof Error ? e.message : String(e))})`);

/** A failure of the disk, kept apart from the network's while the answer is read. */
class DiskError extends Error {
  constructor(cause) {
    super("disk");
    this.cause = cause;
  }
}

/**
 * @param {{
 *   userData: () => string,
 *   access: Pick<ReturnType<typeof import("./net-access.cjs").createNetAccess>, "exchange" | "abort" | "maxBodyBytes">,
 *   fsp?: typeof fs.promises,
 *   retry?: <T>(op: () => Promise<T>) => Promise<T>,
 * }} deps
 */
function createExtensionFiles({ userData, access, fsp = fs.promises, retry = (op) => retryTransient(op) }) {
  const root = () => path.join(userData(), DIR);
  const valid = (id, sha256) => VALID_ID.test(String(id)) && VALID_SHA256.test(String(sha256));
  const fileOf = (id, sha256) => path.join(root(), String(id), String(sha256));
  /** extension id → its downloads under way: request id → settles once the
   *  download has let go of its partial file. */
  const running = new Map();
  /** Partial files being written now, by path. */
  const writing = new Set();

  /** sha256 of a whole file, read a piece at a time, or null when there is
   *  none. */
  async function hashOf(file) {
    let handle;
    try {
      handle = await fsp.open(file, "r");
    } catch (e) {
      if (e && e.code === "ENOENT") return null;
      throw e;
    }
    try {
      const hash = createHash("sha256");
      const buffer = Buffer.alloc(READ_CHUNK);
      for (;;) {
        const { bytesRead } = await handle.read(buffer, 0, READ_CHUNK, null);
        if (bytesRead === 0) break;
        hash.update(buffer.subarray(0, bytesRead));
      }
      return hash.digest("hex");
    } finally {
      await handle.close();
    }
  }

  /** Removes the partial files a crash or a kill left in extension `id`'s
   *  folder: any not being written now and too old to belong to a download
   *  still under way, in this process or the engine's. */
  async function sweepParts(dir) {
    let names;
    try {
      names = await fsp.readdir(dir);
    } catch {
      return;
    }
    const now = Date.now();
    for (const name of names) {
      const file = path.join(dir, name);
      if (!PART_NAME.test(name) || writing.has(file)) continue;
      try {
        const { mtimeMs } = await fsp.stat(file);
        if (now - mtimeMs > DOWNLOAD_TIMEOUT_MS) await fsp.rm(file, { force: true });
      } catch {
        // Gone already, or locked: the next download's sweep gets it.
      }
    }
  }

  /** "ready" when a file is kept under `sha256` (of `bytes` bytes, when
   *  given), "missing" otherwise. Its contents are checked when it is read. */
  async function status(id, sha256, bytes) {
    if (!valid(id, sha256)) return "missing";
    try {
      const { size } = await fsp.stat(fileOf(id, sha256));
      return bytes == null || size === Number(bytes) ? "ready" : "missing";
    } catch {
      return "missing";
    }
  }

  /** Download `spec.url` for extension `id` and keep it if its SHA-256 is
   *  `spec.sha256`, unless a good copy is kept already. `onProgress(received,
   *  total)` hears how far it got; total is 0 when the server doesn't say.
   *  Resolves with `{ ok: true }` or `{ error: { kind, message } }`, kind being
   *  "refused", "timeout", "aborted", "network", "status", "mismatch",
   *  "too-large" or "disk"; it never rejects. `requestId` aborts it through net-access's `abort`. */
  async function download(id, requestId, spec, onProgress) {
    const sha256 = String(spec && spec.sha256);
    if (!valid(id, sha256)) return failure("refused", "the extension or the file's SHA-256 isn't valid");
    const expected = spec.bytes == null ? null : Number(spec.bytes);
    const file = fileOf(id, sha256);
    let kept;
    try {
      kept = await hashOf(file);
    } catch (e) {
      return diskFailure("the kept copy couldn't be read", e);
    }
    if (kept === sha256) {
      const { size } = await fsp.stat(file);
      onProgress(size, size);
      return { ok: true };
    }
    const dir = path.dirname(file);
    try {
      await fsp.mkdir(dir, { recursive: true });
    } catch (e) {
      return diskFailure("its folder couldn't be made", e);
    }
    await sweepParts(dir);
    const part = `${file}.${randomUUID()}.part`;
    const mismatch = () => failure("mismatch", "the file downloaded isn't the one the extension expects");
    const ids = running.get(String(id)) ?? new Map();
    running.set(String(id), ids);
    let release = () => {};
    ids.set(String(requestId), new Promise((resolve) => (release = resolve)));
    writing.add(part);

    try {
      const result = await access.exchange(
        String(id),
        requestId,
        String(spec.url),
        { timeoutMs: DOWNLOAD_TIMEOUT_MS },
        async (res, stop, signal) => {
          if (!res.ok) {
            await res.body?.cancel().catch(() => {});
            return failure("status", `the server answered ${res.status}`);
          }
          const header = res.headers.get("content-length");
          const declared = header == null ? NaN : Number(header);
          const announced = Number.isInteger(declared) && declared >= 0 ? declared : null;
          if (expected != null && announced != null && announced !== expected) {
            stop();
            return mismatch();
          }
          const limit = expected ?? access.maxBodyBytes;
          const total = expected ?? announced ?? 0;
          const hash = createHash("sha256");
          const disk = (op) => op.catch((e) => Promise.reject(new DiskError(e)));
          let out;
          try {
            out = await disk(fsp.open(part, "w"));
            let received = 0;
            let told = 0;
            const reader = res.body ? res.body.getReader() : null;
            for (;;) {
              const { done, value } = reader ? await reader.read() : { done: true, value: undefined };
              if (done) break;
              received += value.byteLength;
              if (received > limit) {
                await reader.cancel().catch(() => {});
                stop();
                return expected != null ? mismatch() : failure("too-large", `the file is larger than ${limit} bytes`);
              }
              hash.update(value);
              await disk(out.write(value));
              const now = Date.now();
              if (now - told >= PROGRESS_EVERY_MS) {
                told = now;
                onProgress(received, total);
              }
            }
            signal.throwIfAborted();
            if ((expected != null && received !== expected) || hash.digest("hex") !== sha256) return mismatch();
            onProgress(received, total || received);
            return { ok: true };
          } catch (e) {
            if (!(e instanceof DiskError)) throw e;
            stop();
            return diskFailure("the file couldn't be written", e.cause);
          } finally {
            await out?.close().catch(() => {});
          }
        },
        { declaredOnly: true },
      );
      if (!("ok" in result)) return result;
      try {
        await retry(() => fsp.rename(part, file));
        return result;
      } catch (e) {
        // Another window may have kept the same file a moment ago: theirs is
        // as good.
        if ((await hashOf(file).catch(() => null)) === sha256) return result;
        return diskFailure("the downloaded file couldn't be put in place", e);
      }
    } finally {
      await fsp.rm(part, { force: true }).catch(() => {});
      writing.delete(part);
      ids.delete(String(requestId));
      if (ids.size === 0 && running.get(String(id)) === ids) running.delete(String(id));
      release();
    }
  }

  /** The kept file's bytes once they check out again, or `{ error: { kind,
   *  message } }`, kind being "missing" or "damaged". A damaged copy is
   *  removed, so the next download replaces it. */
  async function load(id, sha256) {
    if (!valid(id, sha256)) return failure("missing", "nothing is kept under that name");
    const file = fileOf(id, sha256);
    let bytes;
    try {
      bytes = await fsp.readFile(file);
    } catch (e) {
      if (e && e.code === "ENOENT") return failure("missing", "the file isn't downloaded yet");
      throw e;
    }
    if (createHash("sha256").update(bytes).digest("hex") !== sha256) {
      await fsp.rm(file, RM).catch(() => {});
      return failure("damaged", "the kept copy was damaged and has been removed");
    }
    return new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }

  async function remove(id, sha256) {
    if (!valid(id, sha256)) return;
    await fsp.rm(fileOf(id, sha256), RM);
  }

  /** Drop every file extension `id` kept, stopping its downloads under way:
   *  it was uninstalled. */
  async function forget(id) {
    if (!VALID_ID.test(String(id))) return;
    const downloads = [...(running.get(String(id)) ?? new Map())];
    for (const [requestId] of downloads) access.abort(requestId);
    await Promise.all(downloads.map(([, done]) => done));
    await fsp.rm(path.join(root(), String(id)), RM);
  }

  return { status, download, load, remove, forget };
}

module.exports = { createExtensionFiles };
