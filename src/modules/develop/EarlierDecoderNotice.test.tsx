// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Going back to an earlier version of the RAW decoder: a photo edited on a later one
// is shown by the one that runs, and the person is told once.

import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("@/state/broadcast", () => ({ broadcast: () => {}, onBroadcast: () => () => {}, WINDOW_ID: "test-window" }));

import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { photo } from "@/catalog/stored-edit.fixtures";
import { startFakeLibRaw, stopFakeLibRaw } from "@/raw/fake-libraw.test-support";
import { useCatalogStore } from "@/state/catalog-store";
import { useDevelopStore } from "@/state/develop-store";
import { EarlierDecoderNotice } from "./EarlierDecoderNotice";

const message = (edited: string, running: string) =>
  `This photo was edited with version ${edited} of LibRaw. You have version ${running}, so it can look a little different here. Its edits are kept.`;
const MESSAGE = message("0.22.3", "0.22.1");
const runs = (version: string, readsAs: string[] = []) => startFakeLibRaw(async () => null, { version, readsAs, label: `LibRaw ${version.split("+")[0]}` });

beforeEach(() => {
  localStorage.clear();
  const edited = { ...photo("a"), filename: "a.nef", relPath: "a.nef", decodedAs: "libraw@0.22.3+1" };
  useCatalogStore.setState({ photos: [edited] });
  useDevelopStore.setState({ photoId: "a" });
});
afterEach(() => {
  cleanup();
  stopFakeLibRaw();
});

it("says so where the version that runs can't read as the photo's, until dismissed for good", async () => {
  runs("0.22.1+4");
  const { unmount } = render(<EarlierDecoderNotice />);
  screen.getByText(MESSAGE);
  screen.getByRole("button", { name: "Change version…" });

  await userEvent.setup().click(screen.getByRole("button", { name: /dismiss|close/i }));
  expect(screen.queryByText(MESSAGE)).toBeNull();
  unmount();
  render(<EarlierDecoderNotice />);
  expect(screen.queryByText(MESSAGE)).toBeNull();
});

it("says nothing on the photo's own version, or on one that can read as it", () => {
  runs("0.22.3+1");
  render(<EarlierDecoderNotice />);
  expect(screen.queryByText(MESSAGE)).toBeNull();
  act(() => runs("0.23.0+1", ["0.22.3+1"]));
  expect(screen.queryByText(MESSAGE)).toBeNull();
  act(() => runs("0.23.0+1"));
  screen.getByText(message("0.22.3", "0.23.0"));
});

it("tells two versions of one LibRaw apart", () => {
  runs("0.22.3+2");
  render(<EarlierDecoderNotice />);
  screen.getByText(message("0.22.3+1", "0.22.3+2"));
});
