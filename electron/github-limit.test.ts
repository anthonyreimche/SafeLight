// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { describe, expect, it, vi } from "vitest";
import { createGitHubGate, limitMessage } from "./github-limit.cjs";

const headers = (h: Record<string, string>) => new Headers(h);
const AT = /\d{1,2}:\d{2}/;
const NOW = Date.UTC(2026, 11, 5, 15, 0, 0);
const API = "https://api.github.com/repos/o/r";

describe("limitMessage", () => {
  it("says when the primary limit resets", () => {
    const reset = String(Math.floor(NOW / 1000) + 1800);
    const msg = limitMessage(403, headers({ "x-ratelimit-remaining": "0", "x-ratelimit-reset": reset }), NOW);
    expect(msg).toMatch(/^GitHub's limit for requests without sign-in is reached; try again after .+\.$/);
    expect(msg).toMatch(AT);
  });

  it("uses retry-after for a secondary limit", () => {
    const msg = limitMessage(429, headers({ "retry-after": "120" }), NOW);
    expect(msg).toMatch(/^GitHub is limiting requests right now; try again after .+\.$/);
    expect(msg).toMatch(AT);
  });

  it("never promises a minute when GitHub gave no time", () => {
    expect(limitMessage(429, headers({}), NOW)).toBe("GitHub is limiting requests right now; try again in a few minutes.");
    expect(limitMessage(403, headers({}), NOW, "You have exceeded a secondary rate limit.")).toBe(
      "GitHub is limiting requests right now; try again in a few minutes.",
    );
  });

  it("doesn't call a 403 a limit when GitHub gives no sign of one", () => {
    expect(limitMessage(403, headers({}), NOW)).toBeNull();
    expect(limitMessage(403, headers({ "x-ratelimit-remaining": "41" }), NOW, "Repository access blocked")).toBeNull();
  });

  it("has nothing to say about other statuses", () => {
    expect(limitMessage(500, headers({}), NOW)).toBeNull();
    expect(limitMessage(404, headers({ "x-ratelimit-remaining": "0" }), NOW)).toBeNull();
  });
});

describe("createGitHubGate", () => {
  const limited = (reset: number) =>
    new Response("{}", {
      status: 403,
      headers: { "x-ratelimit-remaining": "0", "x-ratelimit-reset": String(reset) },
    });

  it("stops calling the API after the limit is hit, until the reset", async () => {
    let now = NOW;
    const reset = Math.floor(NOW / 1000) + 600;
    const fetch = vi.fn(async () => limited(reset));
    const gate = createGitHubGate({ net: { fetch }, now: () => now });
    await expect(gate.fetch(API)).rejects.toThrow(/limit for requests without sign-in is reached/);
    await expect(gate.fetch(API)).rejects.toThrow(/try again after/);
    expect(fetch).toHaveBeenCalledTimes(1);
    now = (reset + 1) * 1000;
    fetch.mockImplementation(async () => new Response("[]"));
    await expect(gate.fetch(API)).resolves.toBeInstanceOf(Response);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("stops when a successful answer says no requests remain", async () => {
    const reset = Math.floor(NOW / 1000) + 600;
    const fetch = vi.fn(
      async () =>
        new Response("[]", { headers: { "x-ratelimit-remaining": "0", "x-ratelimit-reset": String(reset) } }),
    );
    const gate = createGitHubGate({ net: { fetch }, now: () => NOW });
    await gate.fetch(API);
    await expect(gate.fetch(API)).rejects.toThrow(/try again after/);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("holds off for retry-after on a secondary limit", async () => {
    const fetch = vi.fn(async () => new Response("{}", { status: 429, headers: { "retry-after": "90" } }));
    const gate = createGitHubGate({ net: { fetch }, now: () => NOW });
    await expect(gate.fetch(API)).rejects.toThrow(/limiting requests right now; try again after/);
    await expect(gate.fetch(API)).rejects.toThrow(/try again after/);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("reports a secondary-limit 403 without any timing but keeps asking", async () => {
    const fetch = vi.fn(
      async () => new Response('{"message":"You have exceeded a secondary rate limit."}', { status: 403 }),
    );
    const gate = createGitHubGate({ net: { fetch }, now: () => NOW });
    await expect(gate.fetch(API)).rejects.toThrow("a few minutes");
    await expect(gate.fetch(API)).rejects.toThrow("a few minutes");
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("hands any other 403 back to the caller, body intact", async () => {
    const fetch = vi.fn(async () => new Response('{"message":"Repository access blocked"}', { status: 403 }));
    const gate = createGitHubGate({ net: { fetch }, now: () => NOW });
    const res = await gate.fetch(API);
    expect(res.status).toBe(403);
    await expect(res.json()).resolves.toEqual({ message: "Repository access blocked" });
  });

  it("leaves other hosts and other statuses alone", async () => {
    const fetch = vi.fn(async (url: string) =>
      url.startsWith("https://api.github.com") ? limited(Math.floor(NOW / 1000) + 600) : new Response("ok"),
    );
    const gate = createGitHubGate({ net: { fetch }, now: () => NOW });
    await expect(gate.fetch(API)).rejects.toThrow();
    await expect(gate.fetch("https://raw.githubusercontent.com/o/r/HEAD/README.md")).resolves.toBeInstanceOf(Response);
    fetch.mockImplementation(async () => new Response("", { status: 404 }));
    const fresh = createGitHubGate({ net: { fetch }, now: () => NOW });
    await expect(fresh.fetch(API)).resolves.toHaveProperty("status", 404);
  });
});
