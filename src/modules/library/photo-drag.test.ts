// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// api.library.photoDrag: the payload photos carry when dragged from a photo
// surface. Extensions released before the seam write and read the MIME type and
// JSON id list directly, so both must stay as they are for old and new versions
// to drop on each other.

import { describe, expect, it } from "vitest";
import { PHOTO_DRAG } from "./photo-drag";

class FakeDataTransfer {
  private readonly data = new Map<string, string>();
  effectAllowed = "uninitialized";
  get types(): string[] {
    return [...this.data.keys()];
  }
  setData(type: string, value: string): void {
    this.data.set(type, value);
  }
  getData(type: string): string {
    return this.data.get(type) ?? "";
  }
}

function dragEvent(): { dataTransfer: DataTransfer; raw: FakeDataTransfer } {
  const raw = new FakeDataTransfer();
  return { dataTransfer: raw as unknown as DataTransfer, raw };
}

describe("PHOTO_DRAG", () => {
  it("keeps the MIME type released extensions use", () => {
    expect(PHOTO_DRAG.type).toBe("application/x-safelight-photos");
  });

  it("writes the ids as a JSON list under its type, for a copy or a move", () => {
    const e = dragEvent();
    PHOTO_DRAG.set(e, ["a", "b"]);
    expect(e.raw.getData("application/x-safelight-photos")).toBe('["a","b"]');
    expect(e.raw.effectAllowed).toBe("copyMove");
  });

  it("reads back what it wrote, and what a released extension wrote", () => {
    const e = dragEvent();
    PHOTO_DRAG.set(e, ["a", "b"]);
    expect(PHOTO_DRAG.read(e)).toEqual(["a", "b"]);

    const old = dragEvent();
    old.raw.setData("application/x-safelight-photos", JSON.stringify(["x"]));
    expect(PHOTO_DRAG.read(old)).toEqual(["x"]);
  });

  it("tells a photo drag from another drag by its type alone", () => {
    const photos = dragEvent();
    photos.raw.setData("application/x-safelight-photos", "");
    expect(PHOTO_DRAG.has(photos)).toBe(true);

    const folder = dragEvent();
    folder.raw.setData("application/x-safelight-folder", "trip");
    expect(PHOTO_DRAG.has(folder)).toBe(false);
    expect(PHOTO_DRAG.read(folder)).toBeNull();
  });

  it("reads null for a payload that isn't a list of ids", () => {
    for (const payload of ["not json", '{"a":1}', '["a",2]', "null"]) {
      const e = dragEvent();
      e.raw.setData("application/x-safelight-photos", payload);
      expect(PHOTO_DRAG.read(e)).toBeNull();
    }
  });

  it("does nothing on an event without a data transfer", () => {
    const e = { dataTransfer: null };
    expect(() => PHOTO_DRAG.set(e, ["a"])).not.toThrow();
    expect(PHOTO_DRAG.has(e)).toBe(false);
    expect(PHOTO_DRAG.read(e)).toBeNull();
  });
});
