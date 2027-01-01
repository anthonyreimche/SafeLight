// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A window that loads again in the middle of an export says that it stopped, and
// where. Loading again is a fresh copy of the modules on the same session storage.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

// Loaded ahead of the tests, so the first doesn't time what reading it in takes.
await import("./UnfinishedExportNotice");

const load = async () => {
  vi.resetModules();
  const [{ noteExport }, { UnfinishedExportNotice }] = await Promise.all([
    import("@/modules/export/unfinished-export"),
    import("./UnfinishedExportNotice"),
  ]);
  return { noteExport, UnfinishedExportNotice };
};

const shown = async () => {
  const { UnfinishedExportNotice } = await load();
  render(<UnfinishedExportNotice />);
  return screen.queryByRole("alert")?.textContent ?? null;
};

beforeEach(() => {
  sessionStorage.clear();
  window.history.replaceState({}, "", "/");
});
afterEach(cleanup);

describe("UnfinishedExportNotice", () => {
  it("says where an export was when the window loaded again", async () => {
    const { noteExport } = await load();
    noteExport().at({ filename: "scan.tif", at: 3, total: 8 });

    expect(await shown()).toContain("The export stopped at scan.tif, photo 3 of 8, because Safelight had to reload.");
  });

  it("names a photo exported alone without its place", async () => {
    const { noteExport } = await load();
    noteExport().at({ filename: "scan.tif", at: 1, total: 1 });

    expect(await shown()).toContain("The export stopped at scan.tif, because");
  });

  it("says nothing after an export that finished", async () => {
    const { noteExport } = await load();
    const run = noteExport();
    run.at({ filename: "scan.tif", at: 1, total: 1 });
    run.end();

    expect(await shown()).toBeNull();
  });

  it("still says so when only one of two exports finished", async () => {
    const { noteExport } = await load();
    const first = noteExport();
    noteExport().at({ filename: "b.tif", at: 1, total: 2 });
    first.end();

    expect(await shown()).toContain("b.tif");
  });

  it("says so for an export that failed a moment before the window loaded again, and not later", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      const { noteExport } = await load();
      const run = noteExport();
      run.at({ filename: "scan.tif", at: 1, total: 1 });
      run.end({ failed: true });
      expect(await shown()).toContain("The export stopped at scan.tif");
      cleanup();
      vi.advanceTimersByTime(60_000);
      expect(await shown()).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("names the export's photo, not one an export processor renders during it", async () => {
    const { noteExport } = await load();
    noteExport().at({ filename: "a.tif", at: 2, total: 9 });
    const inner = noteExport();
    inner.at({ filename: "a.tif", at: 1, total: 1 });
    expect(await shown()).toContain("a.tif, photo 2 of 9");
    cleanup();
    inner.end();
    expect(await shown()).toContain("a.tif, photo 2 of 9");
  });

  it("goes when dismissed, and stays away", async () => {
    const { noteExport } = await load();
    noteExport().at({ filename: "scan.tif", at: 1, total: 1 });
    await shown();
    await userEvent.click(screen.getByRole("button", { name: "Dismiss" }));

    expect(screen.queryByRole("alert")).toBeNull();
    cleanup();
    expect(await shown()).toBeNull();
  });

  it("shows only in the main window", async () => {
    const { noteExport } = await load();
    noteExport().at({ filename: "scan.tif", at: 1, total: 1 });
    window.history.replaceState({}, "", "/?detached=library");

    expect(await shown()).toBeNull();
  });
});
