// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// ContextMenu receives the cursor as client (visual-px) coordinates but
// positions itself through CSS left/top, which the <body> UI-scale zoom
// renders in layout px (see frame-point.ts) — at scale ≠ 100% the two spaces
// differ by uiScale, which anchored the menu far from the pointer and broke
// the bottom-edge clamp (issue #103). jsdom has no layout engine, so the
// menu's measured size is stubbed here where the expected numbers are visible.

import { beforeAll, describe, it, expect, afterEach, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { updateSettings } from "@/state/settings-store";
import { popEscapeHandler, pushEscapeHandler } from "@/ui/escape-stack";
import { MENU_WIDTH } from "@/ui/floating";
import { ContextMenu, type ContextMenuEntry } from "./ContextMenu.tsx";
import { MenuItem, MenuSeparator } from "./Menu.tsx";

const size = { width: 0, height: 0 };

beforeAll(() => {
  Object.defineProperty(HTMLElement.prototype, "offsetWidth", {
    configurable: true,
    get: () => size.width,
  });
  Object.defineProperty(HTMLElement.prototype, "offsetHeight", {
    configurable: true,
    get: () => size.height,
  });
});

afterEach(() => updateSettings({ uiScale: 1 }));

function renderMenu(x: number, y: number, w = 200, h = 120): HTMLElement {
  size.width = w;
  size.height = h;
  render(
    <ContextMenu x={x} y={y} items={[{ label: "Open", onClick: () => {} }]} onClose={() => {}} />,
  );
  return screen.getByRole("menu");
}

// The jsdom viewport is 1024×768.
describe("ContextMenu placement", () => {
  it("anchors at the cursor when the menu fits", () => {
    const menu = renderMenu(300, 200);
    expect([menu.style.left, menu.style.top]).toEqual(["300px", "200px"]);
  });

  it("clamps to the right and bottom viewport edges", () => {
    const menu = renderMenu(1000, 700);
    expect([menu.style.left, menu.style.top]).toEqual(["820px", "644px"]);
  });

  it("maps client coordinates into layout px under the UI-scale zoom", () => {
    updateSettings({ uiScale: 1.25 });
    const menu = renderMenu(500, 400);
    expect([menu.style.left, menu.style.top]).toEqual(["400px", "320px"]);
  });

  it("keeps the zoomed menu inside the viewport near the bottom edge", () => {
    updateSettings({ uiScale: 2 });
    // Layout viewport at 200% is 512×384: clamp to 512−200−4 and 384−120−4.
    const menu = renderMenu(1000, 700);
    expect([menu.style.left, menu.style.top]).toEqual(["308px", "260px"]);
  });

  it("caps a menu taller than the window at the window's height, less a margin, and scrolls it", () => {
    const menu = renderMenu(100, 100, 200, 900);
    expect(menu.style.maxHeight).toBe("760px");
    expect(menu.style.top).toBe("4px");
    expect(menu.className).toMatch(/overflow-y-auto/);
  });

  it("caps the height in layout px under the UI-scale zoom", () => {
    updateSettings({ uiScale: 2 });
    const menu = renderMenu(100, 100, 200, 900);
    expect(menu.style.maxHeight).toBe("376px");
    expect(menu.style.top).toBe("4px");
  });
});

// With the full extension set the Library grid's menu is taller than the window
// (Keyframes' "Mark as keyframe" sat below its bottom edge). It scrolls inside
// itself, and that scroll, from the wheel or from focus moving to an item out
// of view, must not close it as a scroll of the page under it does.
describe("ContextMenu scrolling", () => {
  const many: ContextMenuEntry[] = Array.from({ length: 40 }, (_, i) => ({
    label: `Item ${i + 1}`,
    onClick: () => {},
  }));

  it("stays open while it scrolls inside itself", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<ContextMenu x={0} y={0} items={many} onClose={onClose} />);
    const menu = screen.getByRole("menu");
    await user.keyboard("{End}");
    expect(document.activeElement).toBe(screen.getByRole("menuitem", { name: "Item 40" }));
    fireEvent.scroll(menu);
    expect(onClose).not.toHaveBeenCalled();
  });

  it("still closes when the page under it scrolls", () => {
    const onClose = vi.fn();
    render(<ContextMenu x={0} y={0} items={many} onClose={onClose} />);
    fireEvent.scroll(document);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe("ContextMenu keyboard", () => {
  const items = (onPick: (label: string) => void): ContextMenuEntry[] => [
    { label: "Open", onClick: () => onPick("Open") },
    { label: "Rename", disabled: true, onClick: () => onPick("Rename") },
    "separator",
    { label: "Rotate", onClick: () => onPick("Rotate") },
    { label: "Remove", onClick: () => onPick("Remove") },
  ];
  const item = (name: string) => screen.getByRole("menuitem", { name });

  function open(onPick = (_label: string) => {}) {
    render(<ContextMenu x={10} y={10} items={items(onPick)} onClose={() => {}} />);
  }

  it("moves focus to the first item on open", () => {
    open();
    expect(document.activeElement).toBe(item("Open"));
  });

  it("walks the enabled items with the arrow keys, wrapping at the ends", async () => {
    const user = userEvent.setup();
    open();
    await user.keyboard("{ArrowDown}");
    expect(document.activeElement).toBe(item("Rotate"));
    await user.keyboard("{ArrowDown}{ArrowDown}");
    expect(document.activeElement).toBe(item("Open"));
    await user.keyboard("{ArrowUp}");
    expect(document.activeElement).toBe(item("Remove"));
  });

  it("jumps to the first and last items with Home and End", async () => {
    const user = userEvent.setup();
    open();
    await user.keyboard("{End}");
    expect(document.activeElement).toBe(item("Remove"));
    await user.keyboard("{Home}");
    expect(document.activeElement).toBe(item("Open"));
  });

  it("jumps to the enabled item starting with a typed letter, cycling on repeats", async () => {
    const user = userEvent.setup();
    const clock = vi.spyOn(Date, "now").mockReturnValue(1_000);
    open();
    await user.keyboard("r");
    expect(document.activeElement).toBe(item("Rotate"));
    await user.keyboard("r");
    expect(document.activeElement).toBe(item("Remove"));
    clock.mockReturnValue(2_000);
    await user.keyboard("o");
    expect(document.activeElement).toBe(item("Open"));
    clock.mockRestore();
  });

  it("runs the focused item on Enter and on Space", async () => {
    const user = userEvent.setup();
    const picked: string[] = [];
    open((label) => picked.push(label));
    await user.keyboard("{ArrowDown}{Enter}");
    await user.keyboard("{ArrowDown} ");
    expect(picked).toEqual(["Rotate", "Remove"]);
  });

  it("hands focus back to where it was when it closes", () => {
    const trigger = document.createElement("button");
    document.body.append(trigger);
    trigger.focus();
    const { unmount } = render(
      <ContextMenu x={10} y={10} items={items(() => {})} onClose={() => {}} />,
    );
    expect(document.activeElement).toBe(item("Open"));
    unmount();
    expect(document.activeElement).toBe(trigger);
    trigger.remove();
  });
});

// The dock's panel header hosts its menu and starts a drag on pointerdown,
// calling preventDefault — which suppresses the compatibility mousedown. A
// click outside the menu must close it without reaching the header, whose
// pointerup would otherwise toggle the panel's collapse.
describe("ContextMenu outside click", () => {
  function openInside(onClose: () => void) {
    const parentDown = vi.fn((e: React.PointerEvent) => e.preventDefault());
    render(
      <div onPointerDown={parentDown}>
        <ContextMenu x={10} y={10} items={[{ label: "Open", onClick: () => {} }]} onClose={onClose} />
      </div>,
    );
    return parentDown;
  }

  it("closes on a pointer press outside the menu, even when an ancestor prevents mousedown", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const parentDown = openInside(onClose);
    await user.pointer({ keys: "[MouseLeft]", target: screen.getByTestId("context-menu-backdrop") });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(parentDown).not.toHaveBeenCalled();
  });

  it("keeps a press on the menu itself from closing it or reaching ancestors", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const parentDown = openInside(onClose);
    await user.pointer({ keys: "[MouseLeft>]", target: screen.getByRole("menu") });
    expect(onClose).not.toHaveBeenCalled();
    expect(parentDown).not.toHaveBeenCalled();
  });

  it("renders into document.body so a transformed ancestor can't capture its fixed backdrop", () => {
    openInside(() => {});
    expect(screen.getByTestId("context-menu-backdrop").parentElement).toBe(document.body);
  });
});

describe("ContextMenu escape", () => {
  it("stays below a dialogue opened after it, however often the menu re-renders", () => {
    const menuItems: ContextMenuEntry[] = [{ label: "Open", onClick: () => {} }];
    const first = vi.fn();
    const { rerender } = render(<ContextMenu x={0} y={0} items={menuItems} onClose={first} />);
    const dialog = vi.fn();
    const off = pushEscapeHandler(dialog);

    const second = vi.fn();
    rerender(<ContextMenu x={0} y={0} items={menuItems} onClose={second} />);
    popEscapeHandler();
    expect(dialog).toHaveBeenCalledTimes(1);
    expect(first).not.toHaveBeenCalled();
    expect(second).not.toHaveBeenCalled();

    off();
    popEscapeHandler();
    expect(second).toHaveBeenCalledTimes(1);
    expect(first).not.toHaveBeenCalled();
  });
});

describe("ContextMenu items", () => {
  it("shows an item's icon before its label, hidden from screen readers", () => {
    render(
      <ContextMenu
        x={0}
        y={0}
        items={[{ label: "Brush", icon: <svg data-testid="brush-icon" />, onClick: () => {} }]}
        onClose={() => {}}
      />,
    );
    const item = screen.getByRole("menuitem", { name: "Brush" });
    const icon = screen.getByTestId("brush-icon");
    expect(item.contains(icon)).toBe(true);
    expect(icon.parentElement?.getAttribute("aria-hidden")).toBe("true");
  });

  it("gives an item its tooltip, disabled or not", () => {
    render(
      <ContextMenu
        x={0}
        y={0}
        items={[{ label: "Fuzzy Select", title: "A photo holds at most 4 of these", disabled: true, onClick: () => {} }]}
        onClose={() => {}}
      />,
    );
    expect(screen.getByRole("menuitem", { name: "Fuzzy Select" }).getAttribute("title")).toBe(
      "A photo holds at most 4 of these",
    );
  });

  it("draws the shared menu's panel, rows and dividers", () => {
    const { container } = render(
      <div>
        <MenuItem onClick={() => {}}>Reference</MenuItem>
        <MenuSeparator />
      </div>,
    );
    render(
      <ContextMenu
        x={0}
        y={0}
        items={[{ label: "Open", onClick: () => {} }, "separator", { label: "Remove", danger: true, onClick: () => {} }]}
        onClose={() => {}}
      />,
    );
    const menu = screen.getByRole("menu");
    expect([...menu.classList]).toEqual(expect.arrayContaining(MENU_WIDTH.split(" ")));
    const reference = screen.getByRole("menuitem", { name: "Reference" });
    expect(screen.getByRole("menuitem", { name: "Open" }).className).toBe(reference.className);
    expect(menu.querySelector('[role="separator"]')?.className).toBe(
      container.querySelector('[role="separator"]')?.className,
    );
    expect(screen.getByRole("menuitem", { name: "Remove" }).className).toContain("bg-danger");
  });
});
