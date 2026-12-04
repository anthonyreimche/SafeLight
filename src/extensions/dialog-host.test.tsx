// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// api.ui.openDialog: a dialogue opened from code with nowhere of its own to
// render, such as a grid menu item handed only photo ids.

import { afterEach, describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Dialog } from "@/ui/components/Dialog";
import { dropSubscriptions } from "./guard";
import { ExtensionDialogHost, openExtensionDialog, type DialogContentProps } from "./dialog-host";

function Assign({ close }: DialogContentProps) {
  return (
    <Dialog title="Assign profile" onClose={close} footer={<button onClick={close}>Done</button>}>
      <p>Pick a profile.</p>
    </Dialog>
  );
}

afterEach(() => {
  dropSubscriptions("acme.x");
});

describe("openDialog", () => {
  it("mounts the component in the window's dialogue host until it closes itself", async () => {
    render(<ExtensionDialogHost />);
    act(() => {
      openExtensionDialog("acme.x", Assign);
    });
    expect(screen.getByRole("dialog", { name: "Assign profile" })).toBeTruthy();
    await userEvent.setup().click(screen.getByRole("button", { name: "Done" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("hands back a function that closes it", () => {
    render(<ExtensionDialogHost />);
    let close!: () => void;
    act(() => {
      close = openExtensionDialog("acme.x", Assign);
    });
    act(() => close());
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(() => close()).not.toThrow();
  });

  it("stacks a second dialogue over the first", () => {
    function Second({ close }: DialogContentProps) {
      return (
        <Dialog title="Confirm profile" onClose={close}>
          <p>Sure?</p>
        </Dialog>
      );
    }
    render(<ExtensionDialogHost />);
    const closers: (() => void)[] = [];
    act(() => {
      closers.push(openExtensionDialog("acme.x", Assign), openExtensionDialog("acme.x", Second));
    });
    const dialogs = screen.getAllByRole("dialog");
    expect(dialogs).toHaveLength(2);
    expect(dialogs[1].textContent).toContain("Confirm profile");
    act(() => closers.forEach((close) => close()));
  });

  it("hands the component the same close it returns", () => {
    let handed: (() => void) | undefined;
    function Capture({ close }: DialogContentProps) {
      handed = close;
      return <Assign close={close} />;
    }
    render(<ExtensionDialogHost />);
    let close!: () => void;
    act(() => {
      close = openExtensionDialog("acme.x", Capture);
    });
    expect(handed).toBe(close);
    act(() => close());
  });

  it("is taken down when its extension stops", () => {
    render(<ExtensionDialogHost />);
    act(() => {
      openExtensionDialog("acme.x", Assign);
    });
    act(() => dropSubscriptions("acme.x"));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("contains a crash in a card the person can close", async () => {
    const warn = vi.spyOn(console, "error").mockImplementation(() => {});
    function Broken(): never {
      throw new Error("no profiles");
    }
    render(<ExtensionDialogHost />);
    act(() => {
      openExtensionDialog("acme.x", Broken);
    });
    const card = screen.getByRole("dialog");
    expect(card.textContent).toContain("no profiles");
    await userEvent.setup().click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    warn.mockRestore();
  });
});
