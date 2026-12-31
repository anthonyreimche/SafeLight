// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The space offline copies take can be had back from Preferences, whether or not
// the extension that made them is still installed.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const h = vi.hoisted(() => ({
  copies: { ids: [], count: 2, bytes: 80 * 1024 ** 2, elsewhere: { count: 1, bytes: 40 * 1024 ** 2 } },
  removed: 0,
}));
vi.mock("@/modules/library/offline-copies", () => ({
  offlineCopies: async () => h.copies,
  removeEveryOfflineCopy: async () => void h.removed++,
}));

import { OfflineCopiesField } from "./OfflineCopiesField";

beforeEach(() => {
  h.removed = 0;
});
afterEach(cleanup);

describe("OfflineCopiesField", () => {
  it("tells what every project's copies take, and removes them once confirmed", async () => {
    render(<OfflineCopiesField />);
    expect(await screen.findByText("3 copies, 120 MB")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    expect(h.removed).toBe(0);
    fireEvent.click(screen.getByRole("button", { name: "Confirm removal" }));

    await waitFor(() => expect(h.removed).toBe(1));
    await waitFor(() => expect(screen.queryByText(/copies,/)).toBeNull());
  });

  it("shows nothing when there are none", async () => {
    h.copies = { ids: [], count: 0, bytes: 0, elsewhere: { count: 0, bytes: 0 } };
    const { container } = render(<OfflineCopiesField />);
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(container.textContent).toBe("");
  });
});
