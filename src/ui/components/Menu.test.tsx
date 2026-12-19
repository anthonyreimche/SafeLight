// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The rows of a top-bar menu, shared by core's View and Layout menus and handed
// to extensions for their Layout menu sections.

import { describe, it, expect, vi } from "vitest";
import { useRef, useState } from "react";
import { fireEvent, render, renderHook, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { TopBarMenu } from "./TopBarMenu";
import { MenuItem, MenuLabel, MenuNameField, MenuPanel, MenuSeparator } from "./Menu";
import { MENU_WIDTH } from "@/ui/floating";
import { useKeyboardShortcuts } from "@/hooks/use-keyboard-shortcuts";

const openMenu = () => userEvent.click(screen.getByRole("button", { name: /layout/i }));

describe("MenuItem", () => {
  it("is a checkbox item when it has a state, with the tick kept out of its name", () => {
    render(
      <MenuItem checked onClick={() => {}}>
        Culling
      </MenuItem>,
    );
    const item = screen.getByRole("menuitemcheckbox", { name: "Culling" });
    expect(item.getAttribute("aria-checked")).toBe("true");
    expect(item.textContent).toContain("✓");
  });

  it("is a plain item, with the tick column left empty, when it has no state", () => {
    render(<MenuItem onClick={() => {}}>Manage layouts…</MenuItem>);
    const item = screen.getByRole("menuitem", { name: "Manage layouts…" });
    expect(item.hasAttribute("aria-checked")).toBe(false);
    expect(item.textContent).not.toContain("✓");
  });

  it("shows a hint at the end of the row and runs onClick", async () => {
    const onClick = vi.fn();
    render(
      <MenuItem checked={false} hint="Ctrl+1" title="Changed since it was picked" onClick={onClick}>
        Editing
      </MenuItem>,
    );
    const item = screen.getByRole("menuitemcheckbox", { name: /Editing/ });
    expect(item.getAttribute("title")).toBe("Changed since it was picked");
    expect(screen.getByText("Ctrl+1").closest("button")).toBe(item);
    await userEvent.click(item);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("is a radio item when it is one of a set of choices", () => {
    render(
      <MenuItem radio checked onClick={() => {}}>
        AgX
      </MenuItem>,
    );
    const item = screen.getByRole("menuitemradio", { name: "AgX" });
    expect(item.getAttribute("aria-checked")).toBe("true");
  });

  it("shows an icon before the label, kept out of its name", () => {
    render(
      <MenuItem icon={<svg data-testid="glyph" />} onClick={() => {}}>
        Reveal
      </MenuItem>,
    );
    const item = screen.getByRole("menuitem", { name: "Reveal" });
    expect(item.contains(screen.getByTestId("glyph"))).toBe(true);
  });

  it("does nothing, and keeps its tooltip, when disabled", async () => {
    const onClick = vi.fn();
    render(
      <MenuItem disabled title="Nothing to undo" onClick={onClick}>
        Undo
      </MenuItem>,
    );
    const item = screen.getByRole("menuitem", { name: "Undo" }) as HTMLButtonElement;
    expect(item.disabled).toBe(true);
    expect(item.title).toBe("Nothing to undo");
    fireEvent.click(item);
    expect(onClick).not.toHaveBeenCalled();
  });

  it("highlights in the danger colour for an item that removes something", () => {
    render(
      <MenuItem danger onClick={() => {}}>
        Uninstall
      </MenuItem>,
    );
    expect(screen.getByRole("menuitem", { name: "Uninstall" }).className).toContain("bg-danger");
  });

  it("is reached by the menu's type-to-jump by its label", async () => {
    render(
      <TopBarMenu label="Layout">
        {() => (
          <>
            <MenuItem onClick={() => {}}>Alpha</MenuItem>
            <MenuItem hint="Ctrl+2" onClick={() => {}}>
              Beta
            </MenuItem>
          </>
        )}
      </TopBarMenu>,
    );
    await openMenu();
    await userEvent.keyboard("b");
    expect(document.activeElement).toBe(screen.getByRole("menuitem", { name: /Beta/ }));
  });
});

describe("MenuPanel", () => {
  function Panel() {
    const ref = useRef<HTMLDivElement>(null);
    return (
      <MenuPanel ref={ref} label="Options" className="absolute left-0">
        <MenuItem onClick={() => {}}>Alpha</MenuItem>
        <MenuItem disabled onClick={() => {}}>
          Beta
        </MenuItem>
        <MenuItem onClick={() => {}}>Gamma</MenuItem>
      </MenuPanel>
    );
  }

  it("is a named menu on the shared surface and width, placed by its classes", () => {
    render(<Panel />);
    const menu = screen.getByRole("menu", { name: "Options" });
    expect([...menu.classList]).toEqual(expect.arrayContaining(MENU_WIDTH.split(" ")));
    expect(menu.classList.contains("absolute")).toBe(true);
    expect(menu.className).toMatch(/overflow-y-auto/);
  });

  it("walks its enabled items with the arrow keys, skipping a disabled one", async () => {
    render(<Panel />);
    screen.getByRole("menuitem", { name: "Alpha" }).focus();
    await userEvent.keyboard("{ArrowDown}");
    expect(document.activeElement).toBe(screen.getByRole("menuitem", { name: "Gamma" }));
  });
});

describe("MenuLabel and MenuSeparator", () => {
  it("labels a group by id and divides sections", () => {
    render(
      <>
        <MenuLabel id="acme.workspaces">Workspaces</MenuLabel>
        <div role="group" aria-labelledby="acme.workspaces">
          <MenuItem onClick={() => {}}>Editing</MenuItem>
        </div>
        <MenuSeparator />
      </>,
    );
    expect(screen.getByRole("group", { name: "Workspaces" })).toBeTruthy();
    expect(screen.getByRole("separator")).toBeTruthy();
  });
});

function NamingMenu({ onSubmit, onCancel }: { onSubmit: (name: string) => void; onCancel: () => void }) {
  const [naming, setNaming] = useState(false);
  return (
    <TopBarMenu label="Layout">
      {() => (
        <>
          <MenuItem onClick={() => {}}>Alpha</MenuItem>
          {naming ? (
            <MenuNameField
              placeholder="Workspace name"
              onSubmit={(name) => {
                onSubmit(name);
                setNaming(false);
              }}
              onCancel={() => {
                onCancel();
                setNaming(false);
              }}
            />
          ) : (
            <MenuItem onClick={() => setNaming(true)}>Save workspace as…</MenuItem>
          )}
        </>
      )}
    </TopBarMenu>
  );
}

describe("MenuNameField", () => {
  const field = () => screen.getByRole("textbox", { name: "Workspace name" });
  const startNaming = async () => {
    await openMenu();
    await userEvent.click(screen.getByRole("menuitem", { name: "Save workspace as…" }));
  };

  it("takes focus as it replaces its item", async () => {
    render(<NamingMenu onSubmit={() => {}} onCancel={() => {}} />);
    await startNaming();
    expect(document.activeElement).toBe(field());
  });

  it("takes typing for itself rather than the menu's type-to-jump and arrows", async () => {
    render(<NamingMenu onSubmit={() => {}} onCancel={() => {}} />);
    await startNaming();
    await userEvent.keyboard("A b{ArrowLeft}{ArrowDown}{Home}");
    expect(document.activeElement).toBe(field());
    expect((field() as HTMLInputElement).value).toBe("A b");
  });

  it("saves the trimmed name on Enter, and never an empty one", async () => {
    const onSubmit = vi.fn();
    const onCancel = vi.fn();
    render(<NamingMenu onSubmit={onSubmit} onCancel={onCancel} />);
    await startNaming();
    await userEvent.keyboard("   {Enter}");
    expect(onSubmit).not.toHaveBeenCalled();
    await userEvent.keyboard("  Culling {Enter}");
    expect(onSubmit).toHaveBeenCalledWith("Culling");
    expect(onCancel).not.toHaveBeenCalled();
  });

  it("starts from defaultValue", async () => {
    render(
      <MenuNameField placeholder="Workspace name" defaultValue="Editing" onSubmit={() => {}} onCancel={() => {}} />,
    );
    expect((field() as HTMLInputElement).value).toBe("Editing");
  });

  it("cancels on Escape and leaves the menu open, the app's Escape handler included", async () => {
    renderHook(() => useKeyboardShortcuts());
    const onCancel = vi.fn();
    render(<NamingMenu onSubmit={() => {}} onCancel={onCancel} />);
    await startNaming();
    await userEvent.keyboard("{Escape}");
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("menu")).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: "Save workspace as…" })).toBeTruthy();
  });

  it("hands focus back to the menu, at its place, when Escape or a save leaves the menu open", async () => {
    render(<NamingMenu onSubmit={() => {}} onCancel={() => {}} />);
    await startNaming();
    await userEvent.keyboard("{Escape}");
    const item = screen.getByRole("menuitem", { name: "Save workspace as…" });
    await vi.waitFor(() => expect(document.activeElement).toBe(item));
    await userEvent.keyboard("{ArrowUp}");
    expect(document.activeElement).toBe(screen.getByRole("menuitem", { name: "Alpha" }));

    await userEvent.click(screen.getByRole("menuitem", { name: "Save workspace as…" }));
    await userEvent.keyboard("Culling{Enter}");
    await vi.waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("menuitem", { name: "Save workspace as…" })),
    );
  });

  it("leaves focus alone when the save closes the menu", async () => {
    function ClosingMenu() {
      const [naming, setNaming] = useState(false);
      return (
        <TopBarMenu label="Layout">
          {(close) =>
            naming ? (
              <MenuNameField placeholder="Workspace name" onSubmit={() => close()} onCancel={() => setNaming(false)} />
            ) : (
              <MenuItem onClick={() => setNaming(true)}>Save workspace as…</MenuItem>
            )
          }
        </TopBarMenu>
      );
    }
    render(<ClosingMenu />);
    await startNaming();
    await userEvent.keyboard("Culling{Enter}");
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByRole("menu")).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: /layout/i }));
  });

  it("cancels when focus leaves it", async () => {
    const onCancel = vi.fn();
    render(<MenuNameField placeholder="Workspace name" onSubmit={() => {}} onCancel={onCancel} />);
    fireEvent.blur(field());
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("doesn't cancel on the blur that follows a save", async () => {
    const onSubmit = vi.fn();
    const onCancel = vi.fn();
    render(<MenuNameField placeholder="Workspace name" onSubmit={onSubmit} onCancel={onCancel} />);
    await userEvent.type(field(), "Culling{Enter}");
    fireEvent.blur(field());
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onCancel).not.toHaveBeenCalled();
  });
});
