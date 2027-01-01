// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Taking an extension's data out of saved versions: core asks first, whatever
// extension calls, and a no or an empty history changes nothing.

import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  bridge: {} as object | null,
  keep: vi.fn(async () => {}),
  versionsHolding: vi.fn(async () => 3),
  takeOutOfHistory: vi.fn(async () => 3),
  confirm: vi.fn(async (_options: { title: string; message: string; variant?: string }) => true),
}));
vi.mock("@/catalog/storage", () => ({ catalogStorage: () => ({ keepPhotoDataLocal: h.keep }) }));
vi.mock("./git-bridge", () => ({ gitBridge: () => h.bridge }));
vi.mock("./history", () => ({ history: h, refreshHistoryStatus: vi.fn() }));
vi.mock("@/ui/components/ConfirmDialog", () => ({ confirmDialog: h.confirm }));

import { removeLocalPhotoDataFromHistory } from "./local-data";

beforeEach(() => {
  h.bridge = {};
  vi.clearAllMocks();
});

describe("taking data out of saved versions", () => {
  it("asks, with how many versions, that it is for good and that shared copies stay", async () => {
    expect(await removeLocalPhotoDataFromHistory("people", "faces")).toEqual({ versions: 3, removed: true });
    expect(h.keep).toHaveBeenCalledBefore(h.versionsHolding);
    expect(h.keep).toHaveBeenCalledWith("people.faces");
    const asked = h.confirm.mock.calls[0][0];
    expect(asked.variant).toBe("danger");
    expect(asked.message).toContain("3 saved versions");
    expect(asked.message).toContain("can't be undone");
    expect(asked.message).toContain("can't be called back");
    expect(h.takeOutOfHistory).toHaveBeenCalledWith("people.faces");
  });

  it("changes nothing on a no", async () => {
    h.confirm.mockResolvedValueOnce(false);
    expect(await removeLocalPhotoDataFromHistory("people", "faces")).toEqual({ versions: 3, removed: false });
    expect(h.takeOutOfHistory).not.toHaveBeenCalled();
  });

  it("asks nothing when no version holds any, or there is no history here", async () => {
    h.versionsHolding.mockResolvedValueOnce(0);
    expect(await removeLocalPhotoDataFromHistory("people", "faces")).toEqual({ versions: 0, removed: false });
    h.bridge = null;
    expect(await removeLocalPhotoDataFromHistory("people", "faces")).toEqual({ versions: 0, removed: false });
    expect(h.confirm).not.toHaveBeenCalled();
  });
});
