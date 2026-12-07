// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Large files extensions download once and keep (api.network.cachedFile),
// such as a segmentation model. A file is named by the SHA-256 its extension
// pins: it is downloaded from an origin the manifest declares, through the same
// gate as api.network.fetch (net-access.cjs), streamed to disk while it is
// hashed, and kept only when the hash matches. It is kept once, at
// <userData>/extension-files/_shared/<sha256>, whichever extensions use it:
// each holds a claim, <userData>/extension-files/<extension id>/<sha256>.claim,
// and the file goes when the last claim does (an uninstall, or `remove`). A
// version a workspace keeps holds its claims under its own folder, id@version.
// An extension claims a kept file by downloading it (no request is made then)
// or, when its own manifest declares the file's origin, by asking for it at
// the address it was downloaded from (<sha256>.url beside it), unless it
// removed the file since (<sha256>.removed), until it downloads it again. A
// claim and a release of the same file never interleave, and a download claims
// the file before it looks for it, so no release removes a file between its
// arrival and its claim. Every
// read hashes it again, and a copy that no longer matches is removed. A partial
// file a crash leaves behind is swept before the next download. Kept here
// rather than in the page's IndexedDB so the `slu` engine, which has its own
// browser profile but reads the app's userData, finds the same files. The
// renderer reaches this through the privileged bridge only, which core wraps
// with the asking extension's own id. Safelight 3.2.10 kept each extension's
// copy at <extension id>/<sha256>: such a file moves into _shared on sight.

"use strict";

const path = require("node:path");
const fs = require("node:fs");
const { createHash, randomUUID } = require("node:crypto");
const { VALID_ID } = require("./extension-origins.cjs");
const { parseLockedKey } = require("./plugin-locked.cjs");
const { retry: retryTransient } = require("./plugin-files.cjs");

const VALID_SHA256 = /^[0-9a-f]{64}$/;
/** A download may take this long in all: a large model on a slow line. */
const DOWNLOAD_TIMEOUT_MS = 30 * 60_000;
const PROGRESS_EVERY_MS = 100;
const DIR = "extension-files";
// No extension id starts with "_" (VALID_ID), so none names this folder.
const SHARED = "_shared";
const CLAIM = ".claim";
const REMOVED = ".removed";
const SOURCE = ".url";
const PART_NAME = /\.part$/;
const READ_CHUNK = 1024 * 1024;
// Windows holds a file the indexer or antivirus is reading for a moment.
const RM = { recursive: true, force: true, maxRetries: 5, retryDelay: 100 };

const failure = (kind, message) => ({ error: { kind, message } });
const diskFailure = (doing, e) => failure("disk", `${doing} (${(e && e.code) || (e instanceof Error ? e.message : String(e))})`);
const aborted = () => failure("aborted", "the download was stopped");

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
 *   access: Pick<ReturnType<typeof import("./net-access.cjs").createNetAccess>, "exchange" | "abort" | "declaredUrl" | "maxBodyBytes">,
 *   fsp?: typeof fs.promises,
 *   retry?: <T>(op: () => Promise<T>) => Promise<T>,
 * }} deps
 */
function createExtensionFiles({ userData, access, fsp = fs.promises, retry = (op) => retryTransient(op) }) {
  const root = () => path.join(userData(), DIR);
  const validOwner = (id) => VALID_ID.test(String(id)) || parseLockedKey(String(id)) !== null;
  const valid = (id, sha256) => validOwner(id) && VALID_SHA256.test(String(sha256));
  const sharedFile = (sha256) => path.join(root(), SHARED, String(sha256));
  const sourceFile = (sha256) => `${sharedFile(sha256)}${SOURCE}`;
  const claimFile = (id, sha256) => path.join(root(), String(id), `${sha256}${CLAIM}`);
  const removedFile = (id, sha256) => path.join(root(), String(id), `${sha256}${REMOVED}`);
  const legacyFile = (id, sha256) => path.join(root(), String(id), String(sha256));
  /** extension id → its downloads under way: request id → settles once the
   *  download has let go of its partial file (or stopped waiting on another's). */
  const running = new Map();
  /** sha256 → the download under way for it: its result, and who hears its
   *  progress. */
  const fetching = new Map();
  /** request id → stops a download waiting on another's. */
  const waiting = new Map();
  /** Partial files being written now, by path. */
  const writing = new Set();
  /** Request ids stopped before or while they run. */
  const stopped = new Set();
  /** sha256 → the claims and releases of that file, one at a time. */
  const turns = new Map();

  /** `op` once every claim or release of the file `sha256` before it is done. */
  function inTurn(sha256, op) {
    const run = (turns.get(sha256) ?? Promise.resolve()).then(op);
    const settled = run.catch(() => {});
    turns.set(sha256, settled);
    void settled.then(() => {
      if (turns.get(sha256) === settled) turns.delete(sha256);
    });
    return run;
  }

  const exists = (file) => fsp.stat(file).then(
    () => true,
    () => false,
  );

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

  /** Removes the partial files a crash or a kill left in `dir`: any not being
   *  written now and too old to belong to a download still under way, in this
   *  process or the engine's. */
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

  /** Record that extension `id` uses the file `sha256`; whether it did
   *  already. A claim that can't be written only means an uninstall of another
   *  user may remove the file, which is downloaded again then. */
  function claim(id, sha256) {
    return inTurn(sha256, async () => {
      const had = await exists(claimFile(id, sha256));
      try {
        await fsp.mkdir(path.join(root(), String(id)), { recursive: true });
        await fsp.writeFile(claimFile(id, sha256), "");
      } catch {
        // See above.
      }
      return had;
    });
  }

  /** Drop extension `id`'s claim on `sha256`, and the file with the last
   *  claim. */
  function unclaim(id, sha256) {
    return inTurn(sha256, async () => {
      await fsp.rm(claimFile(id, sha256), RM);
      await dropUnclaimed(sha256);
    });
  }

  /** Whether any extension still claims the file `sha256`. */
  async function claimed(sha256) {
    let names;
    try {
      names = await fsp.readdir(root());
    } catch {
      return false;
    }
    for (const name of names) if (name !== SHARED && (await exists(claimFile(name, sha256)))) return true;
    return false;
  }

  /** The file 3.2.10 kept for extension `id`, moved into the shared folder (or
   *  dropped, when a copy is there already) and claimed. */
  async function adoptLegacy(id, sha256) {
    const old = legacyFile(id, sha256);
    let stat;
    try {
      stat = await fsp.stat(old);
    } catch {
      return;
    }
    if (!stat.isFile()) return;
    try {
      if (await exists(sharedFile(sha256))) await fsp.rm(old, RM);
      else {
        await fsp.mkdir(path.dirname(sharedFile(sha256)), { recursive: true });
        await retry(() => fsp.rename(old, sharedFile(sha256)));
      }
      await claim(id, sha256);
    } catch {
      // Left where it is: asked about again next time.
    }
  }

  /** The address the kept file `sha256` was downloaded from, or null. */
  async function sourceOf(sha256) {
    try {
      return await fsp.readFile(sourceFile(sha256), "utf8");
    } catch {
      return null;
    }
  }

  /** Whether extension `id` may use the kept file `sha256`: it claims it, or
   *  asks for it at `url`, the address it was downloaded from, whose origin its
   *  manifest declares, and hasn't removed it since; it claims it now then. */
  async function mayUse(id, sha256, url) {
    if (await exists(claimFile(id, sha256))) return true;
    if (url == null || (await sourceOf(sha256)) !== String(url)) return false;
    if ((await exists(removedFile(id, sha256))) || !(await access.declaredUrl(String(id), String(url)))) return false;
    await claim(id, sha256);
    return true;
  }

  /** "ready" when a file is kept under `sha256` (of `bytes` bytes, when
   *  given) that extension `id` claims, or whose origin (`url`) its manifest
   *  declares; "missing" otherwise. Its contents are checked when it is read. */
  async function status(id, sha256, bytes, url) {
    if (!valid(id, sha256)) return "missing";
    await adoptLegacy(id, sha256);
    try {
      const { size } = await fsp.stat(sharedFile(sha256));
      if (bytes != null && size !== Number(bytes)) return "missing";
    } catch {
      return "missing";
    }
    return (await mayUse(id, sha256, url)) ? "ready" : "missing";
  }

  /** Fetch `spec.url` into the shared folder and keep it there if its SHA-256
   *  matches. Progress goes to every listener in `listeners`. */
  async function fetchInto(id, requestId, spec, sha256, listeners) {
    const expected = spec.bytes == null ? null : Number(spec.bytes);
    const file = sharedFile(sha256);
    const dir = path.dirname(file);
    try {
      await fsp.mkdir(dir, { recursive: true });
    } catch (e) {
      return diskFailure("its folder couldn't be made", e);
    }
    await sweepParts(dir);
    await sweepParts(path.join(root(), String(id)));
    const part = `${file}.${randomUUID()}.part`;
    const mismatch = () => failure("mismatch", "the file downloaded isn't the one the extension expects");
    const progress = (received, total) => {
      for (const listener of listeners) listener(received, total);
    };
    if (stopped.has(String(requestId))) return aborted();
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
                progress(received, total);
              }
            }
            signal.throwIfAborted();
            if ((expected != null && received !== expected) || hash.digest("hex") !== sha256) return mismatch();
            progress(received, total || received);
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
      } catch (e) {
        // Another window may have kept the same file a moment ago: theirs is
        // as good.
        if ((await hashOf(file).catch(() => null)) !== sha256) return diskFailure("the downloaded file couldn't be put in place", e);
      }
      await fsp.writeFile(sourceFile(sha256), String(spec.url)).catch(() => {});
      return result;
    } finally {
      await fsp.rm(part, { force: true }).catch(() => {});
      writing.delete(part);
    }
  }

  /** `under`'s result, the download another extension started for the same
   *  file, or null once request `requestId` is stopped. */
  function waitFor(under, requestId) {
    return new Promise((resolve) => {
      waiting.set(String(requestId), () => resolve(null));
      under.done.then(resolve, () => resolve(failure("network", "the download failed")));
    }).finally(() => waiting.delete(String(requestId)));
  }

  /** Download `spec.url` for extension `id` and keep it if its SHA-256 is
   *  `spec.sha256`, unless a good copy is kept already, which `id` then claims
   *  without a request. While another extension downloads the same file this
   *  one waits for it, hearing its progress, and downloads it itself when that
   *  one fails or is stopped. `onProgress(received, total)` hears how far it
   *  got; total is 0 when the server doesn't say. Resolves with `{ ok: true }`
   *  or `{ error: { kind, message } }`, kind being "refused", "timeout",
   *  "aborted", "network", "status", "mismatch", "too-large" or "disk"; it
   *  never rejects. `requestId` stops it through `abort`. */
  async function download(id, requestId, spec, onProgress) {
    const sha256 = String(spec && spec.sha256);
    if (!valid(id, sha256)) return failure("refused", "the extension or the file's SHA-256 isn't valid");
    const ids = running.get(String(id)) ?? new Map();
    running.set(String(id), ids);
    let letGo = () => {};
    ids.set(String(requestId), new Promise((resolve) => (letGo = resolve)));
    let kept = false;
    let claimedBefore = true;
    try {
      if (!(await access.declaredUrl(String(id), String(spec.url))))
        return failure("refused", `Safelight hasn't been allowed to connect to ${String(spec.url)}`);
      await adoptLegacy(id, sha256);
      claimedBefore = await claim(id, sha256);
      for (;;) {
        if (stopped.has(String(requestId))) return aborted();
        const file = sharedFile(sha256);
        let hash;
        try {
          hash = await hashOf(file);
        } catch (e) {
          return diskFailure("the kept copy couldn't be read", e);
        }
        if (hash === sha256) {
          const { size } = await fsp.stat(file);
          kept = true;
          onProgress(size, size);
          return { ok: true };
        }
        const under = fetching.get(sha256);
        if (under) {
          under.listeners.add(onProgress);
          const result = await waitFor(under, requestId);
          under.listeners.delete(onProgress);
          if (result === null) return aborted();
          if ("ok" in result) {
            kept = true;
            return result;
          }
          continue;
        }
        const listeners = new Set([onProgress]);
        const entry = { listeners, done: Promise.resolve(aborted()) };
        entry.done = fetchInto(id, requestId, spec, sha256, listeners).finally(() => {
          if (fetching.get(sha256) === entry) fetching.delete(sha256);
        });
        fetching.set(sha256, entry);
        const result = await entry.done;
        kept = "ok" in result;
        return result;
      }
    } finally {
      if (kept) await fsp.rm(removedFile(id, sha256), RM).catch(() => {});
      else if (!claimedBefore) await unclaim(id, sha256).catch(() => {});
      ids.delete(String(requestId));
      if (ids.size === 0 && running.get(String(id)) === ids) running.delete(String(id));
      stopped.delete(String(requestId));
      letGo();
    }
  }

  /** Stop download `requestId`, whether it is fetching or waiting on another
   *  extension's. */
  function abort(requestId) {
    for (const ids of running.values()) if (ids.has(String(requestId))) stopped.add(String(requestId));
    access.abort(String(requestId));
    waiting.get(String(requestId))?.();
  }

  /** The kept bytes once they check out again, or `{ error: { kind, message }
   *  }`, kind being "missing" or "damaged". Extension `id` must claim the file,
   *  or declare the origin of `url` (it claims it then). A damaged copy is
   *  removed, so the next download replaces it. */
  async function load(id, sha256, url) {
    if (!valid(id, sha256)) return failure("missing", "nothing is kept under that name");
    await adoptLegacy(id, sha256);
    const file = sharedFile(sha256);
    if (!(await exists(file)) || !(await mayUse(id, sha256, url))) return failure("missing", "the file isn't downloaded yet");
    let bytes;
    try {
      bytes = await fsp.readFile(file);
    } catch (e) {
      if (e && e.code === "ENOENT") return failure("missing", "the file isn't downloaded yet");
      throw e;
    }
    if (createHash("sha256").update(bytes).digest("hex") !== sha256) {
      await fsp.rm(file, RM).catch(() => {});
      await fsp.rm(sourceFile(sha256), RM).catch(() => {});
      return failure("damaged", "the kept copy was damaged and has been removed");
    }
    return new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }

  /** Drop the file `sha256` once no extension claims it; called in its turn. */
  async function dropUnclaimed(sha256) {
    if (await claimed(sha256)) return;
    await fsp.rm(sharedFile(sha256), RM);
    await fsp.rm(sourceFile(sha256), RM);
  }

  /** Drop extension `id`'s claim on `sha256`, and the file with the last
   *  claim. It isn't claimed again by its origin until `id` downloads it. */
  async function remove(id, sha256) {
    if (!valid(id, sha256)) return;
    await fsp.rm(legacyFile(id, sha256), RM);
    await inTurn(sha256, async () => {
      await fsp.rm(claimFile(id, sha256), RM);
      try {
        await fsp.mkdir(path.join(root(), String(id)), { recursive: true });
        await fsp.writeFile(removedFile(id, sha256), "");
      } catch {
        // Claimed by its origin again on the next ask, as before 3.2.10.
      }
      await dropUnclaimed(sha256);
    });
  }

  /** Every folder extension `id` holds claims in: its own and those of the
   *  versions workspaces keep of it. */
  async function foldersOf(id) {
    let names = [];
    try {
      names = await fsp.readdir(root());
    } catch {
      // Nothing claimed.
    }
    return names.filter((name) => name === id || parseLockedKey(name)?.id === id);
  }

  /** Drop every claim extension `id` holds, its kept versions' too, stopping
   *  their downloads under way, and every file no other extension claims: it
   *  was uninstalled. */
  async function forget(id) {
    if (!VALID_ID.test(String(id))) return;
    for (const folder of await foldersOf(String(id))) {
      const downloads = [...(running.get(folder) ?? new Map())];
      for (const [requestId] of downloads) abort(requestId);
      await Promise.all(downloads.map(([, done]) => done));
      const dir = path.join(root(), folder);
      let names = [];
      try {
        names = await fsp.readdir(dir);
      } catch {
        // Nothing claimed.
      }
      const shas = names.map((name) => (name.endsWith(CLAIM) ? name.slice(0, -CLAIM.length) : "")).filter((sha) => VALID_SHA256.test(sha));
      await Promise.all(shas.map((sha256) => inTurn(sha256, () => fsp.rm(claimFile(folder, sha256), RM))));
      await fsp.rm(dir, RM);
      for (const sha256 of shas) await inTurn(sha256, () => dropUnclaimed(sha256));
    }
  }

  return { status, download, abort, load, remove, forget };
}

module.exports = { createExtensionFiles };
