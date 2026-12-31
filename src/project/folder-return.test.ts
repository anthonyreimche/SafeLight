// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ exists: vi.fn<(path: string) => Promise<boolean>>() }));
const look = async () => ((await h.exists("/drive/shoot")) ? "/drive/shoot" : null);

import { watchFolderReturn } from "./folder-return";

let pressed = false;

beforeEach(() => {
  vi.useFakeTimers();
  h.exists.mockReset();
  h.exists.mockResolvedValue(false);
  pressed = false;
  vi.stubGlobal("document", { querySelector: () => (pressed ? {} : null) });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("watchFolderReturn", () => {
  it("calls back once, when the folder is there again", async () => {
    const back = vi.fn();
    watchFolderReturn(look, back);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(back).not.toHaveBeenCalled();

    h.exists.mockResolvedValue(true);
    await vi.advanceTimersByTimeAsync(20_000);

    expect(back).toHaveBeenCalledTimes(1);
    expect(back).toHaveBeenCalledWith("/drive/shoot");
  });

  it("waits for a drag under way to end", async () => {
    const back = vi.fn();
    h.exists.mockResolvedValue(true);
    pressed = true;
    watchFolderReturn(look, back);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(back).not.toHaveBeenCalled();

    pressed = false;
    await vi.advanceTimersByTimeAsync(5_000);
    expect(back).toHaveBeenCalledTimes(1);
  });

  it("asks one question at a time of a drive slow to answer", async () => {
    h.exists.mockReturnValue(new Promise(() => {}));
    watchFolderReturn(look, () => {});
    await vi.advanceTimersByTimeAsync(60_000);
    expect(h.exists).toHaveBeenCalledTimes(1);
  });

  it("goes on after a question that failed", async () => {
    const back = vi.fn();
    h.exists.mockRejectedValueOnce(new Error("EIO"));
    watchFolderReturn(look, back);
    h.exists.mockResolvedValue(true);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(back).toHaveBeenCalledTimes(1);
  });

  it("calls nothing once stopped, even with a question under way", async () => {
    let answer = (_there: boolean) => {};
    h.exists.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const back = vi.fn();
    const stop = watchFolderReturn(look, back);
    await vi.advanceTimersByTimeAsync(5_000);
    stop();
    answer(true);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(back).not.toHaveBeenCalled();
  });
});
