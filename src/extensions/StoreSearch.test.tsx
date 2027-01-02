// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The Extensions window's search sits in its title bar. Esc empties it before
// it closes the window, and a search doesn't outlive the window.

import { afterEach, describe, expect, it } from "vitest";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ExtensionsDialog, closeExtensions, openExtensions } from "@/ui/components/ExtensionsDialog";
import { popEscapeHandler } from "@/ui/escape-stack";
import { useExtStoreUI } from "./store-ui";

afterEach(() => {
  act(closeExtensions);
  useExtStoreUI.getState().goHome();
});

describe("the Extensions window's search", () => {
  const field = () => screen.queryByLabelText<HTMLInputElement>("Search official extensions");

  it("is ready to type in, and is emptied by Esc before the window closes", async () => {
    const user = userEvent.setup();
    act(openExtensions);
    render(<ExtensionsDialog />);
    expect(document.activeElement).toBe(field());
    await user.type(field()!, "core");
    act(() => void popEscapeHandler());
    expect(field()!.value).toBe("");
    act(() => void popEscapeHandler());
    expect(field()).toBeNull();
  });

  it("is cleared with its button, and starts empty the next time", async () => {
    const user = userEvent.setup();
    act(openExtensions);
    render(<ExtensionsDialog />);
    await user.type(field()!, "gra");
    await user.click(screen.getByRole("button", { name: "Clear search" }));
    expect(field()!.value).toBe("");
    await user.type(field()!, "gra");
    act(closeExtensions);
    act(openExtensions);
    expect(field()!.value).toBe("");
  });
});
