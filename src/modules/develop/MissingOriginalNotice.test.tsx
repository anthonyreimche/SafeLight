// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Develop says when the open photo's original is missing, and offers Locate….

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

const locate = vi.hoisted(() => ({ run: vi.fn(async () => {}), can: true }));
vi.mock("@/project/locate-missing", () => ({
  locateMissingPhoto: locate.run,
  canLocate: () => locate.can,
}));

import { photo } from "@/catalog/stored-edit.fixtures";
import { useProjectStore } from "@/project/project-store";
import { useCatalogStore } from "@/state/catalog-store";
import { MissingOriginalNotice, resetDismissedMissingOriginals } from "./MissingOriginalNotice";

function open(over: Partial<ReturnType<typeof photo>> = {}) {
  useCatalogStore.setState({ photos: [{ ...photo("m"), relPath: "Day 1/DSC_1.NEF", ...over }], activePhotoId: "m" });
  return render(<MissingOriginalNotice />);
}

beforeEach(() => {
  locate.run.mockClear();
  locate.can = true;
  resetDismissedMissingOriginals();
});

afterEach(() => {
  cleanup();
  useCatalogStore.setState({ photos: [], activePhotoId: null });
  useProjectStore.setState({ folderAway: false });
});

describe("MissingOriginalNotice", () => {
  it("says where the open photo's original was, and locates it", () => {
    open({ missing: true });
    expect(screen.getByRole("status").textContent).toContain(
      "This photo's original is missing: Day 1/DSC_1.NEF wasn't found. Its edits are kept.",
    );
    fireEvent.click(screen.getByRole("button", { name: "Locate…" }));
    expect(locate.run).toHaveBeenCalledWith("m");
  });

  it("says nothing of a photo whose original is there", () => {
    const { container } = open();
    expect(container.textContent).toBe("");
  });

  it("says nothing of one photo while the project's whole folder is away", () => {
    useProjectStore.setState({ folderAway: true });
    const { container } = open({ missing: true });
    expect(container.textContent).toBe("");
  });

  it("offers no Locate… for a library source's photo", () => {
    locate.can = false;
    open({ missing: true });
    expect(screen.queryByRole("button", { name: "Locate…" })).toBeNull();
  });

  it("stays away for the session once dismissed", () => {
    const first = open({ missing: true });
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(first.container.textContent).toBe("");
  });
});
