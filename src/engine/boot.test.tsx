// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The engine's ready message names each installed extension that isn't running
// with the reason it didn't start, as the Extensions window does.

import { afterEach, describe, expect, it, vi } from "vitest";
import type { ExtensionManifest } from "@/extensions/types";

const h = vi.hoisted(() => ({ running: new Set<string>(), disabled: new Set<string>() }));

vi.mock("@/extensions/host", () => ({ initExtensionHost: () => {} }));
vi.mock("./session", () => ({ EngineSession: class {} }));
vi.mock("@/extensions/trust", () => ({ bannedReasonForManifest: () => null }));
vi.mock(import("@/extensions/loader"), async (importOriginal) => ({
  ...(await importOriginal()),
  isPluginRunning: (id: string) => h.running.has(id),
  isExtensionDisabled: (id: string) => h.disabled.has(id),
}));

import { forgetStartFailure, recordAppBlock, recordStartFailure } from "@/extensions/start-failures";
import { extensionStates } from "./boot";

const manifest = (id: string): ExtensionManifest => ({ id, name: id, version: "1.0.0", main: "dist/index.js" }) as ExtensionManifest;

function installed(...ids: string[]): void {
  Reflect.set(window, "safelightNative", { plugins: { list: async () => ids.map(manifest) } });
}

afterEach(() => {
  h.running.clear();
  h.disabled.clear();
  for (const id of ["a", "b", "c"]) forgetStartFailure(id);
  Reflect.deleteProperty(window, "safelightNative");
});

describe("the engine's extension states", () => {
  it("names the reason an extension needing a newer Safelight was refused", async () => {
    installed("a");
    recordAppBlock("a", "Needs Safelight 9.0.0 or newer.");
    expect(await extensionStates()).toEqual([
      { id: "a", version: "1.0.0", started: false, error: "Needs Safelight 9.0.0 or newer." },
    ]);
  });

  it("names the error an extension's start threw", async () => {
    installed("b");
    recordStartFailure("b", new Error("no WebGL2"));
    expect((await extensionStates())[0].error).toBe("Didn't start: no WebGL2");
  });

  it("gives no error for a running or turned-off extension", async () => {
    installed("a", "c");
    h.running.add("a");
    h.disabled.add("c");
    expect(await extensionStates()).toEqual([
      { id: "a", version: "1.0.0", started: true },
      { id: "c", version: "1.0.0", started: false },
    ]);
  });
});
