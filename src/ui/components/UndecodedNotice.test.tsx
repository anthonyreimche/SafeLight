// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.
// Being told that photos couldn't be decoded, and what each button does. The
// decoders, the extensions and the store are the real ones; only the list of what is
// installed is given.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { photo } from "@/catalog/stored-edit.fixtures";
import { useCatalogStore } from "@/state/catalog-store";
import { useDevelopStore } from "@/state/develop-store";
import { dismissUndecoded, noteOpenUndecoded, noteUndecoded, untold, useUndecoded } from "@/catalog/undecoded";
import { decoderOffers } from "@/extensions/decoder-offers";
import type { ExtensionManifest } from "@/extensions/types";
import { startFakeLibRaw, smallFrame, stopFakeLibRaw } from "@/raw/fake-libraw.test-support";
import { UndecodedPhotoNotice } from "@/modules/develop/UndecodedPhotoNotice";
import { useExtStoreUI } from "@/extensions/store-ui";
import { UndecodedNotice } from "./UndecodedNotice";
import { closeExtensions, useExtensionsOpen } from "./extensions-dialog-store";

const h = vi.hoisted(() => ({
  extensions: [] as ExtensionManifest[],
  enabled: [] as [string, boolean][],
  retried: 0,
}));
vi.mock("@/extensions/bundled", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/extensions/bundled")>()),
  listExtensions: async () => h.extensions,
}));
vi.mock("@/extensions/loader", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/extensions/loader")>()),
  setExtensionEnabled: async (id: string, on: boolean) => void h.enabled.push([id, on]),
}));
vi.mock("@/modules/library/retry-undecoded", () => ({ retryUndecoded: () => void h.retried++ }));
import { useDisabledExtensions } from "@/extensions/loader";

const manifest = (id: string, name: string, more: Partial<ExtensionManifest> = {}): ExtensionManifest => ({
  id,
  name,
  version: "1.0.0",
  main: "dist/index.js",
  ...more,
});
const LIBRAW = manifest("safelight.libraw", "LibRaw Decoder", { repository: "anthonyreimche/libraw-decoder" });
const OTHER = manifest("acme.x3f", "X3F Reader", { decodes: [".x3f"] });

beforeEach(() => {
  localStorage.clear();
  h.extensions = [LIBRAW];
  h.enabled = [];
  h.retried = 0;
  useUndecoded.setState({ photos: [], open: null, dismissed: [] });
  useDisabledExtensions.setState({ ids: [] });
  useExtStoreUI.setState({ pendingDetail: null, pendingQuery: null });
});
afterEach(() => {
  cleanup();
  closeExtensions();
  stopFakeLibRaw();
});

describe("the decoder that is turned off", () => {
  beforeEach(() => {
    useDisabledExtensions.setState({ ids: [LIBRAW.id] });
    noteUndecoded("a.nef", "off");
    noteUndecoded("b.cr3", "off");
    noteUndecoded("a.nef", "off");
  });

  it("is named once for every photo it would read, and turned on with a click", async () => {
    render(<UndecodedNotice />);
    await screen.findByText("LibRaw Decoder is turned off, so 2 RAW photos can't be read.");
    expect(h.enabled).toEqual([]);
    await userEvent.setup().click(screen.getByRole("button", { name: "Turn on LibRaw Decoder" }));
    expect(h.enabled).toEqual([[LIBRAW.id, true]]);
    expect(h.retried).toBe(1);
  });

  it("is no longer mentioned once it runs", async () => {
    render(<UndecodedNotice />);
    await screen.findByRole("status");
    act(() => startFakeLibRaw(async () => smallFrame()));
    expect(screen.queryByRole("status")).toBeNull();
  });
});

describe("the DNG Decoder turned off, while LibRaw runs", () => {
  it("is the one named and turned on, for the DNG it would read", async () => {
    h.extensions = [LIBRAW, manifest("safelight.dng", "DNG Decoder", { decodes: [".dng"] })];
    useDisabledExtensions.setState({ ids: ["safelight.dng"] });
    startFakeLibRaw(async () => null);
    noteUndecoded("merge.dng", "off");
    render(<UndecodedNotice />);
    await screen.findByText("DNG Decoder is turned off, so 1 RAW photo can't be read.");
    await userEvent.setup().click(screen.getByRole("button", { name: "Turn on DNG Decoder" }));
    expect(h.enabled).toEqual([["safelight.dng", true]]);
  });
});

describe("photos every decoder failed on", () => {
  beforeEach(() => {
    startFakeLibRaw(async () => null);
    noteUndecoded("a.x3f", "failed");
  });

  it("offers another version of the decoder and a search for others, installing neither", async () => {
    render(<UndecodedNotice />);
    await screen.findByText("1 RAW photo can't be decoded.");
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Change version…" }));
    expect(useExtStoreUI.getState().pendingDetail).toBe("anthonyreimche/libraw-decoder");
    await user.click(screen.getByRole("button", { name: "Find a decoder…" }));
    expect(useExtStoreUI.getState().pendingQuery).toBe("RAW decoder");
    expect(useExtensionsOpen.getState().open).toBe(true);
    expect(h.enabled).toEqual([]);
  });

  it("offers an installed decoder that is off and says it reads them", async () => {
    h.extensions = [LIBRAW, OTHER];
    useDisabledExtensions.setState({ ids: [OTHER.id] });
    render(<UndecodedNotice />);
    await screen.findByRole("button", { name: "Turn on X3F Reader" });
    expect(screen.queryByRole("button", { name: "Change version…" })).toBeNull();
  });

  it("stay dismissed at the next launch, until the decoder is another version", () => {
    const [told] = untold(useUndecoded.getState());
    dismissUndecoded(told);
    expect(untold(useUndecoded.getState())).toEqual([]);
    expect(JSON.parse(localStorage.getItem("sl_undecoded_dismissed") ?? "[]")).toEqual(["libraw:failed"]);
    startFakeLibRaw(async () => null, { version: "0.22.3+1" });
    expect(untold(useUndecoded.getState())).toHaveLength(1);
  });
});

describe("the photo open in Develop", () => {
  it("is told of over the photo rather than in the bar", async () => {
    startFakeLibRaw(async () => null);
    noteUndecoded("a.x3f", "failed");
    noteOpenUndecoded({ filename: "a.x3f", cause: "failed" });
    render(
      <>
        <UndecodedNotice />
        <UndecodedPhotoNotice />
      </>,
    );
    await screen.findByText("This photo's file can't be decoded. This is the camera's own preview.");
    expect(screen.queryByText(/RAW photo can't be decoded/)).toBeNull();
    await userEvent.setup().click(screen.getByRole("button", { name: "Dismiss" }));
    expect(screen.queryByText(/This photo's file/)).toBeNull();
  });

  it("says that one edited on the camera's preview stays on it, and offers to update it", async () => {
    startFakeLibRaw(async () => null, { version: "0.22.3+1", readsAs: ["0.22.1+4"] });
    const updateProcessing = vi.fn(async () => {});
    useCatalogStore.setState({ photos: [{ ...photo("a"), filename: "a.nef", relPath: "a.nef", decodedAs: "libraw@0.22.1+4" }] });
    useDevelopStore.setState({ photoId: "a", updateProcessing });
    noteOpenUndecoded({ filename: "a.nef", cause: "failed" });
    render(<UndecodedPhotoNotice />);
    await screen.findByText(/You edited this photo on the camera's own preview/);
    expect(screen.queryByRole("button", { name: /Change version|Find a decoder/ })).toBeNull();
    await userEvent.setup().click(screen.getByRole("button", { name: "Update processing" }));
    expect(updateProcessing).toHaveBeenCalledTimes(1);
  });
});

describe("decoderOffers", () => {
  it("prefers the format's own decoder over another that is off", () => {
    const photos = { decoder: "libraw", cause: "off", formats: ["x3f"], label: "RAW" } as const;
    expect(decoderOffers(photos, [OTHER, LIBRAW], [OTHER.id, LIBRAW.id]).turnOn?.name).toBe("LibRaw Decoder");
    expect(decoderOffers(photos, [OTHER, LIBRAW], [OTHER.id]).turnOn?.name).toBe("X3F Reader");
    expect(decoderOffers({ ...photos, formats: ["nef"] }, [OTHER], [OTHER.id]).turnOn).toBeNull();
  });
});
