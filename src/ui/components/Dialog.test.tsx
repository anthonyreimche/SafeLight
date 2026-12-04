// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The small dialogue shell: a backdrop press dismisses it, but a text selection
// dragged out of a field must not, and Enter runs the dialogue's main action
// unless a button, an open dropdown or a multi-line field has the key.

import { describe, expect, it, vi } from "vitest";
import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Dialog } from "./Dialog";
import { Select } from "./Select";

function setup(onSubmit?: () => void) {
  const onClose = vi.fn();
  render(
    <Dialog labelledBy="t" onClose={onClose} onSubmit={onSubmit} className="">
      <div id="t">Rename</div>
      <input aria-label="Name" defaultValue="IMG_0001" />
      <textarea aria-label="Notes" />
      <button onClick={onClose}>Cancel</button>
    </Dialog>,
  );
  const backdrop = screen.getByRole("dialog").parentElement as HTMLElement;
  return { onClose, backdrop };
}

describe("Dialog", () => {
  it("closes on a press that starts and ends on the backdrop", () => {
    const { onClose, backdrop } = setup();
    fireEvent.pointerDown(backdrop);
    fireEvent.click(backdrop);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("stays open when a selection dragged out of a field ends on the backdrop", () => {
    const { onClose, backdrop } = setup();
    fireEvent.pointerDown(screen.getByRole("textbox", { name: "Name" }));
    fireEvent.click(backdrop);
    expect(onClose).not.toHaveBeenCalled();
  });

  it("runs the main action on Enter", async () => {
    const onSubmit = vi.fn();
    setup(onSubmit);
    const user = userEvent.setup();
    await user.keyboard("{Enter}");
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it("leaves Enter to a focused button or a multi-line field", async () => {
    const onSubmit = vi.fn();
    const { onClose } = setup(onSubmit);
    const user = userEvent.setup();

    screen.getByRole("textbox", { name: "Notes" }).focus();
    await user.keyboard("{Enter}");
    expect(onSubmit).not.toHaveBeenCalled();

    screen.getByRole("button", { name: "Cancel" }).focus();
    await user.keyboard("{Enter}");
    expect(onSubmit).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("runs the main action on Enter from a closed dropdown, which an open one keeps to choose", async () => {
    const onSubmit = vi.fn();
    function Assign() {
      const [profile, setProfile] = useState("srgb");
      return (
        <Dialog title="Assign profile" onClose={() => {}} onSubmit={onSubmit}>
          <Select
            ariaLabel="Profile"
            value={profile}
            onChange={setProfile}
            options={[
              { value: "srgb", label: "sRGB" },
              { value: "p3", label: "Display P3" },
            ]}
          />
        </Dialog>
      );
    }
    render(<Assign />);
    const user = userEvent.setup();
    const trigger = screen.getByRole("combobox", { name: "Profile" });
    trigger.focus();
    await user.keyboard(" ");
    await user.keyboard("{ArrowDown}{Enter}");
    expect(onSubmit).not.toHaveBeenCalled();
    expect(trigger.textContent).toContain("Display P3");
    expect(document.activeElement).toBe(trigger);

    await user.keyboard("{Enter}");
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });
});

describe("Dialog card", () => {
  it("draws core's card, 360px wide unless given a width", () => {
    const { rerender } = render(
      <Dialog title="Save preset" onClose={() => {}}>
        <input aria-label="Name" />
      </Dialog>,
    );
    const card = screen.getByRole("dialog", { name: "Save preset" });
    for (const c of ["rounded-lg", "border", "border-border", "bg-surface-1", "shadow-(--shadow-menu)", "max-w-[90%]", "max-h-[80%]"])
      expect(card.classList).toContain(c);
    expect(card.style.width).toBe("360px");
    rerender(
      <Dialog title="Save preset" onClose={() => {}} width={420} className="gap-1">
        <input aria-label="Name" />
      </Dialog>,
    );
    expect(card.style.width).toBe("420px");
    expect(card.classList).toContain("gap-1");
  });

  it("names itself with its title, set as core's dialogue headings are", () => {
    render(
      <Dialog title="Move preset" onClose={() => {}}>
        <p>Pick a group.</p>
      </Dialog>,
    );
    const heading = screen.getByText("Move preset");
    expect(screen.getByRole("dialog").getAttribute("aria-labelledby")).toBe(heading.id);
    for (const c of ["text-[10px]", "uppercase", "tracking-widest", "text-text-muted"])
      expect(heading.classList).toContain(c);
  });

  it("puts the footer in core's button strip under a divider", () => {
    render(
      <Dialog title="Rename" onClose={() => {}} footer={<button>Save</button>}>
        <input aria-label="Name" />
      </Dialog>,
    );
    const strip = screen.getByRole("button", { name: "Save" }).parentElement as HTMLElement;
    for (const c of ["flex", "justify-end", "gap-2", "border-t", "border-border", "p-3"])
      expect(strip.classList).toContain(c);
  });

  it("renders over the window, outside a transformed host such as a floating panel", () => {
    render(
      <div data-testid="panel" style={{ transform: "translate(-50%, -50%)" }}>
        <Dialog title="Overwrite" onClose={() => {}}>
          <p>Replace it?</p>
        </Dialog>
      </div>,
    );
    expect(screen.getByTestId("panel").contains(screen.getByRole("dialog"))).toBe(false);
    expect(document.body.contains(screen.getByRole("dialog"))).toBe(true);
  });

  it("keeps its presses and keys from the host it was opened in", async () => {
    const host = { pointerDown: vi.fn(), mouseDown: vi.fn(), click: vi.fn(), keyDown: vi.fn() };
    render(
      <div
        onPointerDown={host.pointerDown}
        onMouseDown={host.mouseDown}
        onClick={host.click}
        onKeyDown={host.keyDown}
      >
        <Dialog title="Rename" onClose={() => {}}>
          <input aria-label="Name" />
        </Dialog>
      </div>,
    );
    const user = userEvent.setup();
    await user.click(screen.getByRole("textbox", { name: "Name" }));
    await user.keyboard("{Delete}a");
    expect(host.pointerDown).not.toHaveBeenCalled();
    expect(host.mouseDown).not.toHaveBeenCalled();
    expect(host.click).not.toHaveBeenCalled();
    expect(host.keyDown).not.toHaveBeenCalled();
  });

  it("stays open on a backdrop press with dismissOnBackdrop false, and Esc still closes it", async () => {
    const onClose = vi.fn();
    render(
      <Dialog title="Add to collection" onClose={onClose} dismissOnBackdrop={false}>
        <input aria-label="Name" />
      </Dialog>,
    );
    const user = userEvent.setup();
    await user.click(screen.getByRole("dialog").parentElement as HTMLElement);
    expect(onClose).not.toHaveBeenCalled();
    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("closes on a backdrop press by default", async () => {
    const onClose = vi.fn();
    render(
      <Dialog title="Add to collection" onClose={onClose}>
        <input aria-label="Name" />
      </Dialog>,
    );
    await userEvent.setup().click(screen.getByRole("dialog").parentElement as HTMLElement);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("leaves Esc to an open menu inside it, then closes on the next", async () => {
    const onClose = vi.fn();
    render(
      <Dialog title="Move preset" onClose={onClose}>
        <Select
          ariaLabel="Group"
          value="a"
          onChange={() => {}}
          options={[
            { value: "a", label: "Portraits" },
            { value: "b", label: "Landscapes" },
          ]}
        />
      </Dialog>,
    );
    const user = userEvent.setup();
    await user.click(screen.getByLabelText("Group"));
    expect(screen.getByRole("listbox")).toBeTruthy();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
