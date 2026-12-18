// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The canvas area core hands the Develop module: the surround behind the image
// (which the renderer reads its crop margin from) and, with no photo open, the
// module's own empty state inside it.

import { afterEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { useDevelopStore } from "@/state/develop-store";
import { regenerateEditedThumbnail } from "@/state/edited-thumbnail";
import { useCatalogStore } from "@/state/catalog-store";
import { catalogStorage, setCatalogStorage } from "@/catalog/storage";
import { installMemoryStorage, photo } from "@/catalog/stored-edit.fixtures";
import { registerSlot, unregisterExtension } from "@/extensions/registry";
import { CanvasNotice } from "@/ui/components/CanvasNotice";
import { DevelopStage } from "./DevelopStage";

vi.mock("./DevelopCanvas", async () => {
  const { Slot } = await import("@/extensions/Slot");
  return {
    DevelopCanvas: () => (
      <div data-testid="canvas">
        <Slot name="develop-canvas-overlay" />
      </div>
    ),
  };
});
vi.mock("@/state/edited-thumbnail", () => ({ regenerateEditedThumbnail: vi.fn() }));

const INITIAL = useDevelopStore.getState();

afterEach(() => {
  useDevelopStore.setState(INITIAL, true);
  useCatalogStore.setState({ photos: [], activePhotoId: null });
  setCatalogStorage(null);
});

const surround = () => document.querySelector<HTMLElement>("[data-canvas-surround]");

function noticeCardClass() {
  const probe = document.createElement("div");
  const { unmount } = render(<CanvasNotice>probe</CanvasNotice>, { container: probe });
  const cls = probe.querySelector("[role=status]")?.className;
  unmount();
  return cls;
}

describe("DevelopStage", () => {
  it("shows the module's empty state in the surround when no photo is open", () => {
    render(<DevelopStage zoom={null} onZoomChange={() => {}} empty={<p>No photo selected</p>} />);
    expect(surround()?.contains(screen.getByText("No photo selected"))).toBe(true);
  });

  it("follows the theme's surround at full opacity, and the ISO middle grey under colour assessment", () => {
    render(<DevelopStage zoom={null} onZoomChange={() => {}} />);
    // A translucent theme surface (a window-material theme) must not let the
    // desktop through behind the image.
    expect(surround()?.style.background).toBe(
      "rgb(from var(--color-canvas-surround, var(--color-surface-0)) r g b / 1)",
    );

    act(() => useDevelopStore.setState({ colorAssessment: true }));
    expect(surround()?.style.background).toBe("rgb(102, 102, 102)");
  });

  describe("beside the canvas", () => {
    afterEach(() => unregisterExtension("acme.beside"));

    const besidePane = () =>
      registerSlot("acme.beside", {
        id: "acme.beside.pane",
        slot: "develop-canvas-beside",
        component: () => <div data-testid="pane" />,
      });

    it("draws a develop-canvas-beside contribution in the surround, before the canvas, which takes the rest", () => {
      installMemoryStorage();
      useCatalogStore.setState({ photos: [photo("A")], activePhotoId: "A" });
      besidePane();
      render(<DevelopStage zoom={null} onZoomChange={() => {}} />);

      const pane = screen.getByTestId("pane");
      const canvas = screen.getByTestId("canvas");
      const split = document.querySelector<HTMLElement>("[data-canvas-split]");
      expect(pane.parentElement).toBe(split);
      expect(surround()?.contains(split)).toBe(true);
      expect(pane.compareDocumentPosition(canvas) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      // The canvas shrinks to what the pane leaves, so its frame measures the rest.
      const area = canvas.closest<HTMLElement>("[data-canvas-area]");
      expect(area?.parentElement).toBe(split);
      expect(area?.className.split(" ")).toEqual(expect.arrayContaining(["relative", "flex-1", "min-w-0", "min-h-0"]));
    });

    it("draws nothing beside the canvas while no photo is open", () => {
      besidePane();
      render(<DevelopStage zoom={null} onZoomChange={() => {}} empty={<p>No photo selected</p>} />);
      expect(screen.getByText("No photo selected")).toBeTruthy();
      expect(screen.queryByTestId("pane")).toBeNull();
    });
  });

  // A stand-in of the Recent scope opens its folder first (project/recent-edits-watch).
  it("opens no edit for another folder's photo shown in the Recent scope", async () => {
    installMemoryStorage();
    const loadEdit = vi.spyOn(useDevelopStore.getState(), "loadEdit");
    useDevelopStore.setState({ loadEdit });
    useCatalogStore.setState({ photos: [], activePhotoId: "recent:D%3A%2FHome%0Aa" });

    render(<DevelopStage zoom={null} onZoomChange={() => {}} empty={<p>No photo selected</p>} />);

    expect(loadEdit).not.toHaveBeenCalled();
    expect(screen.getByText("No photo selected")).toBeTruthy();
  });

  it("says so, and offers another try, when the open photo's edits can't be read", async () => {
    installMemoryStorage();
    const base = catalogStorage();
    let failing = true;
    setCatalogStorage({
      ...base,
      getEditState: async (id) => {
        if (failing) throw new Error("EBUSY: resource busy or locked, open 'D:/Shoot/.safelight/edits/A.json'");
        return base.getEditState(id);
      },
    });
    useCatalogStore.setState({ photos: [photo("A")], activePhotoId: "A" });

    render(<DevelopStage zoom={null} onZoomChange={() => {}} />);

    expect((await screen.findByRole("alert")).textContent).toContain(
      "Can't open this photo's saved edits (the file is locked or can't be read). Changes to " +
        "it won't be saved until it opens.",
    );
    expect(screen.getByRole("alert").textContent).not.toMatch(/EBUSY|Shoot/);
    expect(screen.getByRole("alert").className).toBe(noticeCardClass());

    failing = false;
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await vi.waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
    expect(useDevelopStore.getState().history).toHaveLength(1);
  });

  it("stacks a canvas notice from an overlay at the top of the surround, out of the canvas", () => {
    installMemoryStorage();
    useCatalogStore.setState({ photos: [photo("A")], activePhotoId: "A" });
    registerSlot("acme.notice", {
      id: "acme.notice.rendition",
      slot: "develop-canvas-overlay",
      component: () => <CanvasNotice>Rendered from a JPEG.</CanvasNotice>,
    });
    try {
      render(<DevelopStage zoom={null} onZoomChange={() => {}} />);
      const stack = surround()?.querySelector<HTMLElement>("[data-canvas-notices]");
      expect(stack?.parentElement).toBe(surround());
      expect(screen.getByRole("status").parentElement).toBe(stack);
      expect(screen.getByTestId("canvas").textContent).toBe("");
    } finally {
      unregisterExtension("acme.notice");
    }
  });

  describe("returning to the open photo", () => {
    function countingStorage() {
      installMemoryStorage();
      const base = catalogStorage();
      const reads: string[] = [];
      setCatalogStorage({
        ...base,
        getEditState: async (id) => {
          reads.push(id);
          return base.getEditState(id);
        },
      });
      return reads;
    }
    const stage = <DevelopStage zoom={null} onZoomChange={() => {}} />;

    it("doesn't read the edit again, and keeps the params it holds", async () => {
      const reads = countingStorage();
      useCatalogStore.setState({ photos: [photo("A")], activePhotoId: "A" });
      const first = render(stage);
      await vi.waitFor(() => expect(useDevelopStore.getState().photoId).toBe("A"));
      const held = useDevelopStore.getState().params;
      first.unmount();

      render(stage);
      await act(async () => {});

      expect(reads).toEqual(["A"]);
      expect(useDevelopStore.getState().params).toBe(held);
    });

    it("keeps a change not yet committed", async () => {
      countingStorage();
      useCatalogStore.setState({ photos: [photo("A")], activePhotoId: "A" });
      const first = render(stage);
      await vi.waitFor(() => expect(useDevelopStore.getState().photoId).toBe("A"));
      act(() => useDevelopStore.getState().setParam("exposure", 1.5));
      first.unmount();

      render(stage);
      await act(async () => {});

      expect(useDevelopStore.getState().params.exposure).toBe(1.5);
    });

    it("reads again when the photo's as-shot temperature has changed", async () => {
      const reads = countingStorage();
      useCatalogStore.setState({ photos: [photo("A")], activePhotoId: "A" });
      const first = render(stage);
      await vi.waitFor(() => expect(useDevelopStore.getState().photoId).toBe("A"));
      first.unmount();

      const learned = photo("A");
      learned.exif = { colorTemperature: 5200 };
      useCatalogStore.setState({ photos: [learned] });
      render(stage);

      await vi.waitFor(() => expect(useDevelopStore.getState().asShotTemperature).toBe(5200));
      expect(reads).toEqual(["A", "A"]);
    });

    it("reads again after a failed read", async () => {
      const reads = countingStorage();
      useCatalogStore.setState({ photos: [photo("A")], activePhotoId: "A" });
      const first = render(stage);
      await vi.waitFor(() => expect(useDevelopStore.getState().photoId).toBe("A"));
      first.unmount();
      act(() => useDevelopStore.setState({ editError: "locked" }));

      render(stage);

      await vi.waitFor(() => expect(reads).toEqual(["A", "A"]));
    });

    it("draws the thumbnail still waiting for quiet as Develop is left", async () => {
      countingStorage();
      vi.mocked(regenerateEditedThumbnail).mockClear();
      useCatalogStore.setState({ photos: [photo("A")], activePhotoId: "A" });
      const open = render(stage);
      await vi.waitFor(() => expect(useDevelopStore.getState().photoId).toBe("A"));
      act(() => useDevelopStore.getState().setParam("temperature", 5000));
      await act(() => useDevelopStore.getState().commitEdit("Edit"));
      expect(regenerateEditedThumbnail).not.toHaveBeenCalled();

      open.unmount();

      expect(regenerateEditedThumbnail).toHaveBeenCalledTimes(1);
    });

    it("still reads a different photo", async () => {
      const reads = countingStorage();
      useCatalogStore.setState({ photos: [photo("A"), photo("B")], activePhotoId: "A" });
      render(stage);
      await vi.waitFor(() => expect(useDevelopStore.getState().photoId).toBe("A"));

      act(() => useCatalogStore.setState({ activePhotoId: "B" }));

      await vi.waitFor(() => expect(useDevelopStore.getState().photoId).toBe("B"));
      expect(reads).toEqual(["A", "B"]);
    });
  });
});
