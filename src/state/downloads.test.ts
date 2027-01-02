// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A download counts from its start until it settles, whichever way it ends, and
// what it was started for gets its own result or failure.

import { expect, it } from "vitest";
import { trackDownload, useDownloads } from "./downloads";

const running = () => useDownloads.getState().running;

it("counts a download until it ends, and passes its result on", async () => {
  let finish: (value: string) => void = () => {};
  const work = trackDownload("acme/widget", new Promise<string>((resolve) => (finish = resolve)));
  expect(running()).toEqual(["acme/widget"]);
  finish("files");
  await expect(work).resolves.toBe("files");
  expect(running()).toEqual([]);
});

it("stops counting one that fails, and passes its failure on", async () => {
  const work = trackDownload("acme/widget", Promise.reject(new Error("offline")));
  await expect(work).rejects.toThrow("offline");
  expect(running()).toEqual([]);
});

it("counts two downloads of the same thing apart", async () => {
  let finish: () => void = () => {};
  const first = trackDownload("acme/widget", new Promise<void>((resolve) => (finish = resolve)));
  await trackDownload("acme/widget", Promise.resolve());
  expect(running()).toEqual(["acme/widget"]);
  finish();
  await first;
  expect(running()).toEqual([]);
});
