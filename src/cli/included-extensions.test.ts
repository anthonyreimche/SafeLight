// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The extensions that come with Safelight, as `safelight` lists and switches them.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("@/extensions/bundled-extensions.json", () => ({
  default: {
    extensions: [
      { manifest: { id: "safelight.libraw", name: "LibRaw Decoder", version: "1.0.0", main: "dist/index.js", repository: "anthonyreimche/libraw-decoder" } },
    ],
  },
}));

import { createExtensionService } from "./extensions";
import { FILE_SOURCES } from "./prompt/sources";
import { uninstallCommand } from "./commands/uninstall";
import type { CliEnv, CommandContext } from "./types";

let userData: string;
const env = () => ({ userData, appVersion: "3.4.0", env: {}, cwd: userData, isTTY: {} }) as unknown as CliEnv;
const offline = async (): Promise<Response> => new Response("{}", { status: 200 });
const service = () => createExtensionService(env(), offline as typeof fetch);

function install(id: string, version: string): void {
  const folder = path.join(userData, "plugins", id);
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(folder, "safelight.json"), JSON.stringify({ id, name: "LibRaw Decoder", version, main: "index.js" }));
}

beforeEach(() => {
  userData = fs.mkdtempSync(path.join(os.tmpdir(), "slu-included-"));
  fs.writeFileSync(path.join(userData, "extension-state.json"), JSON.stringify({ version: 1, disabled: [] }));
});
// What the store keeps of its answers may still be written as a test ends.
afterEach(() =>
  fs.promises.rm(userData, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }).catch((e: unknown) => {
    if (process.platform !== "win32") throw e;
  }),
);

it("lists one after the installed extensions, until a version of it is installed", async () => {
  install("acme.tool", "2.0.0");
  const listed = async () => (await service().installed()).map((e) => [e.id, e.version, e.included]);
  expect(await listed()).toEqual([["acme.tool", "2.0.0", undefined], ["safelight.libraw", "1.0.0", true]]);

  install("safelight.libraw", "1.1.0");
  expect(await listed()).toContainEqual(["safelight.libraw", "1.1.0", undefined]);
  expect(await listed()).toHaveLength(2);
});

it("is found by name and switched like any other", async () => {
  expect(await service().resolve("libraw")).toMatchObject({ id: "safelight.libraw", repo: "anthonyreimche/libraw-decoder" });
  expect(FILE_SOURCES.extensionNames(env())).toEqual(["libraw-decoder"]);
  await service().setEnabled("safelight.libraw", false);
  expect((await service().installed())[0]).toMatchObject({ enabled: false, trust: "official" });
});

it("can't be uninstalled, and the command says what to do instead", async () => {
  const errors: { message: string; hint?: string }[] = [];
  const out = { error: (e: { message: string; hint?: string }) => errors.push(e), print: () => {} };
  const ctx = { env: env(), out, json: false, yes: false, extensions: service() } as unknown as CommandContext;
  const outcome = await uninstallCommand.run(ctx, { positionals: ["libraw"], options: {} } as unknown as Parameters<typeof uninstallCommand.run>[1]);
  expect(outcome.code).toBe(5);
  expect(errors[0].message).toBe("LibRaw Decoder comes with Safelight, so there is nothing to uninstall.");
  expect(errors[0].hint).toContain("disable libraw-decoder");
});
