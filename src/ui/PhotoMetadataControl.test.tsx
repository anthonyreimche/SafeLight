// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Discussion #294: the open photo's rating, flag, colour label and keywords in
// Develop's status bar, so a photo can be starred without going back to the
// Library. Keyword editing comes from the extensions that offer it, through the
// "develop-photo-metadata" slot beside them.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { CatalogPhoto } from "@/catalog/types";
import { registerSlot, unregisterSlot } from "@/extensions/registry";
import { useCatalogStore } from "@/state/catalog-store";
import { DEFAULT_SETTINGS, updateSettings } from "@/state/settings-store";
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
  updateSettings({ language: "en" });
});

afterEach(() => {
  cleanup();
  updateSettings({ language: DEFAULT_SETTINGS.language });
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

describe("in the app's language", () => {
  /** The flag and label buttons: the stars are a group of their own. */
  const buttons = () => screen.getAllByRole("button").filter((b) => !b.closest("[role=group]"));
  const names = () => buttons().map((b) => b.getAttribute("aria-label"));
  const tooltips = () => buttons().map((b) => b.title);

  it("reads as it did in English", () => {
    open(photo());
    render(<PhotoMetadataControl />);
    expect(names()).toEqual(["Pick", "Reject", "Red label", "Yellow label", "Green label", "Blue label", "Purple label"]);
    expect(tooltips()).toEqual([
      "Flag as a pick",
      "Reject",
      "Red label",
      "Yellow label",
      "Green label",
      "Blue label",
      "Purple label",
    ]);
  });

  it("says in English what a click on a mark already set does", () => {
    open(photo({ flag: "pick", colorLabel: "red" }));
    const { rerender } = render(<PhotoMetadataControl />);
    expect(tooltips()).toContain("Picked: click to unflag");
    expect(tooltips()).toContain("Red label: click to take it off");
    act(() => open(photo({ flag: "reject" })));
    rerender(<PhotoMetadataControl />);
    expect(tooltips()).toContain("Rejected: click to unflag");
  });

  it("names the flags and the labels, and follows a change of language", () => {
    open(photo());
    render(<PhotoMetadataControl />);
    act(() => updateSettings({ language: "fr" }));
    expect(names()).toEqual([
      "Retenue",
      "Rejetée",
      "Étiquette : Rouge",
      "Étiquette : Jaune",
      "Étiquette : Vert",
      "Étiquette : Bleu",
      "Étiquette : Violet",
    ]);
    expect(tooltips().slice(0, 3)).toEqual(["Marquer comme retenue", "Marquer comme rejetée", "Étiquette : Rouge"]);
  });

  it("says what a click on a mark already set does", () => {
    updateSettings({ language: "de" });
    open(photo({ flag: "pick", colorLabel: "red" }));
    const { rerender } = render(<PhotoMetadataControl />);
    expect(tooltips()).toContain("Ausgewählt: Klicken entfernt die Markierung");
    expect(tooltips()).toContain("Farbetikett: Rot. Klicken zum Entfernen");
    act(() => open(photo({ flag: "reject" })));
    rerender(<PhotoMetadataControl />);
    expect(tooltips()).toContain("Abgelehnt: Klicken entfernt die Markierung");
  });

  it.each([
    ["fr", "1 mot-clé", "3 mots-clés"],
    ["de", "1 Stichwort", "3 Stichwörter"],
    ["zh-Hans", "1 个关键字", "3 个关键字"],
    ["zh-Hant", "1 個關鍵字", "3 個關鍵字"],
  ] as const)("counts the keywords in %s with that language's plural", (language, one, three) => {
    updateSettings({ language });
    open(photo({ keywords: ["beach"] }));
    const { rerender } = render(<PhotoMetadataControl />);
    expect(screen.getByRole("img", { name: one })).toBeTruthy();
    act(() => open(photo({ keywords: ["beach", "sunset", "family"] })));
    rerender(<PhotoMetadataControl />);
    expect(screen.getByRole("img", { name: three })).toBeTruthy();
  });
});
