// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A version a workspace keeps (#332) keeps its id, but whatever was allowed or
// stored for the installed copy — keychain secrets, sockets, programs, its
// files — is its own, under its folder name.

import { describe, expect, it, vi } from "vitest";

const secrets = { available: vi.fn(async () => true), get: vi.fn(async () => null), set: vi.fn(), delete: vi.fn() };
const sockets = { request: vi.fn(), status: vi.fn(), list: vi.fn(async () => []), revoke: vi.fn() };
vi.mock("@/native/privileged", async (orig) => ({
  ...(await orig<typeof import("@/native/privileged")>()),
  privilegedSecrets: () => secrets,
  privilegedSockets: () => sockets,
}));

const { makeScopedAPI } = await import("./host");

describe("a kept version's API", () => {
  it("names its own folder for secrets, sockets and files, and the installed copy names its id", async () => {
    const kept = makeScopedAPI("acme.photos", "1.4.0", "acme.photos@1.4.0");
    await kept.secrets.get("token");
    await kept.sockets.list();
    expect(secrets.get).toHaveBeenLastCalledWith("acme.photos@1.4.0", "token");
    expect(sockets.list).toHaveBeenLastCalledWith("acme.photos@1.4.0");
    expect(kept.assetUrl("a.png")).toMatch(/\/__plugins__\/acme\.photos@1\.4\.0\/a\.png\?v=1\.4\.0$/);
    expect(kept.extensionId).toBe("acme.photos");
    await makeScopedAPI("acme.photos", "2.0.0").secrets.get("token");
    expect(secrets.get).toHaveBeenLastCalledWith("acme.photos", "token");
  });
});
