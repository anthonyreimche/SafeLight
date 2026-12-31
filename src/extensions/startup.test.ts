// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A photo drawn while the installed extensions are still starting would come
// out without the effects of those yet to register, so what is written to disk
// waits for them.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useRunningPlugins } from "./running-plugins";
import { EXTENSIONS_START_WAIT_MS, extensionsStarting, noteExtensionsStarting, useExternalPluginsSettled } from "./startup";

const running = (id: string) => ({ id, source: "installed" as const, name: id, version: "1.0.0" });

let finish: () => void;

beforeEach(() => {
  vi.useFakeTimers();
  noteExtensionsStarting(
    new Promise<void>((resolve) => {
      finish = () => {
        useExternalPluginsSettled.setState({ settled: true });
        resolve();
      };
    }),
  );
});

afterEach(() => {
  vi.useRealTimers();
  useExternalPluginsSettled.setState({ settled: false });
  noteExtensionsStarting(null);
  useRunningPlugins.setState({ ids: [], instances: [] });
});

describe("extensionsStarting", () => {
  it("waits for the installed extensions to start", async () => {
    let started: boolean | undefined;
    const waiting = extensionsStarting()?.then((yes) => (started = yes));
    await vi.advanceTimersByTimeAsync(1000);
    expect(started).toBeUndefined();
    finish();
    await waiting;
    expect(started).toBe(true);
  });

  it("is null once they have, and in a window that starts none", () => {
    finish();
    expect(extensionsStarting()).toBeNull();
    useExternalPluginsSettled.setState({ settled: false });
    noteExtensionsStarting(null);
    expect(extensionsStarting()).toBeNull();
  });

  it("gives up on one that never finishes starting", async () => {
    const waiting = extensionsStarting();
    await vi.advanceTimersByTimeAsync(EXTENSIONS_START_WAIT_MS);
    await expect(waiting).resolves.toBe(false);
  });

  // The rest wait for its activation, which may be waiting for this very render.
  it("doesn't hold up a render an extension asks for while it starts itself", () => {
    expect(extensionsStarting("starting-ext")).toBeNull();
    useRunningPlugins.setState({ ids: ["started-ext"], instances: [running("started-ext")] });
    expect(extensionsStarting("started-ext")).not.toBeNull();
  });
});
