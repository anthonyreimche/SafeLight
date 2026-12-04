// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A small card of controls opened from a button: the menu surface, placed
// against its anchor and kept inside the window, closed by Esc or a press
// outside it and its anchor, but not by a press in a menu opened from inside it.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useRef, useState, type ReactNode } from "react";
import { Popover, type PopoverPlacement } from "./Popover";
import { Select } from "./Select";
import { MENU_SURFACE } from "@/ui/floating";
import { popEscapeHandler } from "@/ui/escape-stack";
import { updateSettings } from "@/state/settings-store";

const CARD_W = 240;
const CARD_H = 100;

function rect(left: number, top: number, width: number, height: number): DOMRect {
  return {
    left,
    top,
    width,
    height,
    right: left + width,
    bottom: top + height,
    x: left,
    y: top,
    toJSON: () => ({}),
  };
}

let anchorRect = rect(100, 300, 80, 20);

beforeEach(() => {
  anchorRect = rect(100, 300, 80, 20);
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockImplementation(function (this: HTMLElement) {
    return this.getAttribute("role") === "dialog" ? Number.parseFloat(this.style.width) || CARD_W : 0;
  });
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(function (this: HTMLElement) {
    return this.getAttribute("role") === "dialog" ? CARD_H : 0;
  });
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
    return this.dataset.anchor !== undefined ? anchorRect : rect(0, 0, 0, 0);
  });
  Object.defineProperty(window, "innerWidth", { configurable: true, value: 800 });
  Object.defineProperty(window, "innerHeight", { configurable: true, value: 600 });
});

afterEach(() => {
  vi.restoreAllMocks();
  updateSettings({ uiScale: 1 });
});

function Anchored(props: {
  placement?: PopoverPlacement;
  width?: number;
  onClose?: () => void;
  children?: ReactNode;
}) {
  const anchor = useRef<HTMLButtonElement>(null);
  return (
    <div>
      <button ref={anchor} data-anchor="">
        Options
      </button>
      <Popover
        open
        onClose={props.onClose ?? (() => {})}
        ariaLabel="Focus mask options"
        anchor={anchor}
        placement={props.placement}
        width={props.width}
      >
        {props.children ?? <button>Inside</button>}
      </Popover>
      <button>Elsewhere</button>
    </div>
  );
}

const card = () => screen.getByRole("dialog", { name: "Focus mask options" });

describe("Popover", () => {
  it("renders nothing while closed", () => {
    render(
      <Popover open={false} onClose={() => {}} ariaLabel="Options">
        <button>Inside</button>
      </Popover>,
    );
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("is a named, non-modal card on the menu surface, portalled out of its panel", () => {
    const { container } = render(<Anchored />);
    const el = card();
    expect(MENU_SURFACE.split(" ").every((c) => el.classList.contains(c))).toBe(true);
    expect(el.classList.contains("sl-enter-fade")).toBe(true);
    expect(el.getAttribute("aria-modal")).toBeNull();
    expect(container.contains(el)).toBe(false);
    expect(document.body.contains(el)).toBe(true);
  });

  it("is 240px wide unless given a width", () => {
    const { unmount } = render(<Anchored />);
    expect(card().style.width).toBe("240px");
    unmount();
    render(<Anchored width={300} />);
    expect(card().style.width).toBe("300px");
  });

  describe("placement", () => {
    const at = () => ({ left: card().style.left, top: card().style.top });

    it("opens below the anchor, at its start, by default", () => {
      render(<Anchored />);
      expect(at()).toEqual({ left: "100px", top: "326px" });
      expect(card().dataset.side).toBe("bottom");
    });

    it("opens above the anchor, at its end, for top-end", () => {
      anchorRect = rect(500, 300, 80, 20);
      render(<Anchored placement="top-end" />);
      expect(at()).toEqual({ left: `${580 - CARD_W}px`, top: `${300 - 6 - CARD_H}px` });
      expect(card().dataset.side).toBe("top");
    });

    it("flips to the other side when there's no room on its own", () => {
      anchorRect = rect(100, 20, 80, 20);
      render(<Anchored placement="top-start" />);
      expect(at()).toEqual({ left: "100px", top: "46px" });
      expect(card().dataset.side).toBe("bottom");
    });

    it("stays inside the window's left and right edges", () => {
      anchorRect = rect(700, 300, 80, 20);
      const { unmount } = render(<Anchored placement="bottom-start" />);
      expect(at().left).toBe(`${800 - 8 - CARD_W}px`);
      unmount();
      anchorRect = rect(10, 300, 40, 20);
      render(<Anchored placement="bottom-end" />);
      expect(at().left).toBe("8px");
    });

    it("places in layout pixels under the Interface scale", () => {
      updateSettings({ uiScale: 2 });
      anchorRect = rect(200, 200, 160, 40);
      render(<Anchored />);
      expect(at()).toEqual({ left: "100px", top: "126px" });
    });

    it("without an anchor, places against the element it is rendered in", () => {
      render(
        <div data-anchor="">
          <button>Options</button>
          <Popover open onClose={() => {}} ariaLabel="Focus mask options" placement="top-start">
            <button>Inside</button>
          </Popover>
        </div>,
      );
      expect(at()).toEqual({ left: "100px", top: `${300 - 6 - CARD_H}px` });
    });
  });

  describe("closing", () => {
    it("closes on a press outside the card and its anchor", () => {
      const onClose = vi.fn();
      render(<Anchored onClose={onClose} />);
      fireEvent.pointerDown(screen.getByRole("button", { name: "Elsewhere" }));
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    it("stays open on a press inside the card or on its anchor, so the trigger can toggle it", () => {
      const onClose = vi.fn();
      render(<Anchored onClose={onClose} />);
      fireEvent.pointerDown(screen.getByRole("button", { name: "Inside" }));
      fireEvent.pointerDown(screen.getByRole("button", { name: "Options" }));
      expect(onClose).not.toHaveBeenCalled();
    });

    it("without an anchor, a press in the element it is rendered in leaves it open", () => {
      const onClose = vi.fn();
      render(
        <div>
          <div>
            <button>Options</button>
            <Popover open onClose={onClose} ariaLabel="Options">
              <button>Inside</button>
            </Popover>
          </div>
          <button>Elsewhere</button>
        </div>,
      );
      fireEvent.pointerDown(screen.getByRole("button", { name: "Options" }));
      expect(onClose).not.toHaveBeenCalled();
      fireEvent.pointerDown(screen.getByRole("button", { name: "Elsewhere" }));
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    it("stays open while a Select inside it is used, though its list is portalled elsewhere", async () => {
      const onClose = vi.fn();
      const onChange = vi.fn();
      const user = userEvent.setup();
      render(
        <Anchored onClose={onClose}>
          <Select
            value="red"
            ariaLabel="Colour"
            onChange={onChange}
            options={[
              { value: "red", label: "Red" },
              { value: "green", label: "Green" },
            ]}
          />
        </Anchored>,
      );
      await user.click(screen.getByRole("combobox", { name: "Colour" }));
      await user.click(screen.getByRole("option", { name: "Green" }));
      expect(onChange).toHaveBeenCalledWith("green");
      expect(onClose).not.toHaveBeenCalled();
    });

    it("closes on an outside press another element stops", () => {
      const onClose = vi.fn();
      render(<Anchored onClose={onClose} />);
      const other = screen.getByRole("button", { name: "Elsewhere" });
      other.addEventListener("pointerdown", (e) => e.stopPropagation());
      fireEvent.pointerDown(other);
      fireEvent.pointerUp(other);
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    it("closes on Escape and hands focus back to what opened it", () => {
      function Toggle() {
        const [open, setOpen] = useState(false);
        const anchor = useRef<HTMLButtonElement>(null);
        return (
          <>
            <button ref={anchor} onClick={() => setOpen((o) => !o)}>
              Options
            </button>
            <Popover open={open} onClose={() => setOpen(false)} ariaLabel="Options" anchor={anchor}>
              <button>Inside</button>
            </Popover>
          </>
        );
      }
      render(<Toggle />);
      const trigger = screen.getByRole("button", { name: "Options" });
      trigger.focus();
      fireEvent.click(trigger);
      expect(screen.getByRole("dialog").contains(document.activeElement)).toBe(true);
      act(() => {
        expect(popEscapeHandler()).toBe(true);
      });
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(document.activeElement).toBe(trigger);
    });

    it("hands focus back to what opened it when a control inside took focus as it opened", () => {
      function Toggle() {
        const [open, setOpen] = useState(false);
        const anchor = useRef<HTMLButtonElement>(null);
        return (
          <>
            <button ref={anchor} onClick={() => setOpen((o) => !o)}>
              Options
            </button>
            <Popover open={open} onClose={() => setOpen(false)} ariaLabel="Options" anchor={anchor}>
              <input aria-label="Keyword" autoFocus />
            </Popover>
          </>
        );
      }
      render(<Toggle />);
      const trigger = screen.getByRole("button", { name: "Options" });
      trigger.focus();
      fireEvent.click(trigger);
      expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Keyword" }));
      act(() => {
        popEscapeHandler();
      });
      expect(document.activeElement).toBe(trigger);
    });

    it("doesn't close on a press inside after an outside press another element stopped was cancelled", () => {
      const onClose = vi.fn();
      render(<Anchored onClose={onClose} />);
      const other = screen.getByRole("button", { name: "Elsewhere" });
      other.addEventListener("pointerdown", (e) => e.stopPropagation());
      fireEvent.pointerDown(other);
      fireEvent.pointerCancel(other);
      onClose.mockClear();
      const inside = screen.getByRole("button", { name: "Inside" });
      fireEvent.pointerDown(inside);
      fireEvent.pointerUp(inside);
      expect(onClose).not.toHaveBeenCalled();
    });

    it("gives Escape back once closed", () => {
      const { rerender } = render(
        <Popover open onClose={() => {}} ariaLabel="Options">
          <button>Inside</button>
        </Popover>,
      );
      rerender(
        <Popover open={false} onClose={() => {}} ariaLabel="Options">
          <button>Inside</button>
        </Popover>,
      );
      expect(popEscapeHandler()).toBe(false);
    });
  });

  it("leaves focus with a control inside that takes it as it opens", () => {
    render(
      <Anchored>
        <input aria-label="Keyword" autoFocus />
      </Anchored>,
    );
    expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Keyword" }));
  });

  it("keeps presses and keys inside from reaching the panel it was rendered from", () => {
    const onPointerDown = vi.fn();
    const onKeyDown = vi.fn();
    const onClick = vi.fn();
    render(
      <div onPointerDown={onPointerDown} onKeyDown={onKeyDown} onClick={onClick}>
        <Anchored />
      </div>,
    );
    const inside = screen.getByRole("button", { name: "Inside" });
    fireEvent.pointerDown(inside);
    fireEvent.click(inside);
    fireEvent.keyDown(inside, { key: "Delete" });
    expect(onPointerDown).not.toHaveBeenCalled();
    expect(onClick).not.toHaveBeenCalled();
    expect(onKeyDown).not.toHaveBeenCalled();
  });
});
