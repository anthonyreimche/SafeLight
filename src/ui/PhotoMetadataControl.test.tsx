// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Discussion #294: the open photo's rating, flag, colour label and keywords in
// Develop's status bar, so a photo can be starred without going back to the
// Library. Keyword editing comes from the extensions that offer it, through the
// "develop-photo-metadata" slot beside them.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { CatalogPhoto } from "@/catalog/types";
import { registerSlot, unregisterSlot } from "@/extensions/registry";
import { useCatalogStore } from "@/state/catalog-store";
import { PhotoMetadataControl } from "./PhotoMetadataControl";

function photo(over: Partial<CatalogPhoto> = {}): CatalogPhoto {
  return {
    id: "p1",
    filename: "IMG_0001.NEF",
    relPath: "IMG_0001.NEF",
    folder: "",
    directoryHandle: null,
    fileHandle: null,
    thumbnailBlob: null,
    thumbnailUrl: null,
    width: 6000,
    height: 4000,
    fileSize: 1024,
    mimeType: "image/x-nikon-nef",
    rating: 2,
    colorLabel: "none",
    flag: "none",
    rotation: 0,
    keywords: [],
    dateCreated: 0,
    dateImported: 0,
    exif: {},
    ...over,
  };
}

const setRating = vi.fn(async () => {});
const setFlag = vi.fn(async () => {});
const setColorLabel = vi.fn(async () => {});
const initial = useCatalogStore.getState();

function open(p: CatalogPhoto | null): void {
  useCatalogStore.setState({
    photos: p ? [p] : [],
    activePhotoId: p?.id ?? null,
    setRating,
    setFlag,
    setColorLabel,
  });
}

beforeEach(() => {
  setRating.mockClear();
  setFlag.mockClear();
  setColorLabel.mockClear();
});

afterEach(() => {
  cleanup();
  useCatalogStore.setState(initial, true);
});

it("shows nothing with no photo open", () => {
  open(null);
  const { container } = render(<PhotoMetadataControl />);
  expect(container.textContent).toBe("");
});

describe("rating", () => {
  it("shows the open photo's stars and rates it on a click", () => {
    open(photo());
    render(<PhotoMetadataControl />);
    expect(screen.getByRole("group", { name: "Rating: 2 of 5 stars" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "4 stars" }));
    expect(setRating).toHaveBeenCalledWith("p1", 4);
  });

  it("clears the rating on a click of the star it already has", () => {
    open(photo());
    render(<PhotoMetadataControl />);
    fireEvent.click(screen.getByRole("button", { name: "2 stars" }));
    expect(setRating).toHaveBeenCalledWith("p1", 0);
  });
});

describe("flag", () => {
  it("picks, and unflags a pick", () => {
    open(photo());
    const { rerender } = render(<PhotoMetadataControl />);
    const pick = screen.getByRole("button", { name: "Pick" });
    expect(pick.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(pick);
    expect(setFlag).toHaveBeenLastCalledWith("p1", "pick");

    open(photo({ flag: "pick" }));
    rerender(<PhotoMetadataControl />);
    expect(screen.getByRole("button", { name: "Pick" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Pick" }));
    expect(setFlag).toHaveBeenLastCalledWith("p1", "none");
  });

  it("rejects", () => {
    open(photo());
    render(<PhotoMetadataControl />);
    fireEvent.click(screen.getByRole("button", { name: "Reject" }));
    expect(setFlag).toHaveBeenLastCalledWith("p1", "reject");
  });
});

describe("colour label", () => {
  it("sets a label, and takes it off on a second click", () => {
    open(photo({ colorLabel: "green" }));
    render(<PhotoMetadataControl />);
    expect(screen.getByRole("button", { name: "Green label" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Red label" }));
    expect(setColorLabel).toHaveBeenLastCalledWith("p1", "red");
    fireEvent.click(screen.getByRole("button", { name: "Green label" }));
    expect(setColorLabel).toHaveBeenLastCalledWith("p1", "none");
  });

  it("draws each label as a ring in its colour, filled only for the photo's label (#369)", () => {
    open(photo({ colorLabel: "green" }));
    render(<PhotoMetadataControl />);
    const mark = (name: string) => screen.getByRole("button", { name }).querySelector("span") as HTMLElement;
    expect(mark("Red label").style.borderColor).toBe("var(--color-label-red)");
    expect(mark("Red label").style.backgroundColor).toBe("transparent");
    expect(mark("Green label").style.backgroundColor).toBe("var(--color-label-green)");
  });
});

describe("keywords", () => {
  it("counts the photo's keywords and names them all in the tooltip", () => {
    open(photo({ keywords: ["beach", "sunset", "family"] }));
    render(<PhotoMetadataControl />);
    const tag = screen.getByRole("img", { name: "3 keywords" });
    expect(tag.getAttribute("title")).toBe("beach, sunset, family");
  });

  it("marks the count with a tag drawn in the text colour, not a colour emoji (#369)", () => {
    open(photo({ keywords: ["beach"] }));
    render(<PhotoMetadataControl />);
    const tag = screen.getByRole("img", { name: "1 keyword" });
    expect(tag.textContent).not.toMatch(/\p{Extended_Pictographic}/u);
    expect(tag.querySelector("svg")?.getAttribute("stroke")).toBe("currentColor");
  });

  it("shows no count for a photo without keywords", () => {
    open(photo());
    render(<PhotoMetadataControl />);
    expect(screen.queryByRole("img", { name: /keyword/ })).toBeNull();
  });

  it("draws what extensions add to the develop-photo-metadata slot", () => {
    open(photo());
    registerSlot("acme.keywords", {
      id: "acme.keywords.edit",
      slot: "develop-photo-metadata",
      component: () => <button>Add keyword</button>,
    });
    render(<PhotoMetadataControl />);
    expect(screen.getByRole("button", { name: "Add keyword" })).toBeTruthy();
    unregisterSlot("acme.keywords", "acme.keywords.edit");
  });
});
