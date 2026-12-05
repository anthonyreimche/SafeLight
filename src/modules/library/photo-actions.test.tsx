// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The photo right-click menu's "Update processing": it sits beside Paste settings
// and moves every targeted photo that is on the older processing, the whole
// selection when the clicked photo is part of it and just that photo otherwise.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const locate = vi.hoisted(() => ({ run: vi.fn(async () => {}), can: true }));
vi.mock("@/project/locate-missing", () => ({
  locateMissingPhoto: locate.run,
  canLocate: () => locate.can,
}));

// Edits announce themselves to sibling windows; not under test here.
vi.mock("@/state/broadcast", () => ({
  broadcast: () => {},
  onBroadcast: () => () => {},
  WINDOW_ID: "test-window",
}));

// The desktop's file access, which Show in folder and Delete from disk need.
const desktop = vi.hoisted(() => ({ on: false }));
vi.mock("@/project/native-fs", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/project/native-fs")>();
  const bridge = { trash: async () => [] } as unknown as ReturnType<typeof real.nativeFs>;
  return {
    ...real,
    nativeFs: () => (desktop.on ? bridge : real.nativeFs()),
    isNativeFS: () => desktop.on || real.isNativeFS(),
  };
});

const exportReport = vi.hoisted(() => vi.fn());
vi.mock("@/project/folder-ops", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/project/folder-ops")>();
  return { ...real, exportPhotoDataReport: exportReport.mockImplementation(real.exportPhotoDataReport) };
});

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { CALLBACK_FAILURE_LIMIT, useCallbackFailures } from "@/extensions/guard";
import userEvent from "@testing-library/user-event";
import { installMemoryStorage, photo, snapshot } from "@/catalog/stored-edit.fixtures";
import { setCatalogStorage } from "@/catalog/storage";
import { CURRENT_PROCESS_VERSION, LEGACY_PROCESS_VERSION } from "@/catalog/types";
import { useCatalogStore } from "@/state/catalog-store";
import { useUIStore } from "@/state/ui-store";
import { ConfirmDialogHost } from "@/ui/components/ConfirmDialog";
import { registerGridMenuItem, unregisterExtension } from "@/extensions/registry";
import { usePhotoActions } from "./photo-actions";

// A surface that lists photos: right-clicking its one cell targets `cell`.
function Surface({ cell }: { cell: string }) {
  const { onContextMenu, overlays } = usePhotoActions();
  return (
    <div>
      <button onContextMenu={(e) => onContextMenu(cell, e)}>cell</button>
      {overlays}
    </div>
  );
}

const olderEdit = (photoId: string) => ({
  photoId,
  currentIndex: 0,
  stack: [snapshot("Exposure", { exposure: 1, processVersion: LEGACY_PROCESS_VERSION })],
});

function openMenu(cell: string) {
  render(<Surface cell={cell} />);
  fireEvent.contextMenu(screen.getByText("cell"));
}

const menuLabels = () => screen.getAllByRole("menuitem").map((item) => item.textContent);

beforeEach(() => {
  useCatalogStore.setState({
    photos: ["a", "b", "c"].map((id) => photo(id)),
    selectedIds: new Set(["a", "b"]),
  });
});

afterEach(() => setCatalogStorage(null));

describe("photo menu: Update processing", () => {
  it("comes right after Paste settings", () => {
    openMenu("a");
    const labels = menuLabels();
    const paste = labels.findIndex((label) => label?.startsWith("Paste settings"));
    expect(paste).toBeGreaterThan(-1);
    expect(labels[paste + 1]).toBe("Update processing (2)");
  });

  it("updates every photo in the selection when the clicked one is part of it", async () => {
    const { written } = installMemoryStorage(olderEdit("a"), olderEdit("b"), olderEdit("c"));
    const user = userEvent.setup();
    openMenu("a");

    await user.click(screen.getByRole("menuitem", { name: "Update processing (2)" }));

    await waitFor(() => expect(written).toHaveLength(2));
    expect(written.map((state) => state.photoId).sort()).toEqual(["a", "b"]);
    for (const state of written) {
      const top = state.stack[state.currentIndex];
      expect(top.label).toBe("Update processing");
      expect(top.params.processVersion).toBe(CURRENT_PROCESS_VERSION);
    }
  });

  it("updates only the clicked photo when it is outside the selection", async () => {
    const { written } = installMemoryStorage(olderEdit("a"), olderEdit("b"), olderEdit("c"));
    const user = userEvent.setup();
    openMenu("c");

    await user.click(screen.getByRole("menuitem", { name: "Update processing" }));

    await waitFor(() => expect(written).toHaveLength(1));
    expect(written[0].photoId).toBe("c");
  });
});

describe("photo menu: right-clicking a photo outside the selection", () => {
  afterEach(() => useUIStore.setState({ activeModule: "library" }));

  it("selects just it in the Library", () => {
    useCatalogStore.setState({ activePhotoId: "a" });
    openMenu("c");
    expect(useCatalogStore.getState()).toMatchObject({ selectedIds: new Set(["c"]), activePhotoId: "c" });
    expect(menuLabels()).toContain("Update processing");
  });

  it("only opens the menu in Develop, leaving the open photo and the selection, and the menu acts on it", () => {
    useUIStore.setState({ activeModule: "develop" });
    useCatalogStore.setState({ activePhotoId: "a" });
    openMenu("c");
    expect(useCatalogStore.getState()).toMatchObject({ selectedIds: new Set(["a", "b"]), activePhotoId: "a" });
    expect(menuLabels()).toContain("Update processing");
    expect(menuLabels()).not.toContain("Update processing (2)");
  });
});

describe("photo menu: single-photo items with several photos selected", () => {
  it("stay enabled and act on the right-clicked photo", async () => {
    const user = userEvent.setup();
    openMenu("b");

    for (const name of ["Open in Develop", "Rename…", "Copy settings…"]) {
      expect((screen.getByRole("menuitem", { name }) as HTMLButtonElement).disabled).toBe(false);
    }
    await user.click(screen.getByRole("menuitem", { name: "Open in Develop" }));
    expect(useCatalogStore.getState().activePhotoId).toBe("b");
  });

  it("rename opens for the right-clicked photo", async () => {
    useCatalogStore.setState({
      photos: ["a", "b", "c"].map((id) => ({ ...photo(id), filename: `${id}-shot.NEF` })),
    });
    const user = userEvent.setup();
    openMenu("b");

    await user.click(screen.getByRole("menuitem", { name: "Rename…" }));

    expect((screen.getByRole("textbox", { name: "Rename photo" }) as HTMLInputElement).value).toBe("b-shot");
  });

  it("leave the multi-photo items on the whole selection", () => {
    openMenu("b");
    expect(menuLabels()).toContain("Update processing (2)");
  });
});

describe("photo actions: re-rendering", () => {
  it("a field update on another photo does not re-render the host", () => {
    let renders = 0;
    function Counted() {
      renders++;
      usePhotoActions();
      return null;
    }
    render(<Counted />);
    const before = renders;
    act(() => {
      useCatalogStore.setState({
        photos: useCatalogStore.getState().photos.map((p) => (p.id === "c" ? { ...p, rating: 4 } : p)),
      });
    });
    expect(renders).toBe(before);
  });
});

describe("photo actions: copy settings from the keyboard", () => {
  it("the shortcut's event opens the checklist for the named photo", async () => {
    const { written } = installMemoryStorage(olderEdit("a"));
    void written;
    render(<Surface cell="a" />);
    act(() => {
      window.dispatchEvent(new CustomEvent("sl-copy-settings", { detail: { id: "a" } }));
    });
    await screen.findByRole("dialog");
  });
});

describe("photo menu: extension items", () => {
  const boom = () => {
    throw new Error("broken extension");
  };
  afterEach(() => unregisterExtension("acme.broken"));

  it("survive an item whose label, enabled and onClick throw", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    registerGridMenuItem("acme.broken", { id: "acme.broken.item", label: boom, enabled: boom, onClick: boom });
    const user = userEvent.setup();
    openMenu("a");

    expect(menuLabels()).toContain("Update processing (2)");
    const item = screen.getByRole("menuitem", { name: "acme.broken.item" }) as HTMLButtonElement;
    expect(item.disabled).toBe(true);
    await user.click(item);
  });

  it("are switched off after repeated throws and listed against their extension", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const label = vi.fn(boom);
    registerGridMenuItem("acme.broken", { id: "acme.broken.item", label, onClick: () => {} });
    for (let i = 0; i <= CALLBACK_FAILURE_LIMIT; i++) {
      openMenu("a");
      cleanup();
    }
    expect(label).toHaveBeenCalledTimes(CALLBACK_FAILURE_LIMIT);
    expect(useCallbackFailures.getState()["acme.broken"]?.kind).toBe("grid menu item label");
  });

  it("run onClick without crashing when it throws", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    registerGridMenuItem("acme.broken", { id: "acme.broken.item", label: "Broken", onClick: boom });
    const user = userEvent.setup();
    openMenu("a");

    await user.click(screen.getByRole("menuitem", { name: "Broken" }));
    expect(screen.getByText("cell")).toBeTruthy();
  });
});

describe("photo menu: Remove", () => {
  it("says the files stay on disk while the photos and their edits leave the catalogue", async () => {
    const removePhotos = vi.fn(async (_ids: string[]): Promise<void> => {});
    useCatalogStore.setState({ removePhotos });
    const user = userEvent.setup();
    render(<ConfirmDialogHost />);
    openMenu("a");

    await user.click(screen.getByRole("menuitem", { name: "Remove (2)" }));

    const dialog = screen.getByRole("dialog", { name: "Remove from catalogue" });
    expect(dialog.textContent).toMatch(/original files on disk won't be deleted/);
    expect(dialog.textContent).toMatch(/edits, ratings and labels/);
    expect(dialog.textContent).not.toMatch(/reappear/);
    await user.click(screen.getByRole("button", { name: "Remove" }));
    expect(removePhotos).toHaveBeenCalledWith(["a", "b"]);
  });
});

describe("photo menu: Export data", () => {
  async function exportFromMenu() {
    const user = userEvent.setup();
    render(<ConfirmDialogHost />);
    openMenu("a");
    await user.click(screen.getByRole("menuitem", { name: "Export data… (2)" }));
    const text = (await screen.findByRole("alertdialog", { name: "Export data" })).textContent ?? "";
    await user.click(screen.getByRole("button", { name: "OK" }));
    return text;
  }

  it("says nothing was written when every sidecar failed", async () => {
    exportReport.mockResolvedValueOnce({ written: 0, failed: 2 });

    const text = await exportFromMenu();

    expect(exportReport).toHaveBeenCalledWith(["a", "b"]);
    expect(text).not.toMatch(/Wrote 0/);
    expect(text).toMatch(/Couldn't write/);
  });

  it("counts both the written and the failed sidecars", async () => {
    exportReport.mockResolvedValueOnce({ written: 1, failed: 1 });

    const text = await exportFromMenu();

    expect(text).toMatch(/Wrote 1 sidecar file /);
    expect(text).toMatch(/Couldn't write 1\./);
    expect(text).toMatch(/Move the photos with their sidecars/);
  });

  it("reports an export that throws instead of leaving it unhandled", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    exportReport.mockRejectedValueOnce(new Error("disk gone"));

    const text = await exportFromMenu();

    expect(text).toMatch(/Couldn't write/);
  });
});

describe("photo menu: Locate…", () => {
  beforeEach(() => {
    locate.run.mockClear();
    locate.can = true;
    useCatalogStore.setState({
      photos: [photo("a"), { ...photo("m"), missing: true }],
      selectedIds: new Set(["a", "m"]),
    });
  });

  it("leads the menu of a photo whose original is missing, and locates the clicked photo", async () => {
    openMenu("m");
    expect(menuLabels()[0]).toBe("Locate…");
    await userEvent.setup().click(screen.getByRole("menuitem", { name: "Locate…" }));
    expect(locate.run).toHaveBeenCalledWith("m");
  });

  it("isn't offered for a photo whose original is there", () => {
    openMenu("a");
    expect(menuLabels()).not.toContain("Locate…");
  });

  it("isn't offered for a library source's photo", () => {
    locate.can = false;
    openMenu("m");
    expect(menuLabels()).not.toContain("Locate…");
  });
});

describe("photo menu: a photo whose original is missing", () => {
  const ORIGINAL_GONE = "The original isn't available.";
  const item = (name: string | RegExp) => screen.getByRole("menuitem", { name }) as HTMLButtonElement;

  beforeEach(() => {
    desktop.on = true;
    locate.can = true;
    useCatalogStore.setState({
      photos: [photo("a"), { ...photo("m"), missing: true }, { ...photo("n"), missing: true }],
      selectedIds: new Set(["m"]),
    });
  });
  afterEach(() => {
    desktop.on = false;
    cleanup();
  });

  it("disables the actions on its file, saying why", () => {
    openMenu("m");
    for (const name of ["Rename…", "Show in folder", "Re-import", "Delete from disk…"]) {
      expect(item(name).disabled).toBe(true);
      expect(item(name).title).toBe(ORIGINAL_GONE);
    }
  });

  it("keeps Locate… and the catalogue's own actions", () => {
    openMenu("m");
    for (const name of ["Locate…", "Open in Develop", "Copy settings…", "Remove"]) expect(item(name).disabled).toBe(false);
  });

  it("disables them for a selection whose originals are all missing", () => {
    useCatalogStore.setState({ selectedIds: new Set(["m", "n"]) });
    openMenu("m");
    for (const name of ["Re-import (2)", "Delete from disk… (2)"]) {
      expect(item(name).disabled).toBe(true);
      expect(item(name).title).toBe("The originals aren't available.");
    }
  });

  it("acts only on the photos whose originals are there in a mixed selection", () => {
    useCatalogStore.setState({ selectedIds: new Set(["a", "m"]) });
    openMenu("a");
    expect(item("Rename…").disabled).toBe(false);
    expect(item("Re-import").disabled).toBe(false);
    expect(item("Delete from disk…").disabled).toBe(false);
    expect(item("Remove (2)").disabled).toBe(false);
  });

  it("leaves them enabled for a photo whose original is there", () => {
    useCatalogStore.setState({ selectedIds: new Set(["a"]) });
    openMenu("a");
    for (const name of ["Rename…", "Show in folder", "Re-import", "Delete from disk…"]) {
      expect(item(name).disabled).toBe(false);
      expect(item(name).title).toBe("");
    }
  });
});
