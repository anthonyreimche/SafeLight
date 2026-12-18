// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Discussion #294: Preferences ▸ Library ▸ Cropped photos picks how a cropped
// photo's thumbnail reads, and redraws the edited photos' previews at once.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { CatalogPhoto } from "@/catalog/types";

const refresh = vi.hoisted(() => vi.fn<(ids: readonly string[]) => void>());
vi.mock("@/state/edited-thumbnail", () => ({ refreshStoredThumbnails: refresh }));

import { useCatalogStore } from "@/state/catalog-store";
import { getSettings, updateSettings } from "@/state/settings-store";
import { PrefSearchContext } from "@/ui/preferences/fields";
import { preparePrefQuery } from "@/ui/preferences/search";
import { LibrarySection } from "./Library";
import { textIn } from "@/i18n/i18n.test-support";

const initial = useCatalogStore.getState();
const photo = (id: string, previewEdit?: string) =>
  ({ id, previewEdit, keywords: [] }) as unknown as CatalogPhoto;

beforeEach(() => {
  refresh.mockClear();
  updateSettings({ thumbnailCrop: "result" });
  useCatalogStore.setState({ photos: [photo("edited", "fp"), photo("untouched")] });
});

afterEach(() => {
  cleanup();
  useCatalogStore.setState(initial, true);
  updateSettings({ thumbnailCrop: "result", language: "system" });
});

describe("Cropped photos", () => {
  it("shows the crop's result by default", () => {
    render(<LibrarySection />);
    expect(screen.getByRole("radio", { name: "Show the crop" }).getAttribute("aria-checked")).toBe("true");
  });

  it("switches to the whole frame and redraws the previews of edited photos", () => {
    render(<LibrarySection />);
    fireEvent.click(screen.getByRole("radio", { name: "Show the whole frame" }));
    expect(getSettings().thumbnailCrop).toBe("frame");
    expect(refresh).toHaveBeenCalledWith(["edited"]);
  });

  it("redraws nothing when the choice is the one already made", () => {
    render(<LibrarySection />);
    fireEvent.click(screen.getByRole("radio", { name: "Show the crop" }));
    expect(refresh).not.toHaveBeenCalled();
  });

  it("is found by the Preferences search", () => {
    render(
      <PrefSearchContext.Provider value={{ query: preparePrefQuery("cropped"), context: null, onHit: null }}>
        <LibrarySection />
      </PrefSearchContext.Provider>,
    );
    screen.getByText("Cropped photos");
    expect(screen.queryByText("Default sort")).toBeNull();
  });
});

describe("Library in another language", () => {
  it("switches its settings to the language chosen", () => {
    render(<LibrarySection />);
    act(() => updateSettings({ language: "de" }));
    screen.getByRole("radio", { name: textIn("de", "prefs.library.cropped.frame") });
    screen.getByText(textIn("de", "prefs.library.sort"));
    screen.getByRole("switch", { name: textIn("de", "prefs.library.markEdited") });
  });
});

// #395: how many recently edited photos the Library's Recent scope keeps.
describe("Photos in Recent", () => {
  afterEach(() => updateSettings({ recentEditsLimit: 50 }));

  it("keeps 50 by default, and as many as it's set to", () => {
    render(<LibrarySection />);
    const slider = screen.getByRole("slider", { name: "Photos in Recent" }) as HTMLInputElement;
    expect(slider.value).toBe("50");
    fireEvent.change(slider, { target: { value: "120" } });
    expect(getSettings().recentEditsLimit).toBe(120);
  });
});
