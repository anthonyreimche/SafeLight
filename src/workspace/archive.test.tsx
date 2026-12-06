import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const bridge = {
  zip: vi.fn(async () => new Uint8Array([1, 2, 255])),
  storeZip: vi.fn(async () => ({ added: true })),
};
vi.mock("@/native/privileged", async (orig) => ({
  ...(await orig<typeof import("@/native/privileged")>()),
  privilegedPlugins: () => ({ locked: bridge }),
}));

const { useUserLayouts } = await import("@/extensions/dock");
const { storeWorkspaceExtensionFile, workspaceExtensionFile } = await import("./archive");

const SHA = "b".repeat(64);

beforeEach(() => {
  vi.clearAllMocks();
  useUserLayouts.setState({
    layouts: {
      "user.a": {
        id: "user.a",
        name: "Wedding",
        modules: {},
        lock: {
          mode: "lock",
          extensions: {
            "acme.film": { version: "1.4.0", repo: "acme/film", sha256: SHA, from: "release", name: "Film Look", kind: "pixels" },
            "acme.dev": { version: "0.1.0", repo: null, sha256: null, from: "dev", name: "Dev", kind: "unknown" },
          },
        },
      },
    },
  });
});
afterEach(() => useUserLayouts.setState({ layouts: {} }));

describe("layouts file zips", () => {
  it("hands out only a recorded version's zip, as base64", async () => {
    expect(await workspaceExtensionFile("user.a", "acme.film")).toEqual({ id: "acme.film", version: "1.4.0", sha256: SHA, zip: "AQL/" });
    expect(bridge.zip).toHaveBeenCalledWith({ id: "acme.film", version: "1.4.0", repo: "acme/film", sha256: SHA });
    await expect(workspaceExtensionFile("user.a", "acme.other")).rejects.toThrow(/records no version/);
    await expect(workspaceExtensionFile("user.a", "acme.dev")).rejects.toThrow(/no fixed file/);
  });

  it("passes a file's zip to main to check and keep", async () => {
    expect(await storeWorkspaceExtensionFile({ sha256: SHA.toUpperCase(), zip: "AQL/" })).toEqual({ added: true });
    expect(bridge.storeZip).toHaveBeenCalledWith(SHA, new Uint8Array([1, 2, 255]));
  });
});
