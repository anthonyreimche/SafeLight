// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Preferences ▸ Previews: the open project's earlier catalogues, each with when and
// why it was saved, and the "Different folder" answers that can be taken back.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { textIn } from "@/i18n/i18n.test-support";
import { updateSettings } from "@/state/settings-store";
import type { RefusedCatalog } from "@/project/kept-match";
import type { SavedCopy } from "@/project/saved-catalogs";

const h = vi.hoisted(() => ({
  root: {} as object | null,
  list: vi.fn(),
  restore: vi.fn(async () => true),
  remove: vi.fn(async (_path: string) => {}),
  take: vi.fn(async () => true),
}));

vi.mock("@/project/native-fs", () => ({ nativeFs: () => ({ remove: h.remove }) }));
vi.mock("@/project/project-store", () => ({
  earlierCatalogues: h.list,
  restoreEarlierCatalogue: h.restore,
  takeKeptCatalogue: h.take,
  useProjectStore: (select: (state: object) => unknown) => select({ root: h.root }),
}));

const { EarlierCataloguesField } = await import("./EarlierCataloguesField");
const { DifferentFolderAnswers } = await import("./DifferentFolderAnswers");

const copy = (over: Partial<SavedCopy>): SavedCopy => ({
  path: "/sl/a.json",
  why: "restore",
  at: Date.UTC(2026, 11, 3, 12),
  bytes: 2048,
  hash: "",
  photos: 412,
  state: "ok",
  files: null,
  deletable: true,
  ...over,
});
const COPIES = [
  copy({ files: { dir: "/sl/before-restore", whole: false } }),
  copy({ path: "/sl/b.json", why: "session", photos: 1, deletable: false }),
  copy({ path: "/sl/c.json", why: "damaged", photos: null, state: "damaged" }),
  copy({ path: "/sl/d.json", why: "merge", photos: null, state: "tooNew" }),
];

const show = async () => {
  render(<EarlierCataloguesField />);
  fireEvent.click(screen.getByRole("button", { name: "Show them" }));
  await act(async () => {});
};
const row = (reason: string) => screen.getByText(reason).parentElement!.parentElement!;

beforeEach(() => {
  h.root = {};
  h.list.mockReset();
  h.list.mockResolvedValue(COPIES);
  h.restore.mockClear();
  h.remove.mockClear();
});
afterEach(() => updateSettings({ language: "system" }));

describe("This project's earlier catalogues", () => {
  it("reads nothing until asked, and shows nothing with no project open", () => {
    const { rerender } = render(<EarlierCataloguesField />);
    expect(h.list).not.toHaveBeenCalled();
    h.root = null;
    rerender(<EarlierCataloguesField />);
    expect(screen.queryByText("This project's earlier catalogues")).toBeNull();
  });

  it("says when and why each was saved, and how many photos it holds", async () => {
    await show();
    const saved = row("Before another was restored");
    expect(saved.textContent).toMatch(/Dec.* 3, 2026/);
    expect(saved.textContent).toContain("2.0 KB · 412 photos");
    expect(row("From an earlier session").textContent).toContain("1 photo");
  });

  it("restores one, and reads the list again", async () => {
    await show();
    fireEvent.click(within(row("From an earlier session")).getByRole("button", { name: "Restore…" }));
    await act(async () => {});
    expect(h.restore).toHaveBeenCalledWith(COPIES[1]);
    expect(h.list).toHaveBeenCalledTimes(2);
  });

  it("offers no restore of one that can't be used, and says why", async () => {
    await show();
    const damaged = row("Kept because it was damaged");
    expect(within(damaged).queryByRole("button", { name: "Restore…" })).toBeNull();
    expect(damaged.textContent).toContain("can't be restored");
    const newer = row("Before other edits were brought in");
    expect(within(newer).queryByRole("button", { name: "Restore…" })).toBeNull();
    expect(newer.textContent).toContain("newer version of Safelight");
  });

  it("deletes one only once confirmed, with the files saved with it", async () => {
    await show();
    const saved = row("Before another was restored");
    expect(within(row("From an earlier session")).queryByRole("button", { name: "Delete" })).toBeNull();
    fireEvent.click(within(saved).getByRole("button", { name: "Delete" }));
    expect(h.remove).not.toHaveBeenCalled();
    fireEvent.click(within(saved).getByRole("button", { name: "Confirm delete" }));
    await act(async () => {});
    expect(h.remove.mock.calls.map(([path]) => path)).toEqual(["/sl/before-restore", "/sl/a.json"]);
  });

  it("says why when one can't be deleted", async () => {
    h.remove.mockRejectedValue(new Error("EPERM: operation not permitted, rm"));
    await show();
    const saved = row("Kept because it was damaged");
    fireEvent.click(within(saved).getByRole("button", { name: "Delete" }));
    fireEvent.click(within(saved).getByRole("button", { name: "Confirm delete" }));
    await act(async () => {});
    screen.getByText("It wasn't deleted: the file is locked or not writable.");
    h.remove.mockResolvedValue(undefined);
  });

  it("says why when the list can't be read", async () => {
    h.list.mockRejectedValue(new Error("EIO: i/o error, scandir"));
    await show();
    screen.getByText("The list can't be read: the drive or network share is disconnected.");
  });

  it("speaks the language chosen", async () => {
    await show();
    act(() => updateSettings({ language: "de" }));
    screen.getByText(textIn("de", "prefs.previews.earlier"));
    expect(row(textIn("de", "prefs.previews.earlier.restore")).textContent).toContain("03.12.2026");
  });
});

describe("a Different folder answer", () => {
  const answer = (original: string | null): RefusedCatalog => ({
    kept: { dir: "/data/x", path: "D:/shoot", record: { identity: null, refused: [], splitAt: 0, seenAt: 0 } },
    here: null,
    original,
  });

  it("can be taken back", () => {
    const refused = answer(null);
    render(<DifferentFolderAnswers answers={[refused]} />);
    screen.getByText("You said this isn't the folder of the project last opened at D:/shoot");
    const button = screen.getByRole("button", { name: "It's the same folder…" });
    expect(button.title).toMatch(/ratings and edits this computer keeps/);
    fireEvent.click(button);
    expect(h.take).toHaveBeenCalledWith(refused);
  });

  it("stands while the original folder is connected, saying where", () => {
    render(<DifferentFolderAnswers answers={[answer("F:/shoot")]} />);
    const button = screen.getByRole<HTMLButtonElement>("button", { name: "It's the same folder…" });
    expect(button.disabled).toBe(true);
    expect(button.title).toContain("F:/shoot");
  });
});
