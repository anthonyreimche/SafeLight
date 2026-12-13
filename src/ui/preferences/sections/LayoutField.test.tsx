// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Preferences ▸ Panel layout: a saved layout is gone for good once deleted, and
// its × sits beside the other row buttons, so deleting asks first.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useRegistry } from "@/extensions/registry";
import { useLayoutStore, useUserLayouts } from "@/extensions/dock";
import { textIn } from "@/i18n/i18n.test-support";
import { updateSettings } from "@/state/settings-store";
import { ConfirmDialogHost } from "@/ui/components/ConfirmDialog";
import { LayoutField } from "./LayoutField";

beforeEach(() => {
  useRegistry.setState({ layouts: {} });
  useUserLayouts.setState({
    layouts: { "user.a": { id: "user.a", name: "Culling", modules: {} } },
  });
});

afterEach(() => updateSettings({ language: "system" }));

function mount() {
  render(
    <>
      <LayoutField />
      <ConfirmDialogHost />
    </>,
  );
}

describe("deleting a saved layout", () => {
  it("asks first, and keeps the layout when cancelled", async () => {
    const user = userEvent.setup();
    mount();
    await user.click(screen.getByRole("button", { name: "Delete Culling" }));

    const ask = await screen.findByRole("dialog", { name: "Delete Culling" });
    await user.click(within(ask).getByRole("button", { name: "Cancel" }));
    expect(useUserLayouts.getState().layouts["user.a"]).toBeTruthy();
  });

  it("deletes once confirmed", async () => {
    const user = userEvent.setup();
    mount();
    await user.click(screen.getByRole("button", { name: "Delete Culling" }));

    const ask = await screen.findByRole("dialog", { name: "Delete Culling" });
    await user.click(within(ask).getByRole("button", { name: "Delete" }));
    expect(useUserLayouts.getState().layouts["user.a"]).toBeUndefined();
  });
});

describe("in another language", () => {
  it("names the list, its rows and the delete question in it", async () => {
    const user = userEvent.setup();
    mount();
    act(() => updateSettings({ language: "fr" }));
    expect(screen.getByText(textIn("fr", "prefs.interface.layout"))).toBeTruthy();
    expect(screen.getByText(textIn("fr", "prefs.interface.layout.custom"))).toBeTruthy();
    const name = textIn("fr", "prefs.interface.layout.deleteNamed", { name: "Culling" });
    await user.click(screen.getByRole("button", { name }));
    const ask = await screen.findByRole("dialog", { name });
    expect(
      within(ask).getByText(textIn("fr", "prefs.interface.layout.delete.message")),
    ).toBeTruthy();
    expect(within(ask).getByRole("button", { name: textIn("fr", "common.delete") })).toBeTruthy();
  });
});

// The layout in use is the list's selected row, so it takes the tint
// Preferences ▸ Interface ▸ Selected row picks, as every list does.
describe("the layout in use", () => {
  it("is tinted as a selected row, and no other is", () => {
    useLayoutStore.setState({ activeId: "user.a" });
    mount();
    const row = (name: string) =>
      screen.getByRole("button", { name: new RegExp(`^✓?\\s*${name}$`) }).parentElement as HTMLElement;
    expect(row("Culling").classList.contains("sl-row-selected")).toBe(true);
    expect(row("Custom").classList.contains("sl-row-selected")).toBe(false);
    expect(row("Culling").classList.contains("bg-surface-3")).toBe(false);
  });
});
