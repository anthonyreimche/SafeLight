// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A short word over the Develop canvas about the open photo, in the card core's
// own canvas notices wear: centred at the top of the canvas, one under another
// whoever renders them, with its buttons and a × to dismiss.

import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { CanvasNotice, CanvasNoticeStack } from "./CanvasNotice";

const card = (text: string) => screen.getByText(text).closest<HTMLElement>("[role]");

describe("CanvasNotice", () => {
  it("says its message as a status, or as an alert when asked", () => {
    render(
      <>
        <CanvasNotice>Rendered from a JPEG.</CanvasNotice>
        <CanvasNotice role="alert">Can't read the edits.</CanvasNotice>
      </>,
    );
    expect(screen.getByRole("status").textContent).toBe("Rendered from a JPEG.");
    expect(screen.getByRole("alert").textContent).toBe("Can't read the edits.");
  });

  it("wears core's notice card, which grows with Larger text", () => {
    render(<CanvasNotice>Rendered from a JPEG.</CanvasNotice>);
    expect(screen.getByRole("status").className.split(" ")).toEqual(
      expect.arrayContaining([
        "pointer-events-auto",
        "rounded",
        "border",
        "border-border",
        "bg-surface-2",
        "px-3",
        "py-1.5",
        "text-[11px]",
        "text-text-primary",
        "shadow-(--shadow-overlay)",
      ]),
    );
  });

  it("runs an action from its button, which carries its tooltip", () => {
    const run = vi.fn();
    render(<CanvasNotice actions={[{ label: "Turn on", run, title: "Turn Effects on" }]}>Effects is off.</CanvasNotice>);
    const button = screen.getByRole("button", { name: "Turn on" });
    expect(button.title).toBe("Turn Effects on");
    fireEvent.click(button);
    expect(run).toHaveBeenCalledOnce();
  });

  it("offers a × only when it can be dismissed", () => {
    const onDismiss = vi.fn();
    const { rerender } = render(<CanvasNotice>Rendered from a JPEG.</CanvasNotice>);
    expect(screen.queryByRole("button", { name: "Dismiss" })).toBeNull();
    rerender(<CanvasNotice onDismiss={onDismiss}>Rendered from a JPEG.</CanvasNotice>);
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(onDismiss).toHaveBeenCalledOnce();
  });

  it("stacks in the canvas's notices, one under another, wherever it is rendered", () => {
    render(
      <CanvasNoticeStack>
        <div data-testid="overlay" style={{ position: "absolute", inset: 0 }}>
          <CanvasNotice>First.</CanvasNotice>
        </div>
        <CanvasNotice>Second.</CanvasNotice>
      </CanvasNoticeStack>,
    );
    const stack = document.querySelector<HTMLElement>("[data-canvas-notices]");
    expect(stack?.className.split(" ")).toEqual(
      expect.arrayContaining(["pointer-events-none", "absolute", "inset-x-0", "top-3", "flex", "flex-col", "items-center"]),
    );
    expect(card("First.")?.parentElement).toBe(stack);
    expect(card("Second.")?.parentElement).toBe(stack);
    expect(screen.getByTestId("overlay").textContent).toBe("");
  });

  it("centres itself at the top of what it is rendered in when no canvas holds it", () => {
    const { container } = render(<CanvasNotice>Rendered from a JPEG.</CanvasNotice>);
    const place = card("Rendered from a JPEG.")?.parentElement;
    expect(place?.parentElement).toBe(container);
    expect(place?.className.split(" ")).toEqual(
      expect.arrayContaining(["pointer-events-none", "absolute", "inset-x-0", "top-3", "flex", "justify-center"]),
    );
  });

  it("keeps a press on it from the overlay that renders it", () => {
    const onPointerDown = vi.fn();
    const onMouseDown = vi.fn();
    render(
      <CanvasNoticeStack>
        <div onPointerDown={onPointerDown} onMouseDown={onMouseDown}>
          <CanvasNotice actions={[{ label: "Turn on", run: () => {} }]}>Effects is off.</CanvasNotice>
        </div>
      </CanvasNoticeStack>,
    );
    const button = screen.getByRole("button", { name: "Turn on" });
    fireEvent.pointerDown(button);
    fireEvent.mouseDown(button);
    expect(onPointerDown).not.toHaveBeenCalled();
    expect(onMouseDown).not.toHaveBeenCalled();
  });
});
