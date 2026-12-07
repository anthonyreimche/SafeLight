// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { describe, expect, it, vi } from "vitest";
import { extensionChannels } from "./extensions.cjs";

type Channel = { channel: string; handler: (event: unknown, ...args: unknown[]) => unknown };

function releasesFetch(fetchReleases: (repo: string, options: { fresh: boolean }) => unknown) {
  const channels: Channel[] = extensionChannels({ store: { fetchReleases } });
  const found = channels.find((c) => c.channel === "releases:fetch");
  if (!found) throw new Error("releases:fetch is missing");
  return found.handler;
}

describe("releases:fetch", () => {
  it("passes on whether the update check wants a fresh list", async () => {
    const fetchReleases = vi.fn(async () => []);
    const handler = releasesFetch(fetchReleases);
    await handler({}, "o/r", true);
    await handler({}, "o/r");
    expect(fetchReleases.mock.calls).toEqual([
      ["o/r", { fresh: true }],
      ["o/r", { fresh: false }],
    ]);
  });
});
