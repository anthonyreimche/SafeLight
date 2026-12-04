// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The confirm-and-report flow around the app's most destructive action.
// Native confirm/alert suspend Electron's renderer and can desync window focus
// (electron#31917), so confirmAndDeleteFromDisk must run its confirmation and
// its failure report through the in-app dialogue — these tests pin that neither
// window.confirm nor window.alert is ever invoked. The seam is the privileged
// bridge (claimPrivileged → fs.trash), stubbed before its one-shot boot claim;
// pure trash mechanics (sidecars, copies, cache purge) stay in
// delete-from-disk.test.ts.

import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
  type MockInstance,
} from "vitest";
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { photo } from "@/catalog/stored-edit.fixtures";
import { useCatalogStore } from "@/state/catalog-store";
import { useProjectStore } from "@/project/project-store";
import { nativeHandlesFor } from "@/project/native-fs";
import { popEscapeHandler } from "@/ui/escape-stack";
import { ConfirmDialogHost } from "@/ui/components/ConfirmDialog";
import {
  confirmAndDeleteFromDisk,
  deletePhotosFromDisk,
  trashLabel,
} from "./delete-from-disk";

const trash = vi.fn(async (_p: string): Promise<void> => {});
const exists = vi.fn(async (_p: string): Promise<boolean> => false);
// privilegedFs() claims the bridge once per module registry, so the stub must
// exist before the first nativeFs() call and stay for the whole file.
vi.stubGlobal("safelightNative", {
  claimPrivileged: () => ({ fs: { trash, exists }, updates: null }),
});

const removePhotos = vi.fn(async (_ids: string[]): Promise<void> => {});
const refreshTree = vi.fn(async (): Promise<void> => {});
let confirmSpy: MockInstance<Window["confirm"]>;
let alertSpy: MockInstance<Window["alert"]>;

async function seedPhoto(id: string): Promise<void> {
  const { fileHandle } = nativeHandlesFor("D:/pics", [], `${id}.NEF`);
  useCatalogStore.setState({
    photos: [{ ...photo(id), fileSize: 25_000_000, fileHandle }],
    removePhotos,
  });
}

beforeEach(async () => {
  trash.mockClear().mockResolvedValue(undefined);
  exists.mockClear().mockResolvedValue(false);
  removePhotos.mockClear();
  refreshTree.mockClear();
  useProjectStore.setState({ refreshTree });
  await seedPhoto("a");
  // Answering "yes" keeps a legacy native path observable rather than crashing
  // on jsdom's unimplemented confirm — the assertion is that it never runs.
  confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(true);
  alertSpy = vi.spyOn(window, "alert").mockImplementation(() => {});
});

// A card left open by a failed spec would hold the in-flight guard for the
// rest of the file; closing it through the escape stack releases it.
afterEach(() => {
  for (let i = 0; i < 4; i++) act(() => void popEscapeHandler());
});

describe("confirmAndDeleteFromDisk", () => {
  it("confirms through the in-app danger dialogue, then trashes", async () => {
    const user = userEvent.setup();
    render(<ConfirmDialogHost />);
    let flow!: Promise<void>;
    act(() => {
      flow = confirmAndDeleteFromDisk(["a"]);
    });

    const dialog = await screen.findByRole("dialog", { name: "Delete from disk" });
    expect(dialog.textContent).toContain(
      `Move 1 photo to the ${trashLabel()}? It'll also be removed from the catalogue; the file can be restored from the ${trashLabel()}.`,
    );
    const confirmButton = within(dialog).getByRole("button", {
      name: `Move to ${trashLabel()}`,
    });
    expect(confirmButton.className).toContain("bg-danger");

    await user.click(confirmButton);
    await flow;
    expect(trash).toHaveBeenCalledWith("D:/pics/a.NEF");
    expect(removePhotos).toHaveBeenCalledWith(["a"]);
    expect(confirmSpy).not.toHaveBeenCalled();
    expect(alertSpy).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("cancelling leaves the files and the catalogue untouched", async () => {
    const user = userEvent.setup();
    render(<ConfirmDialogHost />);
    let flow!: Promise<void>;
    act(() => {
      flow = confirmAndDeleteFromDisk(["a"]);
    });

    await screen.findByRole("dialog", { name: "Delete from disk" });
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await flow;
    expect(trash).not.toHaveBeenCalled();
    expect(removePhotos).not.toHaveBeenCalled();
    expect(confirmSpy).not.toHaveBeenCalled();
  });

  it("words the confirmation for several photos in the plural", async () => {
    const user = userEvent.setup();
    render(<ConfirmDialogHost />);
    let flow!: Promise<unknown>;
    act(() => {
      flow = confirmAndDeleteFromDisk(["a", "b"]);
    });
    const dialog = await screen.findByRole("dialog", { name: "Delete from disk" });
    expect(dialog.textContent).toContain(
      `Move 2 photos to the ${trashLabel()}? They'll also be removed from the catalogue; the files can be restored from the ${trashLabel()}.`,
    );
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await flow;
  });

  it("opens one confirmation at a time and asks again once it's answered", async () => {
    const user = userEvent.setup();
    render(<ConfirmDialogHost />);
    let first!: Promise<void>;
    let second!: Promise<void>;
    act(() => {
      first = confirmAndDeleteFromDisk(["a"]);
      second = confirmAndDeleteFromDisk(["a"]);
    });

    await screen.findByRole("dialog", { name: "Delete from disk" });
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await first;
    // A queued second card would surface here.
    expect(screen.queryByRole("dialog")).toBeNull();
    await second;
    expect(trash).not.toHaveBeenCalled();

    let third!: Promise<void>;
    act(() => {
      third = confirmAndDeleteFromDisk(["a"]);
    });
    await screen.findByRole("dialog", { name: "Delete from disk" });
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await third;
  });

  it("resolves with what it did once it ran, and null when cancelled", async () => {
    const user = userEvent.setup();
    render(<ConfirmDialogHost />);
    let ran!: ReturnType<typeof confirmAndDeleteFromDisk>;
    act(() => {
      ran = confirmAndDeleteFromDisk(["a"]);
    });
    await user.click(
      await screen.findByRole("button", { name: `Move to ${trashLabel()}` }),
    );
    expect(await ran).toEqual({ deleted: 1, skippedCopies: 0, failed: [] });

    let cancelled!: ReturnType<typeof confirmAndDeleteFromDisk>;
    act(() => {
      cancelled = confirmAndDeleteFromDisk(["a"]);
    });
    await user.click(await screen.findByRole("button", { name: "Cancel" }));
    expect(await cancelled).toBeNull();
  });

  it("reports failures through the in-app alert, never window.alert", async () => {
    trash.mockRejectedValue(new Error("EBUSY: locked"));
    const user = userEvent.setup();
    render(<ConfirmDialogHost />);
    let flow!: Promise<void>;
    act(() => {
      flow = confirmAndDeleteFromDisk(["a"]);
    });

    await screen.findByRole("dialog", { name: "Delete from disk" });
    await user.click(
      screen.getByRole("button", { name: `Move to ${trashLabel()}` }),
    );

    const report = await screen.findByRole("alertdialog", {
      name: "Delete from disk",
    });
    expect(report.textContent).toContain("a.NEF");
    expect(report.textContent).toContain("a.NEF: the file is locked or not writable");
    expect(report.textContent).not.toContain("EBUSY");
    expect(report.textContent).toContain("This photo stays in the catalogue.");
    await user.click(within(report).getByRole("button", { name: "OK" }));
    await flow;
    expect(removePhotos).not.toHaveBeenCalled();
    expect(confirmSpy).not.toHaveBeenCalled();
    expect(alertSpy).not.toHaveBeenCalled();
  });
});

describe("deletePhotosFromDisk", () => {
  it("rescans the folder tree once so folder counts drop", async () => {
    await deletePhotosFromDisk(["a"]);
    expect(refreshTree).toHaveBeenCalledTimes(1);
    expect(refreshTree.mock.invocationCallOrder[0]).toBeGreaterThan(
      removePhotos.mock.invocationCallOrder[0],
    );
  });

  it("leaves the tree alone when no file was trashed", async () => {
    trash.mockRejectedValue(new Error("EBUSY: locked"));
    await deletePhotosFromDisk(["a"]);
    expect(refreshTree).not.toHaveBeenCalled();
  });
});
