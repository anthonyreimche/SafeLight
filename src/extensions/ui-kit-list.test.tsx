// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// api.ui's list: a row is one main button with slots around it, never buttons
// nested in a button, so its eye, actions and ✕ are each reachable on their own
// and a caller's pointer and key handlers reach the main button. The selected
// tint comes from index.css's .sl-row-selected, which Preferences ▸ Interface ▸
// Selected row switches.

import type { KeyboardEvent, MouseEvent } from "react";
import { describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { List, ListGroup, ListRow, uiKit } from "./ui-kit";
import { popEscapeHandler } from "@/ui/escape-stack";

const rowOf = (name: string) => screen.getByRole("button", { name }).closest("li") as HTMLLIElement;

// React derives enter and leave from mouseout's relatedTarget, which
// user-event's hover leaves unset.
const movePointer = (from: Element, to: Element) => {
  fireEvent.mouseOut(from, { relatedTarget: to });
  fireEvent.mouseOver(to, { relatedTarget: from });
};

describe("List", () => {
  it("is a named grid of its rows, an ordered list underneath", () => {
    render(
      <List ariaLabel="Snapshots">
        <ListRow label="Before" />
        <ListRow label="After" />
      </List>,
    );
    const list = screen.getByRole("grid", { name: "Snapshots" });
    expect(list.tagName).toBe("OL");
    expect(within(list).getAllByRole("row").map((row) => row.tagName)).toEqual(["LI", "LI"]);
  });

  it("calls onBackgroundClick for a click on its own space, gaps included, and never on a row", async () => {
    const user = userEvent.setup();
    const onBackgroundClick = vi.fn();
    render(
      <List ariaLabel="Masks" onBackgroundClick={onBackgroundClick}>
        <ListRow label="Sky" actions={[{ label: "Invert Sky", icon: "⊘", onClick: vi.fn() }]} onRemove={vi.fn()} />
        <ListGroup title="Local">
          <ListRow label="Face" />
        </ListGroup>
      </List>,
    );
    await user.click(screen.getByRole("button", { name: "Sky" }));
    await user.click(screen.getByRole("button", { name: "Invert Sky" }));
    await user.click(screen.getByRole("button", { name: "Remove Sky" }));
    await user.click(rowOf("Sky"));
    await user.dblClick(screen.getByRole("button", { name: /Local/ }));
    expect(onBackgroundClick).not.toHaveBeenCalled();

    await user.click(screen.getByRole("grid", { name: "Masks" }));
    expect(onBackgroundClick).toHaveBeenCalledOnce();
    await user.click(screen.getByRole("rowgroup", { name: "Local" }));
    expect(onBackgroundClick).toHaveBeenCalledTimes(2);
  });

  it("leaves a click on a list held inside it to that list", async () => {
    const user = userEvent.setup();
    const onOuter = vi.fn();
    const onInner = vi.fn();
    render(
      <List ariaLabel="Outer" onBackgroundClick={onOuter}>
        <ListGroup title="Local">
          <List ariaLabel="Inner" onBackgroundClick={onInner}>
            <ListGroup title="Brushes">
              <ListRow label="Face" />
            </ListGroup>
          </List>
        </ListGroup>
      </List>,
    );
    await user.click(screen.getByRole("grid", { name: "Inner" }));
    await user.click(screen.getByRole("rowgroup", { name: "Brushes" }));
    expect(onInner).toHaveBeenCalledTimes(2);
    expect(onOuter).not.toHaveBeenCalled();
  });

  it("is in the kit", () => {
    expect(uiKit.List).toBe(List);
    expect(uiKit.ListRow).toBe(ListRow);
    expect(uiKit.ListGroup).toBe(ListGroup);
  });
});

describe("ListRow", () => {
  it("is a list item holding one main button with the label and detail", () => {
    render(
      <List>
        <ListRow label="Exposure" detail="+0.50" leading={<span data-testid="swatch" />} />
      </List>,
    );
    const button = screen.getByRole("button", { name: /Exposure/ });
    expect(button.getAttribute("type")).toBe("button");
    expect(button.textContent).toBe("Exposure+0.50");
    expect(within(button).getByTestId("swatch")).toBeTruthy();
    expect(button.closest("li")?.classList.contains("sl-list-row")).toBe(true);
  });

  it("passes the caller's button attributes and handlers to the main button", () => {
    const onPointerDown = vi.fn();
    const onContextMenu = vi.fn();
    render(
      <List>
        <ListRow
          label="Snapshot 1"
          title="Taken at noon"
          aria-current="step"
          onPointerDown={onPointerDown}
          onContextMenu={onContextMenu}
        />
      </List>,
    );
    const button = screen.getByRole("button", { name: "Snapshot 1" });
    expect(button.getAttribute("title")).toBe("Taken at noon");
    expect(button.getAttribute("aria-current")).toBe("step");
    fireEvent.pointerDown(button);
    fireEvent.contextMenu(button);
    expect(onPointerDown).toHaveBeenCalledOnce();
    expect(onContextMenu).toHaveBeenCalledOnce();
  });

  it("calls the hover handlers for the whole row, its switch, actions and ✕ included", () => {
    const onMouseEnter = vi.fn();
    const onMouseLeave = vi.fn();
    render(
      <List>
        <ListRow
          label="Sky"
          onToggleVisible={vi.fn()}
          actions={[{ label: "Invert Sky", icon: "⊘", onClick: vi.fn() }]}
          onRemove={vi.fn()}
          onMouseEnter={onMouseEnter}
          onMouseLeave={onMouseLeave}
        />
      </List>,
    );
    const invert = screen.getByRole("button", { name: "Invert Sky" });
    const main = screen.getByRole("button", { name: "Sky" });
    const eye = screen.getByRole("button", { name: "Hide Sky" });
    const remove = screen.getByRole("button", { name: "Remove Sky" });
    movePointer(document.body, invert);
    expect(onMouseEnter).toHaveBeenCalledOnce();
    movePointer(invert, main);
    movePointer(main, eye);
    movePointer(eye, remove);
    expect(onMouseLeave).not.toHaveBeenCalled();
    movePointer(remove, document.body);
    expect(onMouseLeave).toHaveBeenCalledOnce();
    expect(onMouseEnter).toHaveBeenCalledOnce();
  });

  it("keeps the row hovered while its name field is open", async () => {
    const user = userEvent.setup();
    const onMouseLeave = vi.fn();
    render(
      <List>
        <ListRow label="Sky" onRename={vi.fn()} onMouseLeave={onMouseLeave} />
      </List>,
    );
    await user.dblClick(screen.getByRole("button", { name: "Sky" }));
    const field = screen.getByRole("textbox", { name: "Name" });
    movePointer(document.body, field);
    movePointer(field, document.body);
    expect(onMouseLeave).toHaveBeenCalledOnce();
  });

  it("tints a selected row through the shared class and announces it as current", () => {
    render(
      <List>
        <ListRow label="Mask 1" selected />
        <ListRow label="Mask 2" />
      </List>,
    );
    expect(rowOf("Mask 1").classList.contains("sl-row-selected")).toBe(true);
    expect(screen.getByRole("button", { name: "Mask 1" }).getAttribute("aria-current")).toBe("true");
    expect(rowOf("Mask 2").classList.contains("sl-row-selected")).toBe(false);
    expect(screen.getByRole("button", { name: "Mask 2" }).hasAttribute("aria-current")).toBe(false);
  });

  it("still announces a selected row when the caller's aria-current is left unset", () => {
    render(
      <List>
        <ListRow label="Mask 1" selected aria-current={undefined} />
      </List>,
    );
    expect(screen.getByRole("button", { name: "Mask 1" }).getAttribute("aria-current")).toBe("true");
  });

  it("marks the current row with the bar as well as the tint", () => {
    render(
      <List>
        <ListRow label="Import" current />
      </List>,
    );
    const row = rowOf("Import");
    expect(row.classList.contains("sl-row-current")).toBe(true);
    expect(row.classList.contains("sl-row-selected")).toBe(true);
  });

  it("dims a row", () => {
    render(
      <List>
        <ListRow label="Redo step" dimmed />
      </List>,
    );
    expect(rowOf("Redo step").classList.contains("opacity-45")).toBe(true);
  });

  it("gives a visibility switch beside the main button, not inside it", async () => {
    const user = userEvent.setup();
    const onToggleVisible = vi.fn();
    const onClick = vi.fn();
    const { rerender } = render(
      <List>
        <ListRow label="Spot 1" visible onToggleVisible={onToggleVisible} onClick={onClick} />
      </List>,
    );
    const eye = screen.getByRole("button", { name: "Hide Spot 1" });
    expect(eye.getAttribute("title")).toBe("Hide Spot 1");
    expect(eye.closest("button")).toBe(eye);
    await user.click(eye);
    expect(onToggleVisible).toHaveBeenCalledOnce();
    expect(onClick).not.toHaveBeenCalled();

    rerender(
      <List>
        <ListRow label="Spot 1" visible={false} onToggleVisible={onToggleVisible} />
      </List>,
    );
    expect(screen.getByRole("button", { name: "Show Spot 1" })).toBeTruthy();
  });

  it("has no visibility switch without onToggleVisible", () => {
    render(
      <List>
        <ListRow label="Spot 1" visible={false} />
      </List>,
    );
    expect(screen.queryByRole("button", { name: /Show/ })).toBeNull();
  });

  it("puts each action after the main button, revealed under the pointer", async () => {
    const user = userEvent.setup();
    const compare = vi.fn();
    const remove = vi.fn();
    const onClick = vi.fn();
    render(
      <List>
        <ListRow
          label="Warm"
          onClick={onClick}
          actions={[
            { label: "Compare with Warm", icon: "⇆", title: "Compare", onClick: compare, pressed: true },
            { label: "Delete Warm", icon: "✕", onClick: remove, danger: true },
            { label: "Locked", onClick: vi.fn(), disabled: true },
          ]}
        />
      </List>,
    );
    const comparer = screen.getByRole("button", { name: "Compare with Warm" });
    expect(comparer.textContent).toBe("⇆");
    expect(comparer.getAttribute("title")).toBe("Compare");
    expect(comparer.getAttribute("aria-pressed")).toBe("true");
    expect(comparer.classList.contains("sl-list-row-reveal")).toBe(true);

    const deleter = screen.getByRole("button", { name: "Delete Warm" });
    expect(deleter.getAttribute("title")).toBe("Delete Warm");
    expect(deleter.hasAttribute("aria-pressed")).toBe(false);
    expect(deleter.className).toContain("hover:text-danger");

    const locked = screen.getByRole("button", { name: "Locked" });
    expect(locked.textContent).toBe("Locked");
    expect((locked as HTMLButtonElement).disabled).toBe(true);

    await user.click(comparer);
    await user.click(deleter);
    expect(compare).toHaveBeenCalledOnce();
    expect(remove).toHaveBeenCalledOnce();
    expect(onClick).not.toHaveBeenCalled();
  });

  it("ends with an ✕ that calls onRemove, named after the row by default", async () => {
    const user = userEvent.setup();
    const onRemove = vi.fn();
    const { rerender } = render(
      <List>
        <ListRow label="Sunset" onRemove={onRemove} />
      </List>,
    );
    const remove = screen.getByRole("button", { name: "Remove Sunset" });
    expect(remove.getAttribute("title")).toBe("Remove Sunset");
    expect(remove.classList.contains("sl-list-row-reveal")).toBe(true);
    await user.click(remove);
    expect(onRemove).toHaveBeenCalledOnce();

    rerender(
      <List>
        <ListRow label="Sunset" onRemove={onRemove} removeLabel="Delete preset Sunset" />
      </List>,
    );
    expect(screen.getByRole("button", { name: "Delete preset Sunset" })).toBeTruthy();
  });

  describe("renaming", () => {
    it("opens a name field on double-click and renames on Enter", async () => {
      const user = userEvent.setup();
      const onRename = vi.fn();
      render(
        <List>
          <ListRow label="Snapshot 1" onRename={onRename} />
        </List>,
      );
      await user.dblClick(screen.getByRole("button", { name: "Snapshot 1" }));
      const field = screen.getByRole("textbox", { name: "Name" });
      expect((field as HTMLInputElement).value).toBe("Snapshot 1");
      expect(document.activeElement).toBe(field);
      await user.clear(field);
      await user.type(field, "  Golden hour  {Enter}");
      expect(onRename).toHaveBeenCalledExactlyOnceWith("Golden hour");
      expect(screen.queryByRole("textbox")).toBeNull();
      expect(document.activeElement).toBe(screen.getByRole("button", { name: "Snapshot 1" }));
    });

    it("opens on F2 and renames when the field loses focus", async () => {
      const user = userEvent.setup();
      const onRename = vi.fn();
      render(
        <>
          <List>
            <ListRow label="Mask 1" onRename={onRename} />
          </List>
          <button type="button">Elsewhere</button>
        </>,
      );
      screen.getByRole("button", { name: "Mask 1" }).focus();
      await user.keyboard("{F2}");
      const field = screen.getByRole("textbox", { name: "Name" });
      await user.clear(field);
      await user.type(field, "Sky");
      await user.click(screen.getByRole("button", { name: "Elsewhere" }));
      expect(onRename).toHaveBeenCalledExactlyOnceWith("Sky");
      expect(screen.queryByRole("textbox")).toBeNull();
    });

    it("opens on a plain F2 only, not with Ctrl, Alt or Shift held", async () => {
      const user = userEvent.setup();
      render(
        <List>
          <ListRow label="Mask 1" onRename={vi.fn()} />
        </List>,
      );
      screen.getByRole("button", { name: "Mask 1" }).focus();
      await user.keyboard("{Control>}{F2}{/Control}");
      await user.keyboard("{Alt>}{F2}{/Alt}");
      await user.keyboard("{Shift>}{F2}{/Shift}");
      expect(screen.queryByRole("textbox")).toBeNull();
    });

    it("keeps the name on Escape, an empty name or the same name", async () => {
      const user = userEvent.setup();
      const onRename = vi.fn();
      render(
        <List>
          <ListRow label="Mask 1" onRename={onRename} />
        </List>,
      );
      const row = () => screen.getByRole("button", { name: "Mask 1" });

      await user.dblClick(row());
      await user.type(screen.getByRole("textbox"), " more");
      act(() => {
        expect(popEscapeHandler()).toBe(true);
      });
      expect(screen.queryByRole("textbox")).toBeNull();
      expect(popEscapeHandler()).toBe(false);

      await user.dblClick(row());
      await user.clear(screen.getByRole("textbox"));
      await user.type(screen.getByRole("textbox"), "   {Enter}");

      await user.dblClick(row());
      await user.type(screen.getByRole("textbox"), "{Enter}");

      expect(onRename).not.toHaveBeenCalled();
    });

    it("calls the caller's double-click and key handlers first, and stays shut if they prevent it", async () => {
      const user = userEvent.setup();
      const onDoubleClick = vi.fn((e: MouseEvent) => e.preventDefault());
      const onKeyDown = vi.fn((e: KeyboardEvent) => e.preventDefault());
      render(
        <List>
          <ListRow label="Mask 1" onRename={vi.fn()} onDoubleClick={onDoubleClick} onKeyDown={onKeyDown} />
        </List>,
      );
      await user.dblClick(screen.getByRole("button", { name: "Mask 1" }));
      screen.getByRole("button", { name: "Mask 1" }).focus();
      await user.keyboard("{F2}");
      expect(onDoubleClick).toHaveBeenCalledOnce();
      expect(onKeyDown).toHaveBeenCalled();
      expect(screen.queryByRole("textbox")).toBeNull();
    });

    it("does nothing on double-click or F2 without onRename", async () => {
      const user = userEvent.setup();
      render(
        <List>
          <ListRow label="Mask 1" />
        </List>,
      );
      await user.dblClick(screen.getByRole("button", { name: "Mask 1" }));
      await user.keyboard("{F2}");
      expect(screen.queryByRole("textbox")).toBeNull();
    });

    it("follows renaming when held, and asks to close", async () => {
      const user = userEvent.setup();
      const onRename = vi.fn();
      const onRenamingChange = vi.fn();
      const { rerender } = render(
        <List>
          <ListRow label="Warm" renaming onRename={onRename} onRenamingChange={onRenamingChange} />
        </List>,
      );
      const field = screen.getByRole("textbox", { name: "Name" });
      await user.clear(field);
      await user.type(field, "Cool{Enter}");
      expect(onRename).toHaveBeenCalledExactlyOnceWith("Cool");
      expect(onRenamingChange).toHaveBeenLastCalledWith(false);
      expect(screen.getByRole("textbox")).toBeTruthy();

      rerender(
        <List>
          <ListRow label="Cool" renaming={false} onRename={onRename} onRenamingChange={onRenamingChange} />
        </List>,
      );
      expect(screen.queryByRole("textbox")).toBeNull();
      await user.dblClick(screen.getByRole("button", { name: "Cool" }));
      expect(onRenamingChange).toHaveBeenLastCalledWith(true);
      expect(screen.queryByRole("textbox")).toBeNull();
    });
  });
});

describe("ListGroup", () => {
  const group = (props: Partial<Parameters<typeof ListGroup>[0]> = {}) => (
    <List>
      <ListGroup title="Portraits" count={2} {...props}>
        <ListRow label="Soft" />
        <ListRow label="Warm" />
      </ListGroup>
    </List>
  );

  it("heads its rows with a button that folds them away", async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    render(group({ onOpenChange }));
    const header = screen.getByRole("button", { name: /Portraits/ });
    expect(header.getAttribute("aria-expanded")).toBe("true");
    expect(header.textContent).toContain("2");
    expect(screen.getByRole("rowgroup", { name: "Portraits" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Soft" })).toBeTruthy();

    await user.click(header);
    expect(header.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("button", { name: "Soft" })).toBeNull();
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
  });

  it("starts folded with defaultOpen false", () => {
    render(group({ defaultOpen: false }));
    expect(screen.getByRole("button", { name: /Portraits/ }).getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("button", { name: "Soft" })).toBeNull();
  });

  it("follows open when held, and only asks for the change", async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    render(group({ open: false, onOpenChange }));
    await user.click(screen.getByRole("button", { name: /Portraits/ }));
    expect(onOpenChange).toHaveBeenCalledExactlyOnceWith(true);
    expect(screen.getByRole("button", { name: /Portraits/ }).getAttribute("aria-expanded")).toBe("false");
  });

  it("leaves the count out when none is given", () => {
    render(group({ count: undefined }));
    expect(screen.getByRole("button", { name: /Portraits/ }).textContent).not.toMatch(/\d/);
  });

  it("names its rows' list after a title given as an element", () => {
    render(group({ title: <span data-folder="portraits">Portraits</span> }));
    expect(screen.getByRole("rowgroup", { name: "Portraits" })).toBeTruthy();
  });
});

describe("ListRow's second line and nesting", () => {
  it("puts a subtitle under the label inside the main button, in small muted text that wraps", () => {
    render(
      <List>
        <ListRow label="Map" detail="failed" subtitle="Its stage would not compile" />
      </List>,
    );
    const main = screen.getByRole("button", { name: /^Map/ });
    const subtitle = within(main).getByText("Its stage would not compile");
    expect(subtitle.classList).toContain("text-text-muted");
    expect(subtitle.classList).toContain("break-words");
    expect(subtitle.classList).not.toContain("truncate");
    expect(within(main).getByText("Map").closest("[data-row-line]")?.contains(within(main).getByText("failed"))).toBe(true);
  });

  it("keeps a row without a subtitle on one line, as before", () => {
    render(
      <List>
        <ListRow label="Map" detail="ok" />
      </List>,
    );
    const main = screen.getByRole("button", { name: /^Map/ });
    expect(main.querySelector("[data-row-line]")).toBeNull();
    expect(main.classList).toContain("items-center");
  });

  it("holds a leading swatch or icon in a shared slot, and nothing without one", () => {
    render(
      <List>
        <ListRow label="Dot" leading={<span data-testid="dot" />} />
        <ListRow label="Plain" />
      </List>,
    );
    const slot = screen.getByTestId("dot").parentElement!;
    expect(slot.classList).toContain("sl-list-row-leading");
    expect(slot.style.minWidth).toBe("12px");
    expect(rowOf("Plain").querySelector(".sl-list-row-leading")).toBeNull();
  });

  it("insets a nested row by its depth, a leading slot and its gap a level", () => {
    render(
      <List>
        <ListRow label="Map" />
        <ListRow label="Map overlay" indent={1} />
        <ListRow label="Map pins" indent={2} />
      </List>,
    );
    expect(rowOf("Map").style.paddingInlineStart).toBe("");
    expect(rowOf("Map overlay").style.paddingInlineStart).toBe("20px");
    expect(rowOf("Map pins").style.paddingInlineStart).toBe("40px");
  });
});
