// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// In-app replacement for native window.confirm. Native confirm/alert suspend
// Electron's renderer and can desync window focus (keystrokes stop reaching
// inputs until refocus/restart — electron#31917), so callers await
// confirmDialog() and ConfirmDialogHost renders the card in-page. These tests
// pin the promise contract, keyboard/focus behaviour, and FIFO queueing.

import { describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { popEscapeHandler } from "@/ui/escape-stack";
import { suspendShortcuts } from "@/state/keybindings-store";
import { ConfirmDialogHost, alertDialog, choiceDialog, confirmDialog } from "./ConfirmDialog";

describe("confirmDialog", () => {
  it("resolves true when the confirm button is clicked", async () => {
    const user = userEvent.setup();
    render(<ConfirmDialogHost />);
    let decision!: Promise<boolean>;
    act(() => {
      decision = confirmDialog({
        title: "Unreviewed extension",
        message: "Install at your own risk.",
        confirmLabel: "Install anyway",
      });
    });
    const dialog = screen.getByRole("dialog", { name: "Unreviewed extension" });
    expect(dialog.textContent).toContain("Install at your own risk.");
    await user.click(screen.getByRole("button", { name: "Install anyway" }));
    await expect(decision).resolves.toBe(true);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("resolves false when the cancel button is clicked", async () => {
    const user = userEvent.setup();
    render(<ConfirmDialogHost />);
    let decision!: Promise<boolean>;
    act(() => {
      decision = confirmDialog({ title: "Reset edits", message: "Sure?" });
    });
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await expect(decision).resolves.toBe(false);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("caps its width against the backdrop so the UI-scale zoom can't push it off screen (#330)", async () => {
    const user = userEvent.setup();
    render(<ConfirmDialogHost />);
    act(() => {
      void confirmDialog({ title: "Reset edits", message: "Sure?" });
    });
    const box = screen.getByRole("dialog").className;
    expect(box).toContain("max-w-[90%]");
    expect(box).not.toMatch(/\d+v[hw]\]/);
    await user.click(screen.getByRole("button", { name: "Cancel" }));
  });

  it("resolves false when the backdrop is clicked", async () => {
    const user = userEvent.setup();
    render(<ConfirmDialogHost />);
    let decision!: Promise<boolean>;
    act(() => {
      decision = confirmDialog({ title: "Reset edits", message: "Sure?" });
    });
    const backdrop = screen.getByRole("dialog").parentElement as HTMLElement;
    await user.click(backdrop);
    await expect(decision).resolves.toBe(false);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("resolves false when the escape stack pops it", async () => {
    render(<ConfirmDialogHost />);
    let decision!: Promise<boolean>;
    act(() => {
      decision = confirmDialog({ title: "Reset edits", message: "Sure?" });
    });
    let consumed = false;
    act(() => {
      consumed = popEscapeHandler();
    });
    expect(consumed).toBe(true);
    await expect(decision).resolves.toBe(false);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("focuses the confirm button on open and restores focus on close", async () => {
    const user = userEvent.setup();
    render(
      <>
        <button type="button">outside</button>
        <ConfirmDialogHost />
      </>,
    );
    const outside = screen.getByRole("button", { name: "outside" });
    outside.focus();
    let decision!: Promise<boolean>;
    act(() => {
      decision = confirmDialog({ title: "Reset edits", message: "Sure?" });
    });
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "OK" }));
    await user.click(screen.getByRole("button", { name: "OK" }));
    await decision;
    expect(document.activeElement).toBe(outside);
  });

  it("focuses Cancel for a danger confirm, so Enter cancels", async () => {
    const user = userEvent.setup();
    render(<ConfirmDialogHost />);
    let decision!: Promise<boolean>;
    act(() => {
      decision = confirmDialog({
        title: "Delete from disk",
        message: "Move 1 photo to the Trash?",
        confirmLabel: "Move to Trash",
        variant: "danger",
      });
    });
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Cancel" }));
    await user.keyboard("{Enter}");
    await expect(decision).resolves.toBe(false);
  });

  it("describes the dialogue by its message", () => {
    render(<ConfirmDialogHost />);
    act(() => {
      void confirmDialog({ title: "Close project", message: "Photos are still being imported." });
    });
    expect(
      screen.getByRole("dialog", { name: "Close project" }).getAttribute("aria-describedby"),
    ).toBeTruthy();
    expect(screen.getByRole("dialog", { description: "Photos are still being imported." })).toBeTruthy();
    act(() => void popEscapeHandler());
  });

  it("keeps Tab inside the card", async () => {
    // jsdom has no layout, so every element reports zero client rects.
    const layout = vi
      .spyOn(Element.prototype, "getClientRects")
      .mockReturnValue([{} as DOMRect] as unknown as DOMRectList);
    const user = userEvent.setup();
    render(
      <>
        <button type="button">outside</button>
        <ConfirmDialogHost />
      </>,
    );
    let decision!: Promise<boolean>;
    act(() => {
      decision = confirmDialog({ title: "Reset edits", message: "Sure?" });
    });
    const ok = screen.getByRole("button", { name: "OK" });
    const cancel = screen.getByRole("button", { name: "Cancel" });
    expect(document.activeElement).toBe(ok);
    await user.tab();
    expect(document.activeElement).toBe(cancel);
    await user.tab();
    expect(document.activeElement).toBe(ok);
    await user.tab({ shift: true });
    expect(document.activeElement).toBe(cancel);
    await user.click(cancel);
    await decision;
    layout.mockRestore();
  });

  it("renders blank-line-separated message text as separate paragraphs", async () => {
    const user = userEvent.setup();
    render(<ConfirmDialogHost />);
    let decision!: Promise<boolean>;
    act(() => {
      decision = confirmDialog({
        title: "Before installing extensions",
        message: "Extensions are third-party code.\n\nInstall at your own risk.",
      });
    });
    screen.getByText("Extensions are third-party code.");
    screen.getByText("Install at your own risk.");
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await decision;
  });

  it("styles the confirm button by variant — red for danger, the app's primary fill otherwise", async () => {
    const user = userEvent.setup();
    render(<ConfirmDialogHost />);
    let danger!: Promise<boolean>;
    act(() => {
      danger = confirmDialog({
        title: "Delete from disk",
        message: "Move 3 photos to the Trash?",
        confirmLabel: "Move to Trash",
        variant: "danger",
      });
    });
    const dangerButton = screen.getByRole("button", { name: "Move to Trash" });
    expect(dangerButton.className).toContain("bg-danger");
    expect(dangerButton.className).toContain("text-on-danger");
    expect(dangerButton.className).not.toContain("text-white");
    expect(dangerButton.className).not.toContain("bg-slider-fill");
    await user.click(dangerButton);
    await danger;

    let plain!: Promise<boolean>;
    act(() => {
      plain = confirmDialog({ title: "Reset edits", message: "Sure?" });
    });
    expect(screen.getByRole("button", { name: "OK" }).className).toContain("bg-slider-fill");
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await plain;
  });

  it("keeps single-newline line structure within a message paragraph", async () => {
    const user = userEvent.setup();
    render(<ConfirmDialogHost />);
    let decision!: Promise<boolean>;
    act(() => {
      decision = confirmDialog({
        title: "Delete from disk",
        message: "Couldn't delete 2 files:\n• a.NEF — locked\n• b.NEF — busy",
      });
    });
    const paragraph = screen.getByText(/a\.NEF/);
    expect(paragraph.className).toContain("whitespace-pre-line");
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await decision;
  });

  // Rig finding (3.2.10): a long list made the card taller than the window,
  // with its button out of reach. The card is held to the window and its text
  // scrolls between a fixed title and fixed buttons.
  it("caps the card to the window and scrolls the text, keeping the buttons in view", async () => {
    const user = userEvent.setup();
    render(<ConfirmDialogHost />);
    let notice!: Promise<void>;
    act(() => {
      notice = alertDialog({ title: "Left out", message: Array.from({ length: 300 }, (_, i) => `Item ${i}`).join("\n") });
    });
    const card = screen.getByRole("alertdialog");
    expect(card.className).toContain("max-h-[90%]");
    expect(card.className).toContain("flex-col");
    const text = screen.getByText(/Item 0/).closest("[data-dialog-body]")!;
    expect(text.className).toContain("overflow-y-auto");
    expect(text.className).toContain("min-h-0");
    const ok = screen.getByRole("button", { name: "OK" });
    expect(text.contains(ok)).toBe(false);
    expect(ok.parentElement!.className).toContain("shrink-0");
    await user.click(ok);
    await notice;
  });

  it("queues concurrent requests, first in first out", async () => {
    const user = userEvent.setup();
    render(<ConfirmDialogHost />);
    let first!: Promise<boolean>;
    let second!: Promise<boolean>;
    act(() => {
      first = confirmDialog({ title: "First question", message: "A" });
      second = confirmDialog({ title: "Second question", message: "B" });
    });
    screen.getByRole("dialog", { name: "First question" });
    expect(screen.queryByRole("dialog", { name: "Second question" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "OK" }));
    await expect(first).resolves.toBe(true);
    screen.getByRole("dialog", { name: "Second question" });
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await expect(second).resolves.toBe(false);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("stays open when a press that began inside the card is released on the backdrop", async () => {
    render(<ConfirmDialogHost />);
    let decision!: Promise<boolean>;
    act(() => {
      decision = confirmDialog({ title: "Reset edits", message: "Sure?" });
    });
    const dialog = screen.getByRole("dialog");
    const backdrop = dialog.parentElement as HTMLElement;
    fireEvent.pointerDown(within(dialog).getByText("Sure?"));
    fireEvent.click(backdrop);
    expect(screen.getByRole("dialog")).toBeTruthy();

    fireEvent.pointerDown(backdrop);
    fireEvent.click(backdrop);
    await expect(decision).resolves.toBe(false);
  });

  it("closes on Escape from the card itself while app shortcuts are paused", async () => {
    const user = userEvent.setup();
    render(<ConfirmDialogHost />);
    const release = suspendShortcuts();
    let decision!: Promise<boolean>;
    act(() => {
      decision = confirmDialog({ title: "Reset edits", message: "Sure?" });
    });
    try {
      await user.keyboard("{Escape}");
      await expect(decision).resolves.toBe(false);
      expect(screen.queryByRole("dialog")).toBeNull();
    } finally {
      release();
    }
  });
});

describe("alertDialog", () => {
  it("shows one acknowledge button and resolves once it's clicked", async () => {
    const user = userEvent.setup();
    render(<ConfirmDialogHost />);
    let done = false;
    let notice!: Promise<void>;
    act(() => {
      notice = alertDialog({
        title: "Export data",
        message: "Wrote 3 sidecar files.",
      }).then(() => {
        done = true;
      });
    });
    const dialog = screen.getByRole("alertdialog", { name: "Export data" });
    expect(dialog.textContent).toContain("Wrote 3 sidecar files.");
    expect(within(dialog).queryByRole("button", { name: "Cancel" })).toBeNull();
    expect(within(dialog).getAllByRole("button")).toHaveLength(1);
    await user.click(within(dialog).getByRole("button", { name: "OK" }));
    await notice;
    expect(done).toBe(true);
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("resolves when dismissed by the escape stack", async () => {
    render(<ConfirmDialogHost />);
    let notice!: Promise<void>;
    act(() => {
      notice = alertDialog({ title: "Export data", message: "Done." });
    });
    let consumed = false;
    act(() => {
      consumed = popEscapeHandler();
    });
    expect(consumed).toBe(true);
    await expect(notice).resolves.toBeUndefined();
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("queues behind confirms in the same FIFO", async () => {
    const user = userEvent.setup();
    render(<ConfirmDialogHost />);
    let question!: Promise<boolean>;
    let notice!: Promise<void>;
    act(() => {
      question = confirmDialog({ title: "First question", message: "A" });
      notice = alertDialog({ title: "Heads up", message: "B" });
    });
    screen.getByRole("dialog", { name: "First question" });
    expect(screen.queryByRole("alertdialog")).toBeNull();
    await user.click(screen.getByRole("button", { name: "OK" }));
    await expect(question).resolves.toBe(true);
    screen.getByRole("alertdialog", { name: "Heads up" });
    await user.click(screen.getByRole("button", { name: "OK" }));
    await expect(notice).resolves.toBeUndefined();
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });
});

describe("choiceDialog", () => {
  const ask = () =>
    choiceDialog({
      title: "Two records for one file",
      message: "Which photo's edits should the file keep?",
      choices: [
        { value: "mine", label: "Keep a.ARW" },
        { value: "theirs", label: "Keep b.ARW" },
      ],
    });

  it("resolves with the value of the choice clicked", async () => {
    const user = userEvent.setup();
    render(<ConfirmDialogHost />);
    let answer!: Promise<string | null>;
    act(() => {
      answer = ask();
    });
    await user.click(screen.getByRole("button", { name: "Keep a.ARW" }));
    await expect(answer).resolves.toBe("mine");
  });

  it("offers each choice and Cancel, and resolves null when cancelled", async () => {
    const user = userEvent.setup();
    render(<ConfirmDialogHost />);
    let answer!: Promise<string | null>;
    act(() => {
      answer = ask();
    });
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getAllByRole("button").map((b) => b.textContent)).toEqual([
      "Cancel",
      "Keep a.ARW",
      "Keep b.ARW",
    ]);
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await expect(answer).resolves.toBeNull();
  });

  it("resolves null on Escape", async () => {
    render(<ConfirmDialogHost />);
    let answer!: Promise<string | null>;
    act(() => {
      answer = ask();
    });
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    await expect(answer).resolves.toBeNull();
  });

  it("keeps each button's label on one line, the row wrapping when the buttons don't fit", async () => {
    render(<ConfirmDialogHost />);
    let answer!: Promise<string | null>;
    act(() => {
      answer = choiceDialog({
        title: "Project open elsewhere",
        message: "It is open on another computer.",
        choices: [
          { value: "take", label: "Open anyway" },
          { value: "keep", label: "Keep a catalogue on this computer" },
        ],
      });
    });
    const buttons = within(screen.getByRole("dialog")).getAllByRole("button");

    for (const button of buttons) expect(button.className).toContain("whitespace-nowrap");
    expect(buttons[0].parentElement!.className).toMatch(/\bflex-wrap\b/);
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    await expect(answer).resolves.toBeNull();
  });

  it("widens the card for three buttons so they sit on one row", async () => {
    render(<ConfirmDialogHost />);
    let answer!: Promise<string | null>;
    act(() => {
      answer = choiceDialog({
        title: "Project open elsewhere",
        message: "It is open on another computer.",
        choices: [
          { value: "take", label: "Open anyway" },
          { value: "keep", label: "Keep a catalogue on this computer" },
        ],
      });
    });
    expect(screen.getByRole("dialog").className).toMatch(/\bw-\[460px\]/);
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    await expect(answer).resolves.toBeNull();
  });

  it("keeps the normal width for two buttons", async () => {
    render(<ConfirmDialogHost />);
    let answer!: Promise<string | null>;
    act(() => {
      answer = choiceDialog({
        title: "Project opened elsewhere",
        message: "It was opened somewhere else.",
        cancelLabel: "Close the project",
        choices: [{ value: "keep", label: "Keep a catalogue on this computer" }],
      });
    });
    expect(screen.getByRole("dialog").className).toMatch(/\bw-\[400px\]/);
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    await expect(answer).resolves.toBeNull();
  });
});

describe("a destructive choice", () => {
  it("is painted like confirmDialog's danger button, the others staying plain", async () => {
    render(<ConfirmDialogHost />);
    let answer!: Promise<string | null>;
    act(() => {
      answer = choiceDialog({
        title: "Forget faces?",
        message: "The faces found in these photos are forgotten.",
        choices: [
          { value: "faces", label: "Forget faces" },
          { value: "keywords", label: "Forget faces and their keywords", danger: true },
        ],
      });
    });
    expect(screen.getByRole("button", { name: "Forget faces and their keywords" }).className).toContain("bg-danger");
    expect(screen.getByRole("button", { name: "Forget faces" }).className).not.toContain("bg-danger");
    await userEvent.setup().click(screen.getByRole("button", { name: "Cancel" }));
    await expect(answer).resolves.toBeNull();
  });

  it("can be any of the choices", () => {
    render(<ConfirmDialogHost />);
    act(() => {
      void choiceDialog({
        title: "Delete?",
        message: "Which?",
        choices: [
          { value: "files", label: "Delete files", danger: true },
          { value: "records", label: "Remove from catalogue" },
        ],
      });
    });
    expect(screen.getByRole("button", { name: "Delete files" }).className).toContain("bg-danger");
    expect(screen.getByRole("button", { name: "Remove from catalogue" }).className).not.toContain("bg-danger");
  });
});
