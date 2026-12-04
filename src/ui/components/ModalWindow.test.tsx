// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Tests for the shared window chrome: dialogue semantics, focus handling, the
// outside-click dismiss, and titlebar dragging.

import { useState } from "react";
import { describe, it, expect, vi, afterEach } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { getSettings, updateSettings } from "@/state/settings-store";
import { ModalWindow } from "./ModalWindow.tsx";

const dialog = () => screen.getByRole("dialog");

function backdrop(): HTMLElement {
  const el = dialog().parentElement;
  if (!el) throw new Error("dialogue has no backdrop");
  return el;
}

function titlebar(title: string): HTMLElement {
  const el = screen.getByText(title).parentElement;
  if (!el) throw new Error("title has no titlebar");
  return el;
}

/** A dialogue behind a trigger, so focus restoration has somewhere to restore to. */
function Host({ children }: { children?: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Open
      </button>
      {open && (
        <ModalWindow title="Preferences" onClose={() => setOpen(false)}>
          {children}
        </ModalWindow>
      )}
    </>
  );
}

describe("ModalWindow semantics", () => {
  it("is a modal dialogue named by its titlebar", () => {
    render(
      <ModalWindow title="Extensions" onClose={vi.fn()}>
        <p>Body</p>
      </ModalWindow>,
    );
    expect(dialog().getAttribute("aria-modal")).toBe("true");
    expect(screen.getByRole("dialog", { name: "Extensions" })).toBe(dialog());
  });

  it("closes from the titlebar close button", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(
      <ModalWindow title="Extensions" onClose={onClose}>
        <p>Body</p>
      </ModalWindow>,
    );
    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("closes on a backdrop press but not on a press inside the window", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(
      <ModalWindow title="Extensions" onClose={onClose}>
        <p>Body</p>
      </ModalWindow>,
    );

    await user.click(screen.getByText("Body"));
    expect(onClose).not.toHaveBeenCalled();

    await user.click(backdrop());
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe("ModalWindow focus", () => {
  it("takes focus on open and gives it back to the trigger on close", async () => {
    const user = userEvent.setup();
    render(
      <Host>
        <p>Body</p>
      </Host>,
    );
    const open = screen.getByRole("button", { name: "Open" });

    await user.click(open);
    expect(document.activeElement).toBe(dialog());

    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(open);
  });

  it("leaves focus alone when a child claims it", async () => {
    const user = userEvent.setup();
    render(
      <Host>
        <input autoFocus aria-label="Search" />
      </Host>,
    );
    await user.click(screen.getByRole("button", { name: "Open" }));
    expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Search" }));
  });
});

describe("ModalWindow focus trap", () => {
  afterEach(() => vi.restoreAllMocks());

  // The trap drops tab stops that aren't laid out, which jsdom reports for
  // everything because it has no layout engine. Pretend every element is on
  // screen; nothing in these fixtures is actually hidden.
  const layOutEverything = () =>
    vi
      .spyOn(Element.prototype, "getClientRects")
      .mockReturnValue([{} as DOMRect] as unknown as DOMRectList);

  const renderTrapped = () =>
    render(
      <ModalWindow title="Extensions" onClose={vi.fn()}>
        <button type="button">Apply</button>
      </ModalWindow>,
    );

  it("wraps Tab from the last tab stop back to the first", async () => {
    const user = userEvent.setup();
    renderTrapped();
    layOutEverything();

    screen.getByRole("button", { name: "Apply" }).focus();
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Close" }));
  });

  it("wraps Shift+Tab from the first tab stop round to the last", async () => {
    const user = userEvent.setup();
    renderTrapped();
    layOutEverything();

    screen.getByRole("button", { name: "Close" }).focus();
    await user.tab({ shift: true });
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Apply" }));
  });

  it("wraps Shift+Tab from the dialogue itself round to the last tab stop", async () => {
    const user = userEvent.setup();
    renderTrapped();
    layOutEverything();

    dialog().focus();
    await user.tab({ shift: true });
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Apply" }));
  });
});

describe("ModalWindow dragging", () => {
  const drag = (
    user: ReturnType<typeof userEvent.setup>,
    target: Element,
    from: { x: number; y: number },
    to: { x: number; y: number },
  ) =>
    user.pointer([
      { keys: "[MouseLeft>]", target, coords: { clientX: from.x, clientY: from.y } },
      { target, coords: { clientX: to.x, clientY: to.y } },
      { keys: "[/MouseLeft]", target, coords: { clientX: to.x, clientY: to.y } },
    ]);

  const renderDraggable = () =>
    render(
      <ModalWindow title="Preferences" onClose={vi.fn()}>
        <p>Body</p>
      </ModalWindow>,
    );

  it("moves the window by the pointer delta", async () => {
    const user = userEvent.setup();
    renderDraggable();

    await drag(user, titlebar("Preferences"), { x: 100, y: 50 }, { x: 130, y: 90 });
    expect(dialog().style.transform).toBe("translate(30px, 40px)");
  });

  it("leaves the window alone when the drag starts on a titlebar control", async () => {
    const user = userEvent.setup();
    renderDraggable();

    await drag(
      user,
      screen.getByRole("button", { name: "Close" }),
      { x: 100, y: 50 },
      { x: 130, y: 90 },
    );
    expect(dialog().style.transform).toBe("");
  });

  it("stays put while maximized", async () => {
    const user = userEvent.setup();
    render(
      <ModalWindow title="Preferences" onClose={vi.fn()} maximized onToggleMaximize={vi.fn()}>
        <p>Body</p>
      </ModalWindow>,
    );

    await drag(user, titlebar("Preferences"), { x: 100, y: 50 }, { x: 130, y: 90 });
    expect(dialog().style.transform).toBe("");
  });

  it("stops tracking a cancelled pointer", async () => {
    const user = userEvent.setup();
    renderDraggable();
    const bar = titlebar("Preferences");

    await user.pointer([
      { keys: "[MouseLeft>]", target: bar, coords: { clientX: 100, clientY: 50 } },
      { target: bar, coords: { clientX: 130, clientY: 90 } },
    ]);
    // user-event has no cancel gesture; browsers fire this when they take the
    // pointer over (scrolling, gesture recognition), and it must end the drag.
    fireEvent.pointerCancel(bar, { pointerId: 1 });
    fireEvent.pointerMove(bar, { pointerId: 1, clientX: 400, clientY: 400 });

    expect(dialog().style.transform).toBe("translate(30px, 40px)");
  });
});

// A titlebar dragged past the viewport edge can't be grabbed again, so the
// drag keeps the whole bar on screen. jsdom has no layout, so the box's
// on-screen rect is stubbed; its viewport is 1024×768.
describe("ModalWindow dragging near the viewport edge", () => {
  afterEach(() => {
    updateSettings({ uiScale: 1 });
    vi.restoreAllMocks();
  });

  const placeBox = (left: number, top: number, width: number, height: number) =>
    vi.spyOn(dialog(), "getBoundingClientRect").mockReturnValue({
      x: left,
      y: top,
      left,
      top,
      width,
      height,
      right: left + width,
      bottom: top + height,
      toJSON: () => ({}),
    });

  const dragBy = async (dx: number, dy: number) => {
    const user = userEvent.setup();
    const bar = titlebar("Preferences");
    await user.pointer([
      { keys: "[MouseLeft>]", target: bar, coords: { clientX: 500, clientY: 160 } },
      { target: bar, coords: { clientX: 500 + dx, clientY: 160 + dy } },
      { keys: "[/MouseLeft]", target: bar, coords: { clientX: 500 + dx, clientY: 160 + dy } },
    ]);
  };

  const renderWindow = () =>
    render(
      <ModalWindow title="Preferences" onClose={vi.fn()}>
        <p>Body</p>
      </ModalWindow>,
    );

  it("stops at the top-left corner", async () => {
    renderWindow();
    placeBox(200, 150, 400, 300);
    await dragBy(-1000, -1000);
    expect(dialog().style.transform).toBe("translate(-200px, -150px)");
  });

  it("stops at the right edge with the titlebar still showing at the bottom", async () => {
    renderWindow();
    placeBox(200, 150, 400, 300);
    await dragBy(2000, 2000);
    // Right edge at 1024; top at 768 − the 38 px titlebar.
    expect(dialog().style.transform).toBe("translate(424px, 580px)");
  });

  it("keeps the left edge on screen when the window is wider than the viewport", async () => {
    renderWindow();
    placeBox(100, 150, 1200, 300);
    await dragBy(-50, 0);
    expect(dialog().style.transform).toBe("translate(-100px, 0px)");
  });

  it("clamps in layout px under the UI-scale zoom", async () => {
    updateSettings({ uiScale: 1.25 });
    renderWindow();
    placeBox(200, 150, 400, 300);
    await dragBy(-1000, -1000);
    expect(dialog().style.transform).toBe("translate(-160px, -120px)");
  });
});

describe("ModalWindow size under the UI-scale zoom", () => {
  // The body zoom multiplies vh/vw but not a percentage of the backdrop, so a
  // vh cap lets the centred window outgrow a short window (#330).
  it("caps its size against the backdrop, not the viewport", () => {
    render(
      <ModalWindow title="Preferences" onClose={vi.fn()}>
        <p>Body</p>
      </ModalWindow>,
    );
    expect(dialog().className).toContain("max-h-[90%]");
    expect(dialog().className).toContain("max-w-[94%]");
    expect(dialog().className).not.toMatch(/\d+v[hw]\]/);
  });
});

describe("ModalWindow maximize", () => {
  it("has no maximize control unless the caller can toggle it", () => {
    render(
      <ModalWindow title="Preferences" onClose={vi.fn()}>
        <p>Body</p>
      </ModalWindow>,
    );
    expect(screen.queryByRole("button", { name: "Maximize" })).toBeNull();
  });

  it("offers Maximize beside the close button while windowed", async () => {
    const user = userEvent.setup();
    const onToggle = vi.fn();
    render(
      <ModalWindow title="Extensions" onClose={vi.fn()} maximized={false} onToggleMaximize={onToggle}>
        <p>Body</p>
      </ModalWindow>,
    );
    const button = screen.getByRole("button", { name: "Maximize" });
    expect(button.nextElementSibling).toBe(screen.getByRole("button", { name: "Close" }));
    expect(dialog().dataset.maximized).toBeUndefined();

    await user.click(button);
    expect(onToggle).toHaveBeenCalledOnce();
  });

  it("offers Restore and fills the window while maximized", () => {
    render(
      <ModalWindow title="Extensions" onClose={vi.fn()} maximized onToggleMaximize={vi.fn()}>
        <p>Body</p>
      </ModalWindow>,
    );
    expect(screen.getByRole("button", { name: "Restore" })).toBeTruthy();
    expect(dialog().dataset.maximized).toBe("true");
  });

  // Maximized, the window fills the app below its top bar, so the top bar keeps
  // being the OS title bar with the native min/max/close beside it, apart from
  // the window's own Restore and ×.
  it("fills the app below the top bar while maximized", () => {
    const { rerender } = render(
      <ModalWindow title="Extensions" onClose={vi.fn()} maximized={false} onToggleMaximize={vi.fn()}>
        <p>Body</p>
      </ModalWindow>,
    );
    expect(dialog().style.top).toBe("");

    rerender(
      <ModalWindow title="Extensions" onClose={vi.fn()} maximized onToggleMaximize={vi.fn()}>
        <p>Body</p>
      </ModalWindow>,
    );
    expect(dialog().style.top).toBe("38px");
  });

  it("leaves the OS title bar and its controls to the app's top bar while maximized", () => {
    const setOverlay = vi.fn(async () => {});
    vi.stubGlobal("safelightNative", { titlebar: { setOverlay } });
    try {
      render(
        <ModalWindow title="Extensions" onClose={vi.fn()} maximized onToggleMaximize={vi.fn()}>
          <p>Body</p>
        </ModalWindow>,
      );
      expect(titlebar("Extensions").getAttribute("style")).toBeNull();
      expect(setOverlay).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("restores on a titlebar double-click while maximized", async () => {
    const user = userEvent.setup();
    const onToggle = vi.fn();
    render(
      <ModalWindow title="Extensions" onClose={vi.fn()} maximized onToggleMaximize={onToggle}>
        <p>Body</p>
      </ModalWindow>,
    );
    await user.dblClick(titlebar("Extensions"));
    expect(onToggle).toHaveBeenCalledOnce();
  });

  it("toggles on a titlebar double-click", async () => {
    const user = userEvent.setup();
    const onToggle = vi.fn();
    render(
      <ModalWindow title="Extensions" onClose={vi.fn()} maximized={false} onToggleMaximize={onToggle}>
        <p>Body</p>
      </ModalWindow>,
    );
    await user.dblClick(titlebar("Extensions"));
    expect(onToggle).toHaveBeenCalledOnce();
  });

  it("leaves double-clicks on titlebar controls alone", async () => {
    const user = userEvent.setup();
    const onToggle = vi.fn();
    render(
      <ModalWindow
        title="Extensions"
        onClose={vi.fn()}
        maximized={false}
        onToggleMaximize={onToggle}
        titlebar={<input aria-label="Search" />}
      >
        <p>Body</p>
      </ModalWindow>,
    );
    await user.dblClick(screen.getByLabelText("Search"));
    expect(onToggle).not.toHaveBeenCalled();
  });
});

// Every window resizes from its edges and corners. The box stays centred plus
// its drag offset, so the offset moves by half the growth to keep the opposite
// edge still. jsdom has no layout: the box's start rect is stubbed in a
// 1024×768 viewport.
describe("ModalWindow resizing", () => {
  afterEach(() => {
    updateSettings({ uiScale: 1 });
    vi.restoreAllMocks();
  });

  const placeBox = (left: number, top: number, width: number, height: number) =>
    vi.spyOn(dialog(), "getBoundingClientRect").mockReturnValue({
      x: left,
      y: top,
      left,
      top,
      width,
      height,
      right: left + width,
      bottom: top + height,
      toJSON: () => ({}),
    });

  const handle = (edge: string): HTMLElement => {
    const el = dialog().querySelector<HTMLElement>(`[data-resize="${edge}"]`);
    if (!el) throw new Error(`no ${edge} resize handle`);
    return el;
  };

  const dragHandle = async (edge: string, from: { x: number; y: number }, dx: number, dy: number) => {
    const user = userEvent.setup();
    const target = handle(edge);
    await user.pointer([
      { keys: "[MouseLeft>]", target, coords: { clientX: from.x, clientY: from.y } },
      { target, coords: { clientX: from.x + dx, clientY: from.y + dy } },
      { keys: "[/MouseLeft]", target, coords: { clientX: from.x + dx, clientY: from.y + dy } },
    ]);
  };

  const renderWindow = () =>
    render(
      <ModalWindow title="Preferences" onClose={vi.fn()}>
        <p>Body</p>
      </ModalWindow>,
    );

  it("widens from the right edge and keeps the left edge still", async () => {
    renderWindow();
    placeBox(200, 150, 400, 300);
    await dragHandle("e", { x: 600, y: 300 }, 100, 40);
    expect(dialog().style.width).toBe("500px");
    expect(dialog().style.height).toBe("");
    expect(dialog().style.transform).toBe("translate(50px, 0px)");
  });

  it("grows from the top-left corner and keeps the bottom-right corner still", async () => {
    renderWindow();
    placeBox(200, 150, 400, 300);
    await dragHandle("nw", { x: 200, y: 150 }, -60, -40);
    expect(dialog().style.width).toBe("460px");
    expect(dialog().style.height).toBe("340px");
    expect(dialog().style.transform).toBe("translate(-30px, -20px)");
  });

  it("stops at its minimum size", async () => {
    renderWindow();
    placeBox(200, 150, 400, 300);
    await dragHandle("se", { x: 600, y: 450 }, -1000, -1000);
    expect(dialog().style.width).toBe("360px");
    expect(dialog().style.height).toBe("240px");
  });

  it("stops at the viewport edge", async () => {
    renderWindow();
    placeBox(200, 150, 400, 300);
    await dragHandle("s", { x: 400, y: 450 }, 0, 1000);
    // Bottom at 768.
    expect(dialog().style.height).toBe("618px");
  });

  it("sizes in layout px under the UI-scale zoom", async () => {
    updateSettings({ uiScale: 1.25 });
    renderWindow();
    placeBox(200, 150, 400, 300);
    await dragHandle("e", { x: 600, y: 300 }, 100, 0);
    expect(dialog().style.width).toBe("400px");
    expect(dialog().style.transform).toBe("translate(40px, 0px)");
  });

  // A resized side keeps the #330 rule: it never outgrows the backdrop.
  it("caps a resized side at the backdrop", async () => {
    renderWindow();
    placeBox(200, 150, 400, 300);
    await dragHandle("se", { x: 600, y: 450 }, 50, 50);
    expect(dialog().style.maxWidth).toBe("100%");
    expect(dialog().style.maxHeight).toBe("100%");
  });

  it("keeps a resized window's size when it is moved", async () => {
    renderWindow();
    placeBox(200, 150, 400, 300);
    await dragHandle("e", { x: 600, y: 300 }, 100, 0);
    const user = userEvent.setup();
    const bar = titlebar("Preferences");
    await user.pointer([
      { keys: "[MouseLeft>]", target: bar, coords: { clientX: 300, clientY: 160 } },
      { target: bar, coords: { clientX: 310, clientY: 170 } },
      { keys: "[/MouseLeft]", target: bar, coords: { clientX: 310, clientY: 170 } },
    ]);
    expect(dialog().style.width).toBe("500px");
    expect(dialog().style.transform).toBe("translate(60px, 10px)");
  });

  it("has no resize handles while maximized", () => {
    render(
      <ModalWindow title="Preferences" onClose={vi.fn()} maximized onToggleMaximize={vi.fn()}>
        <p>Body</p>
      </ModalWindow>,
    );
    expect(dialog().querySelector("[data-resize]")).toBeNull();
  });
});

// A window with a sizeKey reopens at the size it was resized to; a double-click
// on an edge forgets it.
describe("ModalWindow remembered size", () => {
  afterEach(() => {
    updateSettings({ windowSizes: {} });
    vi.restoreAllMocks();
  });

  const stubRect = () =>
    vi.spyOn(dialog(), "getBoundingClientRect").mockReturnValue({
      x: 200,
      y: 150,
      left: 200,
      top: 150,
      width: 400,
      height: 300,
      right: 600,
      bottom: 450,
      toJSON: () => ({}),
    });

  const resizeCorner = async () => {
    const user = userEvent.setup();
    const target = dialog().querySelector<HTMLElement>('[data-resize="se"]');
    if (!target) throw new Error("no se resize handle");
    await user.pointer([
      { keys: "[MouseLeft>]", target, coords: { clientX: 600, clientY: 450 } },
      { target, coords: { clientX: 700, clientY: 500 } },
      { keys: "[/MouseLeft]", target, coords: { clientX: 700, clientY: 500 } },
    ]);
  };

  it("stores the size under its key when the resize ends", async () => {
    render(
      <ModalWindow title="Preferences" sizeKey="preferences" onClose={vi.fn()}>
        <p>Body</p>
      </ModalWindow>,
    );
    stubRect();
    await resizeCorner();
    expect(getSettings().windowSizes).toEqual({ preferences: { width: 500, height: 350 } });
  });

  it("opens at the size it was left at", () => {
    updateSettings({ windowSizes: { preferences: { width: 820 } } });
    render(
      <ModalWindow title="Preferences" sizeKey="preferences" onClose={vi.fn()}>
        <p>Body</p>
      </ModalWindow>,
    );
    expect(dialog().style.width).toBe("820px");
    expect(dialog().style.height).toBe("");
  });

  it("keeps other windows' sizes", async () => {
    updateSettings({ windowSizes: { extensions: { width: 1000, height: 700 } } });
    render(
      <ModalWindow title="Preferences" sizeKey="preferences" onClose={vi.fn()}>
        <p>Body</p>
      </ModalWindow>,
    );
    stubRect();
    await resizeCorner();
    expect(getSettings().windowSizes.extensions).toEqual({ width: 1000, height: 700 });
  });

  it("remembers nothing without a key", async () => {
    render(
      <ModalWindow title="Preferences" onClose={vi.fn()}>
        <p>Body</p>
      </ModalWindow>,
    );
    stubRect();
    await resizeCorner();
    expect(dialog().style.width).toBe("500px");
    expect(getSettings().windowSizes).toEqual({});
  });

  it("goes back to its usual size on a double-click on an edge", async () => {
    const user = userEvent.setup();
    updateSettings({ windowSizes: { preferences: { width: 820, height: 500 }, extensions: { width: 1000 } } });
    render(
      <ModalWindow title="Preferences" sizeKey="preferences" onClose={vi.fn()}>
        <p>Body</p>
      </ModalWindow>,
    );
    const edge = dialog().querySelector<HTMLElement>('[data-resize="e"]');
    if (!edge) throw new Error("no e resize handle");
    await user.dblClick(edge);
    expect(dialog().style.width).toBe("");
    expect(dialog().style.height).toBe("");
    expect(getSettings().windowSizes).toEqual({ extensions: { width: 1000 } });
  });
});
