// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Ctrl+F6 moves the keyboard between the window's areas (#425).

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, renderHook, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useKeyboardShortcuts } from "@/hooks/use-keyboard-shortcuts";
import { focusNextArea } from "./focus-areas";

// jsdom lays nothing out, and only laid-out controls are tab stops.
beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, "getClientRects").mockImplementation(function (this: HTMLElement) {
    return (this.hidden ? [] : [{}]) as unknown as DOMRectList;
  });
});
afterEach(() => vi.restoreAllMocks());

const focused = () => document.activeElement?.textContent;

function mount() {
  render(
    <>
      <div data-focus-area="">
        <button>top</button>
      </div>
      <div data-focus-area="">
        <button hidden>folded</button>
        <button tabIndex={-1}>not a stop</button>
        <button>left one</button>
        <button>left two</button>
      </div>
      <div data-focus-area="">nothing to focus</div>
      <div data-focus-area="">
        <button>right</button>
      </div>
    </>,
  );
}

describe("focusNextArea", () => {
  it("goes through the areas in order and round again, past one with nothing to focus", () => {
    mount();
    const order = [1, 2, 3, 4].map(() => {
      focusNextArea(1);
      return focused();
    });
    expect(order).toEqual(["top", "left one", "right", "top"]);
  });

  it("goes the other way, from the last when nothing is focused", () => {
    mount();
    focusNextArea(-1);
    expect(focused()).toBe("right");
    focusNextArea(-1);
    expect(focused()).toBe("left one");
  });

  it("comes back to the control it left", () => {
    mount();
    screen.getByText("left two").focus();
    focusNextArea(1);
    focusNextArea(-1);
    expect(focused()).toBe("left two");
  });

  it("stays in a modal window", () => {
    mount();
    render(
      <div role="dialog" aria-modal="true">
        <button>inside</button>
      </div>,
    );
    screen.getByText("inside").focus();
    focusNextArea(1);
    expect(focused()).toBe("inside");
  });

  it("does nothing in a window without areas", () => {
    expect(() => focusNextArea(1)).not.toThrow();
  });
});

describe("the shortcuts", () => {
  it("are Ctrl+F6 and Ctrl+Shift+F6, from a text field too", async () => {
    mount();
    render(<input aria-label="name" />);
    renderHook(() => useKeyboardShortcuts());
    screen.getByLabelText("name").focus();
    await userEvent.keyboard("{Control>}{F6}{F6}{/Control}");
    expect(focused()).toBe("left one");
    await userEvent.keyboard("{Control>}{Shift>}{F6}{/Shift}{/Control}");
    expect(focused()).toBe("top");
  });
});
