// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The vendored libraw-wasm worker (src/raw/vendor/libraw-wasm/worker.js, see
// PATCHES.md there), run here with the real module, answers a call that ran the
// computer out of memory as that. LibRaw's own errors reach it without a word,
// as a file it can't read does.

import { readFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const VENDOR = path.resolve(__dirname, "vendor/libraw-wasm");
// The heap the module starts with: a file as large has to grow it.
const INITIAL_HEAP = 256 * 1024 * 1024;

interface Reply {
  out?: unknown;
  error?: string;
}

type Call = (fn: string, ...args: unknown[]) => Promise<Reply>;

async function worker(): Promise<Call> {
  const wasm = await readFile(path.join(VENDOR, "libraw.wasm"));
  let answered: (reply: Reply) => void = () => {};
  const scope = {
    onmessage: null as ((e: { data: unknown }) => Promise<void>) | null,
    name: "",
    location: { href: "http://localhost/worker.js" },
    postMessage: (reply: Reply) => answered(reply),
  };
  vi.stubGlobal("self", scope);
  vi.stubGlobal("WorkerGlobalScope", class {});
  vi.stubGlobal("location", scope.location);
  vi.stubGlobal("fetch", async () => new Response(wasm, { headers: { "Content-Type": "application/wasm" } }));
  vi.resetModules();
  // @ts-expect-error the vendored worker has no types
  await import("./vendor/libraw-wasm/worker.js");
  return (fn, ...args) =>
    new Promise((resolve) => {
      answered = resolve;
      void scope.onmessage?.({ data: { fn, args } });
    });
}

let grow: typeof WebAssembly.Memory.prototype.grow;
beforeEach(() => {
  grow = WebAssembly.Memory.prototype.grow;
});
afterEach(() => {
  WebAssembly.Memory.prototype.grow = grow;
  vi.unstubAllGlobals();
});

describe("the vendored libraw-wasm worker", () => {
  it("says a call ran out of memory when its heap can't grow", async () => {
    const call = await worker();
    WebAssembly.Memory.prototype.grow = () => {
      throw new RangeError("WebAssembly.Memory.grow(): Unable to grow instance memory");
    };

    expect(await call("open", new Uint8Array(INITIAL_HEAP), {})).toEqual({ error: "out of memory" });
  });

  it("answers a file it can't read without an error, as before", async () => {
    const call = await worker();

    expect(await call("open", new Uint8Array(100_000), {})).toEqual({ error: undefined });
    expect(await call("imageData")).toEqual({ error: undefined });
  });
});
