// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// api.network.cachedFile on the desktop: a large file an extension needs (a
// model) is downloaded once from an origin its manifest declares, checked
// against its SHA-256, kept once under userData whichever extensions use it,
// and checked again every time it is read.

import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createNetAccess } from "./net-access.cjs";
import { createExtensionFiles } from "./extension-files.cjs";
import { retry } from "./plugin-files.cjs";

const temps: string[] = [];
function tempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "safelight-files-"));
  temps.push(dir);
  return dir;
}
afterEach(() => {
  for (const dir of temps.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

const MODEL = new TextEncoder().encode("a model's weights, ".repeat(4000));
const sha = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
const MODEL_SHA = sha(MODEL);
const URL_ = "https://models.example.com/seg.onnx";

type Manifest = { id: string; name: string; permissions?: { userOrigins?: boolean; network?: string[] } };
const MANIFESTS: Manifest[] = [
  { id: "ai-select", name: "AI Select", permissions: { network: ["https://models.example.com", "https://*.cdn.example.com"] } },
  { id: "ext.lan", name: "LAN", permissions: { userOrigins: true } },
  { id: "select-subject", name: "Select Subject", permissions: { network: ["https://models.example.com"] } },
  { id: "select-subject@1.0.0", name: "Select Subject", permissions: { network: ["https://models.example.com"] } },
];

/** A body that arrives in `chunks` pieces. */
function chunked(bytes: Uint8Array, chunks = 8, headers: Record<string, string> = {}): Response {
  const size = Math.ceil(bytes.length / chunks);
  let at = 0;
  const body = new ReadableStream<Uint8Array>({
    pull: (c) => {
      if (at >= bytes.length) return c.close();
      c.enqueue(bytes.slice(at, at + size));
      at += size;
    },
  });
  return new Response(body, { status: 200, headers: { "content-length": String(bytes.length), ...headers } });
}

type Fsp = typeof fs.promises;

/** fs.promises with some calls swapped, for the disk refusing them. */
const fspWith = (over: Partial<Fsp>): Fsp => ({ ...fs.promises, ...over }) as Fsp;
const fsError = (code: string) => Object.assign(new Error(`${code}: operation not permitted`), { code });

function rig(opts: { fetchImpl?: typeof fetch; fsp?: Fsp } = {}) {
  const userData = tempDir();
  const fetchImpl = vi.fn(opts.fetchImpl ?? (async () => chunked(MODEL)));
  const access = createNetAccess({
    userData: () => userData,
    fileWriter: { write: async () => {} },
    findManifest: async (id: string) => MANIFESTS.find((m) => m.id === id) ?? null,
    showConsent: async () => true,
    fetchImpl,
  });
  const files = createExtensionFiles({
    userData: () => userData,
    access,
    fsp: opts.fsp,
    retry: (op: () => Promise<unknown>) => retry(op, { delayMs: 0 }),
  });
  const kept = (hash = MODEL_SHA) => path.join(userData, "extension-files", "_shared", hash);
  const claim = (id = "ai-select", hash = MODEL_SHA) => path.join(userData, "extension-files", id, `${hash}.claim`);
  const legacy = (id = "ai-select", hash = MODEL_SHA) => path.join(userData, "extension-files", id, hash);
  const spec = { url: URL_, sha256: MODEL_SHA, bytes: MODEL.length };
  return { files, access, fetchImpl, userData, kept, claim, legacy, spec };
}

describe("downloading a file", () => {
  it("keeps it once under userData, named by its SHA-256, claimed by the extension", async () => {
    const { files, kept, claim, spec } = rig();
    await expect(files.status("ai-select", MODEL_SHA, MODEL.length)).resolves.toBe("missing");
    await expect(files.download("ai-select", "d1", spec, () => {})).resolves.toEqual({ ok: true });
    expect(new Uint8Array(fs.readFileSync(kept()))).toEqual(MODEL);
    await expect(files.status("ai-select", MODEL_SHA, MODEL.length)).resolves.toBe("ready");
    expect(fs.readdirSync(path.dirname(kept())).sort()).toEqual([MODEL_SHA, `${MODEL_SHA}.url`]);
    expect(fs.readFileSync(`${kept()}.url`, "utf8")).toBe(URL_);
    expect(fs.existsSync(claim())).toBe(true);
  });

  it("reports progress up to the whole size", async () => {
    const { files, spec } = rig();
    const seen: [number, number][] = [];
    await files.download("ai-select", "d1", spec, (received: number, total: number) => seen.push([received, total]));
    expect(seen.at(-1)).toEqual([MODEL.length, MODEL.length]);
    for (let i = 1; i < seen.length; i++) expect(seen[i][0]).toBeGreaterThanOrEqual(seen[i - 1][0]);
  });

  it("takes the size from the answer when the spec gives none", async () => {
    const { files } = rig();
    const seen: [number, number][] = [];
    await files.download("ai-select", "d1", { url: URL_, sha256: MODEL_SHA }, (r: number, t: number) => seen.push([r, t]));
    expect(seen.at(-1)).toEqual([MODEL.length, MODEL.length]);
  });

  it("keeps nothing when the file isn't the one pinned", async () => {
    const { files, kept, spec } = rig({ fetchImpl: async () => chunked(new TextEncoder().encode("x".repeat(MODEL.length))) });
    await expect(files.download("ai-select", "d1", spec, () => {})).resolves.toEqual({
      error: { kind: "mismatch", message: expect.any(String) },
    });
    expect(fs.existsSync(kept())).toBe(false);
    expect(fs.readdirSync(path.dirname(kept()))).toEqual([]);
  });

  it("stops at once when the answer's length isn't the pinned size", async () => {
    const cancel = vi.fn();
    const body = new ReadableStream<Uint8Array>({ pull: (c) => c.enqueue(new Uint8Array(1024)), cancel });
    const { files, spec } = rig({
      fetchImpl: async () => new Response(body, { status: 200, headers: { "content-length": String(MODEL.length + 1) } }),
    });
    await expect(files.download("ai-select", "d1", spec, () => {})).resolves.toEqual({
      error: { kind: "mismatch", message: expect.any(String) },
    });
  });

  it("stops reading past the pinned size when the server gives no length", async () => {
    const body = new ReadableStream<Uint8Array>({ pull: (c) => c.enqueue(new Uint8Array(64 * 1024)) });
    const { files, kept, spec } = rig({ fetchImpl: async () => new Response(body, { status: 200 }) });
    await expect(files.download("ai-select", "d1", spec, () => {})).resolves.toEqual({
      error: { kind: "mismatch", message: expect.any(String) },
    });
    expect(fs.readdirSync(path.dirname(kept()))).toEqual([]);
  });

  it("says what the server answered when it isn't the file", async () => {
    const { files, spec } = rig({ fetchImpl: async () => new Response("gone", { status: 404 }) });
    await expect(files.download("ai-select", "d1", spec, () => {})).resolves.toEqual({
      error: { kind: "status", message: expect.stringContaining("404") },
    });
  });

  it("follows a redirect to another declared origin, as a model host's CDN sends", async () => {
    const { files, spec, kept } = rig({
      fetchImpl: async (url) =>
        String(url) === URL_
          ? new Response(null, { status: 302, headers: { location: "https://eu.cdn.example.com/blob" } })
          : chunked(MODEL),
    });
    await expect(files.download("ai-select", "d1", spec, () => {})).resolves.toEqual({ ok: true });
    expect(fs.existsSync(kept())).toBe(true);
  });

  it("is refused from an origin the manifest doesn't declare, even one the person allowed", async () => {
    const { files, access, fetchImpl } = rig();
    await expect(files.download("ai-select", "d1", { url: "https://elsewhere.example/x", sha256: MODEL_SHA }, () => {})).resolves.toEqual({
      error: { kind: "refused", message: expect.any(String) },
    });
    await access.request(null, "ext.lan", "https://nas.example");
    await expect(files.download("ext.lan", "d2", { url: "https://nas.example/x", sha256: MODEL_SHA }, () => {})).resolves.toEqual({
      error: { kind: "refused", message: expect.any(String) },
    });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("is refused for a malformed extension id or hash, without touching the disk", async () => {
    const { files, fetchImpl, userData } = rig();
    await expect(files.download("../evil", "d1", { url: URL_, sha256: MODEL_SHA }, () => {})).resolves.toMatchObject({
      error: { kind: "refused" },
    });
    await expect(files.download("ai-select", "d1", { url: URL_, sha256: "../../x" }, () => {})).resolves.toMatchObject({
      error: { kind: "refused" },
    });
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(fs.existsSync(path.join(userData, "extension-files"))).toBe(false);
  });

  it("stops when the page aborts it, leaving nothing behind", async () => {
    let started = () => {};
    const ready = new Promise<void>((r) => (started = r));
    const { files, access, kept, spec } = rig({
      fetchImpl: async (_u, init) => {
        const body = new ReadableStream<Uint8Array>({
          start: (c) => init?.signal?.addEventListener("abort", () => c.error(new DOMException("aborted", "AbortError"))),
          pull: async (c) => {
            c.enqueue(new Uint8Array(1024));
            started();
            await new Promise((r) => setTimeout(r, 5));
          },
        });
        return new Response(body, { status: 200 });
      },
    });
    const pending = files.download("ai-select", "d9", spec, () => {});
    await ready;
    access.abort("d9");
    await expect(pending).resolves.toEqual({ error: { kind: "aborted", message: expect.any(String) } });
    expect(fs.readdirSync(path.dirname(kept()))).toEqual([]);
  });

  it("isn't fetched again while a good copy is kept", async () => {
    const { files, fetchImpl, spec } = rig();
    await files.download("ai-select", "d1", spec, () => {});
    const seen: [number, number][] = [];
    await expect(files.download("ai-select", "d2", spec, (r: number, t: number) => seen.push([r, t]))).resolves.toEqual({ ok: true });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(seen).toEqual([[MODEL.length, MODEL.length]]);
  });

  it("replaces a damaged copy", async () => {
    const { files, fetchImpl, kept, spec } = rig();
    await files.download("ai-select", "d1", spec, () => {});
    fs.writeFileSync(kept(), "damaged");
    await expect(files.download("ai-select", "d2", spec, () => {})).resolves.toEqual({ ok: true });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(new Uint8Array(fs.readFileSync(kept()))).toEqual(MODEL);
  });
});

describe("reading a kept file", () => {
  it("hands back its bytes once they check out", async () => {
    const { files, spec } = rig();
    await files.download("ai-select", "d1", spec, () => {});
    const bytes = await files.load("ai-select", MODEL_SHA);
    expect(bytes).toBeInstanceOf(Uint8Array);
    expect(new Uint8Array(bytes as Uint8Array)).toEqual(MODEL);
  });

  it("says when nothing is kept", async () => {
    const { files } = rig();
    await expect(files.load("ai-select", MODEL_SHA)).resolves.toEqual({ error: { kind: "missing", message: expect.any(String) } });
  });

  it("removes a copy that no longer matches, and says so", async () => {
    const { files, kept, spec } = rig();
    await files.download("ai-select", "d1", spec, () => {});
    const damaged = new Uint8Array(MODEL);
    damaged[100] ^= 1;
    fs.writeFileSync(kept(), damaged);
    await expect(files.load("ai-select", MODEL_SHA)).resolves.toEqual({ error: { kind: "damaged", message: expect.any(String) } });
    expect(fs.existsSync(kept())).toBe(false);
    await expect(files.status("ai-select", MODEL_SHA)).resolves.toBe("missing");
  });

  it("is the extension's own: another id doesn't see it", async () => {
    const { files, spec } = rig();
    await files.download("ai-select", "d1", spec, () => {});
    await expect(files.status("ext.lan", MODEL_SHA)).resolves.toBe("missing");
    await expect(files.load("ext.lan", MODEL_SHA)).resolves.toMatchObject({ error: { kind: "missing" } });
  });

  it("counts a copy of the wrong size as missing", async () => {
    const { files, kept, spec } = rig();
    await files.download("ai-select", "d1", spec, () => {});
    fs.writeFileSync(kept(), "short");
    await expect(files.status("ai-select", MODEL_SHA, MODEL.length)).resolves.toBe("missing");
  });
});

describe("removing files", () => {
  it("removes one file on request", async () => {
    const { files, kept, claim, spec } = rig();
    await files.download("ai-select", "d1", spec, () => {});
    await files.remove("ai-select", MODEL_SHA);
    expect(fs.existsSync(kept())).toBe(false);
    expect(fs.existsSync(claim())).toBe(false);
    await expect(files.remove("ai-select", MODEL_SHA)).resolves.toBeUndefined();
  });

  it("drops an uninstalled extension's claims and the files no other extension uses", async () => {
    const { files, kept, spec, userData } = rig();
    await files.download("ai-select", "d1", spec, () => {});
    await files.forget("ai-select");
    expect(fs.existsSync(path.join(userData, "extension-files", "ai-select"))).toBe(false);
    expect(fs.existsSync(kept())).toBe(false);
    await expect(files.forget("../")).resolves.toBeUndefined();
  });
});

describe("a file two extensions use", () => {
  it("is downloaded once: the second extension's download claims the kept copy", async () => {
    const { files, fetchImpl, claim, spec } = rig();
    await files.download("ai-select", "d1", spec, () => {});
    const seen: [number, number][] = [];
    await expect(files.download("select-subject", "d2", spec, (r: number, t: number) => seen.push([r, t]))).resolves.toEqual({ ok: true });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(seen).toEqual([[MODEL.length, MODEL.length]]);
    expect(fs.existsSync(claim("select-subject"))).toBe(true);
  });

  it("reads as ready, and is claimed, for an extension that declares where it comes from", async () => {
    const { files, claim, spec } = rig();
    await files.download("ai-select", "d1", spec, () => {});
    await expect(files.status("select-subject", MODEL_SHA, MODEL.length, URL_)).resolves.toBe("ready");
    expect(fs.existsSync(claim("select-subject"))).toBe(true);
    expect(new Uint8Array((await files.load("select-subject", MODEL_SHA)) as Uint8Array)).toEqual(MODEL);
  });

  it("stays missing for an extension that doesn't declare its origin", async () => {
    const { files, claim, spec } = rig();
    await files.download("ai-select", "d1", spec, () => {});
    await expect(files.status("ext.lan", MODEL_SHA, MODEL.length, URL_)).resolves.toBe("missing");
    await expect(files.load("ext.lan", MODEL_SHA, URL_)).resolves.toMatchObject({ error: { kind: "missing" } });
    expect(fs.existsSync(claim("ext.lan"))).toBe(false);
  });

  it("can be loaded by a declaring extension that hadn't claimed it, which claims it", async () => {
    const { files, claim, spec } = rig();
    await files.download("ai-select", "d1", spec, () => {});
    const bytes = await files.load("select-subject", MODEL_SHA, URL_);
    expect(new Uint8Array(bytes as Uint8Array)).toEqual(MODEL);
    expect(fs.existsSync(claim("select-subject"))).toBe(true);
  });

  it("shares one request when both download it at once", async () => {
    let release = () => {};
    const gate = new Promise<void>((r) => (release = r));
    const { files, fetchImpl, spec } = rig({
      fetchImpl: async () => {
        await gate;
        return chunked(MODEL);
      },
    });
    const seen: number[] = [];
    const a = files.download("ai-select", "d1", spec, () => {});
    const b = files.download("select-subject", "d2", spec, (r: number) => seen.push(r));
    await new Promise((r) => setTimeout(r, 10));
    release();
    await expect(Promise.all([a, b])).resolves.toEqual([{ ok: true }, { ok: true }]);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(seen.at(-1)).toBe(MODEL.length);
  });

  it("is downloaded again by the second extension when the first stops its download", async () => {
    let calls = 0;
    let started = () => {};
    const ready = new Promise<void>((r) => (started = r));
    const { files, access, fetchImpl, claim, spec } = rig({
      fetchImpl: async (_u, init) => {
        if (++calls > 1) return chunked(MODEL);
        const body = new ReadableStream<Uint8Array>({
          start: (c) => init?.signal?.addEventListener("abort", () => c.error(new DOMException("aborted", "AbortError"))),
          pull: async (c) => {
            c.enqueue(new Uint8Array(1024));
            started();
            await new Promise((r) => setTimeout(r, 5));
          },
        });
        return new Response(body, { status: 200 });
      },
    });
    const a = files.download("ai-select", "d1", spec, () => {});
    await ready;
    const b = files.download("select-subject", "d2", spec, () => {});
    access.abort("d1");
    await expect(a).resolves.toMatchObject({ error: { kind: "aborted" } });
    await expect(b).resolves.toEqual({ ok: true });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(fs.existsSync(claim("select-subject"))).toBe(true);
    expect(fs.existsSync(claim("ai-select"))).toBe(false);
  });

  it("is kept when one of them is uninstalled, and removed with the last", async () => {
    const { files, kept, claim, spec } = rig();
    await files.download("ai-select", "d1", spec, () => {});
    await files.download("select-subject", "d2", spec, () => {});
    await files.forget("ai-select");
    expect(fs.existsSync(kept())).toBe(true);
    expect(fs.existsSync(claim("select-subject"))).toBe(true);
    await expect(files.status("select-subject", MODEL_SHA, MODEL.length)).resolves.toBe("ready");
    await files.forget("select-subject");
    expect(fs.existsSync(kept())).toBe(false);
  });

  it("is kept when one of them removes it, for the other", async () => {
    const { files, kept, spec } = rig();
    await files.download("ai-select", "d1", spec, () => {});
    await files.download("select-subject", "d2", spec, () => {});
    await files.remove("ai-select", MODEL_SHA);
    expect(fs.existsSync(kept())).toBe(true);
    await expect(files.status("ai-select", MODEL_SHA, MODEL.length)).resolves.toBe("missing");
  });
});

describe("a file kept by Safelight 3.2.10", () => {
  const keepLegacy = (legacy: string) => {
    fs.mkdirSync(path.dirname(legacy), { recursive: true });
    fs.writeFileSync(legacy, MODEL);
  };

  it("moves into the shared folder, claimed, the first time it is asked about", async () => {
    const { files, kept, claim, legacy } = rig();
    keepLegacy(legacy());
    await expect(files.status("ai-select", MODEL_SHA, MODEL.length)).resolves.toBe("ready");
    expect(fs.existsSync(legacy())).toBe(false);
    expect(new Uint8Array(fs.readFileSync(kept()))).toEqual(MODEL);
    expect(fs.existsSync(claim())).toBe(true);
  });

  it("is read where it was moved to", async () => {
    const { files, legacy } = rig();
    keepLegacy(legacy());
    expect(new Uint8Array((await files.load("ai-select", MODEL_SHA)) as Uint8Array)).toEqual(MODEL);
  });

  it("isn't fetched again", async () => {
    const { files, fetchImpl, legacy, spec } = rig();
    keepLegacy(legacy());
    await expect(files.download("ai-select", "d1", spec, () => {})).resolves.toEqual({ ok: true });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("becomes a claim when the shared copy is there already", async () => {
    const { files, kept, claim, legacy, spec } = rig();
    await files.download("select-subject", "d1", spec, () => {});
    keepLegacy(legacy());
    await expect(files.status("ai-select", MODEL_SHA, MODEL.length)).resolves.toBe("ready");
    expect(fs.existsSync(legacy())).toBe(false);
    expect(fs.existsSync(claim())).toBe(true);
    expect(fs.readdirSync(path.dirname(kept())).sort()).toEqual([MODEL_SHA, `${MODEL_SHA}.url`]);
  });
});

describe("a disk that gets in the way", () => {
  it("retries a rename Windows refuses for a moment, as installs do", async () => {
    let refusals = 2;
    const rename = vi.fn(async (from: fs.PathLike, to: fs.PathLike) => {
      if (refusals-- > 0) throw fsError("EPERM");
      return fs.promises.rename(from, to);
    });
    const { files, kept, spec } = rig({ fsp: fspWith({ rename }) });
    await expect(files.download("ai-select", "d1", spec, () => {})).resolves.toEqual({ ok: true });
    expect(rename).toHaveBeenCalledTimes(3);
    expect(fs.readdirSync(path.dirname(kept())).sort()).toEqual([MODEL_SHA, `${MODEL_SHA}.url`]);
  });

  it("says, without throwing, when the finished file can't be put in place", async () => {
    const { files, kept, spec } = rig({ fsp: fspWith({ rename: async () => Promise.reject(fsError("EPERM")) }) });
    await expect(files.download("ai-select", "d1", spec, () => {})).resolves.toEqual({
      error: { kind: "disk", message: expect.stringContaining("EPERM") },
    });
    expect(fs.readdirSync(path.dirname(kept()))).toEqual([]);
  });

  it("says a full disk is the disk, not the network", async () => {
    const open = (async (file: fs.PathLike, flags?: string | number) => {
      const handle = await fs.promises.open(file, flags);
      return Object.assign(handle, { write: async () => Promise.reject(fsError("ENOSPC")) });
    }) as Fsp["open"];
    const { files, kept, spec } = rig({ fsp: fspWith({ open }) });
    await expect(files.download("ai-select", "d1", spec, () => {})).resolves.toEqual({
      error: { kind: "disk", message: expect.stringContaining("ENOSPC") },
    });
    expect(fs.readdirSync(path.dirname(kept()))).toEqual([]);
  });

  it("says, without throwing, when a kept copy can't be read to check it", async () => {
    const { files, kept, spec, fetchImpl } = rig({
      fsp: fspWith({
        open: (async (file: fs.PathLike, flags?: string | number) => {
          if (String(file) === kept() && flags === "r") throw fsError("EBUSY");
          return fs.promises.open(file, flags);
        }) as Fsp["open"],
      }),
    });
    fs.mkdirSync(path.dirname(kept()), { recursive: true });
    fs.writeFileSync(kept(), MODEL);
    await expect(files.download("ai-select", "d1", spec, () => {})).resolves.toEqual({
      error: { kind: "disk", message: expect.stringContaining("EBUSY") },
    });
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe("partial files left behind", () => {
  const age = (file: string, ms: number) => {
    const then = new Date(Date.now() - ms);
    fs.utimesSync(file, then, then);
  };

  it("are swept before the next download, once too old to be a live one", async () => {
    const { files, kept, spec } = rig();
    const dir = path.dirname(kept());
    fs.mkdirSync(dir, { recursive: true });
    const stale = path.join(dir, `${MODEL_SHA}.0000-crash.part`);
    const recent = path.join(dir, `${"b".repeat(64)}.1111-live.part`);
    fs.writeFileSync(stale, "half");
    fs.writeFileSync(recent, "half");
    age(stale, 31 * 60_000);
    await files.download("ai-select", "d1", spec, () => {});
    expect(fs.existsSync(stale)).toBe(false);
    expect(fs.existsSync(recent)).toBe(true);
  });

  it("are swept from the extension's own folder, where 3.2.10 wrote them", async () => {
    const { files, legacy, spec } = rig();
    const dir = path.dirname(legacy());
    fs.mkdirSync(dir, { recursive: true });
    const stale = path.join(dir, `${MODEL_SHA}.0000-crash.part`);
    fs.writeFileSync(stale, "half");
    age(stale, 31 * 60_000);
    await files.download("ai-select", "d1", spec, () => {});
    expect(fs.existsSync(stale)).toBe(false);
  });
});

describe("uninstalling while a download runs", () => {
  it("stops the download and keeps nothing", async () => {
    let started = () => {};
    const ready = new Promise<void>((r) => (started = r));
    const { files, kept, spec } = rig({
      fetchImpl: async (_u, init) => {
        const body = new ReadableStream<Uint8Array>({
          start: (c) => init?.signal?.addEventListener("abort", () => c.error(new DOMException("aborted", "AbortError"))),
          pull: async (c) => {
            c.enqueue(new Uint8Array(1024));
            started();
            await new Promise((r) => setTimeout(r, 5));
          },
        });
        return new Response(body, { status: 200 });
      },
    });
    const pending = files.download("ai-select", "d9", spec, () => {});
    await ready;
    await files.forget("ai-select");
    await expect(pending).resolves.toMatchObject({ error: { kind: "aborted" } });
    expect(fs.existsSync(kept())).toBe(false);
    expect(fs.readdirSync(path.dirname(kept()))).toEqual([]);
  });
});

describe("stopping a download before it reaches the network", () => {
  it("stops it even when the stop comes before its request exists", async () => {
    const { files, fetchImpl, kept, spec } = rig();
    const pending = files.download("ai-select", "d1", spec, () => {});
    files.abort("d1");
    await expect(pending).resolves.toMatchObject({ error: { kind: "aborted" } });
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(fs.existsSync(kept())).toBe(false);
  });
});

describe("a claim and a release at the same moment", () => {
  it("never lose a file just downloaded to another extension's remove", async () => {
    let files: ReturnType<typeof rig>["files"] | null = null;
    const fsp = fspWith({
      rename: async (from, to) => {
        await fs.promises.rename(from, to);
        if (String(to).endsWith(MODEL_SHA)) await files?.remove("select-subject", MODEL_SHA);
      },
    });
    const r = rig({ fsp });
    files = r.files;
    await expect(r.files.download("ai-select", "d1", r.spec, () => {})).resolves.toEqual({ ok: true });
    expect(fs.existsSync(r.kept())).toBe(true);
    await expect(r.files.status("ai-select", MODEL_SHA, MODEL.length)).resolves.toBe("ready");
  });

  it("never lose a kept file another extension claims while it is released", async () => {
    const r = rig();
    await r.files.download("ai-select", "d1", r.spec, () => {});
    const [, got] = await Promise.all([r.files.forget("ai-select"), r.files.download("select-subject", "d2", r.spec, () => {})]);
    expect(got).toEqual({ ok: true });
    await expect(r.files.status("select-subject", MODEL_SHA, MODEL.length)).resolves.toBe("ready");
    expect(fs.existsSync(r.kept())).toBe(true);
  });

  it("drops the claim of a download that failed, so it holds no file it never got", async () => {
    const { files, claim, spec } = rig({ fetchImpl: async () => new Response("no", { status: 404 }) });
    await expect(files.download("ai-select", "d1", spec, () => {})).resolves.toMatchObject({ error: { kind: "status" } });
    expect(fs.existsSync(claim())).toBe(false);
  });
});

describe("claiming a kept file by its origin", () => {
  it("is only for the address it was downloaded from", async () => {
    const { files, claim, spec } = rig();
    await files.download("ai-select", "d1", spec, () => {});
    const elsewhere = "https://models.example.com/another.onnx";
    await expect(files.status("select-subject", MODEL_SHA, MODEL.length, elsewhere)).resolves.toBe("missing");
    await expect(files.load("select-subject", MODEL_SHA, elsewhere)).resolves.toMatchObject({ error: { kind: "missing" } });
    expect(fs.existsSync(claim("select-subject"))).toBe(false);
  });

  it("isn't made for a file kept without a record of where it came from", async () => {
    const { files, kept, claim, spec } = rig();
    await files.download("ai-select", "d1", spec, () => {});
    fs.rmSync(`${kept()}.url`);
    await expect(files.status("select-subject", MODEL_SHA, MODEL.length, URL_)).resolves.toBe("missing");
    expect(fs.existsSync(claim("select-subject"))).toBe(false);
  });

  it("isn't made again after the extension removed it, until it downloads it again", async () => {
    const { files, fetchImpl, spec } = rig();
    await files.download("ai-select", "d1", spec, () => {});
    await files.download("select-subject", "d2", spec, () => {});
    await files.remove("select-subject", MODEL_SHA);
    await expect(files.status("select-subject", MODEL_SHA, MODEL.length, URL_)).resolves.toBe("missing");
    await expect(files.load("select-subject", MODEL_SHA, URL_)).resolves.toMatchObject({ error: { kind: "missing" } });
    await expect(files.download("select-subject", "d3", spec, () => {})).resolves.toEqual({ ok: true });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    await expect(files.status("select-subject", MODEL_SHA, MODEL.length, URL_)).resolves.toBe("ready");
  });
});

describe("a version a workspace keeps (id@version)", () => {
  const KEPT = "select-subject@1.0.0";

  it("downloads, claims and reads files under its own folder", async () => {
    const { files, claim, spec } = rig();
    await expect(files.download(KEPT, "d1", spec, () => {})).resolves.toEqual({ ok: true });
    expect(fs.existsSync(claim(KEPT))).toBe(true);
    await expect(files.status(KEPT, MODEL_SHA, MODEL.length)).resolves.toBe("ready");
    expect(new Uint8Array((await files.load(KEPT, MODEL_SHA)) as Uint8Array)).toEqual(MODEL);
  });

  it("refuses a folder name that is neither an id nor id@version", async () => {
    const { files, fetchImpl, spec } = rig();
    await expect(files.download("select-subject@latest", "d1", spec, () => {})).resolves.toMatchObject({ error: { kind: "refused" } });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("is forgotten with the extension's uninstall, and the file with the last claim", async () => {
    const { files, kept, userData, spec } = rig();
    await files.download(KEPT, "d1", spec, () => {});
    await files.download("select-subject", "d2", spec, () => {});
    await files.forget("select-subject");
    expect(fs.existsSync(path.join(userData, "extension-files", KEPT))).toBe(false);
    expect(fs.existsSync(kept())).toBe(false);
  });
});
