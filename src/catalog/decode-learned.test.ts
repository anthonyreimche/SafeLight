// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// What a decode learned reaches the photo in hand, the record the catalogue
// shows and the stored one, which compares it with the record it held.

import { afterEach, describe, expect, it, vi } from "vitest";
import { useCatalogStore } from "@/state/catalog-store";
import { rememberLearned } from "./decode-learned";
import { setCatalogStorage, type CatalogStorage } from "./storage";
import { photo } from "./stored-edit.fixtures";
import type { CatalogPhoto } from "./types";

vi.mock("@/state/broadcast", () => ({
  broadcast: vi.fn(),
  onBroadcast: () => () => {},
  WINDOW_ID: "test-window",
}));

/** Storage that holds the very objects the catalogue shows, as a project's does
 *  once opened, and notes the white balance it held when each was stored. */
function storageHolding(record: CatalogPhoto): { before: (number | undefined)[]; after: (number | undefined)[] } {
  const seen = { before: [] as (number | undefined)[], after: [] as (number | undefined)[] };
  setCatalogStorage({
    putPhoto: async (next: CatalogPhoto) => {
      seen.before.push(record.exif.colorTemperature);
      seen.after.push(next.exif.colorTemperature);
    },
  } as unknown as CatalogStorage);
  return seen;
}

afterEach(() => {
  setCatalogStorage(null);
  useCatalogStore.setState({ photos: [] });
});

describe("rememberLearned", () => {
  it.each(["the record shown itself", "an earlier copy of it"])("stores the change made to %s", (which) => {
    const shown = { ...photo("a"), exif: {} } as CatalogPhoto;
    useCatalogStore.setState({ photos: [shown] });
    const inHand = which === "an earlier copy of it" ? { ...shown } : shown;
    const seen = storageHolding(shown);

    rememberLearned(inHand, { colorTemperature: 5200 });

    expect(seen).toEqual({ before: [undefined], after: [5200] });
    expect([shown.exif.colorTemperature, inHand.exif.colorTemperature]).toEqual([5200, 5200]);
  });
});
